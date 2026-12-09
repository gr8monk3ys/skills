#!/usr/bin/env node
/**
 * Verify gate: a session can't finish green while `scripts/verify` fails.
 * Events: SessionStart (arg "start"), PreToolUse (arg "seen") and Stop.
 *
 * Opt-in per repo: only repos with `scripts/verify` at their git root are run.
 *
 * Which repos: the hook input has no list of edited files, so the gate keeps
 * its own. "start" records the cwd's repo and its worktrees; "seen" records
 * the repo of every file Edit/Write/NotebookEdit targets and of every directory
 * a Bash command runs in, `cd`s to or passes to `git -C`. Each repo is
 * fingerprinted the first time it is met. At Stop, those repos plus every
 * worktree of the cwd's repo are candidates, and a candidate is verified when
 * its fingerprint differs from the first one (or, for a worktree first met at
 * Stop, when it is dirty or sits on a commit no worktree had at start).
 * Not seen: a repo reached only through a script or a variable, with a cwd
 * elsewhere, and a new edit to a file that was already untracked-and-ignored.
 * A sibling worktree changed by another session at the same time is seen as
 * changed here.
 *
 * Failing: the stop is blocked with the tail of the output. `stop_hook_active`
 * marks a continuation, so tries are counted per turn. After MAX_BLOCKS blocks
 * in one turn the gate halts the session with `continue: false` and a
 * stopReason starting "VERIFY FAILED", which keeps a broken environment from
 * looping. Every failing stop writes <gate dir>/<session_id>/failed.json and a
 * passing one removes it, so a caller that has the session id can tell the two
 * apart whatever the CLI's exit code says. The gate dir is
 * $CLAUDE_VERIFY_GATE_DIR, default <tmpdir>/claude-verify-gate.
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

const baselineFile = (dir, root) => path.join(dir, `repo-${sha(root).slice(0, 16)}.json`);

// First writer wins ("wx"), so parallel tool calls can't overwrite a baseline.
function remember(dir, root) {
  const file = baselineFile(dir, root);
  if (fs.existsSync(file)) return;
  fs.mkdirSync(dir, { recursive: true });
  try {
    fs.writeFileSync(file, JSON.stringify(fingerprint(root)), { flag: "wx" });
  } catch (err) {
    if (err.code !== "EEXIST") throw err;
  }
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

function seen(dir, input, cwd) {
  const tool = input.tool_input || {};
  const file = tool.file_path || tool.notebook_path;
  const dirs = [cwd, ...(file ? [path.dirname(path.resolve(cwd, file))] : []), ...bashDirs(tool.command, cwd)];
  for (const root of new Set(dirs.map(repoRoot))) if (root) remember(dir, root);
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

function stop(dir, input, cwdRoot) {
  const family = cwdRoot ? worktrees(cwdRoot) : [];
  const known = fs.existsSync(dir)
    ? fs.readdirSync(dir).filter((f) => f.startsWith("repo-")).map((f) => readJson(path.join(dir, f))).filter(Boolean)
    : [];
  const baseline = new Map(known.map((b) => [b.root, b]));
  const familyHeads = family.map((r) => baseline.get(r)).filter(Boolean).map((b) => b.head);

  const roots = [...new Set([...(cwdRoot ? [cwdRoot] : []), ...family, ...baseline.keys()])];
  const candidates = roots.filter((r) => fs.existsSync(path.join(r, "scripts", "verify")));
  if (!candidates.length) return null;

  const stateFile = path.join(dir, "gate.json");
  const state = readJson(stateFile) || {};
  const passed = state.passed || {};
  const budget = Number(process.env.CLAUDE_VERIFY_BUDGET_MS) || BUDGET_MS;
  const deadline = Date.now() + budget;
  const failures = [];

  for (const root of candidates) {
    const now = fingerprint(root);
    const base = baseline.get(root);
    const changed = base ? base.tree !== now.tree : now.dirty || (familyHeads.length > 0 && !familyHeads.includes(now.head));
    if (!changed || passed[root] === now.tree) continue;
    const output = runVerify(root, deadline);
    if (output === null) passed[root] = now.tree;
    else failures.push({ root, output });
  }

  const marker = path.join(dir, "failed.json");
  fs.mkdirSync(dir, { recursive: true });
  if (!failures.length) {
    fs.writeFileSync(stateFile, JSON.stringify({ passed, blocks: 0 }));
    fs.rmSync(marker, { force: true });
    return null;
  }

  const blocks = input.stop_hook_active ? (state.blocks || 0) + 1 : 1;
  const gaveUp = blocks > MAX_BLOCKS;
  fs.writeFileSync(stateFile, JSON.stringify({ passed, blocks: gaveUp ? 0 : blocks }));
  fs.writeFileSync(
    marker,
    JSON.stringify({ session_id: input.session_id, at: new Date().toISOString(), gaveUp, repos: failures }, null, 2),
  );

  const where = failures.map((f) => f.root).join(", ");
  if (gaveUp) {
    const stopReason = `VERIFY FAILED: scripts/verify still fails in ${where} after ${MAX_BLOCKS} tries. This work is not done. Details: ${marker}`;
    return { continue: false, stopReason, systemMessage: stopReason };
  }
  const detail = failures.map((f) => `--- ${f.root}\n${f.output}`).join("\n");
  return {
    decision: "block",
    reason: `scripts/verify failed in ${where} (try ${blocks} of ${MAX_BLOCKS}). Fix the cause, don't skip or weaken checks, then finish. Last output:\n${detail}`,
  };
}

function run(mode, input) {
  if (process.env.CLAUDE_SKIP_VERIFY === "1") return null;

  const cwd = input.cwd || process.cwd();
  const id = String(input.session_id || "unknown").replace(/[^\w.-]/g, "_");
  const dir = path.join(process.env.CLAUDE_VERIFY_GATE_DIR || path.join(os.tmpdir(), "claude-verify-gate"), id);

  if (mode === "seen") return seen(dir, input, cwd), null;

  const cwdRoot = repoRoot(cwd);
  if (mode === "start") {
    if (cwdRoot) for (const root of new Set([cwdRoot, ...worktrees(cwdRoot)])) remember(dir, root);
    return null;
  }
  return stop(dir, input, cwdRoot);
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
