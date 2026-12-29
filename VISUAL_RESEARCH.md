# Mandatory visual-research note for future agents

This repository is a browser-first WebGL prototype. Before implementing or
modifying **any** visual surface — court rendering, camera framing, scoreboard
HUD, menu, overlay, theme, typography, or responsive / touch layout — future
agents **must perform visual research** first:

1. Capture and inspect screenshots of the current browser build and of any
   reference visual direction using the browser/visual tooling available in
   the environment.
2. Record observations (court geometry, camera angle, contrast, typography,
   spacing, scoreboard legibility, touch controls) in
   `research/visual-notes.md`.
3. Only then edit UI/rendering code; re-capture and visually verify at desktop
   and narrow/touch viewports afterwards.

Do not design UI from text descriptions alone, and do not assume a native
sports game's appearance. This gate applies to every future agent working in
this repository.

## Current baseline

- No browser renderer exists yet (`src/` is planned). The first visual-research
  pass must precede implementation of the initial WebGL court surface.
