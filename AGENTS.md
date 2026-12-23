# CLAUDE.md

Project memory for Claude when working in this repository.

## How we work

- **Corrections become checks:** a mistake corrected twice becomes a lint,
  type or test whose error names the fix; delete the prose once it lands.
  `scripts/agent_ratchet.py` fails any new suppression or uncited TODO.
- Simplest correct fix at the root cause, not the smallest diff. Later agents
  copy band-aids.

## What this is

A Claude Code plugin that scaffolds Next.js + React + Supabase code, distributed via npm (`@gr8monk3ys/claude-code-plugin`) and the Claude Code plugin marketplace. Designed to compose with the [superpowers](https://github.com/obra/superpowers) plugin — superpowers handles process, this plugin handles stack-specific scaffolding.

<!-- AUTOGEN:counts -->
**17 commands** · **6 agents** · **25 skills** · **4 hooks** · **2 monitors**
<!-- /AUTOGEN:counts -->

## Code standards

- TypeScript strict mode, no `any`
- Zod for runtime validation at boundaries
- Error format: `{ data, success: true }` or `{ error, success: false }`
- Comments only for non-obvious WHY; no commented-out code

## Directory map

**Repo root is what ships to users; `.claude/` is how this repo itself runs.**

```
commands/<name>.md             # Slash commands — FLAT, never nested (see below)
agents/<name>.md               # Subagent personas — FLAT, never nested
skills/<bucket>/<name>/SKILL.md  # engineering|productivity ship; misc|in-progress|deprecated don't
hooks/                         # Lifecycle hooks (.js scripts + hooks.json)
.claude-plugin/plugin.json     # Generated — DO NOT hand-edit
.claude/monitors/              # Background watchers (monitors.json) — counted by sync
.claude/scripts/               # Repo-internal helpers (not shipped)
.claude/{settings.json,memory,profiles}  # This repo's own config
scripts/sync-manifest.js       # Regenerates plugin.json + AUTOGEN blocks
scripts/lib/manifest.js        # Pure helpers used by sync-manifest
tests/manifest-sync.test.js    # node:test unit tests for sync logic
tests/run-all.js               # Integration smoke tests
bin/cli.js                     # `lorenzo-claude` / `lcc` CLI installer
```

## How Claude Code finds these (learned the hard way)

Only **directory-path** entries in `plugin.json` are honoured. `skills` is
declared there as directory paths and works, because bucketed skills sit two
levels deep where convention cannot reach them.

`commands` and `agents` are **not declared at all** — declaring them as file
paths is silently ignored. They are auto-discovered from the repo root, and
that discovery **does not recurse**. A command in a subdirectory is counted by
the sync and listed in the README tables while being invisible to every
installed user. `tests/run-all.js` and CI both fail on a nested file; do not
"organise" these into folders.

## Skill buckets

`engineering/` and `productivity/` are the promoted buckets — exactly these ship in `plugin.json`, the README tables, and `lcc install` (enforced by `scanSkills` in `scripts/lib/manifest.js`, not by convention). `misc/` holds skills that overlap superpowers, kept unshipped on purpose. Promote by moving the folder and running `bun run sync`.

`ask-lorenzo` is the router. When you add, rename, remove, or change the behaviour of a user-reachable command or promoted skill, re-read its SKILL.md and update the map — a router that lies is worse than none.

Every promoted skill also has a docs page at `docs/<bucket>/<skill>.md`, written
for the human choosing whether to reach for it. Adding, renaming, or changing a
promoted skill means creating or re-syncing that page — see
[.agents/writing-docs.md](.agents/writing-docs.md). `bun run test` fails when pages
and promoted skills disagree.

## Workflow

- Edit commands/agents/skills as `.md` files; the manifest regenerates automatically (`bun run sync`).
- `bun run sync:check` is wired into pre-commit and CI — drift fails the build.
- See [ROADMAP.md](ROADMAP.md) for upcoming work.

## Agent skills

### Issue tracker

GitHub Issues on `gr8monk3ys/skills`, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical roles, label string equal to role name. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
