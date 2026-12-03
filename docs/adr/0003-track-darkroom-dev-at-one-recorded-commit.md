---
status: proposed
date: 2026-11-13
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [sync, darkroom, ci]
---

# 0003. Track argus-darkroom's `dev` at one recorded commit, and generate the record types from it

## Context and problem

Safelight is built against argus-darkroom's record schema, API and docs. Its types were written by hand, and a review
against the real server found the UI reading fields darkroom never sends: the shield detail's "Cascade fast pass" line
could never appear, and an older record's LoRAs arrive with `trigger_words` filled (#36). Nothing said which darkroom the
types, the fixture or the docs matched.

## Decision drivers

- Darkroom's docs are imported at its `dev` HEAD, not a release (#31, #36).
- The schema, the generated types, the imported docs and the fixture must describe the same darkroom (#36).
- Darkroom's schema is Pydantic's validation view, where a defaulted field is optional; darkroom serializes every field
  and re-validates a stored record on read (#36).

## Considered options

1. **One sync record, `web/schema/pins.json`, naming darkroom's `dev` commit, its version and a sha256 per imported
   file, with the types generated from the pinned schema.** Chosen in #36.
2. **Hand-written types.** The state before #36; replaced because they had drifted from what darkroom sends (#36, "What
   the contract caught").

## Decision

- `web/schema/pins.json` records the repo, the `dev` commit, the version at that commit, and a sha256 for the schema and
  each doc (#36).
- `web/scripts/darkroom-sync.mjs --pull` (`make sync`) pulls darkroom `dev` through the opsec gate
  ([ADR-0004](0004-import-darkroom-docs-through-a-fail-closed-opsec-gate.md)), writes the files, regenerates
  `src/lib/generated/darkroom.ts` with every field required, and re-records the fixture (#36).
- `--check` (`npm run darkroom:check`, in `make lint` and CI) fails when the schema, the types, a doc or the fixture's
  version disagrees with the record. `wire.test.ts` validates every fixture record against the schema (#36).
- `types.ts` re-exports the generated record types and hand-writes what darkroom's schema lacks: `/health`,
  `/policies`, `/models`, the request and the stream events (#36).
- `darkroom-drift.yml` runs daily and opens a `sync/darkroom-<sha>` PR when darkroom's `dev` moves, or an issue when the
  pull fails (#36). Sync PRs land like any other, for example #61, #77.
- Each CHANGELOG section names the darkroom commit it was checked against (`CHANGELOG.md` preamble, from #37).

## Consequences

- Good: a field darkroom renames fails typecheck in the sync PR instead of in production (#36).
- Bad: the drift PR is opened with `GITHUB_TOKEN`, so CI does not start on it by itself; the drift job runs the checks
  itself (#36, "Not done here").
- Bad: the hand-written shapes outside the schema can still drift; the mock and darkroom's `make demo` are the check
  (`CLAUDE.md` "Conventions & gotchas").

## When to revisit

Not recorded.

## Sources

- smk762/argus-safelight#31 (the issue: docs at darkroom `dev` HEAD, generated types).
- smk762/argus-safelight#36 (`pins.json`, the sync script, the check, the drift workflow, what the contract caught).
- smk762/argus-safelight#37 (CHANGELOG names the darkroom commit).
- smk762/argus-safelight#61, smk762/argus-safelight#77 (sync PRs).
- `CLAUDE.md` "Must never happen" (the hand-edit row).
