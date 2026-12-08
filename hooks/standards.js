#!/usr/bin/env node
/**
 * Working standards: a short reminder added to every session's context.
 * Event: SessionStart. Skip for one session with CLAUDE_SKIP_STANDARDS=1.
 *
 * The rules themselves live in orchestrator's CODING_STANDARDS.md; this only
 * makes sure every session in every repo that loads the plugin knows them.
 */

const STANDARDS = `Working standards for this session:
1. Plan first: for anything bigger than a quick fix, write a one-page plan before code (skill plan-first), get it reviewed, then build from it.
2. Prove it: failing test first, ./scripts/verify green, see the change run (a screenshot for UI), a parity check for any rewrite, then read the result as an editor, before saying done (skill prove-it). Set up what is missing yourself; stop only for a credential, API key or device.
3. Agent work is measured: every PR you open carries an Evidence section, and reverts and follow-up fixes count against it.
4. Finish before starting: new features go to the flagship repos listed in orchestrator docs/flagships.md; elsewhere fix and finish unless the user asks for more.`;

function output() {
  if (process.env.CLAUDE_SKIP_STANDARDS === "1") return null;
  return { hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: STANDARDS } };
}

if (require.main === module) {
  process.stdin.resume();
  process.stdin.on("data", () => {});
  process.stdin.on("end", () => {
    const out = output();
    if (out) process.stdout.write(JSON.stringify(out));
    process.exit(0);
  });
}

module.exports = { output, STANDARDS };
