---
status: proposed
date: 2026-11-13
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [images, privacy, compose]
---

# 0009. Keep input image pixels in memory only, and send them with Generate alone

## Context and problem

Image-to-image and inpainting let a user upload an input image and paint a mask (#29, #33). Darkroom scans the input
before rendering and stores no input pixels in its record (#33). If the browser kept them in storage, sent them to
pre-flight or folded them into the pre-flight comparison key, an uploaded image could outlive the page or reach a request
that has no use for it.

## Decision drivers

- Darkroom stores no input pixels; the record view says so (#33).
- `POST /preflight` judges the prompt, not the image (#33; `spec.md` "Pre-flight").
- The client mirrors darkroom's checks only to say why early; darkroom still checks everything (#33).

## Considered options

1. **Hold the input and mask in component memory, send them only in the Generate request, and make Regenerate of an
   image-to-image record wait for the image to be chosen again.** Chosen in #33.
2. **Other options.** Not recorded.

## Decision

- Pixels never reach browser storage, `POST /preflight` (`withoutPixels`), the pre-flight key, or the live state (#33).
- `initImage.ts` mirrors darkroom's `load_input`/`load_mask`: magic bytes (PNG, JPEG, WebP), 16 MiB, 4096 px a side, the
  mask at the input's upright size, and a mask with nothing at or above grey 128 refused (#33). A decoded image is
  released on any error (#63).
- `fromRecord` keeps the denoise and the record's input reference; Generate waits until the image is chosen again
  (`recordInput`) (#33).
- An input refusal is read from `guard.input`, not the reason's wording (`inputRefused`; `CLAUDE.md`).
- ESLint bans `localStorage` and `sessionStorage` in `src/` (#59); `workflows.test.ts` "sends the input and mask with
  Generate, and never to pre-flight or into the compared key" holds the rest (`CLAUDE.md`).

## Consequences

- Good: an uploaded image is gone when the page is, and reaches darkroom only in the request that renders it (#33).
- Bad: Regenerate of an image-to-image record cannot run until the user picks the image again (#33).
- Bad: the static demo leaves the input-image field out (#45).

## When to revisit

Not recorded.

## Sources

- smk762/argus-safelight#29 (the issue: image-to-image and inpainting).
- smk762/argus-safelight#33 (the field, the mask, the client checks, pixels kept out of storage and pre-flight).
- smk762/argus-safelight#45 (no input field in the static demo).
- smk762/argus-safelight#59 (the storage ban in ESLint).
- smk762/argus-safelight#63 (the decoded image released on error).
- `CLAUDE.md` "Must never happen" (the input-pixels row), "Conventions & gotchas".
