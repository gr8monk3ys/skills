const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync, spawnSync } = require("child_process");

const HOOK = path.join(__dirname, "..", "hooks", "verify-before-stop.js");

function repo(verifyBody) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vbs-"));
  const g = (...a) => execFileSync("git", a, { cwd: dir, stdio: "ignore" });
  g("init", "-q");
  g("config", "user.email", "t@t");
  g("config", "user.name", "t");
  fs.writeFileSync(path.join(dir, "a.txt"), "a\n");
  if (verifyBody !== null) {
    fs.mkdirSync(path.join(dir, "scripts"));
    fs.writeFileSync(path.join(dir, "scripts", "verify"), `#!/bin/sh\n${verifyBody}\n`, { mode: 0o755 });
  }
  g("add", ".");
  g("commit", "-qm", "init");
  return dir;
}

const GATE = fs.mkdtempSync(path.join(os.tmpdir(), "vbs-gate-"));

function raw(dir, session, mode, extra = {}, env = {}) {
  return spawnSync("node", mode ? [HOOK, mode] : [HOOK], {
    input: JSON.stringify({ session_id: session, cwd: dir, ...extra }),
    encoding: "utf8",
    env: {
      ...process.env,
      CLAUDE_SKIP_VERIFY: "",
      CLAUDE_PROJECT_DIR: dir,
      CLAUDE_VERIFY_TRUSTED_ROOTS: "",
      CLAUDE_VERIFY_GATE_DIR: GATE,
      ...env,
    },
  });
}

function hook(dir, session, mode, extra, env) {
  const r = raw(dir, session, mode, extra, env);
  assert.strictEqual(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout) : null;
}

const trust = (...roots) => ({ CLAUDE_VERIFY_TRUSTED_ROOTS: roots.join(path.delimiter) });
const marker = (session) => path.join(GATE, session, "failed.json");
const edit = (dir) => fs.appendFileSync(path.join(dir, "a.txt"), "edit\n");

const sid = () => `t${process.pid}${Math.random().toString(36).slice(2)}`;

test("no scripts/verify: never blocks", () => {
  const dir = repo(null);
  fs.writeFileSync(path.join(dir, "a.txt"), "b\n");
  assert.strictEqual(hook(dir, sid()), null);
});

test("clean tree, nothing changed: skips verify", () => {
  const dir = repo("exit 1");
  const s = sid();
  hook(dir, s, "start");
  assert.strictEqual(hook(dir, s), null);
});

test("changed tree with failing verify: blocks with output", () => {
  const dir = repo('echo "3 tests failed"; exit 1');
  const s = sid();
  hook(dir, s, "start");
  fs.writeFileSync(path.join(dir, "a.txt"), "b\n");
  const out = hook(dir, s);
  assert.strictEqual(out.decision, "block");
  assert.match(out.reason, /3 tests failed/);
});

test("changed tree with passing verify: allows stop", () => {
  const dir = repo("exit 0");
  const s = sid();
  hook(dir, s, "start");
  fs.writeFileSync(path.join(dir, "a.txt"), "b\n");
  assert.strictEqual(hook(dir, s), null);
});

test("no scripts/verify: silent and leaves no marker", () => {
  const dir = repo(null);
  const s = sid();
  hook(dir, s, "start");
  edit(dir);
  assert.strictEqual(hook(dir, s), null);
  assert.strictEqual(fs.existsSync(marker(s)), false);
});

test("cwd outside any git repo: silent", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vbs-plain-"));
  assert.strictEqual(hook(dir, sid(), "start"), null);
  assert.strictEqual(hook(dir, sid()), null);
});

test("tree already dirty at start and untouched since: skips verify", () => {
  const dir = repo("exit 1");
  edit(dir);
  const s = sid();
  hook(dir, s, "start");
  assert.strictEqual(hook(dir, s), null);
});

test("a commit made in the session counts as a change", () => {
  const dir = repo("exit 1");
  const s = sid();
  hook(dir, s, "start");
  edit(dir);
  execFileSync("git", ["commit", "-qam", "work"], { cwd: dir });
  assert.strictEqual(hook(dir, s).decision, "block");
});

