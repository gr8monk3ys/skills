const { test } = require("node:test");
const assert = require("node:assert");
const path = require("path");
const { spawnSync } = require("child_process");

const HOOK = path.join(__dirname, "..", "hooks", "block-sensitive-files.js");
const run = (tool_name, file_path, extra = {}) => {
  const tool_input =
    tool_name === "Grep" ? { pattern: "KEY", path: file_path, ...extra } : { file_path };
  const r = spawnSync("node", [HOOK], {
    input: JSON.stringify({ tool_name, tool_input }),
    encoding: "utf8",
  });
  assert.strictEqual(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.permissionDecision : "allow";
};

test("blocks reading env files and keys", () => {
  for (const f of ["/repo/.env", "/repo/apps/web/.env.local", "/repo/certs/server.pem", "/home/u/.ssh/id_ed25519"]) {
    assert.strictEqual(run("Read", f), "deny", f);
  }
});

test("examples and templates stay readable and editable", () => {
  for (const f of ["/repo/.env.example", "/repo/.env.local.example", "/repo/.env.template", "/repo/.env.sample"]) {
    assert.strictEqual(run("Read", f), "allow", f);
    assert.strictEqual(run("Edit", f), "allow", f);
  }
});

test("source files named after secrets stay readable", () => {
  for (const f of ["/repo/scripts/lib/secrets.sh", "/repo/src/credentials.ts", "/repo/.npmrc"]) {
    assert.strictEqual(run("Read", f), "allow", f);
  }
});

test("still blocks editing env files", () => {
  assert.strictEqual(run("Edit", "/repo/.env"), "deny");
  assert.strictEqual(run("Write", "/repo/.env.production"), "deny");
});

test("deny carries a reason and the event name", () => {
  const r = spawnSync("node", [HOOK], {
    input: JSON.stringify({ tool_name: "Read", tool_input: { file_path: "/repo/.env" } }),
    encoding: "utf8",
  });
  const out = JSON.parse(r.stdout).hookSpecificOutput;
  assert.strictEqual(out.hookEventName, "PreToolUse");
  assert.match(out.permissionDecisionReason, /\.env/);
});

test("reading is blocked for the same secret files that editing is", () => {
  const cases = [
    "/r/prod.env",
    "/r/config/staging.env",
    "/home/u/.ssh/deploy_key",
    "/home/u/.ssh/github",
    "/r/client_secret.json",
    "/r/client_secret_1234.apps.googleusercontent.com.json",
  ];
  for (const f of cases) {
    assert.strictEqual(run("Read", f), "deny", `Read ${f}`);
    assert.strictEqual(run("Edit", f), "deny", `Edit ${f}`);
  }
});

test("public SSH files and lookalike source stay readable", () => {
  const cases = [
    "/home/u/.ssh/deploy_key.pub",
    "/home/u/.ssh/known_hosts",
    "/home/u/.ssh/config",
    "/home/u/.ssh/authorized_keys",
    "/r/src/env.ts",
    "/r/src/environment.py",
    "/r/prod.env.example",
  ];
  for (const f of cases) assert.strictEqual(run("Read", f), "allow", f);
});

test("a content grep of a secret file is blocked like a read", () => {
  assert.strictEqual(run("Grep", "/r/.env"), "deny");
  assert.strictEqual(run("Grep", "/r/prod.env"), "deny");
  assert.strictEqual(run("Grep", "/r/src"), "allow");
});

test("nested SSH keys and credential data files are blocked for reading", () => {
  const cases = [
    "/home/u/.ssh/old/id_work",
    "/home/u/.ssh/sub/key",
    "/r/app-firebase-adminsdk-x1.json",
    "/r/config/secrets.json",
    "/r/secrets.yaml",
    "/r/config/credentials.yml",
  ];
  for (const f of cases) {
    assert.strictEqual(run("Read", f), "deny", `Read ${f}`);
    assert.strictEqual(run("Edit", f), "deny", `Edit ${f}`);
  }
});

test("public keys and non-secret config stay readable", () => {
  const cases = [
    "/home/u/.ssh/id_rsa.pub",
    "/home/u/.ssh/id_ed25519.pub",
    "/home/u/.ssh/old/known_hosts",
    "/r/firebase.json",
    "/r/scripts/lib/secrets.sh",
  ];
  for (const f of cases) assert.strictEqual(run("Read", f), "allow", f);
});

test("a grep whose glob or path reaches secrets is blocked", () => {
  assert.strictEqual(run("Grep", "/r", { glob: ".env" }), "deny");
  assert.strictEqual(run("Grep", "/r", { glob: "*.pem" }), "deny");
  assert.strictEqual(run("Grep", "/r", { glob: "**/.env*" }), "deny");
  assert.strictEqual(run("Grep", "/r", { glob: "*.{ts,env}" }), "deny");
  assert.strictEqual(run("Grep", "/home/u/.ssh"), "deny");
  assert.strictEqual(run("Grep", "/home/u/.ssh/"), "deny");
  assert.strictEqual(run("Grep", "/r", { glob: "secrets.*" }), "deny");
  assert.strictEqual(run("Grep", "/r", { glob: "*.ts" }), "allow");
  assert.strictEqual(run("Grep", "/r", { glob: "*.json" }), "allow");
  assert.strictEqual(run("Grep", "/r", { glob: "*" }), "allow");
  assert.strictEqual(run("Grep", "/r", { glob: "*.env.example" }), "allow");
});

test("grep globs are judged as matchers, part by part", () => {
  const deny = [
    ".env,*.ts", "*.ts,.env", ".env *.ts", "*.ts .env",
    "*env*", "serviceAccount*", "client_secret*", ".e*", ".en?", ".[e]nv",
    "**/.ssh/*", ".ssh/**", "**/.ssh/**", "**/id_*",
  ];
  for (const glob of deny) assert.strictEqual(run("Grep", "/r", { glob }), "deny", glob);
  const allow = [
    "*", "**", "**/*", "*.ts", "*.json", "*.{ts,tsx}", "*.ts,*.tsx", "src/**/*.ts",
    "**/.ssh/*.pub", "**/.ssh/known_hosts", "*.env.example", "environment.ts",
  ];
  for (const glob of allow) assert.strictEqual(run("Grep", "/r", { glob }), "allow", glob);
});

test("other credential files are not readable", () => {
  for (const f of ["/r/.envrc", "/home/u/.netrc", "/home/u/.git-credentials", "/r/secrets.prod.yaml", "/r/service-account.json"]) {
    assert.strictEqual(run("Read", f), "deny", f);
  }
});
