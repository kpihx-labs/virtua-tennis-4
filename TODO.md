# TODO — virtua-tennis-4 browser-first prototype

Status: **prototype, not installed**. Direction: browser-first WebGL court
simulation with an optional local streaming adapter for the preserved PC data
pack; 100% JSON-customizable rules, courts, and controls.

## Bootstrap & isolation

- [x] Copy game data into gitignored `assets/game-data/`, excluding `_Redist/`,
      `unins000.exe`, `unins000.dat`, and `*.bak` (~3.0 GiB, 19 files).
- [x] Gitignore `assets/`, `work/`, `target/`, `vendor/`, `refs/`, `AGENTS.md`.
- [x] Mirror `assets/` to
      `gdrive:Labs/KpihX-Labs/Games/virtua-tennis-4/assets/` and publish a
      read-only share link with bootstrap instructions in `README.md`.
- [x] Publish public GitLab and GitHub repos; push GitLab first, then GitHub.

## Browser-first WebGL runtime

- [ ] Deterministic fixed-step simulation in a shared core (rules, physics,
      scoring, AI) with browser WebGL as the primary renderer.
- [ ] Keyboard, gamepad, and touch input adapters with calibration via JSON.
- [ ] High-craft presentation: responsive canvas, crisp scaling, fullscreen,
      scoreboard HUD, accessible overlays, synthesized audio.
- [ ] Browser-side settings persistence; never write into `assets/`.
- [ ] Verify with a clear bootstrap diagnostic when `assets/` is absent.

## Optional local streaming adapter

- [ ] Stream the immutable `assets/game-data/` host runtime to the browser
      surface over WebRTC on loopback/LAN with no cloud relay.
- [ ] Relay keyboard/gamepad input back to the host runtime with bounded
      latency and clean disconnect handling.

## 100% JSON customization (content-agnostic)

- [ ] Rules JSON: scoring, sets, tiebreaks, serve rotation, stamina, faults.
- [ ] Courts JSON: surfaces, dimensions, net height, bounce/friction.
- [ ] Controls JSON: keyboard/gamepad/touch bindings, swing timing, presets.
- [ ] Display JSON: camera, scaling, effects, HUD placement, theme tokens.
- [ ] i18n JSON: UI catalogues, canonical IDs, explicit fallback chain.
- [ ] Strict validation with actionable errors; full config import/export.
- [ ] Keep all content payloads outside Git.

## Mandatory visual research (future agents)

- [ ] Before any UI/court/HUD work, capture and inspect browser screenshots
      and visual references; record findings in `research/visual-notes.md`.
- [ ] Re-verify visually after each UI change across desktop and touch widths.

## Verification & release gates

- [ ] Automated config, physics-determinism, and protocol smoke tests.
- [ ] Cross-browser verification (Chromium, Firefox, WebKit) and input check.
- [ ] Confirm `git status` stays clean with bootstrapped assets present.
