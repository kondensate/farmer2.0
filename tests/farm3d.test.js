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


test('hiring a drone creates an independent robot and charges the wallet', () => {
  const farm = new FarmSimulation();
  const firstPosition = { ...farm.getDrone('drone-1').robot };
  assert.match(farm.addDrone(), /Drone 02 joined the fleet for 80 coins/i);
  assert.equal(farm.drones.length, 2);
  assert.equal(farm.money, 40);
  farm.setActiveDrone('drone-2');
  farm.move('West');
  assert.equal(farm.getDrone('drone-2').robot.x, 6);
  assert.equal(farm.getDrone('drone-1').robot.x, firstPosition.x);
  assert.equal(farm.getDrone('drone-1').robot.y, firstPosition.y);
  farm.setActiveDrone('drone-1');
  farm.move('East');
  assert.equal(farm.robot.x, 1);
  assert.equal(farm.getDrone('drone-2').robot.x, 6);
});

test('fleet size and hiring costs are enforced', () => {
  const farm = new FarmSimulation();
  farm.money = 1000;
  farm.addDrone();
  farm.addDrone();
  farm.addDrone();
  assert.equal(farm.drones.length, 4);
  assert.throws(() => farm.addDrone(), /maximum fleet size/i);
});

test('active drones cannot move into a tile occupied by another working drone', () => {
  const farm = new FarmSimulation();
  farm.addDrone();
  const other = farm.getDrone('drone-2');
  other.robot.x = 1;
  other.robot.y = 0;
  other.status = 'running';
  farm.setActiveDrone('drone-1');
  assert.throws(() => farm.move('East'), /route blocked by Drone 02/i);
});

test('drone scripts, locations and active selection survive save restoration', () => {
  const farm = new FarmSimulation();
  farm.addDrone();
  farm.getDrone('drone-1').script = 'harvest()';
  farm.getDrone('drone-2').script = 'water()';
  farm.setActiveDrone('drone-2');
  farm.move('West');
  const restored = new FarmSimulation(farm.getState());
  assert.equal(restored.drones.length, 2);
  assert.equal(restored.activeDroneId, 'drone-2');
  assert.equal(restored.robot.x, 6);
  assert.equal(restored.getDrone('drone-1').script, 'harvest()');
  assert.equal(restored.getDrone('drone-2').script, 'water()');
});

test('legacy saves without a drone array restore as a one-drone fleet', () => {
  const farm = new FarmSimulation();
  farm.move('East');
  const state = farm.getState();
  delete state.drones;
  delete state.activeDroneId;
  const restored = new FarmSimulation(state);
  assert.equal(restored.drones.length, 1);
  assert.equal(restored.robot.x, 1);
  assert.equal(restored.activeDroneId, 'drone-1');
});

test('two interpreter generators can interleave commands using separate drone contexts', () => {
  const farm = new FarmSimulation();
  farm.addDrone();
  const engine = new TinyPythonEngine(farm);
  const first = engine.run(['move(East)', 'move(East)'].join(String.fromCharCode(10)));
  const second = engine.run(['move(West)', 'move(West)'].join(String.fromCharCode(10)));

  farm.setActiveDrone('drone-1');
  let instruction = first.next().value;
  farm.executeAction(instruction.name, instruction.args);

  farm.setActiveDrone('drone-2');
  instruction = second.next().value;
  farm.executeAction(instruction.name, instruction.args);

  farm.setActiveDrone('drone-1');
  instruction = first.next().value;
  farm.executeAction(instruction.name, instruction.args);

  farm.setActiveDrone('drone-2');
  instruction = second.next().value;
  farm.executeAction(instruction.name, instruction.args);

  assert.equal(farm.getDrone('drone-1').robot.x, 2);
  assert.equal(farm.getDrone('drone-2').robot.x, 5);
});
