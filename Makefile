## ============================================================
## Relaynest — common tasks. Run `make` to list every command.
## ============================================================

SHELL := /bin/bash
.DEFAULT_GOAL := help

# Node tooling: fall back to the newest nvm installation when the shell has no Node on its PATH.
NODE_BIN := $(shell dirname "$$(command -v node 2>/dev/null || ls -d $(HOME)/.nvm/versions/node/*/bin/node 2>/dev/null | tail -1)" 2>/dev/null)
PNPM := PATH="$(NODE_BIN):$$PATH" pnpm

COMPOSE := docker compose
PROD_COMPOSE := docker compose -f docker-compose.prod.yml
HEADLESS_COMPOSE := docker compose -f docker-compose.headless.yml

# Read a variable from .env (if any) so printed URLs match the running stack.
env_or = $(or $(shell sed -n 's/^$(1)=//p' .env 2>/dev/null | tail -1),$(2))
PROXY_PORT := $(call env_or,PROXY_PORT,80)
WEB_PORT := $(call env_or,WEB_PORT,3000)
SMTP_PORT := $(call env_or,SMTP_SUBMISSION_PORT,587)
HEADLESS_API_PORT := $(call env_or,HEADLESS_API_PORT,3333)
PORT_SUFFIX := $(if $(filter 80,$(PROXY_PORT)),,:$(PROXY_PORT))

BOLD   := $(shell printf '\033[1m')
RESET  := $(shell printf '\033[0m')
GREEN  := $(shell printf '\033[32m')
YELLOW := $(shell printf '\033[33m')
CYAN   := $(shell printf '\033[36m')
BLUE   := $(shell printf '\033[34m')

define url
	@printf '  $(CYAN)%-12s$(RESET)$(BOLD)$(BLUE)%s$(RESET)\n' "$(1)" "$(2)"
endef

