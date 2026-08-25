---
description: Verify the local Docker stack from a cold start against the §6.5 checklist
allowed-tools: Bash, Read, Edit, Glob, Grep
---

Run the Phase 4 verification from `AGENTS.md` §6.5. The bar is: **one command, cold machine,
working app with seed data, under five minutes.**

Config under test:
@docker-compose.yml
@docker-compose.override.yml
@Makefile

Do this:

1. `make clean` then `make fresh`. Time it and report the number.
2. `make ps` — every container `healthy`, none restarting.
3. Hit `http://localhost:3000` and `http://localhost:3001/health`. Both must respond.
4. Confirm seed data is present and the app is usable without manual DB edits.
5. Edit a source file and confirm hot reload works without a rebuild. Revert it.
6. `make logs` — report any unhandled rejection, repeated connection retry, or noisy warning.
7. `docker images` — report image sizes and flag anything unexpectedly large.
8. `docker compose exec api whoami` — must not be `root`.
9. `make down && make up` preserves data; `make clean` clears it.

When something fails, diagnose in the order given in §6.6 — service name vs `localhost`,
port already allocated, stale image, host `node_modules` shadowing the container's, layer
cache broken by copying source before installing deps, healthcheck path or `start_period`
wrong, platform mismatch on Apple Silicon, migrations racing at boot.

Fix what you find, then re-run `make fresh` to prove it. Report the before/after cold-start
time and the exact change that fixed each issue. If a failure needs a decision from me
(a new service, a version bump, a port change), stop and lay out the options.
