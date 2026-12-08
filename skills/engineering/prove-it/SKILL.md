---
name: prove-it
description: Check your own work before calling it done — a failing test first, the repo's verify command green, the change seen working in the real thing (a screenshot for any UI), a parity check for any rewrite, and an editor's read of the result, fixing until it all passes, with the evidence in the PR. Use for every behaviour change, bug fix and UI change, and before saying "done".
argument-hint: "The change to prove, e.g. 'the signup form rejects duplicate emails'"
---

# prove-it

"Tests pass" is a claim. A failing test turned green, a verify run and a screenshot are proof. Do the checking yourself; the user should never be the first person to run your change.

## 1. Red first

Turn each acceptance check (from the plan, or from the request) into a test, run it and watch it fail for the right reason. For a bug, reproduce it first. Then write the code. Use the `tdd` skill for the loop.

## 2. Green on the repo's one gate

Run `./scripts/verify`, or the gate the repo's `CLAUDE.md` names. The plugin's Stop hook runs it anyway and will not let the session end while it fails. Never skip, weaken or delete a test or check to get green.

## 3. See it working

Run the real thing on real input:

- **API or server:** start it and call the endpoint.
- **CLI or script:** run it on a real file.
- **UI:** start the app, open the page and take a screenshot at desktop and phone width, then look at it:

  ```bash
  npx playwright install chromium   # the repo's own Playwright; npx -y playwright@1 if it has none
  npx playwright screenshot --viewport-size=1280,800 http://localhost:3000/path shot-desktop.png
  npx playwright screenshot --viewport-size=390,844 http://localhost:3000/path shot-phone.png
  ```

  If the browser download is refused, the environment is missing its Playwright host: say so, and use the Chrome tools if you have them.

  A green test with a broken-looking page is not done.

## 4. Unblock yourself

If something is missing (dependencies, a browser, a database), set it up: install it, use the repo's mock or test env, start a local service. Stop and ask only for something nobody but the user can give: a credential, an API key, a physical device or a paid account. Then name exactly what is needed and where it goes.

## 5. Parity for rewrites and migrations

When the change replaces how existing behaviour is produced (a port to another language or framework, a new data layer, a refactor of a hot path, a dependency swap), prove the new path gives the same answers as the old one instead of asking anyone to read every line:

1. Record real inputs and the old path's outputs (requests, fixtures, a sample of rows) as golden files.
2. Run the new path on the same inputs and diff. Zero unexplained differences is the bar; each intended difference is listed.
3. Commit the golden test so the parity keeps holding after the PR.

A rewrite without a parity check is not proven, however green the unit tests are.

## 6. Read it as an editor

Done is not the same as good. Before the PR, reread the diff and the running result as an editor would:

- Does it solve the user's actual problem, or only the literal request?
- Is anything generic where it should be specific: stock copy, default styling, a layout that ignores the repo's `DESIGN.md`? For UI, run `/impeccable critique` and fix what it finds.
- Is anything half-built, stubbed or left for later? Finish it or cut it.
- Did it grow things the task didn't need? Cut them (`ponytail-review`).

Fix what you find and run the checks again.

## 7. Put the evidence in the PR

Under `## Evidence`: the commands you ran with their pass counts, what you saw when you ran it, and the screenshots. Add a `verified:` line saying what was checked end to end.
