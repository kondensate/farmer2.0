# FARM AUTOMATION — Project Status

Updated: 2026-11-30

## Baseline
- Repository: kondensate/farmer2.0; default branch: main.
- Repository was empty before implementation.
- Deployment target: GitHub Pages from root.

## Milestone 0.1 implemented
- [x] Browser entry page and responsive desktop/mobile layout.
- [x] Canvas grid world, tile selection, crop growth stages, robot rendering and zoom controls.
- [x] Game state, day clock, robot movement/direction/energy, event bus.
- [x] Catalog data for 15 crops; only carrot and potato initially unlocked.
- [x] Planting, growth, harvest, watering, fertilizing, seed shop and produce sale.
- [x] Safe restricted interpreter (no eval / Function), movement/farm commands, repeat and simple if/else, line-aware errors and instruction cap.
- [x] Starter programs, command insertion, line numbers and indentation helper.
- [x] localStorage save/load, autosave, JSON import/export.
- [x] Responsive UI and pointer-based tile selection for touch devices.
- [x] README, MIT license, initial Node test suite.

## Outstanding work
- [ ] Interpreter: expressions, boolean composition, `for`, user functions, return values, arrays, robust else-if, real variable support and debugger stepping.
- [ ] Cooperative pause/resume during code execution; currently asynchronous timer stepping on the main thread.
- [ ] Multiple robot types, individual programs, inventory capacities, upgrades and repair.
- [ ] Dynamic market, automated selling, equipment/territory purchases and production costs.
- [ ] Research currency, technology dependency graph and functional unlock effects.
- [ ] Quests, achievements, tutorial milestones and statistics dashboard.
- [ ] Rich weather, day/night, soil types, obstacles and map expansion.
- [ ] Syntax highlighting overlay, full robot detail panel, keyboard shortcuts and accessibility review.
- [ ] Pinch zoom/pan testing on physical iOS and Android.
- [ ] Browser QA, automated test run and live GitHub Pages verification.
- [ ] Original sprite and optional audio assets.

## Verification
- [x] Relative local asset paths; no project root-absolute paths.
- [x] No required runtime services or library dependencies.
- [ ] Automated tests have not been run in this GitHub-only environment.
- [ ] Browser rendering and GitHub Pages deployment not verified.
- [ ] Full completion criteria from the product brief are not yet met.

## Files
index.html; css/main.css; js/config.js; js/core/EventBus.js; js/world/World.js; js/robot/Robot.js; js/programming/Interpreter.js; js/game/Game.js; js/save/SaveManager.js; js/ui/Renderer.js; js/main.js; tests/core.test.js; README.md; LICENSE; PROJECT_STATUS.md.