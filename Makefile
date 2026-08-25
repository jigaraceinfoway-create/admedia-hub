.DEFAULT_GOAL := help
SHELL := /bin/bash
COMPOSE := docker compose
COMPOSE_PROD := docker compose -f docker-compose.yml -f docker-compose.prod.yml

.PHONY: help init up down restart clean logs logs-api logs-web ps sh-api sh-web psql \
        migrate migrate-new migrate-reset seed studio \
        lint typecheck test test-int test-e2e cov check \
        fresh prod-up prod-down doctor size

help: ## Show this help
	@grep -hE '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | \
	  awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'

# ─── Setup ───────────────────────────────────────────────────────────────────

init: ## First-time setup: create .env from the example
	@test -f .env || (cp .env.example .env && echo "Created .env — review it before continuing")
	@echo "Next: make fresh"

# ─── Stack lifecycle ─────────────────────────────────────────────────────────

up: ## Start the dev stack (builds if needed)
	$(COMPOSE) up -d --build
	@echo "web  http://localhost:3000"
	@echo "api  http://localhost:3001/health"
	@echo "mail http://localhost:8025"

down: ## Stop the stack, keep data
	$(COMPOSE) down

restart: ## Restart app containers without touching data
	$(COMPOSE) restart api web

clean: ## Stop and DELETE ALL VOLUMES (destroys local data)
	@read -p "This deletes your local database. Continue? [y/N] " ok; \
	  [[ "$$ok" == "y" ]] && $(COMPOSE) down -v --remove-orphans || echo "Aborted"

fresh: ## Cold-start rebuild: clean -> up -> migrate -> seed  (the canonical smoke test)
	$(COMPOSE) down -v --remove-orphans
	$(COMPOSE) build --no-cache
	$(COMPOSE) up -d
	$(MAKE) seed
	@echo "Fresh stack ready. If this failed, local setup is broken — fix it before anything else."

ps: ## Show container status and health
	$(COMPOSE) ps

logs: ## Tail all logs
	$(COMPOSE) logs -f --tail=100

logs-api: ## Tail API logs
	$(COMPOSE) logs -f --tail=100 api

logs-web: ## Tail web logs
	$(COMPOSE) logs -f --tail=100 web

# ─── Shells ──────────────────────────────────────────────────────────────────

sh-api: ## Shell into the API container
	$(COMPOSE) exec api sh

sh-web: ## Shell into the web container
	$(COMPOSE) exec web sh

psql: ## Open psql against the local database
	$(COMPOSE) exec db psql -U $${POSTGRES_USER:-app} -d $${POSTGRES_DB:-app_dev}

# ─── Database ────────────────────────────────────────────────────────────────

migrate: ## Apply pending migrations
	$(COMPOSE) run --rm migrate

migrate-new: ## Create a migration:  make migrate-new name=add_orders_table
	@test -n "$(name)" || (echo "Usage: make migrate-new name=<snake_case_name>" && exit 1)
	$(COMPOSE) exec api pnpm --filter @app/api exec prisma migrate dev --name $(name)

migrate-reset: ## Drop and rebuild the schema from migrations (destroys data)
	$(COMPOSE) exec api pnpm --filter @app/api exec prisma migrate reset --force

seed: ## Load seed data
	$(COMPOSE) exec api pnpm --filter @app/api db:seed

studio: ## Open Prisma Studio at http://localhost:5555
	$(COMPOSE) exec api pnpm --filter @app/api exec prisma studio --port 5555

# ─── Quality gates (AGENTS.md §5.4) ──────────────────────────────────────────

lint: ## Lint (zero warnings)
	$(COMPOSE) exec api pnpm lint

typecheck: ## Type check (strict)
	$(COMPOSE) exec api pnpm typecheck

test: ## Unit tests
	$(COMPOSE) exec api pnpm test

test-int: ## Integration tests against the real database
	$(COMPOSE) exec api pnpm test:int

test-e2e: ## Playwright E2E against the running stack
	pnpm test:e2e

cov: ## Coverage report
	$(COMPOSE) exec api pnpm test:cov

check: lint typecheck test ## Everything CI runs, in CI's order

# ─── Production-like run ─────────────────────────────────────────────────────

prod-up: ## Run the production images locally behind nginx (http://localhost:8080)
	$(COMPOSE_PROD) up -d --build

prod-down: ## Stop the production-like stack
	$(COMPOSE_PROD) down

# ─── Diagnostics ─────────────────────────────────────────────────────────────

size: ## Show built image sizes
	@docker images --format '{{.Repository}}:{{.Tag}}\t{{.Size}}' | grep -E '^myapp' || echo "No images built yet"

doctor: ## Diagnose a broken local stack
	@echo "── docker ──"; docker version --format '{{.Server.Version}}' 2>/dev/null || echo "Docker not running"
	@echo "── containers ──"; $(COMPOSE) ps
	@echo "── unhealthy ──"; $(COMPOSE) ps --format json 2>/dev/null | grep -i unhealthy || echo "none"
	@echo "── .env ──"; test -f .env && echo "present" || echo "MISSING — run: make init"
	@echo "── ports ──"; for p in 3000 3001 5432 6379; do \
	  (command -v lsof >/dev/null && lsof -i :$$p >/dev/null 2>&1 && echo "  $$p in use") || true; done
	@echo "── api health ──"; curl -fsS http://localhost:3001/health || echo "  unreachable"
