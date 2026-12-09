const { test } = require("node:test");
const assert = require("node:assert");

const canonical = require("../.claude/secret-deny-rules.json");
const files = { template: require("../.claude/settings.template.json"), "this repo": require("../.claude/settings.json") };

for (const [name, settings] of Object.entries(files)) {
  const { deny = [], ask = [] } = settings.permissions;

  test(`${name}: Read deny rules are exactly .claude/secret-deny-rules.json, in order`, () => {
    assert.deepStrictEqual(deny.filter((r) => r.startsWith("Read(")), canonical);
  });

  test(`${name}: no deny or ask rule uses a tool whose path rules never match`, () => {
    const dead = [...deny, ...ask].filter((r) => /^(Write|NotebookEdit|MultiEdit|Glob)\(/.test(r));
    assert.deepStrictEqual(dead, [], "use Edit(path): Edit rules cover every file-editing tool");
  });
}

test("carve-outs come after every rule they carve from", () => {
  const firstNegation = canonical.findIndex((r) => r.startsWith("Read(!"));
  assert.ok(canonical.slice(firstNegation).every((r) => r.startsWith("Read(!")));
});

test("canonical rules are bare gitignore patterns, so they match at any depth", () => {
  for (const rule of canonical) assert.doesNotMatch(rule, /^Read\(!?(\.\/|\/|~)/, rule);
});

test("template runs nothing outside the sandbox by default", () => {
  assert.strictEqual(files.template.sandbox.enabled, true);
  assert.strictEqual(files.template.sandbox.excludedCommands, undefined);
});
