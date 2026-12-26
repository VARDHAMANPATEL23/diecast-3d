.PHONY: setup test test-slow test-e2e lint dev build

export PATH := $(HOME)/.bun/bin:$(PATH)

PYTHON := .venv/bin/python
PYTEST := .venv/bin/pytest
RUFF := .venv/bin/ruff

setup:
	cd web && bun install
	.venv/bin/pip install -r pipeline/requirements.txt

test:
	$(PYTEST) -m "not slow"
	cd web && bun run test

test-slow:
	$(PYTEST) -m slow

test-e2e:
	cd web && NODE_PATH="$(CURDIR)/web/node_modules" bunx playwright test

lint:
	$(RUFF) check pipeline
	cd web && bun run lint

dev:
	cd web && bun run dev

build:
	cd web && bun run build
