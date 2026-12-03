---
status: proposed
date: 2026-11-15
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [demo, static]
---

# 0005. The hosted demo is a recorded, static export that cannot write

## Context and problem

Safelight's live build is a server whose pages call a running darkroom, which needs ComfyUI, SingGuard and NudeNet on a
GPU (`spec.md` "Shape"). A public demo beside Cull's on Cloudflare Pages could not run that, must not reach a darkroom,
and must not generate anything on a visitor's request (#45).

## Decision drivers

- Follow Cull's hosted demo: a pure static export that replays a recorded data tape (#45).
- The demo must not write (`CLAUDE.md` "Must never happen", the static-demo row).
- The tape decides what the demo can fetch: no image for a record darkroom did not serve (#45;
  [ADR-0002](0002-no-image-element-without-a-served-image-and-load-by-id.md)).

## Considered options

1. **A recorded tape replayed by a static export (`SAFELIGHT_STATIC=1`, `make pages`), with write controls left out.**
   Chosen in #45.
2. **A hosted live stack.** Not recorded as considered.

## Decision

- One flag, `NEXT_PUBLIC_SAFELIGHT_STATIC`, inlined at build. `api.ts` sends reads to `staticApi.ts`, which answers from
  `web/public/data-tape`, and rejects writes with `NotInDemo` (#45).
- Each build picks its own files through `pageExtensions`: `proxy.live.ts`, `record/[id]/page.live.tsx` and
  `page.static.tsx` (#45).
- History, records, docs, Regenerate and Copy record work from the tape. Compose offers the tape's recorded prompts:
  Check shows the recorded pre-flight and Generate replays the recorded stream. Remove image, row selection, purge, the
  input-image field and the status icon are left out rather than badged (#45). The tape's `/health` says
  `devmode: false` (#50), and `archiveUrl()` is empty in the demo (#63).
- `imageUrl`, `thumbUrl` and `veilUrl` return `""` for anything without a file. A veiled frame (review, or darkroom's
  blur) loads a 28-cell mosaic until Reveal (#45).
- `check-static.mjs` fails the build on a file for an unserved record, a blocked record's words, or a path, address or
  email on the tape; `demo-e2e.mjs` (`make browser-check`) checks every request in Chromium (#45).
  `static.test.ts` "makes no write" holds the write rule (`CLAUDE.md`).
- The tape is built in a hidden sibling directory and swapped in only after every check passes (#56).
- `pages.yml` deploys `dev` commits that pass CI to staging and a `v*` tag to production (#82, #91).

What goes on the tape is [ADR-0006](0006-publish-only-approved-takes-and-never-generate-blocked-outcomes.md); the CSP is
[ADR-0008](0008-nonce-csp-live-hash-csp-static-no-server-rendered-style.md).

## Consequences

- Good: no request from the demo can reach a darkroom or change a record (#45).
- Good: a failed recording leaves the last tape in place (#56).
- Bad: the demo shows only the recorded prompts; anything else is blocked with a reason (#45).
- Bad: the tape has to be re-recorded to show a newer darkroom (#50).

## When to revisit

Not recorded.

## Sources

- smk762/argus-safelight#45 (the tape, the static build, what is left out, the build checks).
- smk762/argus-safelight#50 (the recorded tape, `devmode: false`).
- smk762/argus-safelight#56 (the tape swapped in only after its checks).
- smk762/argus-safelight#63 (no archive link in the demo).
- smk762/argus-safelight#81, smk762/argus-safelight#82, smk762/argus-safelight#91 (the deploy workflow).
- `CLAUDE.md` "Static demo"; "Must never happen" (the static-demo and tape rows).
