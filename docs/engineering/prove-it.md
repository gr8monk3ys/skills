# prove-it

## What it does

`prove-it` makes the agent check its own work: a failing test first, the
repo's `scripts/verify` green, and the change seen running for real, with a
desktop and a phone screenshot for anything on screen. A rewrite or migration
also gets a parity check: the new path is run on recorded inputs and must give
the old path's answers. Last, it rereads the result as an editor, looking for
generic, half-built or unneeded work. It fixes until all of that passes and
puts the evidence in the PR.

## When to reach for it

The agent reaches for it on its own for any behaviour change, bug fix or UI
change, and before it says "done". You can also type `/prove-it <change>`.

## How it fits with the verify hook

The plugin's Stop hook already refuses to end a session while
`scripts/verify` fails. `prove-it` adds what a test suite cannot: a failing
test written before the code, and a look at the running thing.

## Common questions

**What if it needs my machine?**

It sets up what it can itself: dependencies, a browser, the repo's mock
environment. It stops only for something only you can give, such as a
credential, an API key or a physical device, and says exactly what and where.
