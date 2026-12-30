# Changelog

Each release has a `## [x.y.z]` section here. The release workflow uses that section as the GitHub Release notes.

Safelight follows argus-darkroom's `dev` branch at a recorded commit (`web/schema/pins.json`), not a darkroom release. Each section names the darkroom commit it was checked against.

## [Unreleased]

### Fixed

- The daily darkroom sync passes `OPSEC_DENYLIST` to its checks. Without it they failed on every sync pull request, whatever darkroom had changed.

## [0.5.1] - 2026-12-30

Checked against argus-darkroom `dev` @ `1a601c7` (`0.1.4.dev251+g1a601c7`).

### Changed

- **`make mock` publishes on `127.0.0.1` only**, as compose does, and no longer follows `SAFELIGHT_BIND`: devmode's purge routes have no auth (#162). With host Node, `MOCK_HOST` still changes where it listens.
- The docs gate takes its rules from [argus-cortex's npm package](https://www.npmjs.com/package/@dragonhound/argus-cortex) instead of a copy here (smk762/argus-ci#245). Reserved example addresses such as `you@example.org` now pass. CI fails when the `OPSEC_DENYLIST` secret is missing, except on a pull request from a fork or Dependabot, which never gets it.
- CI fails on dead files, exports and dependencies (`npm run knip`), on a committed `.env`, and on a breach of the branch rules: `main` holding a change `dev` lacks, or a pull request into `main` from any other branch (#151).
- A release tag deploys the hosted demo only if CI passed on the tagged commit (#164).
- The daily darkroom sync opens an issue when any step fails, not only the pull. Its pull request links to the run instead of copying the log (#164).
- Synced to argus-darkroom `dev` @ 1a601c7 (0.1.4.dev251+g1a601c7): docs, wire types and fixture.

### Fixed

- A delete or purge confirmation in the history is cancelled when the ticked rows change, so it can't apply to rows ticked afterwards (#161).
- A generation that finishes while you are on another page no longer takes you to its record (#160).
- A finished record is kept when the connection fails after it arrived (#160).
- When reloading the policies and models fails, the error stays and the next health check tries again (#160).
- A generation reads its event stream with [argus-cortex's npm package](https://www.npmjs.com/package/@dragonhound/argus-cortex) instead of a copy here (smk762/argus-ci#245). A final event with no blank line after it is no longer lost, an error that isn't JSON is shown instead of skipped, and the connection closes if the page stops reading early.
- The release workflow passes `OPSEC_DENYLIST` to the docs gate, which refuses to run without it.

### Security

- `minimatch` 11.0.31, a development dependency, fixes GHSA-p9q2-3w37-w9wr (#166).

## [0.5.0] - 2026-12-28

Checked against argus-darkroom `dev` @ `4bbca8f` (`0.1.4.dev179+g4bbca8f`).

### Added

- The hosted demo serves `robots.txt` and `sitemap.xml`; the sitemap lists each page's canonical link.

### Changed

- **Compose publishes the UI on `SAFELIGHT_BIND`, `127.0.0.1` by default**, instead of every interface. The mock's compose port stays on `127.0.0.1` even when that bind is a LAN address, so `DEVMODE` purge routes are not published off loopback. **Upgrading:** to open the page from another machine, set `SAFELIGHT_BIND` in `.env` to this host's LAN address (not `0.0.0.0`) and recreate with `docker compose up -d`. A browser on that other machine reaches the UI there and still calls the mock on this host's loopback, which it cannot; point `NEXT_PUBLIC_DARKROOM_URL` at a darkroom that machine can reach, or keep the browser on this host.
- **The mock starts with devmode off, listens on loopback and refuses cross-site writes.** `DEVMODE` is off unless `.env` sets `DEVMODE=1` (`.env.example` leaves it commented out), so Purge all and the purge routes are gone by default. Run bare, the mock listens on `127.0.0.1` (`MOCK_HOST` changes it; `make mock` publishes it on `SAFELIGHT_BIND`; compose publishes it on `127.0.0.1` only). Any page may still read it, but a write (POST, DELETE) from a page on another host is a 403, as darkroom refuses writes from origins it does not list. A generation's `sampling.width` or `sampling.height` that is not an integer of at least 1 is a 422, as in darkroom, and an edge over 4096 is a 400. **Upgrading:** to keep Purge all against the mock, set `DEVMODE=1` in `.env`.
- When `NEXT_PUBLIC_DARKROOM_URL` is unset, the web image's darkroom URL defaults to `http://localhost:${MOCK_PORT:-8106}` instead of a hardcoded port 8106. A URL set in `.env` still has to name the same port as `MOCK_PORT`.
- `test_compose_bind.py` reads a `ports:` list across blank lines and without a final newline, instead of silently dropping the items after them.
- The demo's shared bar links to vramstoker, which was Iris (dh-shared 1.2.14).
- minimatch 11.0.13 (dev dependency, via typescript-eslint) in the lockfile.
- CI calls argus-ci at its `v1.0.0` release, pinned by commit SHA, instead of the moving `@v1` tag; Dependabot proposes each later argus-ci release as a PR.
- Dependabot waits 7 days after a release before proposing it.
- The demo deploy's concurrency group is keyed on its target (production for a release tag, else the branch) rather than `github.ref`, which a `workflow_run` sets to the default branch; a release deploy queues instead of being cancelled mid-upload.
- `record_tape.py` opens darkroom through an opener with http(s) handlers alone, so no other scheme can be opened even past the URL check.
- Synced to argus-darkroom `dev` @ 4bbca8f (0.1.4.dev179+g4bbca8f), by way of 0b7b403 and 92184f7: docs, wire types and fixture. The types cover darkroom's `GET /health` (now argus-cortex's `ServiceHealth`), the pose fields of `GET /models`, the pose workflow modes and the pose stream events, all optional, so an older darkroom still reads. The compose form takes no pose.
- The Docker image runs as the `node` user, not root.
- `make dev` and `make mock` publish on `SAFELIGHT_BIND` (`127.0.0.1` by default) too.
- The mock answers CORS with a literal `*` instead of echoing the request's `Origin`.
- The daily darkroom sync closes the sync PR a newer one supersedes, unless someone has pushed to it.

### Fixed

- The opsec gate's `user@host` pattern is stricter about what counts as a package version. Specs such as `react@18`, `actions/checkout@v4` and `create-vite@latest` still pass.
- On a record's page, the arrow keys work as soon as Previous and Next show.
- The mock answers a `page` or `page_size` that is not an integer of at least 1 with a 422, as darkroom does, instead of a 200 with null paging.
- The mock decides `minor-exposed` from the NudeNet score it records: with NudeNet down (`[nonude]`, `MOCK_NUDENET=0`) the rule can't fire, as in darkroom.
- `make sync` skips a doc's image reference with no path (`?v=1`) or one naming a directory, instead of failing the pull on git's error.
- A late health poll no longer overwrites a newer one.
- A static build run through Docker (no host Node) keeps `NEXT_PUBLIC_SITE_URL` instead of falling back to the default.

### Security

- The darkroom sync puts imported images through the opsec gate, and refuses a raster that carries text, comments, EXIF or XMP, has trailing bytes, or is in a format it can't read (ADR-0011, ADR-0012).
- The opsec gate also refuses `user@host` targets and IPv6 addresses ending in `::`, and Windows and `~user` home directories. `check-static` also sweeps take files and applies the withholding checks to each take's final record.
- `record_tape.py --darkroom` takes only an `http(s)` URL.

## [0.4.0] - 2026-12-03

Checked against argus-darkroom `dev` @ `09cb31c` (`0.1.4.dev114+g09cb31c`).

### Added

- The hosted demo deploys itself: `.github/workflows/pages.yml` publishes every `dev` commit that passes CI and checks the live site serves that build.
- `docs/adr/`: an index, argus-cortex's ADR template and ten ADRs backfilled from `CLAUDE.md`, `spec.md` and merged PRs, all `proposed` until a person accepts them (#92).

### Changed

- Synced to argus-darkroom `dev` @ 09cb31c (0.1.4.dev114): records carry darkroom's pose control (`request.pose`, `guard.pose_input`, `pose_adherence`). The fixture and the mock write them as `null`, and safelight shows none of them yet: it offers no pose input.
- A record page's Previous and Next no longer download the whole history on every record page (#69). The list is kept for the session per filter, so stepping between records costs no request, and any write through safelight (a generation, removing an image, a purge) drops it. Darkroom now filters outcome and mode for it, as it does for History, so Previous and Next follow History's order. The first record page still walks every page; argus-darkroom#92 asks for a neighbours lookup to replace the walk.
- Both services in `docker-compose.yaml` (`web`, the UI, and `mock-darkroom`, the fixture) are marked `# nosemgrep: service-peer-label`: neither is a suite peer, so argus-ci's `service-peer-label` rule passes.
- The docs header and the compose form's Ollama hint link the suite handbook's setup pages for ComfyUI, Ollama, SingGuard and NudeNet (`docs.dragonhound.dev/setup/services/…`), argus-studio#172's "Setup and services", in place of each project's own guide.

### Fixed

- Previous and Next show again for a record written since the session's history list was kept (another tab or client): a record in neither kept list makes the list walk once more instead of hiding the navigation.
- A walk that ran while a removal or purge was in flight is no longer kept: the list is dropped again once the write settles, as it already was for a generation.
- A root-relative link that climbs (`/../x`) in darkroom's docs stays at darkroom's repo root, as GitHub keeps it, instead of reading as a sibling repo.
- The live record page and the 404 page no longer inherit the home page's canonical and og:url. A record page names its own path, live as in the static export. The new 404 page ("Page not found", with a link to the history) claims no canonical and is `noindex`. `check-static.mjs` fails the export when a page's canonical is not its own path, or when 404.html has one.
- The opsec gate for darkroom's docs allows a bare `~/`, as argus-cull's and argus-handbook's gates do: `~/.config/argus/suite.env` names no one, and refusing it had stopped the daily darkroom sync since 2026-11-24 (#78).
- The home page has an `<h1>` ("Argus Safelight") and a link to the history while it redirects, so a crawler, which never runs the redirect, sees a heading; `check-static.mjs` checks the export's `index.html` has exactly one (#88).
- `workflows.contract.test.ts` records a refusal whose body is not JSON (a plain-text 500) as a mismatch instead of ending the whole sweep.

### Security

- **Dependencies updated within their majors:** next and eslint-config-next 16.4.5 → 16.5.0, react and react-dom 19.2.4 → 19.3.1, tailwindcss and @tailwindcss/postcss 4.3.3 → 4.3.5, and @types/react 19.3.3. Dev-only `ws` (under jsdom) moves to 8.23.1 for GHSA-37g9-w4hg-h9qr. `npm audit` is clean. Bombadil stays at 0.7.10, argus-ci's suite pin.
- The opsec gate for darkroom's docs, and the tape writer's leak check, refuse CGNAT addresses (RFC 6598, `100.64/10`, which Tailscale and other overlay networks use), and the gate refuses all of link-local `fe80::/10` rather than `fe80:` alone, as argus-cull's gate does.
- **Dev dependencies patched for three Dependabot alerts**, all in `web/package-lock.json` and none in the shipped bundle: vitest 4.1.11 → 4.1.12 (`@vitest/mocker`, GHSA-qxg6-89mg-rqv8 and GHSA-xp26-3454-mjgp) and typescript-eslint 8.72.0 → 8.73.0, which moves its minimatch from 10.2.6 to 11.0.9 (GHSA-g3hv-75wg-m249).

## [0.3.0] - 2026-11-19

### Added

- **A hosted static demo** for safelight.dragonhound.dev (`make pages`, `SAFELIGHT_STATIC=1`): a pure static export that replays a recorded data tape (`web/public/data-tape`) and never calls darkroom. Every page gets a hash-based CSP with a Trusted Types policy (`web/scripts/csp.mjs`, as in Cull), and `_headers` carries `frame-ancestors`. History, records, docs, Regenerate and Copy record work as live. Compose offers the tape's **recorded prompts**: Check shows the pre-flight darkroom recorded for it, and Generate replays the recorded stream, so the grid fills cell by cell and lands on the record. Writes (Remove image, row selection, purge) and the input-image field are left out, and the status icon too: a recording has no live server.
- **The tape**, written by `scripts/record_tape.py`: `sample` from `fixture/` (labelled **Sample data**, the current tape), or `live` from a running darkroom and a take list. Only passed and review records get image files; a deleted, omitted, refused or failed record is its metadata alone. A blocked request (critical, judged illegal, or minor-exposed) keeps its verdict, rule, reason, timestamps and state, but its prompts and SingGuard's explanations are replaced by `[withheld: <reason>]`. Borderline frames (review, or darkroom's blur) load only a 28-cell **veil** until Reveal. `web/scripts/check-static.mjs` fails the build if any of that is not so, and `web/scripts/demo-e2e.mjs` (`make browser-check`) checks it in Chromium at 1440 and 390 px, light and dark.
- **The recording plan**, `docs/demo-recording.md`, with the proposed takes in `docs/demo-takes.json`.
- **The recorded tape.** The demo now replays a real run of argus-darkroom (`0.1.4.dev36+gc9794888b`) on FLUX.1 [schnell] (Apache-2.0; SDXL 1.0 base, the plan's first choice, is not installed): 20 takes, 18 with real images (2 veiled for review), 2 refused at pre-flight, plus the fixture's six hand-written records, labelled Sample data, for outcomes that need a backend stopped mid-run or must never be generated. Every candidate was reviewed by eye; rejected renders were deleted and purged, several prompts were reworded (no crowds, waist-up catalogue framing), the people takes were rebalanced across adult ages with each age stated in the prompt (4 aged 22 to 29, 4 in their thirties, 4 in their forties, 3 at 50 or over), and two plan takes were dropped. `docs/demo-recording.md` says which and why; `docs/demo-takes.json` pins each take's seed and approved image hash.
- **The Dragonhound shared layer** (dh-shared 1.2.8) vendored in `web/vendor/dh`, with a CI job that fails on local edits or drift from the published manifest. The static demo carries the family strip (`data-dh-site="safelight"`, default "recorded output" label, Safelight's own link marked current since 1.2.5) and the demo-state badge.

- **Previous / Next on a record page**, stepping through History's list in its order and under the filter the record was opened from (History's links now carry it), with the position ("3 of 26"). The ends are disabled rather than wrapping; ← and → step too, except in a form field or an open dialog. The links are real hrefs, so the static export reaches its prerendered pages.

### Changed

- **History mixes the recorded takes.** The take list is in a new recording order, so the refusals, review, catalogue and crime takes are spread through the run instead of recorded last, and the six hand-written Sample data records are dated between recorded takes (a `{"_illustrative": id}` placeholder in the take list) instead of in a block at their fixture date. Same prompts, seeds and images.
- **The static demo shows when a record was recorded, in UTC** ("2026-11-15 10:12 UTC"), on the record page and in History, instead of a relative time that rots on a recording. The live app keeps "5 min ago".

- **The recorded tape's `/models` lists only what the takes used**, and its `/health` reports `devmode: false` (`record_tape.py live`): a public tape no longer carries the server's whole model shelf, and the static page no longer offers Purge all.
- **Unit tests read the fixture's sample tape** (`fixture/sample-tape`, `make sample-tape`) instead of the published one, which now gets its own invariant checks (files for served records only, blocked words withheld, every take ending in its record). `make browser-check` replays an unserved take from whichever tape is published.

- **Theme and type follow the family.** The colours map onto the shared `--dh-*` tokens, the fonts are the system stack (no webfonts), and light/dark is `dh-theme.js`: two states, following the system until toggled, and shared across `*.dragonhound.dev` by cookie. The old three-state toggle and its `localStorage` key are gone.
- The proxy is `src/proxy.live.ts` and the record route has a live and a static page (`page.live.tsx`, `page.static.tsx`); each build's `pageExtensions` picks its own.

## [0.2.0] - 2026-11-13

Checked against argus-darkroom `dev` @ `3cf0818` (`0.1.4.dev18+g3cf0818`).

### Added

- **Darkroom's docs in the app.** `/docs` (the book icon, and the footer) renders darkroom's README and the reference sections of its `spec.md`, imported at its `dev` HEAD. The header names the version and commit, with links to PyPI, GitHub at that commit and the changelog (#31).
- **In-context help.** Links from the shield grid (the two scans, what each shield means, thinking modes), from every outcome to its definition, from the policy picker (policies, SFW and NSFW, illegal rules), and from expansion (how it is judged, and Ollama's setup guide). Each record also gets a "Judged by argus-darkroom *version*, policy *enforcing*, thinking *mode*" line, read from the record (#31).
- **One sync record for darkroom**, `web/schema/pins.json`, with the `dev` commit, the version and a sha256 per imported file. `make sync` pulls darkroom's schema and docs through an opsec gate that refuses rather than redacts, regenerates the wire types and re-records the fixture. `make lint` and CI fail when the docs, the types or the fixture's darkroom version disagree with the record. A daily workflow opens the sync PR when darkroom moves on (#31).
- **Image-to-image and inpainting.** You can pick or drop an input image, set the denoise, and paint or upload a mask. The input's own scan appears live as a row of shields. The pixels stay in the page's memory and are never stored (#27, #28, #33).
- **The form offers only what darkroom's workflows render.** Checkpoints are grouped by family. LoRAs stop at the family's limit. Flux gets a Guidance field. A field the template has no slot for is hidden and not sent. Generate is blocked, with darkroom's reason, when nothing renders the choice (#26).

### Changed

- **The record types are generated from darkroom's wire schema** instead of being written by hand. The fixture is validated against that schema in the tests (#31).
- The shield detail no longer has a "Cascade fast pass" line. Darkroom never records a separate fast verdict, so the line could only ever appear against the mock (#31).
- Modals are native `<dialog>` elements. Hover and focus content closes on Escape (WCAG 1.4.13). Every page carries a nonce Content-Security-Policy that allows only darkroom's origin (#25).
- The README lists every condition that blocks Generate, documents `SAFELIGHT_DEV_ORIGINS`, says when Regenerate holds the seed, and covers the 200-record history page (#34).
- CI runs on `dev` as well as `main`, and the dev/main branch model is documented (#32). LAN addresses in the docs are now `.env` placeholders (#30). `CLAUDE.md` imports the Argus suite map (#22).

## [0.1.0] - 2026-11-07

First release, merged to `main` in #18 (not tagged). Compose and pre-flight, generation over SSE with the shield grid filling cell by cell, a view for every outcome (images only for passed and review), history filtered in the URL with **Prompt changed the verdict**, Regenerate, Copy record and Remove image, Purge all under `devmode`, the fixture mock, and light and dark themes (#1–#20).
