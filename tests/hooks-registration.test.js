const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const HOOKS_DIR = path.join(__dirname, "..", "hooks");
const { hooks } = require("../hooks/hooks.json");

const registered = Object.entries(hooks).flatMap(([event, groups]) =>
  groups.flatMap((g) =>
    g.hooks.map((h) => ({ event, script: /hooks\/([\w-]+\.js)"/.exec(h.command)?.[1], command: h.command })),
  ),
);

test("every registration runs a script that exists, and every script is registered", () => {
  for (const r of registered) {
    assert.ok(r.script, `cannot find a hooks/<name>.js script in: ${r.command}`);
    assert.ok(fs.existsSync(path.join(HOOKS_DIR, r.script)), `${r.event} runs hooks/${r.script}, which does not exist`);
  }
  const onDisk = fs.readdirSync(HOOKS_DIR).filter((f) => f !== "hooks.json");
  const used = new Set(registered.map((r) => r.script));
  assert.deepStrictEqual(
    onDisk.filter((f) => !used.has(f)),
    [],
    "files in hooks/ that hooks.json never runs: register them or delete them",
  );
});

test("nothing runs on every prompt", () => {
  assert.strictEqual(
    hooks.UserPromptSubmit,
    undefined,
    "a UserPromptSubmit hook costs a process per prompt. Claude Code already picks skills from their descriptions: improve the skill's description instead of scoring prompts in a hook.",
  );
});

test("a PreToolUse hook that blocks a call says why", () => {
  const os = require("os");
  const { spawnSync } = require("child_process");
  const gate = fs.mkdtempSync(path.join(os.tmpdir(), "hooks-block-"));
  const env = { ...process.env, CLAUDE_PLUGIN_ROOT: path.join(__dirname, ".."), CLAUDE_VERIFY_GATE_DIR: gate };
  const calls = [
    { tool_name: "Write", tool_input: { file_path: "/tmp/project/data.json", content: "{ not json" } },
    { tool_name: "Write", tool_input: { file_path: "/tmp/project/tsconfig.json", content: '{\n  // comment\n  "a": 1\n}' } },
    { tool_name: "Read", tool_input: { file_path: "/tmp/project/.env" } },
  ];
  for (const { command } of hooks.PreToolUse.flatMap((g) => g.hooks)) {
    for (const call of calls) {
      const input = JSON.stringify({ session_id: "s", cwd: gate, hook_event_name: "PreToolUse", ...call });
      const r = spawnSync(command, { shell: true, cwd: gate, env, input, encoding: "utf8" });
      // On exit 2 Claude Code shows stderr as the reason; stdout JSON without hookEventName is discarded.
      if (r.status === 2) {
        assert.notStrictEqual(
          r.stderr.trim(),
          "",
          `\`${command}\` blocked ${call.tool_name} ${call.tool_input.file_path} with no reason. Print what is wrong and what to do instead on stderr.`,
        );
      }
    }
  }
  fs.rmSync(gate, { recursive: true });
});
