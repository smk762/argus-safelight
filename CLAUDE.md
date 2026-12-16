# CLAUDE.md — argus-safelight

Guidance for AI agents working in this repo. Human-facing usage lives in [README.md](README.md); the design and its acceptance list live in [spec.md](spec.md). What must never happen, with the check that catches each, is [INVARIANTS.md](INVARIANTS.md); this file keeps what no check catches. Decisions and their reasons are in [docs/adr](docs/adr/README.md).

## What this is

The standalone **demo UI for argus-darkroom**: compose a prompt, see the pre-flight verdict, generate over SSE, see what every guard said about the output, browse the history. It is a client. Darkroom decides everything; safelight shows the record and decides nothing.

- `web/`: Next.js 16 App Router, React 19, Tailwind v4, vitest 4. Two builds from one tree. **Live** (default): a server; pages call darkroom from the browser at `NEXT_PUBLIC_DARKROOM_URL` (default `http://localhost:8106`, baked in at build). **Static demo** (`SAFELIGHT_STATIC=1`, `make pages`): a static export that replays the recorded tape in `web/public/data-tape` and never calls darkroom.
- `scripts/record_tape.py` writes the tape; `docs/demo-recording.md` is the recording plan. `scripts/mock_darkroom.mjs` is a zero-dependency mock of darkroom's API over `fixture/`, with the verdict chosen by prompt markers (listed at the top of the file and in the README). `scripts/make_fixture.py` draws `fixture/`, which is committed and read by the web tests, so it doubles as the contract between the mock and the UI.
- `web/schema/pins.json` is the **sync record** for argus-darkroom's `dev` HEAD ([ADR-0003](docs/adr/0003-track-darkroom-dev-at-one-recorded-commit.md)). `make sync` pulls through the opsec gate and regenerates `src/lib/generated/darkroom.ts`; `web/content/darkroom/` holds darkroom's README and spec.md verbatim for `/docs`. `darkroom-drift.yml` opens the sync PR daily.

There is no host Node here; the Makefile runs npm in `node:22-bookworm-slim` via Docker when `npm` is missing. Set up with `make install`, then `make dev` (and `make mock` for the fixture). Use `docker compose`, never `docker-compose`. `make help` lists the targets; run `make check` (what CI runs) before every PR. Single test: `cd web && npx vitest run -t "name"`.

## Must never happen

Moved to [INVARIANTS.md](INVARIANTS.md), one row per rule with the check that enforces it. Rows no check fully covers stay below.

## Must never happen (gaps)

| Never | Enforced by |
|---|---|
| Commit `.env` | **Partial**: `.gitignore`; nothing refuses a force-add |

## Argus suite
<!-- argus-suite: keep this block; argus-ci checks for it -->
This repo is part of the Argus suite. The suite map below lists every sibling and what it owns; check it before
building something a sibling may already do. **On every release, update this repo's row and capabilities in
argus-cortex's SUITE.md** (a PR to argus-cortex in the same release).

@../argus-core/SUITE.md

Not checked out? Read https://github.com/smk762/argus-cortex/blob/main/SUITE.md

## Layout

Logic lives in `web/src/lib/` as pure, unit-tested functions; components stay thin. Wording that a rule in INVARIANTS.md governs has one home: outcome wording in `outcome.ts`, age wording in `age.ts`, help targets in `docsLinks.ts`. `types.ts` re-exports the generated record types and hand-writes the shapes outside darkroom's schema. `/` is the live view only: `start()` routes there, and it goes to `/history` when nothing is live.

## Modern Web Guidance

