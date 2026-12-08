#!/usr/bin/env node
/**
 * PreToolUse Hook: keep Claude out of secret files.
 * Edit/Write: blocks every pattern in SENSITIVE_PATTERNS.
 * Read and Grep: block only files that hold secret values (READ_PATTERNS), so
 * source such as secrets.sh or credentials.ts stays readable. A Grep is judged
 * by its `path` and its `glob`: searching a source tree is allowed, but a path
 * or glob that reaches .env, keys or the .ssh or .aws directory is not. Each glob
 * part (split on commas and spaces, braces expanded) becomes a matcher tried
 * against SECRET_FILES; broad globs (every file, every .json or .yaml) stay allowed.
 * Windows paths are matched with their backslashes turned into slashes.
 * Bash is not covered here: `cat .env` is left to permissions.deny and review.
 * Examples and templates (.env.example, .env.template, .env.sample) are always allowed.
 *
 * Usage: Configure in hooks.json under PreToolUse
 * Matcher: "Read|Grep|Edit|Write"
 *
 * Cross-platform Node.js implementation
 */

// Error logging utility
function logError(context, err) {
  console.error(`[Hook Error] block-sensitive-files: ${context} - ${err.message}`);
}

// Sensitive file patterns to block
const SENSITIVE_PATTERNS = [
  /\.env$/i,
  /\.env\..*/i,
  /secrets?\./i,
  /credentials?\./i,
  /\.pem$/i,
  /\.key$/i,
  /\.p12$/i,
  /\.pfx$/i,
  /id_rsa/i,
  /id_ed25519/i,
  /\.aws\/credentials/i,
  /\.ssh\//i,
  /firebase.*\.json$/i,
  /serviceAccount.*\.json$/i,
  /google-credentials\.json$/i,
  /client_secret[^/]*\.json$/i,
  /\.npmrc$/i,
  /\.pypirc$/i,
  /token\.json$/i,
];

// Read stdin
async function readStdin() {
  return new Promise((resolve) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("readable", () => {
      let chunk;
      while ((chunk = process.stdin.read())) {
        data += chunk;
      }
    });
    process.stdin.on("end", () => {
      try {
        resolve(JSON.parse(data));
      } catch (err) {
        logError("stdin parse", err);
        resolve({});
      }
    });
    process.stdin.on("error", (err) => {
      logError("stdin read", err);
      resolve({});
    });
    setTimeout(() => resolve({}), 500);
  });
}

// Files whose contents are secret values, blocked even for reading
const READ_PATTERNS = [
  /(^|\/)\.env(\.[^/]*)?$/i,
  /\.env$/i,
  /\.(pem|key|p12|pfx)$/i,
  /(^|\/)id_(rsa|ed25519|ecdsa)$/i,
  // Anything under .ssh/, at any depth, but the files that hold no private key
  /(^|\/)\.ssh\/(?:[^/]+\/)*(?![^/]*\.pub$|known_hosts(\.old)?$|config$|authorized_keys2?$)[^/]+$/i,
  // The .ssh and .aws directories themselves, as a Grep path
  /(^|\/)\.(ssh|aws)\/?$/i,
  /\.aws\/credentials$/i,
  // Data files named for secrets (secrets.sh or credentials.ts stay readable)
  /(^|\/)(secrets?|credentials?)(\.[^/]*)?\.(json|ya?ml|toml|ini)$/i,
  /(^|\/)\.(envrc|netrc|git-credentials)$/i,
  /service[-_]?account[^/]*\.json$/i,
  /client_secret[^/]*\.json$/i,
  /firebase-adminsdk[^/]*\.json$/i,
  /serviceAccount[^/]*\.json$/i,
  /google-credentials\.json$/i,
  /(^|\/)token\.json$/i,
];

// Committed stand-ins that hold no values
const EXAMPLE = /\.(example|template|sample)$/i;

// Secret files a Grep glob must not reach. A glob is turned into a matcher
// and tried against these, so "*env*", ".e*" or "**/.ssh/*" are caught.
const SECRET_FILES = [
  ".env", "prod.env", ".env.local", ".env.development", ".env.staging", ".envrc", ".netrc", ".git-credentials",
  "id_rsa", "id_ed25519", "id_ecdsa", "server.pem", "server.key", "cert.p12", "cert.pfx",
  ".env.production", ".env.development.local", "production.env", "my-prod.pem",
  "secrets.json", "secrets.yaml", "secrets.prod.yaml", "credentials.json", "token.json",
  "serviceAccountProd.json",
  "serviceAccountX.json", "service-account.json", "client_secret_x.json",
  "firebase-adminsdk-x.json", "google-credentials.json",
  "home/.aws/credentials", "home/.ssh/id_rsa", "home/.ssh/deploy", "home/.ssh/keys/deploy",
];
// "*.<ext>" globs allowed although a secret data file has the extension: every
// .json or .yaml file is a broad search, not one aimed at secrets.json. Every
// other "*.<ext>" is tried against SECRET_FILES, so "*.local" or "*.netrc" is caught.
const BROAD_EXTS = new Set(["json", "yml", "yaml"]);

