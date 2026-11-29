.PHONY: setup api ui test lint fe-check train-ml all

setup:
	python -m venv .venv
	.venv/bin/pip install -r requirements.txt
	cd frontend && npm install

api:
	python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload

ui:
	cd frontend && npm run dev

test:
	python -m pytest -q

lint:
	ruff check .

fe-check:
	cd frontend && npx tsc --noEmit && npm run build && npm test

train-ml:
	@echo "not implemented yet"

all: test lint fe-check
