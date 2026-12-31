---
status: proposed
date: 2026-12-16
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [compose, security]
---

# 0013. Publish the mock on loopback only, and the UI on SAFELIGHT_BIND

## Context and problem

Compose publishes the UI on `SAFELIGHT_BIND`, which defaults to `127.0.0.1` and may be this host's LAN address so
another machine can open the page (`docker-compose.yaml`). The mock stands in for darkroom and, with `DEVMODE`, opens
purge routes that have no auth. Publishing that port on the same bind puts those routes on the LAN whenever the UI is
opened from another machine.

`make dev` inside Docker was published as `-p $(PORT):$(PORT)`, which listens on every interface the host has. The
invariant said every compose port binds `SAFELIGHT_BIND`. That one rule cannot say both "the UI may use a LAN address"
and "purge stays on loopback".

## Decision drivers

- Purge routes on the mock have no auth (`docker-compose.yaml`; `INVARIANTS.md`).
- `restart: unless-stopped` brings a crashed container back, so a process that exits to avoid a bad bind flaps and
  republishes (`docker-compose.yaml`).

## Considered options

1. **Hardcode the mock's published address to `127.0.0.1`, and publish the UI on `${SAFELIGHT_BIND:-127.0.0.1}`.**
   Chosen. `make dev` uses the same bind on the host side of its Docker publish. Inside the dev container, next
   listens on `0.0.0.0` so that published port reaches it; a host `npm` listens on `SAFELIGHT_BIND`.
2. **Refuse to start the mock unless the bind is loopback.** Not taken: `restart: unless-stopped` would keep
   republishing it through the crash.
3. **Keep the mock on `SAFELIGHT_BIND`.** Not taken: one LAN address for the UI would publish purge as well.

## Decision

Compose publishes the UI on `${SAFELIGHT_BIND:-127.0.0.1}` and the mock on `127.0.0.1` only, including when
`SAFELIGHT_BIND` is a LAN address (`docker-compose.yaml`). `make mock` follows the same rule and publishes the mock on
`127.0.0.1` only (`Makefile`), so no launch path puts unauthenticated DEVMODE purge routes on the LAN. An unset
`NEXT_PUBLIC_DARKROOM_URL` bakes `http://localhost:${MOCK_PORT:-8106}`, so the
UI's default follows the mock's port. `test_compose_bind.py` and `test_makefile_publish.py` enforce the publish
lines. The `INVARIANTS.md` row says the UI binds `SAFELIGHT_BIND` and the mock binds `127.0.0.1`.

Loopback binding limits **LAN and off-host network exposure only**; it does not by itself stop a web page open in a
browser on the same machine from reaching `http://localhost:${MOCK_PORT:-8106}` via cross-origin requests or DNS
rebinding. To address that same-machine browser threat, `scripts/mock_darkroom.mjs` enforces two checks in addition to
loopback binding:

1. `writeAllowed` rejects cross-origin `POST` and `DELETE` requests with `403` whenever `Origin` is not on the same
   host as `Host`.
2. The DEVMODE `/purge` and `/purge/<id>` routes additionally reject any request whose `Host` header is not loopback
   (`localhost`, `127.0.0.1`, `[::1]`) with `403`, blocking DNS-rebinding attacks that present a matching attacker
   `Host` and `Origin`.

## Consequences

- Good: a LAN bind for the page does not expose the mock's purge routes to other hosts on the network, and `make dev`
  is not on every interface. Cross-origin browser pages and DNS-rebinding hosts cannot invoke the mock's DEVMODE purge
  routes.
- Bad: a browser on another machine cannot call the mock at the baked `localhost` URL. Point
  `NEXT_PUBLIC_DARKROOM_URL` at a darkroom that machine can reach, or keep the browser on this host
  (`CHANGELOG.md`). Because purge routes have no per-run secret, local processes on the same host (or another page
  served from `localhost`) can still call them while `DEVMODE=1`.

## When to revisit

When the mock's purge routes require auth, or when compose grows a second published port that is not the UI.

## Sources

- `docker-compose.yaml` (the `web` and `mock-darkroom` `ports` entries).
- `INVARIANTS.md` (the compose-publish row).
- `Makefile` (`NPM_DEV`, `DEV_HOSTNAME`).
- `scripts/mock_darkroom.mjs` (`writeAllowed`, `isLoopbackHost`, `/purge` routes).
- `scripts/test_compose_bind.py`, `scripts/test_makefile_publish.py`, `scripts/test_mock_purge_host.py`.
- `CHANGELOG.md` (Unreleased).
- [argus-safelight#136](https://github.com/smk762/argus-safelight/pull/136).
