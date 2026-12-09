#!/usr/bin/env node
/**
 * Verify gate: a session can't finish green while `scripts/verify` fails.
 * Events: SessionStart (arg "start"), PreToolUse (arg "seen") and Stop.
 *
 * Opt-in per repo: only repos with `scripts/verify` at their git root count.
 *
 * Which repos changed: the hook input has no list of edited files, so the gate
 * keeps its own. "start" records the project repo and its worktrees; "seen"
 * records the repo of every file Edit/Write/NotebookEdit targets and of every
 * directory a Bash command runs in, `cd`s to or passes to `git -C`. Each repo
 * is fingerprinted the first time it is met, and has changed when its
 * fingerprint differs at Stop (a worktree first met at Stop: when it is dirty
 * or sits on a commit no worktree had at start).
 * Not seen: a repo reached only through a script or a variable, and a sibling
 * worktree changed by another session at the same time is seen as changed here.
 *
 * Which repos are run: `scripts/verify` is code, so only trusted roots run it:
 * the project repo (the one at $CLAUDE_PROJECT_DIR, which Claude Code sets to
 * where the session started; never the cwd, and no repo if it is unset), git
 * worktrees of that repo, and repos at or under a directory listed in
 * $CLAUDE_VERIFY_TRUSTED_ROOTS (absolute paths joined with the platform's path
 * delimiter, ":" on Linux and macOS). Trust is decided at Stop from those
 * three sources only, never from stored state. A changed repo outside them is
 * not executed: it is reported as NOT VERIFIED, to Claude once and to the user
 * and the marker every time.
 *
 * Failing: the stop is blocked with the tail of the output. `stop_hook_active`
 * marks a continuation, so tries are counted per turn. After MAX_BLOCKS blocks
 * in one turn the gate halts the session with `continue: false` and a
 * stopReason starting "VERIFY FAILED", which keeps a broken environment from
 * looping.
 *
 * Marker: <state dir>/<session_id>/failed.json exists exactly when the last
 * Stop was not a clean pass. It holds { session_id, at, gaveUp, repos: [{ root,
 * log }], unverified: [root] }; verify output goes to the 0600 log file, not
 * the marker. The state dir is $CLAUDE_VERIFY_GATE_DIR, else
 * claude-verify-gate under $XDG_RUNTIME_DIR, $XDG_STATE_HOME or ~/.local/state.
 * It must be a real directory owned by the user with mode 0700.
 *
 * Skip for one session with CLAUDE_SKIP_VERIFY=1.
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { execFileSync, spawnSync } = require("child_process");

const MAX_BLOCKS = 3;
const TAIL_LINES = 60;
// Must stay under the Stop hook's `timeout` in hooks.json: a hook that times out fails open.
const BUDGET_MS = 840_000;

const sha = (text) => crypto.createHash("sha256").update(text).digest("hex");

function git(args, cwd) {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trimEnd();
  } catch {
    return null;
  }
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function repoRoot(dir) {
  // A file about to be created may sit in a directory that doesn't exist yet.
  while (!fs.existsSync(dir) && path.dirname(dir) !== dir) dir = path.dirname(dir);
  return git(["rev-parse", "--show-toplevel"], dir);
}

function fingerprint(root) {
  const head = git(["rev-parse", "HEAD"], root);
  const status = git(["status", "--porcelain"], root) || "";
  const diff = git(["diff", "HEAD"], root) || "";
  const untracked = (git(["ls-files", "-o", "--exclude-standard", "-z"], root) || "")
    .split("\0")
    .filter(Boolean)
    .map((f) => {
      const st = fs.statSync(path.join(root, f), { throwIfNoEntry: false });
      return st ? `${f}:${st.size}:${st.mtimeMs}` : f;
    });
  return { root, head, dirty: status !== "", tree: sha([head, status, diff, ...untracked].join("\n")) };
}

function worktrees(root) {
  return (git(["worktree", "list", "--porcelain"], root) || "")
    .split("\n")
    .filter((l) => l.startsWith("worktree "))
    .map((l) => l.slice(9))
    .filter((dir) => fs.existsSync(path.join(dir, ".git")));
}

function gateBase() {
  if (process.env.CLAUDE_VERIFY_GATE_DIR) return process.env.CLAUDE_VERIFY_GATE_DIR;
  const home = process.env.XDG_RUNTIME_DIR || process.env.XDG_STATE_HOME || path.join(os.homedir(), ".local", "state");
  return path.join(home, "claude-verify-gate");
}

// Stored state decides what gets fingerprinted and reported, so nobody else may write it.
function privateDir(dir, create) {
  if (create) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const st = fs.lstatSync(dir, { throwIfNoEntry: false });
  if (!st) return false;
  const mine = !process.getuid || st.uid === process.getuid();
  const closed = process.platform === "win32" || (st.mode & 0o077) === 0;
  if (!st.isDirectory() || !mine || !closed) {
    throw new Error(`${dir} must be a private directory: not a symlink, owned by you, mode 0700`);
  }
  return true;
}

function sessionDir(id, create) {
  const dir = path.join(gateBase(), String(id || "unknown").replace(/[^\w-]/g, "_"));
  return privateDir(path.dirname(dir), create) && privateDir(dir, create) ? dir : null;
}

// Temp file plus rename (or link, to keep an existing file): never a partial file, never through a symlink.
function writePrivate(dir, name, text, keepExisting = false) {
  const tmp = path.join(dir, `.${name}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`);
  fs.writeFileSync(tmp, text, { flag: "wx", mode: 0o600 });
  if (!keepExisting) return fs.renameSync(tmp, path.join(dir, name));
  try {
    fs.linkSync(tmp, path.join(dir, name));
  } catch (err) {
    if (err.code !== "EEXIST") throw err;
  } finally {
    fs.rmSync(tmp);
  }
}

const key = (root) => sha(root).slice(0, 16);

// First writer wins, so parallel tool calls can't replace a baseline.
function remember(id, root) {
  const dir = sessionDir(id, true);
  const name = `repo-${key(root)}.json`;
  if (!fs.existsSync(path.join(dir, name))) writePrivate(dir, name, JSON.stringify(fingerprint(root)), true);
}

function trustedPrefixes() {
  return (process.env.CLAUDE_VERIFY_TRUSTED_ROOTS || "")
    .split(path.delimiter)
    .filter((p) => path.isAbsolute(p))
    .map((p) => (fs.existsSync(p) ? fs.realpathSync(p) : path.resolve(p)));
}

function bashDirs(command, cwd) {
  const dirs = [];
  const re = /(?:^|[;&|(]\s*)cd\s+("[^"]+"|'[^']+'|[^\s;&|)]+)|\bgit\s+-C\s+("[^"]+"|'[^']+'|[^\s;&|)]+)/g;
  for (const m of String(command || "").matchAll(re)) {
    const raw = (m[1] || m[2]).replace(/^["']|["']$/g, "").replace(/^~(?=\/|$)/, os.homedir());
    dirs.push(path.resolve(cwd, raw));
  }
  return dirs;
}

function seen(id, input, cwd) {
  const tool = input.tool_input || {};
  const file = tool.file_path || tool.notebook_path;
  const dirs = [cwd, ...(file ? [path.dirname(path.resolve(cwd, file))] : []), ...bashDirs(tool.command, cwd)];
  for (const root of new Set(dirs.map(repoRoot))) if (root) remember(id, root);
}

function runVerify(root, deadline) {
  const timeout = Math.max(1, deadline - Date.now());
  const res = spawnSync(path.join(root, "scripts", "verify"), [], {
    cwd: root,
    encoding: "utf8",
    shell: false,
    timeout,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (res.status === 0) return null;
  const timedOut = res.error && res.error.code === "ETIMEDOUT";
  const note = timedOut ? `\nscripts/verify timed out after ${Math.round(timeout / 1000)}s` : res.error ? res.error.message : "";
  const output = `${res.stdout || ""}${res.stderr || ""}${note}`;
  return output.trimEnd().split("\n").slice(-TAIL_LINES).join("\n");
}

function stop(id, input, project, cwdRoot) {
  const family = project ? worktrees(project) : [];
  const prefixes = trustedPrefixes();
  const trusted = (root) =>
    root === project || family.includes(root) || prefixes.some((p) => root === p || root.startsWith(p + path.sep));

  const stored = sessionDir(id, false);
  const known = stored
    ? fs.readdirSync(stored).filter((f) => f.startsWith("repo-")).map((f) => readJson(path.join(stored, f)))
    : [];
  const baseline = new Map(known.filter((b) => b && typeof b.root === "string").map((b) => [b.root, b]));
  const familyHeads = family.map((r) => baseline.get(r)).filter(Boolean).map((b) => b.head);

  const roots = [...new Set([project, cwdRoot, ...family, ...baseline.keys()])].filter(Boolean);
  const candidates = roots.filter((r) => fs.existsSync(path.join(r, "scripts", "verify")));
  if (!candidates.length) return null;

  const state = (stored && readJson(path.join(stored, "gate.json"))) || {};
  const passed = state.passed || {};
  const told = state.told || {};
  const deadline = Date.now() + (Number(process.env.CLAUDE_VERIFY_BUDGET_MS) || BUDGET_MS);
  const failures = [];
  const unverified = [];

  for (const root of candidates) {
    const now = fingerprint(root);
    const base = baseline.get(root);
    const newCommit = family.includes(root) && familyHeads.length > 0 && !familyHeads.includes(now.head);
    const changed = base ? base.tree !== now.tree : now.dirty || newCommit;
    if (!changed) continue;
    if (!trusted(root)) {
      unverified.push({ root, tree: now.tree });
      continue;
    }
    if (passed[root] === now.tree) continue;
    const output = runVerify(root, deadline);
    if (output === null) passed[root] = now.tree;
    else failures.push({ root, output });
  }

  if (!failures.length && !unverified.length) {
    if (stored) {
      writePrivate(stored, "gate.json", JSON.stringify({ passed, told, blocks: 0 }));
      fs.rmSync(path.join(stored, "failed.json"), { force: true });
    }
    return null;
  }

  const dir = sessionDir(id, true);
  const blocks = !failures.length ? 0 : input.stop_hook_active ? (state.blocks || 0) + 1 : 1;
  const gaveUp = blocks > MAX_BLOCKS;
  const news = unverified.filter((u) => told[u.root] !== u.tree);
  for (const u of unverified) told[u.root] = u.tree;
  for (const f of failures) {
    f.log = path.join(dir, `verify-${key(f.root)}.log`);
    writePrivate(dir, path.basename(f.log), f.output);
  }
  writePrivate(dir, "gate.json", JSON.stringify({ passed, told, blocks: gaveUp ? 0 : blocks }));
  const marker = {
    session_id: input.session_id,
    at: new Date().toISOString(),
    gaveUp,
    repos: failures.map(({ root, log }) => ({ root, log })),
    unverified: unverified.map((u) => u.root),
  };
  writePrivate(dir, "failed.json", JSON.stringify(marker, null, 2));

  const skipped = unverified.length
    ? `NOT VERIFIED: ${unverified.map((u) => u.root).join(", ")} changed, but the gate only runs scripts/verify in the project repo, its worktrees and CLAUDE_VERIFY_TRUSTED_ROOTS.`
    : "";
  const where = failures.map((f) => f.root).join(", ");
  if (gaveUp) {
    const stopReason = `VERIFY FAILED: scripts/verify still fails in ${where} after ${MAX_BLOCKS} tries. This work is not done. Logs: ${dir} ${skipped}`.trim();
    return { continue: false, stopReason, systemMessage: stopReason };
  }
  if (failures.length) {
    const detail = failures.map((f) => `--- ${f.root}\n${f.output}`).join("\n");
    return {
      decision: "block",
      reason: `scripts/verify failed in ${where} (try ${blocks} of ${MAX_BLOCKS}). Fix the cause, don't skip or weaken checks, then finish. ${skipped}\nLast output:\n${detail}`,
    };
  }
  if (news.length && !input.stop_hook_active) {
    return {
      decision: "block",
      reason: `${skipped} Do not call that work verified. If you ran its checks yourself, say which and what they printed; otherwise say in your final message that it is unverified.`,
    };
  }
  return { systemMessage: skipped };
}

function run(mode, input) {
  if (process.env.CLAUDE_SKIP_VERIFY === "1") return null;

  const cwd = input.cwd || process.cwd();
  const id = input.session_id;
  if (mode === "seen") return seen(id, input, cwd), null;

  const cwdRoot = repoRoot(cwd);
  // Claude Code sets CLAUDE_PROJECT_DIR to where the session started. The cwd is never trusted: a session can cd anywhere.
  const project = process.env.CLAUDE_PROJECT_DIR ? repoRoot(process.env.CLAUDE_PROJECT_DIR) : null;
  if (mode === "start") {
    for (const root of new Set([project, cwdRoot, ...(project ? worktrees(project) : [])])) if (root) remember(id, root);
    return null;
  }
  return stop(id, input, project, cwdRoot);
}

function main() {
  const mode = ["start", "seen"].includes(process.argv[2]) ? process.argv[2] : "stop";
  let data = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (c) => (data += c));
  process.stdin.on("end", () => {
    let input = {};
    try {
      input = JSON.parse(data || "{}");
    } catch {
      // no input: treat as empty
    }
    try {
      const out = run(mode, input);
      if (out) process.stdout.write(JSON.stringify(out));
    } catch (err) {
      console.error(`[Hook Error] verify-before-stop: ${err.message}`);
      // A gate that broke has verified nothing: block once (exit 2), but not a second time in the same turn.
      if (mode === "stop" && !input.stop_hook_active) process.exitCode = 2;
    }
  });
}

if (require.main === module) main();

module.exports = { BUDGET_MS, MAX_BLOCKS, bashDirs };