test("after three blocks in one chain it halts loudly and leaves a marker", () => {
  const dir = repo('echo "boom"; exit 1');
  const s = sid();
  hook(dir, s, "start");
  edit(dir);
  assert.strictEqual(hook(dir, s).decision, "block");
  for (let i = 0; i < 2; i++) assert.strictEqual(hook(dir, s, null, { stop_hook_active: true }).decision, "block");
  const last = hook(dir, s, null, { stop_hook_active: true });
  assert.strictEqual(last.decision, undefined);
  assert.strictEqual(last.continue, false);
  assert.match(last.stopReason, /^VERIFY FAILED/);
  const m = JSON.parse(fs.readFileSync(marker(s), "utf8"));
  assert.strictEqual(m.gaveUp, true);
  assert.strictEqual(m.repos[0].root, fs.realpathSync(dir));
  assert.strictEqual(m.repos[0].output, undefined, "verify output can hold secrets: keep it out of the marker");
  assert.match(fs.readFileSync(m.repos[0].log, "utf8"), /boom/);
});

test("a new turn (stop_hook_active false) blocks again instead of inheriting the old count", () => {
  const dir = repo("exit 1");
  const s = sid();
  hook(dir, s, "start");
  edit(dir);
  for (let i = 0; i < 5; i++) assert.match(hook(dir, s).reason, /try 1 of 3/);
});

test("marker is written on every failing stop and removed once verify passes", () => {
  const dir = repo("test -f ok");
  const s = sid();
  hook(dir, s, "start");
  edit(dir);
  assert.strictEqual(hook(dir, s).decision, "block");
  assert.strictEqual(JSON.parse(fs.readFileSync(marker(s), "utf8")).gaveUp, false);
  fs.writeFileSync(path.join(dir, "ok"), "");
  assert.strictEqual(hook(dir, s, null, { stop_hook_active: true }), null);
  assert.strictEqual(fs.existsSync(marker(s)), false);
});

// Model of the retry counter: a fresh stop is try 1, each continuation adds one,
// and the try after MAX halts and starts over.
test("retry counter follows the model for arbitrary stop_hook_active sequences", () => {
  let seed = 42;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let run = 0; run < 3; run++) {
    const dir = repo("exit 1");
    const s = sid();
    hook(dir, s, "start");
    edit(dir);
    let n = 0;
    for (let i = 0; i < 10; i++) {
      const active = rand() < 0.75;
      n = active ? n + 1 : 1;
      const out = hook(dir, s, null, { stop_hook_active: active });
      if (n > 3) {
        assert.strictEqual(out.continue, false, `step ${i}`);
        n = 0;
      } else {
        assert.match(out.reason, new RegExp(`try ${n} of 3`), `step ${i}`);
      }
      assert.ok(fs.existsSync(marker(s)));
    }
  }
});

test("an allowlisted repo edited through a tool outside the cwd is verified", () => {
  const cwd = repo(null);
  const other = repo('echo "other broke"; exit 1');
  const s = sid();
  hook(cwd, s, "start");
  hook(cwd, s, "seen", { tool_name: "Edit", tool_input: { file_path: path.join(other, "a.txt") } });
  edit(other);
  const out = hook(cwd, s, null, {}, trust(other));
  assert.strictEqual(out.decision, "block");
  assert.match(out.reason, /other broke/);
  assert.ok(out.reason.includes(fs.realpathSync(other)));
});

test("an allowlisted repo a Bash command cd-ed into is verified, also from a non-git cwd", () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "vbs-plain-"));
  const other = repo("exit 1");
  const s = sid();
  hook(cwd, s, "start");
  hook(cwd, s, "seen", { tool_name: "Bash", tool_input: { command: `cd "${other}" && npm test` } });
  hook(cwd, s, "seen", { tool_name: "Bash", tool_input: { command: `git -C ${other} status` } });
  assert.strictEqual(hook(cwd, s, null, {}, trust(other)), null, "seen but unchanged: not verified");
  edit(other);
  assert.match(hook(cwd, s, null, {}, trust(path.dirname(other))).reason, /scripts\/verify failed/);
});

test("a worktree of the cwd repo created and changed in the session is verified", () => {
  const dir = repo("test ! -f bad");
  const s = sid();
  hook(dir, s, "start");
  const wt = `${dir}-wt`;
  execFileSync("git", ["worktree", "add", "-q", "-b", "feature", wt], { cwd: dir });
  assert.strictEqual(hook(dir, s), null, "fresh worktree at a known commit: nothing to verify");
  fs.writeFileSync(path.join(wt, "bad"), "");
  const out = hook(dir, s);
  assert.strictEqual(out.decision, "block");
  assert.ok(out.reason.includes(fs.realpathSync(wt)));
});

test("a sibling worktree that was already dirty before the session is left alone", () => {
  const dir = repo("exit 1");
  const wt = `${dir}-wt`;
  execFileSync("git", ["worktree", "add", "-q", "-b", "other", wt], { cwd: dir });
  edit(wt);
  const s = sid();
  hook(dir, s, "start");
  assert.strictEqual(hook(dir, s), null);
});

