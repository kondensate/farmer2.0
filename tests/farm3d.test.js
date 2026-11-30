import test from 'node:test';
import assert from 'node:assert/strict';
import { FarmSimulation } from '../js/game/FarmSimulation.js';
import { TinyPythonEngine } from '../js/programming/TinyPython.js';

test('3D farm initializes a bounded grid and an online drone', () => {
  const farm = new FarmSimulation();
  assert.equal(farm.size, 8);
  assert.equal(farm.grid.length, 8);
  assert.equal(farm.robot.x, 0);
  assert.equal(farm.robot.y, 0);
  assert.equal(farm.cell(0, 0).ground, 'grassland');
});

test('prepared soil accepts a crop and a mature crop can be harvested', () => {
  const farm = new FarmSimulation();
  farm.till();
  farm.plant('Entities.Carrot');
  assert.equal(farm.cell().crop.type, 'carrot');
  assert.equal(farm.canHarvest(), false);
  farm.cell().crop.growth = 1;
  assert.equal(farm.canHarvest(), true);
  const result = farm.harvest();
  assert.match(result, /carrot/);
  assert.equal(farm.inventory.carrot, 2);
  assert.equal(farm.cell().crop, null);
});

test('drone movement respects the edge of the farm', () => {
  const farm = new FarmSimulation();
  farm.move('East');
  assert.equal(farm.robot.x, 1);
  assert.throws(() => {
    farm.robot.x = farm.size - 1;
    farm.move('East');
  }, /boundary/i);
});

test('the Python-like engine executes range loops and nested conditions', () => {
  const farm = new FarmSimulation();
  const engine = new TinyPythonEngine(farm);
  const iterator = engine.run(
    'for i in range(2):\n' +
    '    if get_ground_type() == Grounds.Grassland:\n' +
    '        till()\n' +
    '    move(East)'
  );
  const instructions = [];
  let result = iterator.next();
  while (!result.done) {
    instructions.push(result.value.name);
    farm.executeAction(result.value.name, result.value.args);
    result = iterator.next();
  }
  assert.deepEqual(instructions, ['till', 'move', 'till', 'move']);
  assert.equal(farm.robot.x, 2);
  assert.equal(farm.cell(0, 0).ground, 'soil');
  assert.equal(farm.cell(1, 0).ground, 'soil');
});

test('the engine handles variables, arithmetic, and conditional branches', () => {
  const farm = new FarmSimulation();
  const engine = new TinyPythonEngine(farm);
  const iterator = engine.run(
    'x = get_pos_x() + 2\n' +
    'if x == 2 and not can_harvest():\n' +
    '    till()\n' +
    'else:\n' +
    '    water()'
  );
  const first = iterator.next();
  assert.equal(first.value.name, 'till');
});

test('the interpreter rejects unsupported syntax and unknown commands', () => {
  const engine = new TinyPythonEngine(new FarmSimulation());
  assert.throws(() => engine.compile('import os'), /not unlocked/i);
  assert.throws(() => engine.compile('fly_to_moon()'), /Unknown command/i);
});

test('the instruction budget prevents an endless loop without actions', () => {
  const engine = new TinyPythonEngine(new FarmSimulation());
  engine.maxSteps = 60;
  const iterator = engine.run('while True:\n    pass');
  assert.throws(() => {
    let next = iterator.next();
    while (!next.done) next = iterator.next();
  }, /limit reached/i);
});
