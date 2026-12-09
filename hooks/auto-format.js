#!/usr/bin/env node
/**
 * PostToolUse Hook: Auto-format files after edits
 * Runs prettier/eslint on modified files to maintain code style
 *
 * Usage: Configure in hooks.json under PostToolUse
 * Matcher: "Write|Edit"
 *
 * Cross-platform Node.js implementation
 */

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

// Error logging utility
function logError(context, err) {
  console.error(`[Hook Error] auto-format: ${context} - ${err.message}`);
}

// File extensions to format
const FORMAT_EXTENSIONS = {
  ".js": "javascript",
  ".jsx": "javascript",
  ".ts": "javascript",
  ".tsx": "javascript",
  ".mjs": "javascript",
  ".cjs": "javascript",
  ".json": "json",
  ".css": "css",
  ".scss": "css",
  ".less": "css",
  ".md": "markdown",
  ".mdx": "markdown",
  ".html": "html",
  ".htm": "html",
  ".yml": "yaml",
  ".yaml": "yaml",
};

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

// First installed formatter wins. Each runs as the project's own binary with the
// path as one argument: a file name must never reach a shell.
const FORMATTERS = [
  { bin: "prettier", args: ["--write"] },
  { bin: "biome", args: ["format", "--write"] },
  { bin: "eslint", args: ["--fix"], only: "javascript" },
];

function runFormatter(filePath, formatType) {
  for (const { bin, args, only } of FORMATTERS) {
    const local = path.join("node_modules", ".bin", bin);
    if ((only && only !== formatType) || !fs.existsSync(local)) continue;
    try {
      execFileSync(local, [...args, filePath], { stdio: "pipe" });
      console.error(`Formatted ${filePath} with ${bin}`);
      return true;
    } catch {
      // This formatter failed, try the next one
    }
  }
  return false;
}

// Main execution
async function main() {
  const input = await readStdin();
  const filePath = input.tool_input?.file_path || "";

  if (!filePath || !fs.existsSync(filePath)) {
    process.exit(0);
  }

  // Get file extension
  const ext = path.extname(filePath).toLowerCase();
  const formatType = FORMAT_EXTENSIONS[ext];

  if (!formatType) {
    // Unknown extension, skip formatting
    process.exit(0);
  }

  // Run formatter
  runFormatter(filePath, formatType);

  process.exit(0);
}

main();
