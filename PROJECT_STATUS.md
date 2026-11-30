# Project status — 3D rebuild

## Current build

The 3D rebuild is implemented on branch 3d-rebuild and tracked in pull request #1.

Implemented:
- Three.js low-poly scene with a raised wooden farm made from framed plots.
- Procedural crop meshes for carrots, wheat, pumpkins, trees, potatoes, and grass.
- Animated quad-rotor drone, soft shadows, orbit controls, zoom, camera reset, and tile picking.
- Dark floating code editor with line numbers, Python-like syntax coloring, indentation helpers, console, speed selection, run, pause, and stop.
- Safe, non-eval interpreter with variables, arithmetic, boolean expressions, comparisons, if/elif/else, while, and range loops.
- Drone commands and farm queries, crop growth, harvesting, planting, watering, fertilizer, inventory, research, expansion, and local saves.
- Responsive desktop/mobile layout and JSON save export.
- Node tests and JavaScript syntax checks.

## Verification

- Latest GitHub Actions checks: PASS.
- Automated tests cover the farm state, crop actions, drone bounds, interpreter loops, conditionals, arithmetic, unsupported syntax, and the instruction budget.
- JavaScript syntax checks cover the app, scene, simulation, interpreter, editor, and save manager.
- A manual browser session and live GitHub Pages deployment have not yet been verified.

## Known limitations

This is an original browser implementation inspired by the look and automation loop of The Farmer Was Replaced; it is not a copy of the proprietary game or its assets.

The language is a safe subset, not full Python. User-defined functions, lists, indexing, imports, exceptions, and the complete original game's command set are not implemented. Research and crop economy are an initial progression layer; more technology tiers, automation tools, and deeper production chains remain future work.

The generated low-poly meshes are procedural primitives rather than externally authored GLTF assets. The game requires WebGL and a network connection for the Three.js CDN on first load. The GitHub Pages URL is not considered live until Pages is enabled for the selected branch.
