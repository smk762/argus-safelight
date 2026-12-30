# No host Node required: npm runs in the official image when `npm` isn't on PATH.
HOST_NPM := $(shell command -v npm 2>/dev/null)
DOCKER_RUN = docker run --rm -u $$(id -u):$$(id -g) -e HOME=/tmp -v $(CURDIR):/repo $(1) node:22-bookworm-slim
DOCKER_NPM = $(call DOCKER_RUN,-w /repo/web $(1)) npm
# A container sees none of the caller's environment. `-e NAME` forwards a variable when it is set and nothing when it is not.
# Docker forwards only the names listed here. A recipe that sets one of these in front of $(NPM) reaches the
# container; a name left off this list is dropped and the build falls back to its default.
WEB_ENV = -e NEXT_PUBLIC_DARKROOM_URL -e NEXT_PUBLIC_SITE_URL -e SAFELIGHT_DEV_ORIGINS -e NEXT_PUBLIC_SAFELIGHT_TAPE_URL -e SAFELIGHT_TAPE_DIR
MOCK_ENV = $(foreach name,NSFW_ALLOWED DEVMODE OLLAMA SINGGUARD NUDENET AGE STEP_MS SCAN_MS,-e MOCK_$(name))
NPM ?= $(if $(HOST_NPM),npm,$(call DOCKER_NPM,$(WEB_ENV)))
# Publish the dev server on SAFELIGHT_BIND, loopback by default, the same way `make mock` is published.
NPM_DEV ?= $(if $(HOST_NPM),npm,$(call DOCKER_NPM,-p $(SAFELIGHT_BIND):$(PORT):$(PORT) $(WEB_ENV)))
# Host node listens on SAFELIGHT_BIND. Inside the dev container next must listen on every interface or the
# published port never reaches it; the host side of that publish is still SAFELIGHT_BIND.
DEV_HOSTNAME := $(if $(HOST_NPM),$(SAFELIGHT_BIND),0.0.0.0)
# `make mock` is reached on SAFELIGHT_BIND, loopback by default: host node listens there unless MOCK_HOST is set;
# in Docker it binds every interface inside its container and is published on SAFELIGHT_BIND. Compose is stricter
# and publishes the mock on loopback only, because DEVMODE opens purge routes that have no auth.
NODE ?= $(if $(HOST_NPM),MOCK_HOST=$${MOCK_HOST:-$(SAFELIGHT_BIND)} node,$(call DOCKER_RUN,-w /repo -p $(SAFELIGHT_BIND):$(MOCK_PORT):$(MOCK_PORT) -e MOCK_PORT=$(MOCK_PORT) -e MOCK_HOST=0.0.0.0 $(MOCK_ENV)) node)
UV ?= uv
PORT ?= 3097
MOCK_PORT ?= 8106
SAFELIGHT_BIND ?= 127.0.0.1

.PHONY: help install dev mock fixture sync wire build test test-scripts lint check clean tape-sample sample-tape tape pages shared-check browser-check

help:  ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-10s\033[0m %s\n", $$1, $$2}'

install:  ## Web dependencies
	cd web && $(NPM) ci

dev:  ## next dev on :$(PORT), calling darkroom at NEXT_PUBLIC_DARKROOM_URL (default http://localhost:8106)
	cd web && $(NPM_DEV) run dev -- --hostname $(DEV_HOSTNAME) --port $(PORT)

mock:  ## Serve the fixture as a darkroom on :$(MOCK_PORT) (no GPU)
	$(NODE) scripts/mock_darkroom.mjs

fixture:  ## Redraw the committed fixture records and images (needs uv)
	$(UV) run scripts/make_fixture.py

sync:  ## Move to darkroom's dev HEAD: schema, wire types, docs, then re-record the fixture (network; needs uv)
	cd web && $(NPM) run darkroom:pull
	$(MAKE) fixture

wire:  ## Regenerate the wire types from the committed schema (web/schema/pins.json)
	cd web && $(NPM) run darkroom:types

build:  ## next build
	cd web && $(NPM) run build

test:  ## vitest
	cd web && $(NPM) test

lint:  ## eslint + knip (dead code) + tsc + the darkroom sync record (docs, wire types, fixture version)
	cd web && $(NPM) run lint && $(NPM) run knip && $(NPM) run typecheck && $(NPM) run darkroom:check

test-scripts:  ## pytest over scripts/: the tape writer, the fixture's images, no committed .env (needs uv)
	$(UV) run --no-project --with pytest --with pillow pytest scripts -q

check: lint test test-scripts build  ## Everything CI runs

# ---- Static demo (safelight.dragonhound.dev): a recorded tape, served without darkroom.

PYTHON ?= python3
# Where the tape is written; the page reads it at NEXT_PUBLIC_SAFELIGHT_TAPE_URL (/data-tape by default).
TAPE_DIR ?= web/public/data-tape
DARKROOM_URL ?= http://localhost:8106
TAKES ?= docs/demo-takes.json
DARKROOM_COMMIT ?=
NOTE ?=

tape-sample:  ## The stand-in tape: fixture/ records and placeholders, labelled Sample data (needs Pillow)
	$(PYTHON) scripts/record_tape.py sample --out $(TAPE_DIR) \
		--note "The repo's fixture records with hand-written verdicts and flat-colour placeholder images, standing in until the demo set is recorded."

sample-tape:  ## The sample tape's JSON (no images) in fixture/sample-tape, which the unit tests read (needs Pillow)
	$(PYTHON) scripts/record_tape.py sample --out fixture/sample-tape --note "The repo's fixture records, as a tape for the unit tests."
	rm -rf fixture/sample-tape/images fixture/sample-tape/thumbs fixture/sample-tape/veils

tape:  ## Record TAKES against the darkroom at DARKROOM_URL (GPU host; only once the take list is approved)
	$(PYTHON) scripts/record_tape.py live --darkroom $(DARKROOM_URL) --takes $(TAKES) --out $(TAPE_DIR) \
		$(if $(DARKROOM_COMMIT),--darkroom-commit $(DARKROOM_COMMIT)) $(if $(NOTE),--note "$(NOTE)")

# The demo's origin: og:image and og:url are absolute (web/src/lib/siteMetadata.ts); unset, the share card is left out.
SITE_URL ?= https://safelight.dragonhound.dev

pages:  ## Static export (SAFELIGHT_STATIC=1) of the tape to web/out/, with a hash CSP on every page
	# SAFELIGHT_TAPE_DIR (relative to web/) is the tape page.static.tsx makes one record page per record from.
	cd web && NEXT_PUBLIC_SITE_URL=$(SITE_URL) NEXT_PUBLIC_SAFELIGHT_TAPE_URL=/$(patsubst web/public/%,%,$(TAPE_DIR)) SAFELIGHT_TAPE_DIR=$(patsubst web/%,%,$(TAPE_DIR)) $(NPM) run build:pages

shared-check:  ## The vendored Dragonhound shared layer is unedited and matches the published v1 manifest
	node web/vendor/dh/sync-shared.mjs --check . --against https://dragonhound.dev/brand/v1/manifest.json --allow-outdated

browser-check:  ## Browser check of web/out at 1440 and 390, light and dark (needs PLAYWRIGHT_DIR; SHOTS=dir for screenshots)
	$(if $(SHOTS),SHOTS=$(SHOTS)) node web/scripts/demo-e2e.mjs web/out

clean:  ## Remove build output and dependencies
	rm -rf web/node_modules web/.next web/out
