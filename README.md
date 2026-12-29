# virtua-tennis-4 — browser-first WebGL / streaming prototype

**Status: prototype only — not an installed game, not a playable release yet.**
No Windows installer, redistributable, or proprietary content byte is committed
to Git. This repository is the **single source of truth** for a clean,
content-agnostic sports-simulation harness preserved alongside its locally
owned data pack.

## Direction

One browser-first **WebGL** prototype with an optional local **streaming
adapter** for the preserved PC game data:

- **Browser-first WebGL path (primary):** an original, deterministic,
  content-agnostic court simulation rendered in WebGL/Canvas with full
  keyboard, gamepad, and touch input; rules, courts, characters, and controls
  are supplied entirely by JSON.
- **Optional local streaming adapter:** the preserved PC `assets/game-data/`
  pack stays immutable inside this checkout and can be streamed from a local
  runtime to the same browser surface when a compatible host runtime is
  available. The browser never claims to execute legacy x86/DirectX binaries
  natively in WebAssembly.

Both paths share one JSON control plane. The same codebase runs across Linux,
Windows, macOS, and any static web host (cross-infra) with no per-PC install
step for the browser path.

## Guiding principles

- **Browser-first, cross-platform.** Rendering, input, localization, and
  overlays target the browser; headless/browser verification is preferred over
  platform-specific native launchers.
- **Zero external disk dependency.** All owned data lives inside the gitignored
  `assets/` directory of this checkout. No path outside the repo is required.
- **100% content-agnostic.** No player names, court names, tournament rules,
  key bindings, or content strings are hardcoded in code. Everything is driven
  by versioned JSON manifests.
- **100% JSON-customizable.** Rules, courts, controls, presentation, i18n,
  and runtime behaviour are all portable JSON documents.
- **Never commit heavy assets.** `assets/`, `work/`, and `target/` are
  gitignored.

## Owned assets & Gdrive bootstrap (read-only)

The preserved game data (~3.0 GiB, 19 files, dominated by `resource.bin` and
`resource.1.bin`) is mirrored on Gdrive. `_Redist/`, `unins000.exe`,
`unins000.dat`, and `*.bak` were deliberately excluded. **None of it is
committed.**

- **Read-only Gdrive share link (folder):**
  <https://drive.google.com/open?id=1b6FSwbz7AfOs330lpIpvoFVSkdeVHSOj>
  (anyone with the link can view; no edit access)

Bootstrap on a fresh clone (requires `rclone` with a configured `gdrive`
remote):

```sh
# From the repo root
mkdir -p assets/game-data
HOME=/home/kpihx rclone copy \
  "gdrive:Labs/KpihX-Labs/Games/virtua-tennis-4/assets/" \
  assets/ --transfers 8
```

Or download the folder through the read-only share link above and place its
contents in `assets/`. Nothing in git depends on an external game directory.

## 100% JSON-customizable roadmap

| Domain | JSON document | Responsibility |
|---|---|---|
| Core | `config/core.json` | runtime mode, fixed timestep, asset root, save policy |
| Rules | `config/rules.json` | scoring, sets, tiebreaks, serves, stamina, fault policy |
| Courts | `config/courts.json` | surface, dimensions, net, bounce/friction coefficients |
| Controls | `config/controls.json` | keyboard / gamepad / touch bindings, swing calibration |
| Display | `config/display.json` | camera, resolution, scaling, post effects, overlays |
| i18n | `config/i18n.json` | UI catalogues, canonical IDs, explicit fallback chain |

Milestones:

1. Strict, versioned JSON schema + validator for all domains above with
   zero hardcoded content identifiers.
2. Deterministic fixed-step WebGL court simulation driven by `rules.json` and
   `courts.json`: serve, rally, swing timing, stamina, scoring, and match flow.
3. High-craft browser presentation: responsive canvas, crisp scaling,
   fullscreen, accessible HUD, touch controls, synthesized audio, browser-side
   settings persistence.
4. Optional local streaming adapter for the immutable `assets/game-data/`
   pack, isolated from browser-side state (no writes into `assets/`).
5. Cross-browser and cross-infra verification (Chromium, Firefox, WebKit;
   local static server and hosted deployment) with no install step.

## Mandatory visual-research note for future agents

Before implementing or changing **any** UI, court rendering, HUD, scoreboard,
overlay, theme, or responsive/touch layout, future agents **must perform
visual research** first: capture and inspect screenshots of the current build
and target visual direction (using the browser/visual tooling available in the
environment), record observations (court framing, camera angle, contrast,
typography, spacing, scoreboard legibility, touch layout) in
`research/visual-notes.md`, and only then write code. Re-run visual
verification after each UI change. Do not design UI from text alone.

## Repository layout (prototype)

```text
assets/       gitignored; locally bootstrapped immutable game-data/ (never committed)
work/         gitignored; scratch / derived state
target/       gitignored; build output
vendor/       gitignored; optional vendored web dependencies
refs/         gitignored; upstream reference material
config/       versioned, validated JSON configuration (100% customization)
research/     visual-research notes and architecture findings
scripts/      local research / QA helpers
src/          deterministic simulation + browser WebGL frontend (planned)
```

## Mirrors

- GitLab: `https://gitlab.com/kpihx-labs/games/virtua-tennis-4` (public)
- GitHub: `https://github.com/kpihx-labs/virtua-tennis-4` (public)

## License

Business Source License 1.1. Personal, noncommercial, teaching, and academic
production use is granted; the code converts to `AGPL-3.0-only` on
2030-12-29. Preserved data packs and third-party dependencies retain their own
licenses and are not redistributed by this repository.