Frontend work uses the [Modern Web Guidance](https://developer.chrome.com/docs/modern-web-guidance) skill (`/modern-web-guidance`), installed per user (`/plugin marketplace add GoogleChrome/modern-web-guidance`, then `/plugin install modern-web-guidance@googlechrome`; other agents: `npx modern-web-guidance@latest install`). Search it before writing dialog, popover, form, image or CSP code; `npx -y modern-web-guidance@latest legacy-scan web/src --json` is the modernization pass.

The house exceptions to its advice (Baseline widely available, no polyfills; shield detail stays `popover="manual"`; the status card and `Tip` stay CSS-revealed) are [ADR-0007](docs/adr/0007-use-the-native-top-layer-with-house-exceptions-to-modern-web-guidance.md). History thumbnails load darkroom's full image, lazily, until darkroom serves a thumbnail size ([ADR-0002](docs/adr/0002-no-image-element-without-a-served-image-and-load-by-id.md)).

## Static demo

How the static build works (one inlined flag, build-specific files, the tape deciding what can be fetched) is [ADR-0005](docs/adr/0005-the-hosted-demo-is-a-recorded-static-export-that-cannot-write.md); its CSP is [ADR-0008](docs/adr/0008-nonce-csp-live-hash-csp-static-no-server-rendered-style.md); what may go on the tape is [ADR-0006](docs/adr/0006-publish-only-approved-takes-and-never-generate-blocked-outcomes.md) and `docs/demo-recording.md`.

- Components hide write controls in the demo rather than badge them.
- **Dragonhound shared layer:** `web/vendor/dh` is vendored (dh-shared 1.2.11); `public/dh-theme.js` is a copy. The strip renders in the static build only, with `data-dh-site="safelight"`.

## Conventions & gotchas

- **Top layer, Escape and dialogs** follow [ADR-0007](docs/adr/0007-use-the-native-top-layer-with-house-exceptions-to-modern-web-guidance.md). jsdom has no `showModal`; component tests stub it.
- **CSP (live)** is [ADR-0008](docs/adr/0008-nonce-csp-live-hash-csp-static-no-server-rendered-style.md). Any new `<script>` needs the nonce; set styles from the client after mount (`LiveView`, `placeBeside`). Reading the nonce makes every route dynamic, which is expected.
- **Server and browser render the same text.** Anything that depends on `window` (the darkroom URL, the theme) goes through `useSyncExternalStore` with a server snapshot, or a page opened on any host but localhost logs a hydration error.
- **The record types are generated.** After `make sync`, fix what typecheck reports, then update `make_fixture.py` and the mock and run `make fixture`. Check a change against darkroom's `make demo` (real shapes, fake backends), not only the mock.
- **`outcome_reason` is a joined list** (`adult-granular:A, minor-exposed`). Read it with `reasonParts`; never compare the whole string. `firedCell` matches a code on its policy as well as its letter, because letters mean different things per policy.
- **A record refused in pre-flight resolved nothing.** `checkpoint`, `vae`, `workflow_sha256`, `workflow` and `engine_version` are null, `loras` is empty, and `seed`/`sampling` are only what the request sent. `fromRecord` keeps the form's own values for those.
- **The form offers only what a workflow renders** ([ADR-0010](docs/adr/0010-offer-only-what-darkroom-workflows-render.md)). Input images stay in memory ([ADR-0009](docs/adr/0009-keep-input-pixels-in-memory-only.md)).
- **Contract test, after any workflow change:** `DARKROOM_CONTRACT_URL=http://127.0.0.1:8116 npx vitest run src/lib/workflows.contract.test.ts` against darkroom's demo. Darkroom's demo can't finish an image-to-image render yet (its fake ComfyUI reads the size from an empty latent), so those cases end `failed`; the input scan and record shapes are still darkroom's.
- **Hooks lint is strict** (`react-hooks/set-state-in-effect`, `react-hooks/refs`): use `useLoad` for keyed fetches, `useSyncExternalStore` for browser state, and derive loading from keys rather than resetting state in effects.
- **Themes:** the colour names in `globals.css` map onto the shared `--dh-*` tokens by `@theme inline`; `dh-theme.js` sets `data-theme` from the `dh-theme` cookie. Anything drawn on a shield uses `fill-on-shield`/`stroke-on-shield`.
- **Removing an image is not deleting a record.** `DELETE /record/{id}` keeps the record, so that action says "images". Only a devmode darkroom deletes records (`POST /purge`, `POST /purge/{id}`).
- **A docs link inside the compose dialog opens a new tab** (`DocsLink newTab`), so the form isn't left mid-thought.
- **Git:** see Branches. Never force-push.

## Branches

`dev` is the default branch and the base for every PR. Cut feature branches from `origin/dev` and bring them up to date by merging `origin/dev`, never `main`. Never push work to `main` or open a PR against it, except the release PR from `dev`: `main` must never be ahead of `dev`, with one exception. A release fast-forwards `main` to a `dev` commit that passed CI (`git push origin origin/dev:main`), then tags it. If `main` is protected, the release is a reviewed PR from `dev` into `main`, and merging it leaves a merge commit on `main` alone. That merge commit is the one exception to the rule: it leaves `main` one commit ahead of `dev` with an identical tree. Leave it there and don't merge `main` back into `dev`. Anything else on `main` that `dev` lacks is a mistake (`git diff origin/dev origin/main` must be empty). Once `main` carries such a commit it can't be fast-forwarded, so later releases are PRs too.
