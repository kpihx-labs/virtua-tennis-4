.DEFAULT_GOAL := web
.PHONY: web check
PYTHON ?= python3
CONFIGS ?= configs
RUNTIME = $(PYTHON) -B scripts/pc_stream.py --configs "$(CONFIGS)"

web:
	exec $(RUNTIME) run $(WEB_ARGS)

check:
	$(RUNTIME) validate
	$(PYTHON) -B -m unittest discover -s tests -v
	git diff --check
	git diff --cached --check
	git check-ignore -q assets/game-data/VT4.exe
	git check-ignore -q work/proofs/pc/title.png
	test -z "$$(git ls-files assets work)"
