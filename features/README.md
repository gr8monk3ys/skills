# Top features

What someone installing this plugin must be able to do, each with an offline check. `HOME` points at a throwaway
directory (`h=$(mktemp -d)`) so nothing touches the real `~/.claude`. Rerun these after changing the CLI, a command,
an agent, a skill or a hook, and fix this file when one drifts.

| Feature | Check | Expect |
|---|---|---|
| Install the plugin | `HOME=$h node bin/cli.js install` | a `Next steps:` list, no error |
| Check an install | `HOME=$h node bin/cli.js doctor` | `All checks passed! Plugin is healthy.` |
| Load every command, agent and skill | `node scripts/validate-plugin.js` | `All validations passed!`, with the totals on the counts line of `AGENTS.md` |
| See the CLI's commands | `node bin/cli.js help` | `Usage: lorenzo-claude <command>` |