// Split on whitespace, and on commas outside braces: ".env,*.ts" is two globs.
function splitGlobs(glob) {
  const parts = [];
  let depth = 0, cur = "";
  for (const ch of glob) {
    if (ch === "{") depth++;
    if (ch === "}") depth = Math.max(0, depth - 1);
    if ((ch === "," && depth === 0) || /\s/.test(ch)) {
      if (cur) parts.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur) parts.push(cur);
  return parts;
}

// "*.{ts,env}" -> ["*.ts", "*.env"], nested braces included.
function expandBraces(glob) {
  const m = glob.match(/^(.*?)\{([^{}]*)\}(.*)$/);
  if (!m) return [glob];
  return m[2].split(",").flatMap((alt) => expandBraces(m[1] + alt + m[3]));
}

function globToRegex(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") {
      const slash = glob[i + 2] === "/";
      re += slash ? "(?:.*/)?" : ".*";
      i += slash ? 2 : 1;
    } else if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else if (c === "[") {
      const close = glob.indexOf("]", i + 1);
      if (close < 0) { re += "\\["; continue; }
      re += "[" + glob.slice(i + 1, close).replace(/^!/, "^") + "]";
      i = close;
    } else re += c.replace(/[.+^${}()|\\]/g, "\\$&");
  }
  return re;
}

// "*", "**/*", "*.json", "config/**": too broad to be aimed at a secret, unless
// the directory part names .ssh or .aws.
function isBroad(glob) {
  const segs = glob.split("/");
  const base = segs.pop();
  if (segs.some((d) => /^\.(ssh|aws)$/i.test(d))) return false;
  if (base === "*" || base === "**") return true;
  const m = base.match(/^\*\.([A-Za-z0-9]+)$/);
  return Boolean(m) && BROAD_EXTS.has(m[1].toLowerCase());
}

function globReachesSecret(glob) {
  const g = glob.replace(/^\.\//, "");
  if (EXAMPLE.test(g) || isBroad(g)) return null;
  const re = new RegExp(g.includes("/") ? "^(?:.*/)?" + globToRegex(g) + "$" : "^" + globToRegex(g) + "$", "i");
  return SECRET_FILES.find((f) => re.test(g.includes("/") ? f : f.split("/").pop())) || null;
}

// A glob is judged three ways, on itself and on its last segment alone, so a
// directory prefix such as "config/" or "certs/" cannot hide a secret name:
// its text against READ_PATTERNS (".env.prod*", "my-prod.pem"), and its matcher
// against SECRET_FILES ("*env*", ".e*"). Broad globs (every file, every .json,
// "config/**") stay allowed on purpose; permissions.deny is the other layer.
function globVerdict(g) {
  const segs = g.split("/");
  const candidates = segs.length > 1 ? [g, segs[segs.length - 1]] : [g];
  for (const c of candidates) {
    const text = c.replace(/\\(.)/g, "$1");
    if (EXAMPLE.test(text)) continue;
    if (!isBroad(text)) {
      const byText = READ_PATTERNS.find((p) => p.test(text));
      if (byText) return text;
    }
    const hit = globReachesSecret(text);
    if (hit) return hit;
  }
  return null;
}

function decideGrep(input) {
  const globs = input.glob ? splitGlobs(input.glob).flatMap(expandBraces) : [];
  for (const g of globs) {
    let hit;
    try {
      hit = globVerdict(g);
    } catch {
      return deny(`Searching with the glob '${g}' is blocked: the hook cannot parse it, so it cannot tell whether it reaches secrets.`);
    }
    if (hit) return deny(`Searching with the glob '${g}' is blocked: it reaches '${hit}', which may hold secrets.`);
  }
  return decide("Grep", input.path || "");
}

function deny(reason) {
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: `${reason} Ask the user for the value you need, or edit the matching .example file.`,
    },
  };
}

function decide(toolName, filePath) {
  // Windows paths ("C:\\repo\\.env") are matched like POSIX ones.
  const p = filePath.replace(/\\/g, "/");
  if (!p || EXAMPLE.test(p)) return null;
  const reading = toolName === "Read" || toolName === "Grep";
  const patterns = reading ? READ_PATTERNS : SENSITIVE_PATTERNS;
  const hit = patterns.find((re) => re.test(p));
  if (!hit) return null;
  const verb = reading ? "Reading" : "Changing";
  return deny(`${verb} '${filePath}' is blocked: it matches the sensitive file pattern ${hit} and may hold secrets.`);
}

async function main() {
  const input = await readStdin();
  const ti = input.tool_input || {};
  const out = input.tool_name === "Grep" ? decideGrep(ti) : decide(input.tool_name, ti.file_path || "");
  if (out) process.stdout.write(JSON.stringify(out));
  process.exit(0);
}

if (require.main === module) main();

module.exports = { decide, decideGrep };
