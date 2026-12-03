---
status: proposed
date: 2026-11-12
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [security, csp]
---

# 0008. A nonce CSP when live, a hash CSP when static, and no server-rendered style

## Context and problem

Safelight renders guarded generation output and inlined a theme script, with no Content Security Policy (#23). The live
build is served by Next.js and can mint a nonce per request; the static demo is plain files on Cloudflare Pages and
cannot ([ADR-0005](0005-the-hosted-demo-is-a-recorded-static-export-that-cannot-write.md); #45). Either policy fails on
an inline `style` attribute rendered on the server.

## Decision drivers

- A strict CSP is worth having on a page that shows generation output (#23).
- Pages call darkroom from the browser, at an origin that depends on the host the page was opened on (#25).
- The static host can serve no nonce, so its policy is fixed at build (#45).

## Considered options

1. **A per-request nonce policy in the live build, and a hash `<meta>` policy with Trusted Types in the static build.**
   Chosen: live in #25, static in #45, following Cull.
2. **Other options.** Not recorded.

## Decision

- **Live:** `proxy.live.ts` sets a nonce policy built in `lib/csp.ts` on every page. Scripts and styles need the nonce
  (`'strict-dynamic'`); darkroom's origin, from the request's Host through `darkroomUrl()`, is allowed for `connect-src`
  and `img-src`. `next dev` adds `'unsafe-eval'` and inline styles (#25). Every route is dynamic as a result (#25).
- **Static:** `web/scripts/csp.mjs` adds a hash CSP `<meta>`, a Trusted Types `default` policy and the `dh-theme.js` tag
  to every exported page, naming `'self'` only (#45), plus Cloudflare's Web Analytics script, which the zone injects
  (#73). `check-static.mjs` fails if an exported page lacks the `<meta>` (`CLAUDE.md`).
- **No server-rendered `style`:** ESLint `react/forbid-dom-props`; a client-only exception carries a disable comment
  with its reason (#59). Styles are set from the client after mount (`LiveView`, `placeBeside`) (#25, #59). Markdown is
  rendered without raw HTML or alignment styles ([ADR-0004](0004-import-darkroom-docs-through-a-fail-closed-opsec-gate.md)).
- Anything that depends on `window` renders through `useSyncExternalStore` with a server snapshot, after `HealthCard`
  caused a hydration error on any host but localhost (#25; `CLAUDE.md` "Conventions & gotchas").
- `csp.test.ts` and `staticCsp.test.ts` pin both policies (`CLAUDE.md`).

## Consequences

- Good: in either build, a script or style the policy does not name is refused (#25, #45).
- Bad: reading the nonce makes every live route dynamic (#25).
- Bad: `upgrade-insecure-requests` is left out, because darkroom is plain HTTP on a local network (#25).
- Bad: the static policy names one third-party origin, the analytics script (#73).

## When to revisit

Not recorded.

## Sources

- smk762/argus-safelight#23 (the issue: a strict CSP).
- smk762/argus-safelight#25 (the nonce policy, the hydration fix).
- smk762/argus-safelight#45 (the static hash policy and Trusted Types).
- smk762/argus-safelight#59 (ESLint `react/forbid-dom-props`).
- smk762/argus-safelight#73 (Cloudflare Web Analytics in `script-src`).
- `CLAUDE.md` "Conventions & gotchas" (CSP), "Static demo" (CSP), "Must never happen" (the style row).
