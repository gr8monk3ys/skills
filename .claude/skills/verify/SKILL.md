---
name: verify
description: Installs this plugin into a throwaway HOME with its own CLI and runs the CLI's doctor against it, then validates the plugin manifest, so a change to commands, agents, skills or hooks is checked as a user would get it.
---

# Verify the plugin

Never run `node bin/cli.js install` against the real home directory to check a
change: it writes to `~/.claude`. Point `HOME` at a temp directory instead.

Install dev dependencies (there is no lockfile; CI does the same): `npm install`

```sh
h=$(mktemp -d)
HOME=$h node bin/cli.js install | tail -8
HOME=$h node bin/cli.js doctor
rm -rf "$h"
node scripts/validate-plugin.js | tail -4
node bin/cli.js version
```

Expected:

- `install` ends with `Installation Complete!`.
- `doctor` lists `commands`, `agents`, `skills` and `hooks` with file counts and
  ends with `All checks passed! Plugin is healthy.` The counts must match the
  AUTOGEN line at the top of `AGENTS.md` (hooks shows one more: `hooks.json`
  sits beside the scripts).
- `validate-plugin.js` ends with `All validations passed!` and the same totals.
- `version` prints the version in `package.json`.

If a count is off after adding or moving a file, run `npm run sync` and check
the file is not nested (commands and agents must be flat, see `AGENTS.md`).

Nothing stays running, so there is nothing to stop.

The top features, each with its check, are in `features/README.md`.
