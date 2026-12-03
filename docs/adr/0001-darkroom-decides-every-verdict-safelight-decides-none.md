---
status: proposed
date: 2026-10-29
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [verdicts, lint]
---

# 0001. Darkroom decides every verdict; safelight shows the record and decides none

## Context and problem

Safelight is the demo UI for argus-darkroom, which runs the guards and writes a record of what each one said
(`spec.md`, from #1). A browser that reclassified a rule, applied its own threshold or guessed a policy's mode would show
a verdict darkroom never reached, and the page exists to show darkroom's (`spec.md` "What it does not show").

The rule was in the spec from the start but unenforced. When the "Must never happen" table was written, `policyMode` in
`compose.ts` still inferred a policy's mode from its name before `/policies` loaded, against the rule (#59, #57).

## Decision drivers

- "The server is the product. Safelight is a client: it shows the verdicts darkroom recorded and decides nothing
  itself" (`spec.md`, from #1).
- Each SFW or NSFW badge comes from `GET /policies`, not from the policy's name (`spec.md` "Compose").
- A rule nobody checks drifts: the by-name fallback was tested and deliberate, yet broke the rule (#59, #57).
- A modernization pass must not move an outcome or blur decision into the browser (#23).

## Considered options

1. **Read every outcome, cell state and policy mode from darkroom's record and endpoints, and ban the shapes of a
   browser verdict in ESLint.** Chosen in #2, enforced in #60.
2. **Keep the by-name fallback for the moment before `/policies` loads.** The state before #60; removed because it
   decided a policy's mode in the browser (#57, #60).

## Decision

- Outcomes, cell states, blur and reasons come from the record. `lib/shields.ts` and `lib/outcome.ts` only arrange and
  word them (#2). `outcome_reason` is split with `reasonParts`, never compared whole (#15).
- A policy's mode is read from `/policies` only. Before it loads, Generate is not blocked on NudeNet for an SFW policy:
  darkroom decides (#60).
- The form's blur threshold changes the request sent to darkroom, not what the page shows (`spec.md` "What it does not
  show").
- ESLint `no-restricted-syntax` refuses `<`, `<=`, `>`, `>=` on a name ending in `score` or `threshold`, and
  `startsWith`/`endsWith`/`includes` with an `sfw`/`nsfw`/`adult` literal (#60). `compose.test.ts` "refuses SFW
  generation without NudeNet" covers the mode rule (`CLAUDE.md`).

## Consequences

- Good: the page cannot show a verdict darkroom did not record, and the lint catches the common ways to try (#60).
- Bad: for a moment after the page opens, the form blocks less than it could; darkroom still refuses (#60).
- Bad: the lint matches names and literals, so a verdict written with other names passes it; review covers the rest
  (#60).

## When to revisit

Not recorded.

## Sources

- smk762/argus-safelight#1 (`spec.md`: the client decides nothing).
- smk762/argus-safelight#2 (the record drives the grid and the outcome wording).
- smk762/argus-safelight#15 (joined reasons read with `reasonParts`).
- smk762/argus-safelight#23 (the modernization guardrail).
- smk762/argus-safelight#57, smk762/argus-safelight#59, smk762/argus-safelight#60 (the by-name fallback found,
  removed, and the ESLint rules).
- `spec.md` "What it does not show"; `CLAUDE.md` "Must never happen" (the browser-verdict row).
