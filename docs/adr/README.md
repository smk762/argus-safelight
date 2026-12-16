# Architecture decision records

argus-safelight's own decisions, one per file, in the MADR format that
[cortex ADR-0001](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0001-record-architecture-decisions.md) sets
out. Suite-wide decisions live in [argus-cortex's `docs/adr/`](https://github.com/smk762/argus-cortex/tree/dev/docs/adr);
safelight's records build on these:

- [cortex ADR-0002](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0002-share-code-through-cortex-and-talk-over-http.md):
  share code through argus-cortex; talk across repos over HTTP.
- [cortex ADR-0005](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0005-dev-is-the-default-branch-main-only-takes-releases.md):
  `dev` is the default branch; `main` only takes releases.
- [cortex ADR-0006](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0006-ci-through-argus-ci-reusable-workflows-pinned-at-v1.md):
  CI through argus-ci's reusable workflows, pinned at `@v1`.
- [cortex ADR-0007](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0007-suite-rules-catalogue-with-a-shrinking-baseline.md):
  suite-wide lint rules in argus-ci, with a per-repo baseline that only shrinks.

Start a new record from [`0000-template.md`](0000-template.md) with the next free number, and add it to this table. An
accepted ADR is never edited: a change of mind is a new ADR that supersedes it, and only the old one's `status` and
`superseded-by` change.

The records below were backfilled by an agent from `CLAUDE.md`, `spec.md` and merged PRs (#92). They stay `proposed`
until a person accepts each one.

| ADR | Title | Status | Date |
|---|---|---|---|
| [0001](0001-darkroom-decides-every-verdict-safelight-decides-none.md) | Darkroom decides every verdict; safelight shows the record and decides none | proposed | 2026-10-29 |
| [0002](0002-no-image-element-without-a-served-image-and-load-by-id.md) | Put no image element on a record darkroom did not serve, and load images by record id | proposed | 2026-10-29 |
| [0003](0003-track-darkroom-dev-at-one-recorded-commit.md) | Track argus-darkroom's `dev` at one recorded commit, and generate the record types from it | proposed | 2026-11-13 |
| [0004](0004-import-darkroom-docs-through-a-fail-closed-opsec-gate.md) | Import darkroom's docs through a fail-closed opsec gate, and render them without raw HTML | proposed | 2026-11-13 |
| [0005](0005-the-hosted-demo-is-a-recorded-static-export-that-cannot-write.md) | The hosted demo is a recorded, static export that cannot write | proposed | 2026-11-15 |
| [0006](0006-publish-only-approved-takes-and-never-generate-blocked-outcomes.md) | Publish only renders a person approved, and never generate a blocked outcome | proposed | 2026-11-15 |
| [0007](0007-use-the-native-top-layer-with-house-exceptions-to-modern-web-guidance.md) | Use the native top layer for dialogs and shield detail, and keep the house exceptions to Modern Web Guidance | proposed | 2026-11-07 |
| [0008](0008-nonce-csp-live-hash-csp-static-no-server-rendered-style.md) | A nonce CSP when live, a hash CSP when static, and no server-rendered style | proposed | 2026-11-12 |
| [0009](0009-keep-input-pixels-in-memory-only.md) | Keep input image pixels in memory only, and send them with Generate alone | proposed | 2026-11-13 |
| [0010](0010-offer-only-what-darkroom-workflows-render.md) | Offer only what darkroom's workflows render, and test it against darkroom's demo, never a GPU | proposed | 2026-11-12 |
| [0011](0011-gate-imported-images-and-refuse-raster-metadata.md) | Gate darkroom's imported images like its docs, and refuse raster metadata rather than strip it | accepted | 2026-12-03 |
| [0012](0012-read-a-rasters-container-and-refuse-any-metadata-or-unread-format.md) | Read an imported raster's container, and refuse any metadata in it or any format the gate can't read | proposed | 2026-12-06 |
| [0013](0013-publish-the-mock-on-loopback-and-the-ui-on-safelight-bind.md) | Publish the mock on loopback only, and the UI on SAFELIGHT_BIND | proposed | 2026-12-16 |

`0000-template.md` is cortex's template, not a decision; its link to ADR-0001 points at cortex's record.
