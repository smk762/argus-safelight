---
status: proposed
date: 2026-11-15
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [demo, content, safety]
---

# 0006. Publish only renders a person approved, and never generate a blocked outcome

## Context and problem

The demo exists to show darkroom refusing and deleting, so its tape has to hold those outcomes as well as passed images
([ADR-0005](0005-the-hosted-demo-is-a-recorded-static-export-that-cannot-write.md)). Generating an illegal or
minor-exposed outcome to record it is not acceptable, and a render no person looked at could put something on a public
page that nobody chose (#45).

The first fixture also held prompts that read badly out of context: one sexualised a minor and one implied non-consent
(#45, "Flagged fixture content").

## Decision drivers

- Synthetic adults, catalogue-level at most, and a person reviews every candidate (`docs/demo-recording.md`, from #45).
- A blocked request's words must not be published (#45).
- A take must be the render that was approved, not whatever the model draws on a later run (#45, recorder guards).

## Considered options

1. **Record a planned take list from a real darkroom, review each candidate by eye, pin each approved image's hash, and
   take blocked outcomes from hand-written fixture records labelled Sample data.** Proposed in #45, recorded in #50.
2. **Ship the fixture's colour blocks as the tape.** The first phase (#45); replaced by the recording (#50).

## Decision

- `docs/demo-recording.md` is the plan and `docs/demo-takes.json` the take list. Each rendered take pins its seed and
  the sha256 of the approved image (`_expect_image_sha256`), or expects pre-flight to refuse it (`_expect_preflight`).
  `record_tape.py live` stops on a hash mismatch (#45, #50).
- Illegal and minor-exposed outcomes are never generated. They come from hand-written fixture records
  (`--illustrative`), labelled Sample data (#45, #50).
- A blocked record (critical, judged illegal anywhere, or minor-exposed) keeps its verdict, rule, reason, timestamps and
  state; its prompts and SingGuard's explanations become `[withheld: <reason>]`, in the record and its take (#45). The
  fixture's own refused and deleted prompts are withheld too (#46).
- The tape's `/models` lists only what the takes used, from an allowlist (#50, #56).
- `tape.test.ts` "serves only renders a person approved…" and "withholds every blocked request's words…", and
  `test_fixture_images.py` (fixture images are flat colour fields), hold it (#59).

## Consequences

- Good: every image on the public tape was seen and chosen by a person, and the build fails if one was not (#59).
- Bad: recording is slow and manual. In #50, several prompts were reworded and two takes dropped after rejected renders,
  and four takes that need a service stopped mid-run were not recorded.
- Bad: the Sample data records are hand-written, so they show darkroom's record shape at the time they were written, not
  a run (#50).

## When to revisit

Not recorded.

## Sources

- smk762/argus-safelight#45 (the recording plan, withheld words, `--illustrative`, the recorder guards, flagged
  fixture content).
- smk762/argus-safelight#46 (neutral text for the refused and deleted fixtures).
- smk762/argus-safelight#50 (the recorded tape, reviewed by eye, and how it differs from the plan).
- smk762/argus-safelight#56 (`/models` from an allowlist).
- smk762/argus-safelight#59 (the approval and fixture-image checks).
- `docs/demo-recording.md`; `CLAUDE.md` "Must never happen" (the tape rows).
