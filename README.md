# Lorenzo's Claude Code Plugin

A Claude Code plugin for Next.js, React and Supabase: commands that write the file, skills that keep every file to the same conventions, and a hook that will not let a session call itself done while the tests fail.

<!-- AUTOGEN:counts -->
**17 commands** · **6 agents** · **25 skills** · **4 hooks** · **2 monitors**
<!-- /AUTOGEN:counts -->

![Terminal: the Stop hook answers "scripts/verify failed in /tmp/shop, try 1 of 3. Fix the cause, don't skip or weaken checks, then finish", followed by the failing test's own output](docs/assets/verify-gate.png)

That is the verify gate. Put an executable `scripts/verify` in your repo. If a session changed the repo, the script runs when Claude tries to finish, and a failure goes back to Claude with its output. After three failed tries in one turn the session is halted with `VERIFY FAILED`.

## Install

Inside a Claude Code session:

```text
/plugin marketplace add gr8monk3ys/skills
/plugin install lorenzos-claude-code
```

`gr8monk3ys/skills` is the repository. `lorenzos-claude-code` is the plugin inside it. Needs Claude Code 2.0.13 or newer and Node.js 18 or newer. `claude plugin details` puts its standing cost at about 2,100 tokens a session.

Pick one route. Installing by two gives you every skill twice.

<details>
<summary>Per repository, so every clone and cloud session loads it</summary>

In the repository's `.claude/settings.json`:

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

The same marketplace lists five upstream plugins, each pinned to a commit: [mattpocock-skills](https://github.com/mattpocock/skills), [impeccable](https://github.com/pbakaus/impeccable), [ponytail](https://github.com/DietrichGebert/ponytail), [founder-skill](https://github.com/Jakeschincariol/founder-skill) and [i-have-adhd](https://github.com/ayghri/i-have-adhd). I enable the last two for my user, not per repository. To bump one, change its `sha` in `.claude-plugin/marketplace.json`; every repo picks it up on its next session.

</details>

<details>
<summary>From a local clone</summary>

```bash
claude plugin marketplace add ./
claude plugin install lorenzos-claude-code@lorenzos-claude-code
```

The trailing `./` matters. A bare `.` is rejected.

</details>

<details>
<summary>With the <code>lcc</code> CLI</summary>

```bash
npm install -g github:gr8monk3ys/skills
lcc install
lcc doctor
```

The package is not on the npm registry, so install it from GitHub. `lcc install` copies the commands, agents, skills and hook files into `~/.claude/`, after backing up any that are there.

Two limits. It copies the hook scripts but does not register them in your settings, so the verify gate runs only when you install as a plugin. And `lcc uninstall` removes the whole `commands`, `agents`, `skills` and `hooks` folders from `~/.claude/`, your own files in them included.

</details>

<details>
<summary>Any agent, with the skills installer</summary>

```bash
npx skills@latest add gr8monk3ys/skills
```

This is third-party tooling and I have not run it end to end against this repo. It copies skill files into your project, so you own and edit them, and later releases arrive only when you fetch them.

</details>

## What you type

| When | Type |
| --- | --- |
| A new React piece | `/component-new` `/hook-new` `/page-new` |
| A new endpoint | `/api-new` `/action-new` `/edge-function-new` |
| Supabase | `/rls-new` `/types-gen` |
| Before you push | `/verify` `/review` `/test-new` |
| A red pull request | `/babysit` |
| An issue, start to finish | `/fixissue` |
| You cannot remember which | `/ask-lorenzo` |

The skills behind them load on their own when the task fits. Three worth knowing by name:

- [codify](docs/engineering/codify.md) turns a correction into a lint rule, a type or a test, so you make it once.
- [prove-it](docs/engineering/prove-it.md) asks for a failing test first and a look at the running change, with screenshots for anything on screen.
- [wizard](docs/engineering/wizard.md) writes a bash script for the steps only a human can do. It opens each page, says what to click, reads secrets with hidden entry, and picks up where you left off.

## Everything in it

<details>
<summary>Commands</summary>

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

</details>

<details>
<summary>Skills</summary>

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

Every skill has a page written for the person deciding whether to use it, in [docs/engineering](docs/engineering) and [docs/productivity](docs/productivity). Twelve run only when you type them: `ask-lorenzo`, `brutal`, `do-it-all`, `full-review`, `handoff`, `lscat-style`, `my-steps`, `pick-up`, `to-questionnaire`, `until-done`, `wait-what` and `what-else`. Claude reaches for the other thirteen itself.

</details>

<details>
<summary>Agents</summary>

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

</details>

<details>
<summary>Hooks</summary>

<!-- AUTOGEN:hooks -->
| Name | Description |
| --- | --- |
| `auto-format` |  |
| `block-sensitive-files` |  |
| `standards` |  |
| `verify-before-stop` |  |
<!-- /AUTOGEN:hooks -->

- `auto-format` runs prettier or eslint on the files Claude edits.
- `block-sensitive-files` refuses to read, search or edit `.env` files, keys and credentials. Examples and templates stay open. It does not cover shell commands such as `cat .env`.
- `standards` adds four short working rules to the start of every session. `CLAUDE_SKIP_STANDARDS=1` turns it off. They are my rules and name my own repos.
- `verify-before-stop` is the gate above. `CLAUDE_SKIP_VERIFY=1` turns it off for one session.

</details>

<details>
<summary>Verify gate: what it runs, and where it records a failure</summary>

`scripts/verify` is code, so the gate runs it only in trusted places: the project repo (where the session started, from `CLAUDE_PROJECT_DIR`; a later `cd` does not change it), git worktrees of that repo, and repos at or under a directory listed in `CLAUDE_VERIFY_TRUSTED_ROOTS` (absolute paths joined with `:`; `;` on Windows). A job runner that works in its own clone directory sets it to that directory, for example `CLAUDE_VERIFY_TRUSTED_ROOTS="$HOME/code/_work"`. A changed repo anywhere else is not run and is reported as `NOT VERIFIED`.

A caller can tell how a session ended from `<state dir>/<session_id>/failed.json`. The file exists exactly when the last stop was not a clean pass, and lists the repos whose verify failed (with the path of a log file) and the repos that changed but were not verified. The state dir is `CLAUDE_VERIFY_GATE_DIR` if set, otherwise `claude-verify-gate` under `$XDG_RUNTIME_DIR`, `$XDG_STATE_HOME` or `~/.local/state`. It has to be a real directory that you own with mode 0700; the gate refuses anything else. Set `CLAUDE_VERIFY_GATE_DIR` in a runner so the location does not depend on the login environment.

</details>

<details>
<summary>MCP servers and monitors</summary>

The plugin starts four MCP servers:

| Server | Purpose |
| --- | --- |
| `context7` | Library documentation lookup |
| `memory` | Cross-session memory |
| `playwright` | Browser automation |
| `github` | PRs, issues, repository operations |

The monitors are examples in `.claude/monitors/monitors.json`. Installing the plugin does not start them; copy one and adjust its command and log path.

<!-- AUTOGEN:monitors -->
| Name | Description |
| --- | --- |
| `next-dev` | Surfaces Next.js dev-server runtime errors and failed compilations |
| `typecheck-watch` | Streams TypeScript type errors as you edit, before they reach CI |
<!-- /AUTOGEN:monitors -->

</details>

## Works with superpowers

[superpowers](https://github.com/obra/superpowers) decides how to work: brainstorming, plans, debugging. This plugin decides what a Next.js route or a Supabase policy looks like. Skills here that repeated one of theirs are kept in [skills/misc](skills/misc) and not shipped, so there is one answer to reach for.

## Development

Commands, agents and skills are plain Markdown files. The tables above, the counts and `plugin.json` are generated from them.

```bash
bun install
bun run sync     # regenerate plugin.json and the tables
bun run check    # suppression ratchet, eslint, drift check, tests
```

[AGENTS.md](AGENTS.md) has the layout, [ROADMAP.md](ROADMAP.md) what is next.

## License

GPL-3.0, see [LICENSE](LICENSE). Skills adapted from [mattpocock/skills](https://github.com/mattpocock/skills) are [MIT](LICENSES/mattpocock-skills-MIT.txt).
