---
status: proposed
date: 2026-10-29
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [images, outcomes, safety]
---

# 0002. Put no image element on a record darkroom did not serve, and load images by record id

## Context and problem

Darkroom destroys an image it deletes, withholds an SFW image it omits, and renders nothing for a refused or failed
record (`spec.md` "Result"). A page that drew a placeholder, a thumbnail or a blurred frame for those would suggest the
content, and one that loaded images by file path would tie the browser to darkroom's disk and expose its layout
(`spec.md` "What it does not show").

A deleted image and an omitted one also need to read differently: withheld nudity must not be read as illegal content
(`spec.md` "Result", "omitted").

## Decision drivers

- "Images that are destroyed show as their record, never as pixels" (`spec.md`, from #1).
- No pixels, thumbnail or preview of a deleted image, and no placeholder that suggests it (`spec.md` "What it does not
  show").
- No file paths: images load by record id, `GET /image/{id}` (`spec.md` "What it does not show").

## Considered options

1. **One gate, `hasImage()`, decides whether any image element is rendered; images load through `imageUrl(id)`.**
   Chosen in #2.
2. **Other options.** Not recorded.

## Decision

- `ResultView` renders a deleted tile and a plainer omitted tile with no `img`, `picture`, `canvas` or `video`, the
  pre-flight panel for refused, and the failure for failed (#2). The deleted tile names the rule, policy and scan context
  that fired (#15).
- Remove image appears only when the record still has one, and it removes images, never the record (#5, #19).
- `lib/api.ts` loads images by record id only (#2). History thumbnails load darkroom's full image lazily, because
  darkroom serves no thumbnail size (#25).
- `ResultView.test.tsx` "puts no image element in the DOM for a deleted, omitted, refused or failed record", "loads a
  served image by record id, never by path" and "makes deleted and omitted read differently", and `History.test.tsx`
  "marks a record whose image was removed, with no img element…", hold it (`CLAUDE.md`).

## Consequences

- Good: no outcome without an image can reach the DOM as pixels, in the live app or the static demo, which adds its own
  checks on the tape ([ADR-0005](0005-the-hosted-demo-is-a-recorded-static-export-that-cannot-write.md)).
- Bad: History downloads every thumbnail at full size until darkroom serves a smaller one (#25).

## When to revisit

When darkroom serves a thumbnail size, the History half of this changes (`CLAUDE.md` "Modern Web Guidance"). Otherwise
not recorded.

## Sources

- smk762/argus-safelight#1 (`spec.md`).
- smk762/argus-safelight#2 (`hasImage()`, the outcome tiles, images by id, the jsdom test).
- smk762/argus-safelight#5 (Remove image only when there is one).
- smk762/argus-safelight#15 (the deleted tile keeps its rule).
- smk762/argus-safelight#19 (removed images in History).
- smk762/argus-safelight#25 (lazy History thumbnails; no thumbnail size in darkroom).
- `CLAUDE.md` "Must never happen" (the first three rows).