define urls
	$(call url,App,http://relaynest.localhost$(PORT_SUFFIX))
	$(call url,MCP,http://mcp.relaynest.localhost$(PORT_SUFFIX)/mcp)
	$(call url,Mailpit,http://mail.relaynest.localhost$(PORT_SUFFIX))
	$(call url,SMTP,localhost:$(SMTP_PORT))
	$(call url,Direct,http://localhost:$(WEB_PORT))
	@printf '\n'
endef

##@ Local stack (Docker)

.PHONY: up
up: ## Build and start the full stack, then print its URLs
	$(COMPOSE) up -d --build --wait
	@printf '\n$(GREEN)$(BOLD)  ✓ Relaynest is running$(RESET)\n\n'
	$(urls)

.PHONY: down
down: ## Stop and remove the containers (data volumes are kept)
	$(COMPOSE) --profile '*' down --remove-orphans
	@printf '\n$(YELLOW)$(BOLD)  ✓ Relaynest stopped$(RESET)\n\n'

.PHONY: restart
restart: down up ## Restart the full stack

.PHONY: urls
urls: ## Print the local URLs
	@printf '\n'
	$(urls)

.PHONY: ps
ps: ## Show the containers and their health
	$(COMPOSE) ps

.PHONY: logs
logs: ## Follow the logs (one service: make logs s=api)
	$(COMPOSE) logs -f --tail=200 $(s)

.PHONY: shell
shell: ## Open a shell in a container (default api: make shell s=worker)
	$(COMPOSE) exec $(or $(s),api) sh

.PHONY: migrate
migrate: ## Run database migrations inside the api container
	$(COMPOSE) exec api node ace.js migration:run --force

.PHONY: stalwart
stalwart: ## Also start the optional Stalwart mailbox server
	$(COMPOSE) --profile stalwart up -d --wait stalwart

.PHONY: reset
reset: ## Stop the stack and DELETE every volume (database, mail, secrets)
	@read -r -p "This permanently deletes all local Relaynest data. Type 'yes' to continue: " answer; \
		[ "$$answer" = "yes" ] || { echo "Aborted."; exit 1; }
	$(COMPOSE) --profile '*' down --volumes --remove-orphans

##@ All-in-one image (one container with PostgreSQL and Redis)

AIO_IMAGE := relaynest-all-in-one:local
AIO_PORT ?= 3080

.PHONY: aio-up
aio-up: ## Build the all-in-one image and run it on http://localhost:3080 (AIO_PORT=…)
	docker build --target all-in-one -t $(AIO_IMAGE) .
	docker rm -f relaynest-aio >/dev/null 2>&1 || true
	docker run -d --name relaynest-aio -p 127.0.0.1:$(AIO_PORT):3000 \
		-e PUBLIC_URL=http://localhost:$(AIO_PORT) -v relaynest-aio-data:/data $(AIO_IMAGE)
	@until [ "$$(docker inspect -f '{{.State.Health.Status}}' relaynest-aio)" = healthy ]; do sleep 3; done
	@printf '\n$(GREEN)$(BOLD)  ✓ All-in-one container is running$(RESET)\n\n'
	$(call url,App,http://localhost:$(AIO_PORT))
	@printf '\n'

.PHONY: aio-down
aio-down: ## Stop the all-in-one container (the relaynest-aio-data volume is kept)
	docker rm -f relaynest-aio

.PHONY: aio-logs
aio-logs: ## Follow the all-in-one container logs
	docker logs -f --tail=200 relaynest-aio

##@ Without the web interface (API, worker, PostgreSQL, Redis)

.PHONY: headless-up
headless-up: ## Build and start Relaynest without the web interface, for a program that uses its API
	$(HEADLESS_COMPOSE) up -d --build --wait
	@printf '\n$(GREEN)$(BOLD)  ✓ Relaynest (API only) is running$(RESET)\n\n'
	$(call url,API,http://localhost:$(HEADLESS_API_PORT)/api/v1)
	$(call url,API docs,http://localhost:$(HEADLESS_API_PORT)/api/docs)
	@printf '\n  The API token is in the bootstrap volume: $(HEADLESS_COMPOSE) exec api cat /bootstrap/token\n\n'

.PHONY: headless-down
headless-down: ## Stop Relaynest without the web interface (data volumes are kept)
	$(HEADLESS_COMPOSE) down --remove-orphans

##@ Development (Node on the host)

.PHONY: install
install: ## Install dependencies and build the shared packages
	$(PNPM) install
	$(PNPM) turbo run build --filter=./packages/*

.PHONY: infra
infra: ## Start only PostgreSQL, Redis and Mailpit for `make dev`
	$(COMPOSE) up -d --wait postgres redis mailpit

.PHONY: dev
dev: infra ## Run every app in watch mode on the host
	$(PNPM) dev

.PHONY: docs
docs: ## Serve the documentation site with hot reload (http://localhost:5174/relaynest/)
	$(PNPM) --filter @relaynest/docs dev

.PHONY: worker
worker: ## Run the background worker on the host
	$(PNPM) --filter @relaynest/api worker

##@ Quality

.PHONY: lint
lint: ## Lint every workspace
	$(PNPM) lint

.PHONY: typecheck
typecheck: ## Type-check every workspace
	$(PNPM) typecheck

.PHONY: test
test: ## Unit tests (packages, SMTP gateway, MCP)
	$(PNPM) test

.PHONY: test-api
test-api: infra ## API integration and security tests (PostgreSQL + Redis)
	cd apps/api && { [ -f .env.test ] || cp .env.test.example .env.test; } && PATH="$(NODE_BIN):$$PATH" node ace test

.PHONY: e2e
e2e: ## Workflow end-to-end tests against a running stack
	$(PNPM) test:e2e

.PHONY: ui
ui: ## Playwright UI tests against a running stack
	$(PNPM) test:ui

.PHONY: check
check: lint typecheck test ## Everything CI runs before integration tests

##@ Production (published images)

.PHONY: prod-up
prod-up: ## Pull the published images and start them
	$(PROD_COMPOSE) pull
	$(PROD_COMPOSE) up -d --wait

.PHONY: prod-down
prod-down: ## Stop the production stack (data volumes are kept)
	$(PROD_COMPOSE) down

.PHONY: backup
backup: ## Back up the database into ./backups
	sh infrastructure/scripts/db-backup.sh

.PHONY: restore
restore: ## Restore a backup directory (make restore f=backups/<dir>)
	sh infrastructure/scripts/db-restore.sh $(f)

##@ Help

.PHONY: help
help: ## Show this help message
	@printf '\n$(BOLD)Usage:$(RESET) make $(CYAN)<command>$(RESET)\n'
	@awk 'BEGIN {FS = ":.*##"} \
		/^##@/ { printf "\n$(BOLD)%s$(RESET)\n", substr($$0, 5) } \
		/^[a-zA-Z0-9_-]+:.*##/ { printf "  $(CYAN)%-12s$(RESET) %s\n", $$1, $$2 }' $(MAKEFILE_LIST)
	@printf '\n'