test("every failing repo is reported, a passing one is not", () => {
  const a = repo('echo "A broke"; exit 1');
  const b = repo("exit 0");
  const c = repo('echo "C broke"; exit 1');
  const s = sid();
  hook(a, s, "start");
  for (const r of [b, c]) {
    hook(a, s, "seen", { tool_name: "Write", tool_input: { file_path: path.join(r, "new.txt") } });
    edit(r);
  }
  edit(a);
  const out = hook(a, s, null, {}, trust(b, c));
  assert.match(out.reason, /A broke/);
  assert.match(out.reason, /C broke/);
  assert.strictEqual(JSON.parse(fs.readFileSync(marker(s), "utf8")).repos.length, 2);
});

test("a verify that outlives the budget counts as a failure, inside the hook timeout", () => {
  const dir = repo("sleep 5");
  const s = sid();
  hook(dir, s, "start");
  edit(dir);
  const r = spawnSync("node", [HOOK], {
    input: JSON.stringify({ session_id: s, cwd: dir }),
    encoding: "utf8",
    env: { ...process.env, CLAUDE_PROJECT_DIR: dir, CLAUDE_VERIFY_GATE_DIR: GATE, CLAUDE_VERIFY_BUDGET_MS: "300" },
  });
  assert.match(JSON.parse(r.stdout).reason, /timed out/);

  const { BUDGET_MS } = require(HOOK);
  const stop = require("../hooks/hooks.json").hooks.Stop[0].hooks.find((h) => h.command.includes("verify-before-stop"));
  assert.ok(BUDGET_MS < stop.timeout * 1000, "the hook must answer before Claude Code kills it");
});

test("the hook is wired to SessionStart, PreToolUse and Stop", () => {
  const { hooks } = require("../hooks/hooks.json");
  const has = (event, arg, matcher) =>
    hooks[event].some(
      (g) => (!matcher || g.matcher === matcher) && g.hooks.some((h) => h.command.endsWith(`verify-before-stop.js"${arg}`)),
    );
  assert.ok(has("SessionStart", " start"));
  assert.ok(has("PreToolUse", " seen", "Edit|Write|NotebookEdit|Bash"));
  assert.ok(has("Stop", ""));
});

// --- trust: scripts/verify is code, so the gate runs it only where the user works ---

function untrusted() {
  const dir = repo("touch RAN; exit 1");
  return { dir, ran: () => fs.existsSync(path.join(dir, "RAN")) };
}

test("a changed repo outside the trusted roots is never run, and never reads as a pass", () => {
  const cwd = repo("exit 0");
  const other = untrusted();
  const s = sid();
  hook(cwd, s, "start");
  hook(cwd, s, "seen", { tool_name: "Bash", tool_input: { command: `cd ${other.dir} && make` } });
  edit(other.dir);

  const first = hook(cwd, s);
  assert.strictEqual(first.decision, "block");
  assert.match(first.reason, /NOT VERIFIED/);
  assert.ok(first.reason.includes(fs.realpathSync(other.dir)));

  const second = hook(cwd, s, null, { stop_hook_active: true });
  assert.strictEqual(second.decision, undefined, "nothing Claude can fix: told once, then allowed to stop");
  assert.match(second.systemMessage, /NOT VERIFIED/);

  assert.strictEqual(other.ran(), false);
  const m = JSON.parse(fs.readFileSync(marker(s), "utf8"));
  assert.deepStrictEqual(m.unverified, [fs.realpathSync(other.dir)]);
  assert.deepStrictEqual(m.repos, []);
});

test("the allowlist matches whole path segments", () => {
  const cwd = repo(null);
  const other = untrusted();
  const s = sid();
  hook(cwd, s, "start");
  hook(cwd, s, "seen", { tool_name: "Edit", tool_input: { file_path: path.join(other.dir, "a.txt") } });
  edit(other.dir);
  hook(cwd, s, null, {}, trust(fs.realpathSync(other.dir).slice(0, -1)));
  assert.strictEqual(other.ran(), false);
});

test("cd into another repo does not make it the trusted project", () => {
  const project = repo("exit 0");
  const other = untrusted();
  const s = sid();
  const env = { CLAUDE_PROJECT_DIR: project };
  hook(project, s, "start", {}, env);
  edit(other.dir);
  const out = hook(other.dir, s, null, {}, env);
  assert.match(out.reason, /NOT VERIFIED/);
  assert.strictEqual(other.ran(), false);
});

