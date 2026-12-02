import test from 'node:test';
import assert from 'node:assert/strict';
import { FarmSimulation, CROP_INFO } from '../js/game/FarmSimulation.js';
import { TinyPythonEngine } from '../js/programming/TinyPython.js';

test('new crop catalog defines distinct growth and harvest values', () => {
  for (const crop of ['tomato', 'corn', 'sunflower', 'cabbage', 'beet']) {
    assert.ok(CROP_INFO[crop]);
    assert.ok(CROP_INFO[crop].growthTime > 0);
    assert.ok(CROP_INFO[crop].yield > 0);
  }
  assert.notEqual(CROP_INFO.tomato.growthTime, CROP_INFO.beet.growthTime);
});

test('tomatoes require both seed research and the desert biome', () => {
  const farm = new FarmSimulation();
  farm.inventory.carrot = 20;
  farm.inventory.wheat = 20;
  farm.unlock('tomato');
  farm.till();
  assert.throws(() => farm.plant('tomato'), /only in the Sunscorch Desert/i);
  farm.unlock('desertBiome');
  assert.deepEqual(farm.unlockedBiomes, ['meadow', 'desert']);
  farm.switchBiome('desert');
  farm.plant('Entities.Tomato');
  assert.equal(farm.cell().crop.type, 'tomato');
  assert.equal(farm.getBiomeInfo().name, 'Sunscorch Desert');
});

test('alpine crops are locked to the frost biome and grow there', () => {
  const farm = new FarmSimulation();
  farm.inventory.hay = 10;
  farm.inventory.potato = 8;
  farm.inventory.carrot = 8;
  farm.inventory.wheat = 6;
  farm.inventory.wood = 10;
  farm.inventory.pumpkin = 4;
  farm.unlock('cabbage');
  farm.unlock('beet');
  farm.unlock('alpineBiome');
  farm.switchBiome('alpine');
  farm.till();
  farm.plant('Entities.Cabbage');
  const before = farm.cell().crop.growth;
  farm.update(100);
  assert.ok(farm.cell().crop.growth > before);
});

test('frontier plots expand in stages and preserve existing crops', () => {
  const farm = new FarmSimulation();
  farm.inventory.wood = 40;
  farm.inventory.hay = 50;
  farm.inventory.wheat = 20;
  farm.cell(2, 1).crop.growth = 0.77;
  farm.unlock('expanded');
  assert.equal(farm.size, 10);
  assert.equal(farm.cell(2, 1).crop.growth, 0.77);
  farm.unlock('megaExpanded');
  assert.equal(farm.size, 12);
  assert.equal(farm.grid.length, 12);
  assert.equal(farm.grid[11].length, 12);
});

test('biome, unlocked regions, and expansion survive save restoration', () => {
  const farm = new FarmSimulation();
  farm.inventory.carrot = 20;
  farm.inventory.wheat = 20;
  farm.inventory.wood = 12;
  farm.inventory.hay = 18;
  farm.unlock('desertBiome');
  farm.switchBiome('desert');
  farm.unlock('expanded');
  const restored = new FarmSimulation(farm.getState());
  assert.equal(restored.biome, 'desert');
  assert.deepEqual(restored.unlockedBiomes, ['meadow', 'desert']);
  assert.equal(restored.size, 10);
  assert.equal(restored.getBiomeInfo().id, 'desert');
});

test('biome travel rejects unknown or locked locations', () => {
  const farm = new FarmSimulation();
  assert.throws(() => farm.switchBiome('alpine'), /locked/i);
  assert.throws(() => farm.switchBiome('ocean'), /unknown biome/i);
});

test('new crop outputs are accepted by the market', () => {
  const farm = new FarmSimulation();
  farm.inventory.tomato = 2;
  const before = farm.money;
  assert.match(farm.sell('tomato', 2), /sold tomato × 2/i);
  assert.equal(farm.money, before + 30);
});

test('automation code can query the active biome', () => {
  const farm = new FarmSimulation();
  farm.inventory.carrot = 20;
  farm.inventory.wheat = 20;
  farm.unlock('desertBiome');
  farm.switchBiome('desert');
  const engine = new TinyPythonEngine(farm);
  const iterator = engine.run('print(get_biome())');
  const result = iterator.next();
  assert.deepEqual(result.value, { type: 'log', line: 1, message: 'desert' });
});


test('live editor diagnostics identify a missing block on its source line', () => {
  const engine = new TinyPythonEngine(new FarmSimulation());
  const diagnostics = engine.diagnose('till()\\nif True:\\nwater()');
  assert.equal(diagnostics.length, 1);
  assert.equal(diagnostics[0].line, 2);
  assert.match(diagnostics[0].message, /indented block/i);
});

test('live editor diagnostics reject unexpected top-level indentation', () => {
  const engine = new TinyPythonEngine(new FarmSimulation());
  const diagnostics = engine.diagnose('\\n    move(East)');
  assert.equal(diagnostics[0].line, 2);
  assert.match(diagnostics[0].message, /Unexpected indentation/i);
});

test('valid nested automation code has no editor diagnostics', () => {
  const engine = new TinyPythonEngine(new FarmSimulation());
  const code = [
    'for row in range(2):',
    '    if can_harvest():',
    '        harvest()',
    '    else:',
    '        water()'
  ].join('\\n');
  assert.deepEqual(engine.diagnose(code), []);
});
