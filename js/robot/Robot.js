export class Robot {
  constructor(data = {}) {
    this.id = data.id || 'bot-1';
    this.name = data.name || 'Farmer Bot';
    this.x = data.x ?? 1;
    this.y = data.y ?? 1;
    this.direction = data.direction ?? 1;
    this.energy = data.energy ?? 100;
    this.maxEnergy = data.maxEnergy ?? 100;
    this.level = data.level ?? 1;
    this.inventory = data.inventory || {};
    this.program = data.program || '';
    this.status = 'idle';
    this.commands = data.commands || 0;
  }
  move(world) {
    const dirs = [[0,-1],[1,0],[0,1],[-1,0]];
    const [dx,dy] = dirs[this.direction];
    const x = this.x + dx, y = this.y + dy;
    if (!world.ensure(x,y) || this.energy < 1) return false;
    this.x = x; this.y = y; this.energy--; this.commands++;
    return true;
  }
  turnLeft() { this.direction = (this.direction + 3) % 4; this.commands++; }
  turnRight() { this.direction = (this.direction + 1) % 4; this.commands++; }
  spend(amount = 1) {
    if (!Number.isFinite(amount) || amount < 0 || this.energy < amount) return false;
    this.energy -= amount;
    this.commands++;
    return true;
  }
  add(item,amount) { this.inventory[item] = (this.inventory[item] || 0) + amount; }
  serialize() {
    return {id:this.id,name:this.name,x:this.x,y:this.y,direction:this.direction,
      energy:this.energy,maxEnergy:this.maxEnergy,level:this.level,inventory:this.inventory,
      program:this.program,commands:this.commands,status:'idle'};
  }
}