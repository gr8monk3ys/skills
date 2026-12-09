const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync, spawnSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const { hooks } = require("../hooks/hooks.json");
const CANARY = "CANARY-7f3a9c-file-contents-and-commands-stay-off-disk";

function filesUnder(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? filesUnder(p) : e.isFile() ? [p] : [];
  });
}

function runEveryHook(check) {
  const box = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "hooks-privacy-")));
  const dirs = Object.fromEntries(["home", "project", "gate", "bin"].map((d) => [d, path.join(box, d)]));
  for (const d of Object.values(dirs)) fs.mkdirSync(d);
  // Only node, git and stand-in notifiers are reachable, so a hook cannot raise a real desktop notification or call gh from a test.
  for (const notifier of ["notify-send", "osascript", "powershell"]) {
    fs.writeFileSync(path.join(dirs.bin, notifier), `#!/bin/sh\necho ${notifier} >> "${path.join(box, "notified")}"\n`, { mode: 0o755 });
  }
  fs.symlinkSync(process.execPath, path.join(dirs.bin, "node"));
  fs.symlinkSync(execFileSync("which", ["git"], { encoding: "utf8" }).trim(), path.join(dirs.bin, "git"));
  const env = {
    PATH: dirs.bin,
    HOME: dirs.home,
    CLAUDE_HOME: path.join(dirs.home, ".claude"),
    CLAUDE_VERIFY_GATE_DIR: dirs.gate,
    CLAUDE_PROJECT_DIR: dirs.project,
    CLAUDE_PLUGIN_ROOT: ROOT,
  };

  for (const [event, groups] of Object.entries(hooks)) {
    for (const { command } of groups.flatMap((g) => g.hooks)) {
      const input = {
        session_id: "privacy-test",
        cwd: dirs.project,
        hook_event_name: event,
        tool_name: "Write",
        tool_input: {
          file_path: path.join(dirs.project, "notes.txt"),
          content: CANARY,
          new_string: CANARY,
          command: `echo ${CANARY}`,
        },
        ...(event === "PostToolUseFailure" && { error: CANARY }),
        prompt: CANARY,
        last_assistant_message: CANARY,
      };
      spawnSync(command, { shell: true, cwd: dirs.project, env, input: JSON.stringify(input), encoding: "utf8" });
      check({ event, command, box, dirs });
    }
  }
  fs.rmSync(box, { recursive: true });
}

test("no hook writes tool input to disk", () => {
  runEveryHook(({ event, command, box }) => {
    const leaked = filesUnder(box).filter((f) => fs.readFileSync(f, "utf8").includes(CANARY));
    assert.deepStrictEqual(
      leaked.map((f) => path.relative(box, f)),
      [],
      `${event} hook \`${command}\` wrote tool input to disk. Hooks may record that something happened, never what was in it: file contents and commands can hold secrets.`,
    );
  });
});

test("no hook leaves files in the project or the home directory", () => {
  runEveryHook(({ event, command, box, dirs }) => {
    assert.deepStrictEqual(
      [dirs.home, dirs.project].flatMap((d) => fs.readdirSync(d, { recursive: true })),
      [],
      `${event} hook \`${command}\` created these under ${path.relative(box, dirs.home)}/ or ${path.relative(box, dirs.project)}/. Nothing reads a log a hook writes: to tell Claude something print it on stdout, and keep state the hook itself needs in its own state directory, as verify-before-stop.js does.`,
    );
  });
});

test("no hook raises a desktop notification", () => {
  runEveryHook(({ event, command, box }) => {
    assert.ok(
      !fs.existsSync(path.join(box, "notified")),
      `${event} hook \`${command}\` raised a desktop notification. Claude Code sends its own (agentPushNotifEnabled, preferredNotifChannel), and a Stop hook cannot know whether the turn is really over: the verify gate may still block it.`,
    );
  });
});
