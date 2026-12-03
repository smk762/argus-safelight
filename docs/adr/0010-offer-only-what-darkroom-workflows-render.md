---
status: proposed
date: 2026-11-12
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [compose, workflows, darkroom]
---

# 0010. Offer only what darkroom's workflows render, and test it against darkroom's demo, never a GPU

## Context and problem

Darkroom picks a ComfyUI workflow per generation from the checkpoint's family, the LoRA count and the mode, and returns
a 400 when a request sets a value the template has no slot for (argus-darkroom#30, via #21). The form sent the same
fields to every checkpoint, so every Flux generation was a 400, and so was any checkpoint with an empty `lora_counts`
(#26).

The only full check is to send the form's requests to a darkroom, and each one darkroom accepts runs a generation (#26).

## Decision drivers

- A value with no slot is a 400 from darkroom (#21, #26).
- Darkroom never renders an input as text or drops a mask, so the form must not fall back either (#33).
- The contract test generates for every accepted case; against a GPU server it would render for real (#26, #58).

## Considered options

1. **Mirror darkroom's template choice in the form (`workflowFor`), send only the slots the chosen template has, and
   block Generate with darkroom's reason otherwise.** Chosen in #26, extended to image-to-image and inpainting in #33.
2. **Fall back to text-to-image when a mode has no template.** Rejected in #33: Generate is blocked instead.

## Decision

- `lib/workflows.ts`: `workflowFor` mirrors `WorkflowSet.select`; `usesSlot` reads a template's `slots`. Guidance goes
  only to a template with `$guidance`, the negative prompt only to one with `$negative` (the form keeps the text), clip
  skip above 2 only to one with `$clip_skip` (#26). There is no VAE picker, because no shipped template has `$vae` (#26).
- A checkpoint with an empty `lora_counts` is listed but disabled. Modes come from `/models` (`lora_counts`,
  `img2img_lora_counts`, `inpaint_lora_counts`), never a fallback (#26, #33).
- Pre-flight does not check workflows, so Check stays enabled and only Generate is blocked (#26).
- `familySampling` sets a family's starting values when the family changes; it is never a constraint (#26).
- `workflows.contract.test.ts` posts the form's request for every checkpoint and LoRA count to a live darkroom and
  expects a 400 exactly where the form blocks (#26). Its `beforeAll` reads `/health` and refuses any server without
  `demo: true` before sending anything (#60, needing argus-darkroom#66).

## Consequences

- Good: the form cannot send a request darkroom will refuse for a missing slot, and the contract test finds where the
  two disagree (#26).
- Bad: `workflowFor` is a copy of darkroom's selection logic and must follow it; the contract test is the check (#26).
- Bad: darkroom's demo cannot finish an image-to-image render yet, so those contract cases end `failed`
  (`CLAUDE.md` "Conventions & gotchas").

## When to revisit

Not recorded.

## Sources

- smk762/argus-safelight#21 (the issue: offer only what darkroom can render).
- smk762/argus-safelight#26 (`workflowFor`, slots, the contract test).
- smk762/argus-safelight#29, smk762/argus-safelight#33 (modes from `/models`, no fallback).
- smk762/argus-safelight#58, smk762/argus-safelight#60 (the contract test's guard).
- smk762/argus-darkroom#30, smk762/argus-darkroom#66 (darkroom's workflow selection; `demo: true` on `/health`).
- `CLAUDE.md` "Must never happen" (the workflow-slot and contract-test rows).
