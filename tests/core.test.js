import test from 'node:test';
import assert from 'node:assert/strict';
import {parseProgram,runProgram} from '../js/programming/Interpreter.js';
import {World} from '../js/world/World.js';
import {Robot} from '../js/robot/Robot.js';
import {Game} from '../js/game/Game.js';

const stubApi=()=>({move(){},turnLeft(){},turnRight(){},plant(){},harvest(){},water(){},fertilize(){},wait(){},canHarvest(){return false},getX(){return 2},getY(){return 3},getEnergy(){return 80},getWater(){return 4},print(v){this.lastPrint=v}});
test('parses nested repeat and if/else blocks',()=>{
 const ast=parseProgram("repeat 2:\n    if can_harvest():\n        harvest()\n    else:\n        water()");
 assert.equal(ast[0].type,'repeat');assert.equal(ast[0].body[0].type,'if');assert.equal(ast[0].body[0].elseBody.length,1);
});
test('rejects unsupported while loop',()=>assert.throws(()=>parseProgram('while True:\n    move()'),/не поддерживается/i));
test('rejects malformed indentation',()=>assert.throws(()=>parseProgram('move()\n    water()'),/отступ/i));
test('executes variables and comparisons',async()=>{
 const api=stubApi();const result=await runProgram("x = get_pos_x()\nif x == 2:\n    print('ok')",api);
 assert.equal(result.variables.x,2);assert.equal(api.lastPrint,'ok');
});
test('supports else branch',async()=>{
 let watered=0;const api=stubApi();api.water=()=>watered++;
 await runProgram("if can_harvest():\n    harvest()\nelse:\n    water()",api);
 assert.equal(watered,1);
});
test('limits instruction count',async()=>{
 const api=stubApi();await assert.rejects(runProgram('repeat 1000:\n    move()',api,{maxInstructions:20}),/Лимит инструкций/);
});
test('aborts a running program',async()=>{
 const controller=new AbortController();const api=stubApi();
 const promise=runProgram('repeat 100:\n    move()',api,{signal:controller.signal,delay:1});
 controller.abort();await assert.rejects(promise,/остановлено/i);
});
test('plants and matures crop',()=>{
 const world=new World({width:1,height:1});assert.equal(world.plant(0,0,'carrot'),true);
 for(let i=0;i<30;i++){world.water(0,0);world.tick();}assert.equal(world.get(0,0).crop.ready,true);
 assert.equal(world.harvest(0,0).amount,2);
});
test('robot moves and spends energy',()=>{
 const world=new World({width:3,height:3}),robot=new Robot({x:1,y:1});
 assert.equal(robot.move(world),true);assert.equal(robot.x,2);assert.equal(robot.energy,99);
});
test('game plants crop and serializes state',()=>{
 const game=new Game();game.action('plant','carrot');assert.equal(game.seeds.carrot,11);
 assert.equal(game.serialize().version,1);assert.equal(game.serialize().robot.x,1);
});
test('sale rejects invalid amount and updates money',()=>{
 const game=new Game();game.inventory['Морковь']=3;game.sell('Морковь',2);
 assert.equal(game.money,144);assert.throws(()=>game.sell('Морковь',0),/положительным/i);
});