.PHONY: setup run api ui test lint fe-check train-ml smoke-api warmup-vision smoke-e2e all

run:
	powershell -ExecutionPolicy Bypass -File run.ps1

setup:
	python -m venv .venv
	.venv/bin/pip install -r requirements.txt
	cd frontend && npm install

api:
	python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload

api-demo:
	python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000

ui:
	cd frontend && npm run dev

test:
	python -m pytest -q

lint:
	ruff check .

fe-check:
	cd frontend && npx tsc --noEmit && npm run build && npm test

train-ml:
	python -m backend.ml.train

smoke-api:
	python -m scripts.smoke_api

warmup-vision:
	python -m backend.vision.warmup

smoke-e2e:
	python -m scripts.smoke_e2e

phone:
	python -m scripts.show_phone_url

all: test lint fe-check
