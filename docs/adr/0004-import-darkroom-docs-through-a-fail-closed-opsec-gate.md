---
status: proposed
date: 2026-11-13
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [docs, opsec]
---

# 0004. Import darkroom's docs through a fail-closed opsec gate, and render them without raw HTML

## Context and problem

Safelight serves argus-darkroom's README and the reference sections of its `spec.md` at `/docs`, and links into them
from the shield grid, each outcome and the policy picker (#36). Those files are written in another repo and republished
here, in the live app and in the public static demo. They could name a host, a private address, a home directory or a
person, and markdown can carry raw HTML that the CSP would have to allow.

## Decision drivers

- Nothing that names a real machine, a home directory or a person is published (`web/scripts/opsec.mjs` header, from
  #36).
- The private denylist must never be echoed in a CI log (#36).
- Rendering must add no CSP source ([ADR-0008](0008-nonce-csp-live-hash-csp-static-no-server-rendered-style.md); #36).

## Considered options

1. **A pattern gate that fails closed: one hit refuses the whole import, nothing is redacted, and the fix is made in
   darkroom.** Chosen in #36.
2. **Redact hits on import.** Not taken: a redacted copy is no longer darkroom's file, and the record pins each file's
   hash ([ADR-0003](0003-track-darkroom-dev-at-one-recorded-commit.md); `opsec.mjs` header).

## Decision

- `--pull` runs every fetched file through `opsecHits` before writing anything. It refuses private and link-local IPv4
  and IPv6 addresses, home and server paths, email addresses, and the terms in the `OPSEC_DENYLIST` CI secret, whose hits
  are reported as withheld. A refusal writes nothing, and the drift job opens an issue that links the run without the
  matches (#36).
- `wire.test.ts` "the opsec gate" checks that the gate refuses with the line and never echoes a denylist term
  (`CLAUDE.md`).
- Markdown renders on the server with `skipHtml`, no `rehype-raw` and no `dangerouslySetInnerHTML`; GFM alignment styles
  and remote images are dropped, and relative images are vendored (#36). Root-relative links and images resolve
  against darkroom's repo root, and an image outside the repo is dropped (#63, #74). ESLint (`no-restricted-imports`, `react/no-danger`) and `docsLinks.test.tsx`
  hold it (#59).
- `docsLinks.test.tsx` fails when a help link's anchor is gone from the imported docs, so a heading renamed in darkroom
  fails the sync PR (#36).

**2026-12-28:** the rules moved to argus-cortex's npm package, `@dragonhound/argus-cortex/opsec` (argus-cortex ADR-0021), which tests them.
`web/scripts/opsec.mjs` and `wire.test.ts` "the opsec gate" are gone.

## Consequences

- Good: a leak in darkroom's docs fails safelight's sync PR instead of reaching the public demo (#36).
- Bad: the gate is a pattern list with no pattern for host names, so a host name missing from the denylist passes
  (`opsec.mjs` `PATTERNS`).
- Bad: a pattern can be broader than what it guards. The first gate refused any home-relative path (`~/…`), even one
  that names no user, and so refused darkroom's README for `~/.config/argus/suite.env`, stopping the daily sync for over
  a week (#78). #94 allows a bare `~/`, as argus-cull's copy (smk762/argus-cull#78) and the handbook's gate already did.
  The CGNAT range (RFC 6598, `100.64/10`), which cull's gained (smk762/argus-cull#143), and the rest of `fe80::/10` followed
  in #97, in the gate and in the tape writer's leak check.

## When to revisit

When the gate moves to a shared package, so the copies can no longer drift apart. Not otherwise recorded.

## Sources

- smk762/argus-safelight#36 (`/docs`, the import, the gate, CSP-neutral rendering, anchor tests).
- smk762/argus-safelight#59 (ESLint rules for raw HTML).
- smk762/argus-safelight#63, smk762/argus-safelight#74 (images and links outside darkroom's repo).
- smk762/argus-safelight#78, smk762/argus-safelight#94 (the `~/` refusal that stopped the sync, and allowing a bare `~/`).
- smk762/argus-safelight#97 (CGNAT and all of `fe80::/10`).
- smk762/argus-cull#78, smk762/argus-cull#143 (cull's copy, which safelight's now matches).
- `CLAUDE.md` "Must never happen" (the opsec, help-link and raw-HTML rows).
