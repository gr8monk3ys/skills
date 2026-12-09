const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync, spawnSync } = require("child_process");

const canonical = require("../.claude/secret-deny-rules.json");
const files = { template: require("../.claude/settings.template.json"), "this repo": require("../.claude/settings.json") };

for (const [name, settings] of Object.entries(files)) {
  const { deny = [], ask = [] } = settings.permissions;

  test(`${name}: Read and Edit deny rules are exactly .claude/secret-deny-rules.json, in order`, () => {
    assert.deepStrictEqual(deny.filter((r) => /^(Read|Edit)\(/.test(r)), canonical);
  });

  test(`${name}: no deny or ask rule uses a tool whose path rules never match`, () => {
    const dead = [...deny, ...ask].filter((r) => /^(Write|NotebookEdit|MultiEdit|Glob)\(/.test(r));
    assert.deepStrictEqual(dead, [], "use Edit(path): Edit rules cover every file-editing tool");
  });
}

// Permission path rules are gitignore patterns, so git itself is the matcher.
function denied(tool, paths) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "deny-"));
  execFileSync("git", ["init", "-q"], { cwd: dir });
  const patterns = canonical.filter((r) => r.startsWith(`${tool}(`)).map((r) => r.slice(tool.length + 1, -1));
  fs.writeFileSync(path.join(dir, ".gitignore"), `${patterns.join("\n")}\n`);
  return paths.filter((p) => spawnSync("git", ["check-ignore", "-q", "--no-index", p], { cwd: dir }).status === 0);
}

// Every path either older dialect denied: Read(./.env), Read(./**/credentials*), Read(./**/*.pem) ...
// and Read(.env), Read(*.pem), Read(credentials.json), Read(serviceAccount*.json) ...
const SECRET = [
  ".env",
  "sub/.env",
  ".env.local",
  "sub/.env.local",
  ".env.production.local",
  "secrets/prod.txt",
  "secrets/readme.example",
  "credentials.json",
  "credentials-prod.json",
  "credentials.toml",
  "credentials.example",
  "a/b/credentials.yml",
  "certs/server.pem",
  "id.key",
  "deep/x/private.key",
  "store.p12",
  "cert.pfx",
  "serviceAccount-prod.json",
  "functions/serviceAccountKey.json",
];
const OPEN = [".env.example", "sub/.env.template", ".env.sample", ".env.local.example", "src/app.ts", "README.md", "config/settings.json"];

test("canonical list denies reading every path the older dialects denied", () => {
  assert.deepStrictEqual(denied("Read", SECRET), SECRET);
});

test("canonical list leaves examples, templates and source readable and editable", () => {
  assert.deepStrictEqual(denied("Read", OPEN), []);
  assert.deepStrictEqual(denied("Edit", OPEN), []);
});

test("canonical list denies editing env, credentials and secrets files", () => {
  const paths = [".env", "sub/.env.local", "a/b/credentials.yml", "credentials-prod.json", "secrets/prod.txt"];
  assert.deepStrictEqual(denied("Edit", paths), paths);
});

test("carve-outs name env files only and come after the rules they carve from", () => {
  for (const tool of ["Read", "Edit"]) {
    const rules = canonical.filter((r) => r.startsWith(`${tool}(`));
    const first = rules.findIndex((r) => r.startsWith(`${tool}(!`));
    assert.ok(first > 0);
    for (const r of rules.slice(first)) assert.match(r, new RegExp(`^${tool}\\(!\\.env\\*\\.\\w+\\)$`), r);
  }
});

test("canonical rules are bare gitignore patterns, so they match at any depth", () => {
  for (const rule of canonical) assert.doesNotMatch(rule, /^\w+\(!?(\.\/|\/|~)/, rule);
});

test("template runs nothing outside the sandbox by default", () => {
  assert.strictEqual(files.template.sandbox.enabled, true);
  assert.strictEqual(files.template.sandbox.excludedCommands, undefined);
});