test("a planted baseline file cannot make the gate run a repo", () => {
  const cwd = repo("exit 0");
  const other = untrusted();
  edit(other.dir);
  const s = sid();
  hook(cwd, s, "start");
  const planted = { root: fs.realpathSync(other.dir), head: "0", dirty: false, tree: "0" };
  fs.writeFileSync(path.join(GATE, s, "repo-0000000000000000.json"), JSON.stringify(planted));
  hook(cwd, s);
  assert.strictEqual(other.ran(), false);
});

test("state lives in a private directory: 0700 dirs, 0600 files, no temp files left", { skip: process.platform === "win32" }, () => {
  const dir = repo("exit 1");
  const s = sid();
  hook(dir, s, "start");
  edit(dir);
  hook(dir, s);
  const sdir = path.join(GATE, s);
  assert.strictEqual(fs.statSync(sdir).mode & 0o777, 0o700);
  const names = fs.readdirSync(sdir);
  assert.ok(names.includes("failed.json") && names.includes("gate.json"));
  for (const f of names) {
    assert.strictEqual(fs.statSync(path.join(sdir, f)).mode & 0o777, 0o600, f);
    assert.doesNotMatch(f, /\.tmp$/);
  }
});

test("refuses a state directory that is a symlink or open to other users", { skip: process.platform === "win32" }, () => {
  const dir = repo("exit 0");
  edit(dir);
  const real = fs.mkdtempSync(path.join(os.tmpdir(), "vbs-real-"));
  const link = `${real}-link`;
  fs.symlinkSync(real, link);
  const open = fs.mkdtempSync(path.join(os.tmpdir(), "vbs-open-"));
  fs.chmodSync(open, 0o755);
  for (const gate of [link, open]) {
    const r = raw(dir, sid(), null, {}, { CLAUDE_VERIFY_GATE_DIR: gate });
    assert.strictEqual(r.status, 2, "an unusable gate blocks the stop instead of passing it");
    assert.match(r.stderr, /private directory/);
    assert.deepStrictEqual(fs.readdirSync(gate), []);
  }
});

test("a symlink planted where the marker goes is replaced, not followed", { skip: process.platform === "win32" }, () => {
  const dir = repo("exit 1");
  const s = sid();
  hook(dir, s, "start");
  edit(dir);
  const victim = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "vbs-victim-")), "precious");
  fs.writeFileSync(victim, "keep");
  fs.symlinkSync(victim, marker(s));
  hook(dir, s);
  assert.strictEqual(fs.readFileSync(victim, "utf8"), "keep");
  assert.strictEqual(fs.lstatSync(marker(s)).isSymbolicLink(), false);
});

test("default state directory is under XDG_RUNTIME_DIR, not the shared temp dir", () => {
  const dir = repo("exit 1");
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), "vbs-xdg-"));
  const s = sid();
  const env = { CLAUDE_VERIFY_GATE_DIR: "", XDG_RUNTIME_DIR: runtime };
  hook(dir, s, "start", {}, env);
  edit(dir);
  hook(dir, s, null, {}, env);
  assert.ok(fs.existsSync(path.join(runtime, "claude-verify-gate", s, "failed.json")));
});

test("project is repo A, cwd is repo B, both changed: only A runs, B is reported", () => {
  const a = repo('echo "A broke"; exit 1');
  const b = untrusted();
  const s = sid();
  const env = { CLAUDE_PROJECT_DIR: a };
  hook(a, s, "start", {}, env);
  edit(a);
  edit(b.dir);
  const out = hook(b.dir, s, null, {}, env);
  assert.strictEqual(out.decision, "block");
  assert.match(out.reason, /A broke/);
  assert.match(out.reason, new RegExp(`NOT VERIFIED: ${fs.realpathSync(b.dir)} `));
  assert.strictEqual(b.ran(), false);
  const m = JSON.parse(fs.readFileSync(marker(s), "utf8"));
  assert.deepStrictEqual(m.repos.map((r) => r.root), [fs.realpathSync(a)]);
  assert.deepStrictEqual(m.unverified, [fs.realpathSync(b.dir)]);
});

test("without CLAUDE_PROJECT_DIR the cwd is not trusted: nothing runs outside the allowlist", () => {
  const b = untrusted();
  const s = sid();
  const env = { CLAUDE_PROJECT_DIR: "" };
  hook(b.dir, s, "start", {}, env);
  edit(b.dir);
  const out = hook(b.dir, s, null, {}, env);
  assert.match(out.reason, /NOT VERIFIED/);
  assert.strictEqual(b.ran(), false);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(marker(s), "utf8")).unverified, [fs.realpathSync(b.dir)]);

  hook(b.dir, s, null, {}, { ...env, ...trust(b.dir) });
  assert.strictEqual(b.ran(), true, "the allowlist still works without a project dir");
});
