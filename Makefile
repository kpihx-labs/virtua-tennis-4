.DEFAULT_GOAL := help
PYTHON ?= python3
CONFIGS ?= configs
RUNTIME = $(PYTHON) -B scripts/pc_stream.py --configs "$(CONFIGS)"

.PHONY: help build preflight stream pc-preflight pc-stream proof check push

help:
	@printf '%s\n' 'make build        Build the Wine/DXVK/Selkies image' \
		'make preflight    Check the local installation and Vulkan' \
		'make stream       Run Virtua Tennis 4 on the loopback stream' \
		'make proof        Record a Chromium QA session in work/proofs/pc' \
		'make check        Check configs, runtime tests and repository hygiene' \
		'make push         Push main to GitLab, then GitHub'

build:
	$(RUNTIME) build

preflight pc-preflight:
	$(RUNTIME) preflight

stream pc-stream:
	$(RUNTIME) run

proof:
	$(PYTHON) -B scripts/proof_browser.py --configs "$(CONFIGS)"

check:
	$(RUNTIME) validate
	$(PYTHON) -B -m unittest discover -s tests -v
	git diff --check
	git diff --cached --check
	git check-ignore -q assets/game-data/VT4.exe
	git check-ignore -q work/proofs/pc/title.png
	test -z "$$(git ls-files assets work)"

push:
	git push gitlab main
	git push github main
