---
status: proposed
date: 2026-12-06
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [docs, opsec, images]
---

# 0012. Read an imported raster's container, and refuse any metadata in it or any format the gate can't read

## Context and problem

[ADR-0011](0011-gate-imported-images-and-refuse-raster-metadata.md) refuses an imported raster that holds an EXIF or XMP
marker, found by searching the file's bytes. A later audit found three gaps in that (#PRNUM):

- A PNG `tEXt`, `zTXt` or `iTXt` chunk, a GIF comment and a JPEG comment can name an author, a machine or a place, and
  none of them is EXIF or XMP.
- A byte search refuses a clean image whose compressed pixels happen to spell a marker. ADR-0011 records this as a
  known cost.
- A raster whose bytes are all ASCII decodes as UTF-8, so the gate read it as text and never looked for metadata.

The same audit found `user@host` forms that the gate passed: a public IP (`smk@203.0.113.5`), an IPv6 literal, a dotted
host whose last label has a digit (`smk@gpu-box.lan1`), and a target that ends a sentence (`smk@dragon.`). It also
passed a Windows or `~user` home directory (`C:\Users\smk`, `~smk/`) (#PRNUM).

## Decision drivers

- The gate fails closed and redacts nothing (ADR-0004, ADR-0011).
- A pattern broader than what it guards can stop the daily sync (#78, #94).

## Considered options

1. **Walk each container chunk by chunk, and refuse any chunk or segment that can carry metadata. Refuse a raster in
   any other format.** Chosen in #PRNUM.
2. **Add more byte markers to ADR-0011's search.** Not taken: it keeps the false refusals, and a text chunk has no
   marker beyond its four-letter type, which can occur anywhere in pixel data.

## Decision

- `imageProblems()` in `web/scripts/darkroom-sync.mjs` reads the format from the magic bytes before trying to decode the
  file as text. It refuses:
  - PNG `tEXt`, `zTXt`, `iTXt` and `eXIf` chunks;
  - JPEG APP1 (EXIF or XMP), APP13 (IPTC) and comment segments, read up to the scan;
  - GIF comments, plain-text extensions, and application extensions other than the looping ones;
  - WebP `EXIF` and `XMP ` chunks;
  - a truncated or malformed container.
- A file in none of those formats is gated as text if it decodes as UTF-8 or is an `.svg`. Anything else is refused.
- `opsec.mjs` adds the `user@host` forms and home directories listed above. A host that reads as an email domain is
  still reported as an email address, and a placeholder such as `<user>@<GPU_HOST>` still passes.
- `darkroomSync.test.ts` "the opsec gate on imported images" and `wire.test.ts` "the opsec gate" hold these rules.

## Consequences

- Good: a clean image is never refused for what its pixels spell, and a raster's text is never published unread.
- Bad: an image in another format (AVIF, ICO, BMP) is refused until the gate learns to read it.
- Bad: `user@host` now also matches a package spec with a version (`name@1.2.3`) or a tag (`name@latest`). Darkroom's
  docs, the schema and the tape had no hit when this landed.

## When to revisit

When darkroom's docs reference an image in a format the gate refuses. Also when the gate moves to a shared package
(ADR-0004).

## Sources

- smk762/argus-safelight#PRNUM (the container reader, the new patterns, the tests).
- smk762/argus-safelight#78, smk762/argus-safelight#94 (a pattern that stopped the sync).
- [ADR-0004](0004-import-darkroom-docs-through-a-fail-closed-opsec-gate.md), [ADR-0011](0011-gate-imported-images-and-refuse-raster-metadata.md).
- `INVARIANTS.md` (the opsec row).
