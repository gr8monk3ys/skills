const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const HOOK = path.join(__dirname, "..", "hooks", "auto-format.js");

// A project whose formatter records the arguments it was given, one per line.
function project(tool) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "auto-format-")));
  const bin = path.join(dir, "node_modules", ".bin");
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, tool), '#!/bin/sh\nprintf \'%s\\n\' "$@" > formatter-args\n', { mode: 0o755 });
  return dir;
}

function edit(dir, name) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, "x\n");
  const r = spawnSync("node", [HOOK], { cwd: dir, input: JSON.stringify({ tool_input: { file_path: file } }), encoding: "utf8" });
  assert.strictEqual(r.status, 0);
  const args = path.join(dir, "formatter-args");
  return { file, args: fs.existsSync(args) ? fs.readFileSync(args, "utf8").trimEnd().split("\n") : null };
}

test("a file name is passed to the formatter as one argument, never run as shell text", () => {
  for (const name of ["a$(touch PWNED).js", 'b"; touch PWNED; ".js', "c`touch PWNED`.js", "d e.js"]) {
    const dir = project("prettier");
    const { file, args } = edit(dir, name);
    assert.ok(!fs.existsSync(path.join(dir, "PWNED")), `editing ${name} ran a command taken from the file name`);
    assert.deepStrictEqual(args, ["--write", file]);
    fs.rmSync(dir, { recursive: true });
  }
});

test("biome and eslint get the path the same way", () => {
  for (const [tool, expected] of [
    ["biome", ["format", "--write"]],
    ["eslint", ["--fix"]],
  ]) {
    const dir = project(tool);
    const { file, args } = edit(dir, "a$(touch PWNED).ts");
    assert.ok(!fs.existsSync(path.join(dir, "PWNED")));
    assert.deepStrictEqual(args, [...expected, file]);
    fs.rmSync(dir, { recursive: true });
  }
});

test("a file type it does not format is left alone", () => {
  const dir = project("prettier");
  assert.strictEqual(edit(dir, "notes.txt").args, null);
  fs.rmSync(dir, { recursive: true });
});
