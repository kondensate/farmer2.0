# FARM AUTOMATION — 3D Drone Farming

An original browser-based programming/farming game inspired by the visual language and automation loop of The Farmer Was Replaced. The project uses its own low-poly 3D models, code, UI, and implementation; it does not contain the original game's assets.

## Play

Open index.html through a local static server or publish the repository with GitHub Pages.

The 3D renderer and camera controls load from the Three.js CDN, so the first launch requires an internet connection.

## Local run

    python -m http.server 8080

Then visit http://localhost:8080.

## Current gameplay

- Low-poly 3D floating farm made from wooden framed plots, soil, crops, rocks, and a hovering animated drone.
- Orbit camera, zoom, home view, tile selection, and a responsive code window.
- Safe Python-like language with variables, arithmetic, comparisons, if / elif / else, while, stepped range loops, reusable `def` functions with parameters, and early `return`.
- Safe expression parser and interpreter. No eval() or new Function() is used.
- Drone commands: move, turn_left, turn_right, till, plant, harvest, water, fertilize, `sell()`, and `buy_seeds(amount)`.
- Market economy: sell harvested crops, wood, and hay for coins; purchase seed stock; wallet balance persists in local saves.
- Biome query: `get_biome()` returns the active region name for conditional drone scripts.
- Economy queries: `get_money()` and `num_items(item)`.
- World queries: get_pos_x, get_pos_y, get_world_size, get_ground_type, get_entity_type, can_harvest, and num_items.
- Crops: carrots, wheat, pumpkins, trees, potatoes, tomatoes, corn, sunflowers, cabbage, beets, and grass.
- Three biomes: Meadow, Sunscorch Desert, and Frostpine Ridge. Desert heat increases water loss and favors tomato, corn, and sunflower; alpine conditions favor cabbage and beet.
- Research unlocks new crop seeds, new regions, and staged farm expansions up to 12×12 tiles.
- Research unlocks, farm expansion, resource inventory, growth simulation, local saves, and JSON export.
- A starter automation script that sweeps the field in a serpentine pattern.
- Multi-drone fleet: hire up to four drones, each with its own position, battery, saved Python-like script, and execution status.
- Run one selected drone or launch all assigned programs together; the scheduler interleaves instructions and prevents active drones from occupying the same tile.
- Fleet task presets for harvesting, watering, and planting; shared crops, inventory, wallet, and research let workers cooperate.

## Controls

| Control | Action |
| --- | --- |
| Drag on the 3D world | Orbit the camera |
| Mouse wheel | Zoom |
| Click a plot | Inspect a tile |
| EXECUTE / Ctrl+Enter | Run the code |
| Pause button | Pause or resume |
| Stop button | Stop |
| Plus / minus | Zoom |
| Unlocks | Open research |

## Example program

    for row in range(get_world_size()):
        for col in range(get_world_size() - 1):
            if can_harvest():
                harvest()
            if get_ground_type() == Grounds.Grassland:
                till()
            if get_entity_type() == Entities.None:
                plant(Entities.Carrot)
            if row % 2 == 0:
                move(East)
            else:
                move(West)
        if row < get_world_size() - 1:
            move(South)

The language is intentionally a safe subset rather than CPython. User functions are procedures (they accept parameters and may use a bare `return`); return values, lists, indexing, imports, and the full Python standard library are not implemented.

## Architecture

- index.html — application shell and import map
- css/main.css — responsive HUD, editor, and overlays
- js/main.js — app orchestration, execution loop, HUD, saves
- js/scene/WorldScene.js — Three.js scene, low-poly assets, drone, camera, picking
- js/game/FarmSimulation.js — world, crops, resources, research, progression, and independent drone fleet
- js/programming/TinyPython.js — tokenizer, expression parser, block parser, interpreter
- js/ui/CodeEditor.js — editor, syntax highlighting, indentation, line numbers
- js/save/SaveManager.js — browser persistence

## Tests

Run npm test. GitHub Actions also runs the Node.js test suite on pushes and pull requests.

## Publish with GitHub Pages

In repository settings choose Pages → Deploy from a branch → main → /(root). The published build is served from `main`.

## License

MIT for this project code. Third-party dependencies remain subject to their own licenses.
