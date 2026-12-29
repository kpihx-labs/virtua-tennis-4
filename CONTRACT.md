# Runtime Contract — virtua-tennis-4

## Simulation

- The shared simulation core is the single source of truth and advances at a
  fixed timestep. Equal rules, courts, and input sequences produce equal
  serialized match state.
- Browser WebGL renders state and interpolates presentation only; it never
  decides scoring, physics outcomes, faults, or match state.
- Pause, point-end, and match-end states freeze simulation until an explicit
  action.

## Browser & streaming

- WebGL/Canvas is the primary browser frontend; all UI, input, localization,
  and overlays are browser-native and cross-platform.
- The optional streaming adapter relays the preserved local `assets/game-data/`
  runtime to the browser; the browser never executes legacy x86/DirectX
  binaries in WASM.
- Browser settings and saves are isolated; `assets/` is immutable and never
  written to by the prototype.

## JSON configuration

- Every domain in `config/` is versioned JSON validated before use: `core`,
  `rules`, `courts`, `controls`, `display`, `i18n`.
- Invalid dimensions, scoring rules, duplicate bindings, or unresolved
  references fail fast with actionable errors before a match starts.
- Unknown optional fields are ignored for forward compatibility.

## Visual research gate

- Any UI, court, HUD, overlay, typography, or theme change requires prior
  visual research (capture and inspect screenshots / references, record
  findings in `research/visual-notes.md`) and post-change visual verification.
