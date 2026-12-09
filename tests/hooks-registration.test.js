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
