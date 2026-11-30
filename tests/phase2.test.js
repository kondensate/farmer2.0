import test from 'node:test';
import assert from 'node:assert/strict';
import { FarmSimulation } from '../js/game/FarmSimulation.js';
import { TinyPythonEngine } from '../js/programming/TinyPython.js';

test('market sales convert stored produce into coins', () => {
  const farm = new FarmSimulation();
  farm.inventory.carrot = 3;
  const before = farm.money;
  assert.match(farm.sell('carrot', 2), /sold carrot × 2 for 16 coins/i);
  assert.equal(farm.inventory.carrot, 1);
  assert.equal(farm.money, before + 16);
});

test('seed purchases charge the wallet and add seed stock', () => {
  const farm = new FarmSimulation();
  const beforeMoney = farm.money;
  const beforeSeeds = farm.inventory.seeds;
  assert.match(farm.buySeeds(5), /bought 5 seed units for 20 coins/i);
  assert.equal(farm.money, beforeMoney - 20);
  assert.equal(farm.inventory.seeds, beforeSeeds + 5);
  assert.throws(() => farm.buySeeds(100), /not enough coins/i);
});

test('sell all converts all supported produce but keeps seeds', () => {
  const farm = new FarmSimulation();
  farm.inventory.carrot = 2;
  farm.inventory.potato = 1;
  farm.inventory.wood = 1;
  farm.inventory.seeds = 17;
  const before = farm.money;
  farm.sellAll();
  assert.equal(farm.money, before + 8 * 2 + 10 + 14);
  assert.equal(farm.inventory.carrot, 0);
  assert.equal(farm.inventory.potato, 0);
  assert.equal(farm.inventory.wood, 0);
  assert.equal(farm.inventory.seeds, 17);
});

test('wallet balance survives save and restore', () => {
  const farm = new FarmSimulation();
  farm.money = 37;
  const restored = new FarmSimulation(farm.getState());
  assert.equal(restored.money, 37);
});

test('user-defined functions accept parameters and can return early', () => {
  const farm = new FarmSimulation();
  const engine = new TinyPythonEngine(farm);
  const program = [
    'def prepare(kind):',
    '    till()',
    '    plant(kind)',
    '    return',
    '    water()',
    'prepare(Entities.Potato)'
  ].join('\\n');
  const iterator = engine.run(program);
  let result = iterator.next();
  while (!result.done) {
    if (result.value.type === 'command') farm.executeAction(result.value.name, result.value.args);
    result = iterator.next();
  }
  assert.equal(farm.cell().crop.type, 'potato');
  assert.equal(farm.cell().crop.growth, 0.025);
  assert.equal(farm.actions, 2);
});

test('range accepts an explicit step and get_money reads the wallet', () => {
  const farm = new FarmSimulation();
  const engine = new TinyPythonEngine(farm);
  const program = [
    'start_cash = get_money()',
    'for i in range(0, 4, 2):',
    '    move(East)',
    'print(start_cash)'
  ].join('\\n');
  const iterator = engine.run(program);
  const logs = [];
  let result = iterator.next();
  while (!result.done) {
    if (result.value.type === 'command') farm.executeAction(result.value.name, result.value.args);
    if (result.value.type === 'log') logs.push(result.value.message);
    result = iterator.next();
  }
  assert.equal(farm.robot.x, 2);
  assert.deepEqual(logs, ['120']);
});

test('unknown function calls remain rejected during compilation', () => {
  const engine = new TinyPythonEngine(new FarmSimulation());
  assert.throws(() => engine.compile('teleport_to_moon()'), /unknown command/i);
});

test('trade commands can run from an automation script', () => {
  const farm = new FarmSimulation();
  farm.inventory.carrot = 4;
  const engine = new TinyPythonEngine(farm);
  const iterator = engine.run('sell()\\nbuy_seeds(5)');
  let result = iterator.next();
  while (!result.done) {
    if (result.value.type === 'command') farm.executeAction(result.value.name, result.value.args);
    result = iterator.next();
  }
  assert.equal(farm.inventory.carrot, 0);
  assert.equal(farm.inventory.seeds, 69);
  assert.equal(farm.money, 120 + 4 * 8 - 5 * 4);
});
