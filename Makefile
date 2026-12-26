.PHONY: setup test test-slow test-e2e lint dev build

PYTHON := .venv/bin/python
PYTEST := .venv/bin/pytest
RUFF := .venv/bin/ruff

setup:
	@echo "See README.md and BUILD.md for Phase 1 system tool setup (colmap, tesseract-ocr, OpenMVS)."
	cd web && bun install
	.venv/bin/pip install -r pipeline/requirements.txt

test:
	$(PYTEST) -m "not slow"
	cd web && bun run test

test-slow:
	$(PYTEST) -m slow

test-e2e:
	cd web && bunx playwright test

lint:
	$(RUFF) check pipeline
	cd web && bun run lint

dev:
	cd web && bun run dev

build:
	cd web && bun run build
