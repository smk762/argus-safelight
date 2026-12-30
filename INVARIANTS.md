# Invariants

What must never happen in this repo, and the check that catches it. A change that breaks a row fails the check named
beside it; read this when one fails, or when deciding where a new check belongs. [CLAUDE.md](CLAUDE.md) keeps only
what no check catches. When something slips through, add the check in code and a row here, not a rule to remember.
Test names are quoted so they survive line moves.

| Never | Enforced by |
|---|---|
| An `img`, `picture`, `canvas` or `video` for a deleted, omitted, refused or failed record (`hasImage()` is the gate) | `ResultView.test.tsx` "puts no image element in the DOM for a deleted, omitted, refused or failed record", "says a refused input image refused the attempt…"; `History.test.tsx` "marks a record whose image was removed, with no img element…" |
| Load an image by `image.path` rather than by id (`imageUrl(id)`) | `ResultView.test.tsx` "loads a served image by record id, never by path" |
| Deleted reading like omitted | `ResultView.test.tsx` "makes deleted and omitted read differently", "names the rule, policy and context on a deleted tile…" |
| An age without "MiVOLO" beside it, or an "Age" field (wording lives in `age.ts` only) | `ResultView.test.tsx` "never shows an age without MiVOLO beside it", "…the tools on a minor-exposed one" |
| Colour as a shield's only signal | `shields.test.ts` "gives every state a mark that is not a colour", "labels flagged and illegal with their letters" |
| The enforcing policy anywhere but first in a grid, or unlabelled | `shields.test.ts` "puts the enforcing policy first and labels it" |
| A ≠ badge or "Prompt changed the verdict" without two verdicts (a pending or `unchecked` cell is none) | `shields.test.ts` "flags a disagreement and a prompt that turned a green", "lists exactly the fixture records whose isolated and with-prompt cells disagree" |
| The browser deciding a verdict: reclassify a rule, compare a score to a threshold, infer a policy's mode from its name (`/policies` says `mode`; the form's blur threshold changes the request, not the display) | ESLint `no-restricted-syntax`: no `<`/`>` on a `score`/`threshold` name, no `startsWith`/`endsWith`/`includes` of `sfw`/`nsfw`/`adult`; `compose.test.ts` "refuses SFW generation without NudeNet" (and blocks nothing on a policy's name before `/policies` loads) |
| Send a value the chosen workflow has no slot for | `workflows.test.ts` "sends guidance to Flux and no negative prompt…", "sends no guidance to SDXL…", "sends clip skip above 2 only to a template that has the slot" |
| Append trigger words to the prompt in the client (darkroom does) | `compose.test.ts` "refills each LoRA's trigger words from the record, and sends them again" |
| Run `workflows.contract.test.ts` against a darkroom with a GPU (each accepted case generates) | The test's `beforeAll` reads `/health` and refuses any server without `demo: true` (darkroom ≥ argus-darkroom#66) before it sends anything; "the contract test's guard" pins the rule |
| Input pixels in browser storage, in `POST /preflight`, or in the pre-flight key | ESLint `no-restricted-globals`/`no-restricted-properties` (no `localStorage`/`sessionStorage` in `src/`); `workflows.test.ts` "sends the input and mask with Generate, and never to pre-flight or into the compared key" |
| Hand-edit `generated/darkroom.ts`, `web/schema/`, `web/content/darkroom/` or `fixture/darkroom.json` | `npm run darkroom:check` (in `make lint` and CI) against `pins.json`; `wire.test.ts` validates every fixture record against the schema |
| Import a doc or image the opsec gate refused, or redact one instead of refusing | argus-cortex's `@dragonhound/argus-cortex/opsec` (its own tests hold the rules); `darkroomSync.test.ts` "the opsec gate on imported images" (an SVG's text; a raster's EXIF, XMP, text chunks or comments, read from its container; a format the gate can't read) |
| A help link to an anchor darkroom's docs no longer have | `docsLinks.test.tsx` |
| Raw HTML in rendered markdown (`rehype-raw`, `dangerouslySetInnerHTML`) | ESLint `no-restricted-imports`, `react/no-danger`; `docsLinks.test.tsx` "render without a style attribute, raw HTML or a script…" |
| A server-rendered `style` attribute, or a script the CSP doesn't name | ESLint `react/forbid-dom-props` (a client-only exception carries a disable comment with its reason); the CSP itself (`csp.test.ts`, `staticCsp.test.ts`); `check-static.mjs` (every exported page has the CSP `<meta>`) |
| A raw hex colour class (`bg-[#…]`) instead of a theme token | ESLint `no-restricted-syntax` (`web/eslint.config.mjs`) |
| Purge controls without `health.devmode` | `History.test.tsx` "has no purge button in the DOM unless /health reports devmode", "offers to purge a single record only in devmode, and asks first"; the mock 404s `POST /purge` without `MOCK_DEVMODE` |
| "Remove images" deleting a record, or touching a row with no image | `History.test.tsx` "removes the images of the ticked rows…", "will not remove anything when no ticked row has an image…" |
| Anything but flat colour fields with a label in `fixture/` | `scripts/test_fixture_images.py` (CI `scripts`): each image is ≥95% one colour |
| An image on a tape for a record darkroom did not serve | `check-static.mjs`; `tape.test.ts` "has an image file for served records only…", `parseTape` "refuses an image file for a record darkroom did not serve" |
| Publish a render no person approved | `tape.test.ts` "serves only renders a person approved…" (every published image's hash is in `docs/demo-takes.json`) and "pins every rendered take to its approved image, or expects pre-flight to refuse it…"; `record_tape.py live` stops on a hash mismatch |
| A blocked request's words on a tape (critical, illegal anywhere, or minor-exposed) | `tape.test.ts` "withholds every blocked request's words, in the record and in its take"; `check-static.mjs`, tested by `checkStatic.test.ts` (every take file listed, the `complete` event's record withheld like tape.json's) |
| A path, private address or email on a tape, an unfiltered `/models` key, or a leak echoed to a log | `test_record_tape.py` (CI `scripts`); `check-static.mjs` |
| A failed recording destroying the last tape | `test_record_tape.py` "test_a_failed_recording_leaves_the_last_tape" |
| A write from the static demo | `static.test.ts` "makes no write" |
| Compose publishing a port on every interface, or the mock (its purge routes have no auth) on anything but loopback | `test_compose_bind.py` (CI `scripts`): the UI binds `${SAFELIGHT_BIND:-127.0.0.1}`; the mock binds `127.0.0.1` |
| Edit `web/vendor/dh` | CI `dh-shared`, `make shared-check`; `shared.test.ts` "serves the vendored script unchanged" |
| Commit `.env` | `test_no_env_file.py` (CI `scripts`): git tracks no `.env` or `.env.*` in any folder except `.env.example`, so a force-add fails too; `.gitignore` |
| `main` holding a change `dev` lacks, a PR into `main` from anything but `dev`, or a branch carrying a commit only `main` has | argus-ci's `branch-rules.yml` (CI `Branch rules`) |
