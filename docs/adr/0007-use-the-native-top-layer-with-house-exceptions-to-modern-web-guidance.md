---
status: proposed
date: 2026-11-07
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [ui, accessibility, browser-support]
---

# 0007. Use the native top layer for dialogs and shield detail, and keep the house exceptions to Modern Web Guidance

## Context and problem

The shield grids scroll, and the pre-flight shields sit inside the compose dialog, so a shield's detail drawn with
`absolute` and a z-index was clipped or added a scrollbar (#19). The purge confirm was a hand-rolled `role="dialog"`
with its own Escape listener, the one destructive action that most needs focus containment and an inert page (#23).

Modern Web Guidance, adopted in #25, recommends newer primitives for some of these (`popover="hint"`, `interestfor`,
anchor positioning) that are not in every current engine (#25).

## Decision drivers

- Browser support is Baseline widely available, plus newly available features that degrade on their own; no polyfills
  (`CLAUDE.md` "Modern Web Guidance", from #25).
- Hover and focus content must be dismissible (WCAG 1.4.13; #25).
- One Escape must not close both a shield's detail and the compose dialog behind it (#25).

## Considered options

1. **`<dialog>` with `showModal()` for modals and `popover="manual"` placed by `placeBeside` for shield detail.**
   Chosen: dialogs from #10, the shield detail in the top layer from #19, the purge dialog moved in #25.
2. **`popover="hint"` + `interestfor` + CSS anchor positioning.** Rejected in #25: none of the three is in every current
   engine, and each would need a polyfill.

## Decision

- Modals are `<dialog>` opened with `showModal()`, named by `aria-labelledby`, closed with `dialog.close()` and handled in
  `onClose` so focus returns to the opener; no `role="dialog"`, `aria-modal`, focus trap or Escape listener (#10, #25).
  The purge dialog uses `closedby="any"` with an `onClick` backdrop fallback (#25).
- A shield's detail is `popover="manual"` with React state and `placeBeside` (#19, #25). `ShieldCell`'s Escape listener
  calls `preventDefault`, so the first Escape closes the detail and the second the dialog (#25).
- The status card and `Tip` stay CSS-revealed (`group-hover`, `group-focus-within`) and close on Escape through
  `useEscapeDismiss` (#25).
- `npx -y modern-web-guidance@latest legacy-scan web/src` is the modernization pass; the skill is installed per user, not
  committed (#25).

## Consequences

- Good: the browser provides the inert page, focus containment and focus return; the shield detail is never clipped
  (#19, #25).
- Bad: `placeBeside` positions the detail by hand until anchor positioning is in every engine (#25).
- Bad: jsdom has no `showModal`, so component tests stub it (`CLAUDE.md` "Conventions & gotchas").

## When to revisit

When `popover="hint"`, `interestfor` and anchor positioning are Baseline widely available (#25).

## Sources

- smk762/argus-safelight#10 (the compose form in a native `<dialog>`).
- smk762/argus-safelight#19 (shield tooltips in the top layer).
- smk762/argus-safelight#23 (the issue: adopt Modern Web Guidance).
- smk762/argus-safelight#25 (the purge dialog, Escape dismissal, the skipped primitives and why).
- `CLAUDE.md` "Modern Web Guidance" and "Conventions & gotchas".
