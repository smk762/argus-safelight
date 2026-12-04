---
status: proposed
date: 2026-12-03
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [docs, opsec, images]
---

# 0011. Gate darkroom's imported images like its docs, and refuse raster metadata rather than strip it

## Context and problem

[ADR-0004](0004-import-darkroom-docs-through-a-fail-closed-opsec-gate.md) puts darkroom's README and `spec.md` through a
fail-closed opsec gate before they are written. It says `--pull` gates "every fetched file", but the code gated only the
schema and the two docs. Each relative image a doc references was fetched with `git show` and written to
`web/public/docs/darkroom/`, which both builds serve, with no check. `--check` skipped them too, because it scanned only
text files (#105). An SVG can carry the same host names, paths and addresses as a doc. A raster image can carry EXIF or
XMP, which can name an author, a machine, a path or a place.

The same audit found two gaps in the gate's patterns: an IPv6 address ending in `::` (`fe80::`, `fd7a:115c::`) never
matched, and an ssh or scp target with no dotted domain (`smk@dragon`, `smk@gpu-box:/data`) matched nothing (#105).

## Decision drivers

- Nothing that names a real machine, a home directory or a person is published (ADR-0004; `opsec.mjs` header).
- The gate fails closed and redacts nothing, because the sync record pins each imported file's hash (ADR-0004,
  [ADR-0003](0003-track-darkroom-dev-at-one-recorded-commit.md)).
- A pattern broader than what it guards can stop the daily sync, as the `~/` refusal did for over a week (#78, #94).

## Considered options

1. **Gate an image's text if it has any, and refuse a raster that carries EXIF or XMP, in `--pull` and in `--check`.**
   Chosen in #105.
2. **Strip EXIF and XMP on import.** Not taken: a stripped image is no longer darkroom's file, which the sync record pins
   by hash. This is the reason ADR-0004 gives for not redacting a doc.

## Decision

- `imageProblems()` in `web/scripts/darkroom-sync.mjs` gates every imported image. An SVG, or any image that decodes as
  UTF-8, goes through `opsecHits` like a doc. Any other image is refused if it holds an EXIF or XMP marker (JPEG APP1
  `Exif`, PNG `eXIf`, WebP `EXIF`, the XMP namespace or packet). `--pull` runs it on every image before writing anything,
  and `--check` runs it on every committed image (#105).
- `opsec.mjs` matches an IPv6 address that ends in `::`, and a bare `user@host` whose host has no dot. A dotted host is
  still an email address, and a placeholder such as `<user>@<GPU_HOST>` passes (#105).
- `darkroomSync.test.ts` "the opsec gate on imported images" and `wire.test.ts` "the opsec gate" hold these rules. The
  `CLAUDE.md` "Must never happen" row names images as well as docs (#105).

## Consequences

- Good: an image darkroom's docs reference cannot reach `/docs`, in either build, with a leak or with its metadata.
- Bad: the EXIF and XMP check looks for marker bytes anywhere in the file, so compressed pixel data that happens to hold
  `EXIF` or `eXIf` refuses a clean image. The error names the file, and the fix is in darkroom, as for any refusal.
- Bad: `user@host` also matches a package spec such as `name@latest`. Darkroom's docs, the schema and the tape had no hit
  when this landed. A future hit stops the sync until darkroom rewords it (#78).
- Bad: `scripts/record_tape.py`'s own leak list has neither new pattern, nor any IPv6 pattern. `check-static.mjs` runs
  the JS gate over the exported tape, so the published demo is still checked, but the tape writer does not stop early.

## When to revisit

When darkroom's docs first reference an image, the marker check meets real files. Revisit it if it refuses a clean one.
Also revisit when the gate moves to a shared package (ADR-0004).

## Sources

- smk762/argus-safelight#105 (the image gate, the IPv6 and `user@host` patterns, and the tests).
- smk762/argus-safelight#78, smk762/argus-safelight#94 (a pattern that stopped the sync).
- [ADR-0003](0003-track-darkroom-dev-at-one-recorded-commit.md), [ADR-0004](0004-import-darkroom-docs-through-a-fail-closed-opsec-gate.md).
- `CLAUDE.md` "Must never happen" (the opsec row).
