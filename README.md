# Lorenzo's Claude Code Plugin

[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-18%2B-green.svg)](https://nodejs.org)

**Stack-focused Claude Code plugin for Next.js + React + Supabase.**

Slash commands that scaffold Next.js, React, and Supabase code, skills that hold that code to one set of conventions, and a routing hook that picks the skill from your prompt. Composes with [superpowers](https://github.com/obra/superpowers): that plugin owns the process, this one owns the stack.

<!-- AUTOGEN:counts -->
**17 commands** · **6 agents** · **25 skills** · **16 hooks** · **2 monitors**
<!-- /AUTOGEN:counts -->

---

## Install

> **Pick one.** Installing by more than one route leaves you with every skill twice.

<details>
<summary><strong>Claude Code plugin</strong> — the fastest way in</summary>

From inside a session:

```text
/plugin marketplace add gr8monk3ys/skills
/plugin install lorenzos-claude-code
```

The two names differ on purpose. `gr8monk3ys/skills` is the repository; `lorenzos-claude-code` is the plugin that lives inside it. Neither is a typo for the other, and neither works in the other's place.

Installing this way subscribes you to the marketplace rather than copying files out of it, so later releases are an update away instead of a re-install.

Working from a local clone instead? The trailing `./` is load-bearing — a bare `.` is rejected:

```bash
claude plugin marketplace add ./
```

</details>

<details>
<summary><strong>Any agent, via the skills installer</strong></summary>

```bash
npx skills@latest add gr8monk3ys/skills
```

Two honest caveats. This is third-party tooling, and we have not run this route end to end against this repo — if it misbehaves, the bug is as likely to be ours as theirs, so please open an issue. And it copies skill files into your project as ordinary files you own and edit, which means you are forking rather than subscribing: later releases arrive only when you go and get them.

</details>

<details>
<summary><strong>npm</strong> — the <code>lcc</code> CLI</summary>

```bash
npm install -g github:gr8monk3ys/skills
lcc install
lcc doctor
```

`lcc install` copies the commands, agents, skills, and hooks into `~/.claude/`; `lcc doctor` checks that every piece landed.

Installing from GitHub rather than the registry is deliberate: `@gr8monk3ys/claude-code-plugin` is not published yet, so `npm install -g @gr8monk3ys/claude-code-plugin` returns a 404. The GitHub form installs the same package and the same `lcc` binary.

</details>

<details>
<summary><strong>Per repository</strong>, so every clone and cloud session loads it</summary>

The marketplace also lists five upstream plugins, each pinned to a commit: `mattpocock-skills` ([mattpocock/skills](https://github.com/mattpocock/skills)), `impeccable` ([pbakaus/impeccable](https://github.com/pbakaus/impeccable)), `ponytail` ([DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail)), `founder-skill` ([Jakeschincariol/founder-skill](https://github.com/Jakeschincariol/founder-skill)) and `i-have-adhd` ([ayghri/i-have-adhd](https://github.com/ayghri/i-have-adhd)). The last two are enabled at user scope (the cloud setup script and `claude-sync` in dotfiles), not per repository. To bump one, change its `sha` here; every repo picks it up on its next session.

In a repository's `.claude/settings.json`:

```json
{
  "extraKnownMarketplaces": {
    "lorenzos-claude-code": { "source": { "source": "github", "repo": "gr8monk3ys/skills" } }
  },
  "enabledPlugins": {
    "lorenzos-claude-code@lorenzos-claude-code": true,
    "mattpocock-skills@lorenzos-claude-code": true,
    "impeccable@lorenzos-claude-code": true,
    "ponytail@lorenzos-claude-code": true
  }
}
```

**Verify gate.** In any repo with a `scripts/verify`, the `verify-before-stop` hook runs it before a session can finish, if the session changed that repo. A failure sends the output back to Claude to fix; after three failed tries in one turn the session is halted with a `VERIFY FAILED` stop reason. `CLAUDE_SKIP_VERIFY=1` turns the gate off for one session.

`scripts/verify` is code, so the gate runs it only in trusted places: the project repo (where the session started, from `CLAUDE_PROJECT_DIR`; a later `cd` does not change it), git worktrees of that repo, and repos at or under a directory listed in `CLAUDE_VERIFY_TRUSTED_ROOTS` (absolute paths joined with `:`; `;` on Windows). A job runner that works in its own clone directory sets it to that directory, for example `CLAUDE_VERIFY_TRUSTED_ROOTS="$HOME/code/_work"`. A changed repo anywhere else is not run and is reported as `NOT VERIFIED`.

A caller can tell how a session ended from `<state dir>/<session_id>/failed.json`. The file exists exactly when the last stop was not a clean pass, and lists the repos whose verify failed (with the path of a log file) and the repos that changed but were not verified. The state dir is `CLAUDE_VERIFY_GATE_DIR` if set, otherwise `claude-verify-gate` under `$XDG_RUNTIME_DIR`, `$XDG_STATE_HOME` or `~/.local/state`. It has to be a real directory that you own with mode 0700; the gate refuses anything else. Set `CLAUDE_VERIFY_GATE_DIR` in a runner so the location does not depend on the login environment.

</details>

---

## Why these exist

Three failure modes worth naming, and what in here answers each.

### You know what to build, and hand-scaffolding it is the slow part

You have decided on the component, the route, the table policy. What stands between you and it is twenty minutes of boilerplate that comes out slightly different every time — a different error shape here, validation skipped there, and a codebase that reads like four people wrote it.

The `-new` commands take that pass off you: `/component-new`, `/hook-new` and `/page-new` for the React side, `/api-new`, `/action-new` and `/edge-function-new` for endpoints, `/rls-new` and `/types-gen` for Supabase, `/test-new` for the tests. Behind them sit three skills the agent reaches for on its own when your prompt or your file paths say it should — [api-development](docs/engineering/api-development.md), [frontend-development](docs/engineering/frontend-development.md), and [database-operations](docs/engineering/database-operations.md). The commands write the file; the skills are the conventions the file follows.

### The code works on your machine and nowhere else

The demo went fine. CI is red, and now you are reading a log to find out which of six things broke.

`/verify` runs the whole gauntlet in one go — build, types, lint, tests, security, and a read of your own diff — so the answer arrives before the push instead of after it. `/review` is the gate you run before calling something done. When CI does go red anyway, `/babysit` watches the PR and fixes failures as they land, `/fixissue` takes a GitHub issue from fetch to merged branch, and `/automerge` validates, merges, and cleans up behind itself. [background-automation](docs/engineering/background-automation.md) is the skill underneath that work — it is what the agent reaches for when something needs watching on a loop rather than doing once.

### A step needs a human, and explaining it again every time is the cost

Some steps an agent simply cannot take. Minting a key, clicking through a dashboard behind your login, flipping a switch only your account owns. The usual outcome is a numbered list pasted into the chat that you follow by hand, get four steps into, and lose to a scrolled-away terminal.

[wizard](docs/engineering/wizard.md) writes a bash script instead. It opens each URL in turn, says what to click, reads secrets with hidden entry, writes them into `.env` and your CI secrets, and tells you at the end what it could not do and you must finish yourself. Ctrl-C and re-run picks up where you left off. The procedure stops living in someone's head, and stops being re-explained.

---

## Pairs with superpowers

This plugin focuses on **stack-specific scaffolding**. Process discipline — brainstorming, writing plans, executing them, debugging, verifying — lives in [superpowers](https://github.com/obra/superpowers). The two compose:

- **superpowers** handles *how* to work.
- **lorenzos-claude-code** handles *what* to build: concrete Next.js, React, and Supabase scaffolds.
- The `skill-activator` hook (in this plugin) scores incoming prompts across keywords, patterns, file paths, directories, and intents, then routes to the right skill — whether that skill lives here or in superpowers.

Skills of ours that would have duplicated a superpowers one are deliberately kept unshipped, so routing never has two right answers.

---

## Commands

<!-- AUTOGEN:commands -->
| Name | Description |
| --- | --- |
| `/action-new` | Scaffold a Next.js 15 Server Action with Zod validation and typed results |
| `/api-new` | Create a new Next.js API route with validation, error handling, and TypeScript |
| `/api-test` | Test API endpoints with automated test generation |
| `/automerge` | PR automation - validate, merge, cleanup, and sync |
| `/babysit` | Watch a PR in a loop and auto-fix CI failures and review comments |
| `/component-new` | Create a new React component with TypeScript and modern best practices |
| `/deploy` | Generate deployment configurations and workflows |
| `/edge-function-new` | Create a new Supabase Edge Function with Deno |
| `/fixissue` | End-to-end issue resolution - fetch, branch, fix, test, commit, PR, close |
| `/hook-new` | Create custom React hooks with TypeScript and best practices |
| `/lint` | Run linting and fix code quality issues |
| `/page-new` | Create a new Next.js page with App Router best practices |
| `/review` | RIPER Review Phase - Quality gates before considering work complete |
| `/rls-new` | Scaffold Supabase Row Level Security policies from a description, with tests |
| `/test-new` | Generate test files for Jest, Vitest, or Playwright |
| `/types-gen` | Generate TypeScript types from Supabase database schema |
| `/verify` | Run comprehensive 6-phase verification loop (build, types, lint, tests, security, diff) |
<!-- /AUTOGEN:commands -->

## Agents

<!-- AUTOGEN:agents -->
| Name | Description |
| --- | --- |
| `backend-architect` | Design reliable backend systems with focus on data integrity, security, and fault tolerance |
| `build-error-resolver` | Use when fixing TypeScript errors, build failures, compilation issues, type mismatches, or "tsc --noEmit" errors. Activates on build failures, type errors, or compilation problems requiring quick minimal fixes. |
| `code-reviewer` | Use this agent when reviewing code for quality, performing PR reviews, or analyzing code for security vulnerabilities, performance issues, or style problems. Activates on code review requests or quality assessments. |
| `devops-engineer` | Design CI/CD pipelines, infrastructure as code, and deployment strategies for reliable software delivery |
| `frontend-architect` | Create accessible, performant user interfaces with focus on user experience and modern frameworks |
| `test-strategist` | Use this agent when planning test strategies, analyzing test coverage, or designing comprehensive testing approaches. Activates on test planning, coverage analysis, or when asking about what to test. |
<!-- /AUTOGEN:agents -->

## Skills

<!-- AUTOGEN:skills -->
| Name | Description |
| --- | --- |
| `api-development` | WHEN to auto-invoke: Creating API routes, building endpoints, adding route.ts files, implementing REST/GraphQL APIs, adding authentication to APIs, rate limiting, API validation with Zod, handling HTTP methods (GET/POST/PUT/DELETE). |
| `ask-lorenzo` | Ask which command or skill in this plugin fits your situation. A router over everything user-reachable — scaffolding, quality gates, delivery, and the ported workflow skills. |
| `background-automation` | WHEN to auto-invoke: Setting up recurring or self-paced tasks, watching CI or deploys, babysitting pull requests, configuring monitors, running long jobs in the background, scheduling check-ins, polling for a condition, or wiring Claude Code on the web/cloud sessions and PR activity subscriptions. |
| `brutal` | A brutally honest verdict on how finished and how good something is — percent done, what reads as slop or amateur, and what to fix first. |
| `codify` | Turn a correction into a deterministic check — lint rule, type constraint, test, dependency boundary, or CI validator — so the mistake cannot recur, instead of another line of prose in CLAUDE.md. Use when the user corrects how you did something in a way that could happen again ("don't use X here", "always go through Y", "we never do Z"), or asks to enforce, ban, or guard against a pattern. |
| `database-operations` | WHEN to auto-invoke: Database schema design, creating migrations, writing SQL queries, query optimization, Supabase operations, Prisma/Drizzle schema changes, PostgreSQL tasks, RLS policies, indexes. |
| `do-it-all` | Approve everything you just recommended and carry it all out — decide the open questions yourself, split independent pieces across agents, don't check back. |
| `domain-modeling` | Build and sharpen a project's domain model. Use when discussing codebase terminology, writing or editing a CONTEXT.md, or recording or editing an ADR. |
| `frontend-development` | WHEN to auto-invoke: Creating UI components, building React/Vue/Svelte components, Next.js pages, styling with Tailwind/CSS, state management setup, form handling, accessibility improvements, client-side interactivity. |
| `full-review` | The full quality pass — code review, security review and architecture review on the current repo, then fix everything they find and open a PR. |
| `handoff` | Compact the current conversation into a handoff document for another agent to pick up. |
| `lscat-style` | Make anything match lscaturchio.xyz — its field-notebook design system (warm paper, forest ink, Fraunces, mono wall labels) — on sites, docs, images, banners or app themes. |
| `my-steps` | Split what is left into what you can do now and what only I can do — do your part, and give me exact numbered steps with links and full commands for mine. |
| `pick-up` | Resume work from a paused or separate session — find it, check where it really stopped, and continue without re-asking what was already answered. |
| `plan-first` | Write a one-page plan before any code for work bigger than a quick fix, get an independent read of it, then build from the plan in a fresh context. Use when starting a feature, refactor, migration or anything that touches more than a few files or will take more than an hour. |
| `prototype` | Build a throwaway prototype to answer a design question. Use when the user wants to sanity-check whether a state model or logic feels right, or explore what a UI should look like. |
| `prove-it` | Check your own work before calling it done — a failing test first, the repo's verify command green, the change seen working in the real thing (a screenshot for any UI), a parity check for any rewrite, and an editor's read of the result, fixing until it all passes, with the evidence in the PR. Use for every behaviour change, bug fix and UI change, and before saying "done". |
| `research` | Investigate a question against high-trust primary sources and capture the findings as a Markdown file in the repo. Use when the user wants a topic researched, docs or API facts gathered, or reading legwork delegated to a background agent. |
| `resolving-merge-conflicts` | Use when you need to resolve an in-progress git merge/rebase conflict. |
| `to-questionnaire` | Turn a decision you can't fully answer into a questionnaire for someone else to fill in. |
| `until-done` | Keep working toward a goal in a self-paced loop until it clears a written finish line — polished, tested, not AI slop — and send builds as they become ready. |
| `wait-what` | Stop. That last message did not land — re-pitch it. |
| `what-else` | Find what is missing — benchmark the current project against the best of its kind and return a ranked list of next moves. |
| `wizard` | Generate an interactive bash wizard that walks a human through steps only they can perform. Use when provisioning infrastructure, setting up credentials or CI secrets, walking an unfamiliar third-party dashboard, or running a one-off migration or cutover. Don't invoke this for steps the agent can perform itself. |
| `writing-for-agents` | Writing documents for agents. Use when creating or editing skills, or modifying AGENTS.md or CLAUDE.md. |
<!-- /AUTOGEN:skills -->

Each skill has a page written for the human deciding whether to reach for it. They split on one axis: who can invoke them.

**User-invoked.** Nothing will surface these for you, so you type them.

- [ask-lorenzo](docs/engineering/ask-lorenzo.md) — names the one command or skill that fits what you're trying to do, and hands off.
- [handoff](docs/productivity/handoff.md) — compacts a session into a document the next agent can start from.
- [to-questionnaire](docs/productivity/to-questionnaire.md) — turns a decision you can't make alone into a document for the person who can.
- [wait-what](docs/productivity/wait-what.md) — for the moment a message doesn't land: it gets re-pitched with the context you were missing.

**Model-invoked.** You can type these too, but the agent reaches for them on its own when the task fits.

- Four cover the stack code itself: [api-development](docs/engineering/api-development.md), [frontend-development](docs/engineering/frontend-development.md), [database-operations](docs/engineering/database-operations.md), and [background-automation](docs/engineering/background-automation.md).
- Seven cover the work around the code: [wizard](docs/engineering/wizard.md) for steps only a human can take, [codify](docs/engineering/codify.md) to turn a correction into a check that fails the build, [resolving-merge-conflicts](docs/engineering/resolving-merge-conflicts.md) mid-merge, [prototype](docs/engineering/prototype.md) to answer a design question with throwaway code, [research](docs/engineering/research.md) to investigate against primary sources, [domain-modeling](docs/engineering/domain-modeling.md) to sharpen the project's vocabulary, and [writing-for-agents](docs/productivity/writing-for-agents.md) for when the thing you're writing is itself read by an agent.

## Hooks

<!-- AUTOGEN:hooks -->
| Name | Description |
| --- | --- |
| `auto-format` |  |
| `block-sensitive-files` |  |
| `notify-completion` |  |
| `permission-request` |  |
| `post-tool-failure` |  |
| `pre-compact` |  |
| `session-end` |  |
| `session-start` |  |
| `setup` |  |
| `skill-activator` |  |
| `standards` |  |
| `status-line` |  |
| `subagent-start` |  |
| `subagent-stop` |  |
| `validate-json` |  |
| `verify-before-stop` |  |
<!-- /AUTOGEN:hooks -->

## Monitors

Background watchers (`.claude/monitors/monitors.json`) stream long-running command output into the session as notifications — surfacing type and runtime errors before they reach CI. They are example defaults; adjust the commands and log paths to match your project.

<!-- AUTOGEN:monitors -->
| Name | Description |
| --- | --- |
| `next-dev` | Surfaces Next.js dev-server runtime errors and failed compilations |
| `typecheck-watch` | Streams TypeScript type errors as you edit, before they reach CI |
<!-- /AUTOGEN:monitors -->

## MCP Servers

| Server | Purpose |
| --- | --- |
| `context7` | Library documentation lookup |
| `memory` | Cross-session memory |
| `playwright` | Browser automation |
| `github` | PRs, issues, repository operations |

---

## Skill auto-routing

The `skill-activator` hook scores prompts across five dimensions with weighted confidence:

| Dimension | Weight |
| --- | --- |
| Keywords | 2 |
| Patterns | 3 |
| File paths | 4 |
| Directories | 5 |
| Intents | 4 |
| laya pick (optional) | 4 |

At ≥8 points the matching skill is auto-activated; at ≥5 points it is suggested. Rules live in `hooks/skill-rules.json`. The activator surfaces both this plugin's stack skills and any superpowers skills that match — one routing layer for the whole toolkit.

The laya row is off by default. Set `SKILL_ACTIVATOR_LAYA_URL` to a [laya-serve](https://github.com/NandhaKishorM/laya) endpoint and the activator asks it, in one forward pass, which skill the prompt is about. That catches prompts that mean a skill without using its keywords. A pick at or above `SKILL_ACTIVATOR_LAYA_MIN_CONFIDENCE` (default 0.5) adds one intent-sized vote. That can tip a borderline skill over a threshold but can never activate one alone. Optional: `SKILL_ACTIVATOR_LAYA_API_KEY` and `SKILL_ACTIVATOR_LAYA_TIMEOUT_MS` (default 800). Timeouts and errors are ignored.

---

## Requirements

- Claude Code 2.0.13+
- Node.js 18+

## License

GPL-3.0 — see [LICENSE](LICENSE).

## Contributing

See [ROADMAP.md](ROADMAP.md) for upcoming work.
