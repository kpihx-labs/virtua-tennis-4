.PHONY: dev build test proof check pc-preflight pc-stream

dev:
	npm run dev

build:
	npm run build

test:
	npm test

proof: build
	npm run proof

check: test proof
	git diff --check
	git diff --cached --check
	git check-ignore -q assets/game-data
	git check-ignore -q work/proofs
	python3 -B scripts/pc_stream.py --help > /dev/null

pc-preflight:
	python3 -B scripts/pc_stream.py --check

pc-stream:
	python3 -B scripts/pc_stream.py
