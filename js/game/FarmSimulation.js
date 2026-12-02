const CROP_INFO = {
  carrot: { label: 'Carrot', icon: '🥕', growthTime: 14000, yield: 2 },
  wheat: { label: 'Wheat', icon: '🌾', growthTime: 11000, yield: 2 },
  pumpkin: { label: 'Pumpkin', icon: '🎃', growthTime: 24000, yield: 1 },
  tree: { label: 'Tree', icon: '🌳', growthTime: 36000, yield: 3 },
  grass: { label: 'Grass', icon: '🌱', growthTime: 5000, yield: 1 },
  potato: { label: 'Potato', icon: '🥔', growthTime: 17000, yield: 2 },
  tomato: { label: 'Tomato', icon: '🍅', growthTime: 19000, yield: 3 },
  corn: { label: 'Corn', icon: '🌽', growthTime: 23000, yield: 2 },
  sunflower: { label: 'Sunflower', icon: '🌻', growthTime: 26000, yield: 2 },
  cabbage: { label: 'Cabbage', icon: '🥬', growthTime: 25000, yield: 2 },
  beet: { label: 'Beet', icon: '🫜', growthTime: 22000, yield: 3 }
};

const RESOURCE_KEYS = ['carrot', 'wheat', 'potato', 'pumpkin', 'tomato', 'corn', 'sunflower', 'cabbage', 'beet', 'wood', 'hay', 'seeds'];
const CROP_BIOMES = Object.freeze({
  tomato: 'desert', corn: 'desert', sunflower: 'desert',
  cabbage: 'alpine', beet: 'alpine'
});
const BIOME_INFO = Object.freeze({
  meadow: { id: 'meadow', name: 'Meadow', subtitle: 'AUTONOMOUS AGRICULTURE ZONE', icon: '🌿', sky: 0x91a7b2, floor: 0x91a7b2, foundation: 0x68452d, soil: [0x68442d, 0x775035, 0x62402c, 0x70492e], wood: [0x80502d, 0x956039, 0x704324, 0x9b6940], rocks: 0x71818a, growth: 1 },
  desert: { id: 'desert', name: 'Sunscorch Desert', subtitle: 'ARID AGRICULTURE OUTPOST', icon: '🏜️', sky: 0xd8bd91, floor: 0xcbb184, foundation: 0x8c633d, soil: [0xa98250, 0xb8915a, 0x987345, 0xc19a60], wood: [0x956d40, 0xa57a49, 0x855c35, 0xb48a56], rocks: 0x9d8b72, growth: 0.88 },
  alpine: { id: 'alpine', name: 'Frostpine Ridge', subtitle: 'COLD-WEATHER RESEARCH SITE', icon: '❄️', sky: 0xa9bbc9, floor: 0xc4d2d9, foundation: 0x52616b, soil: [0x65727b, 0x74818a, 0x586771, 0x82909a], wood: [0x596a70, 0x6d7f84, 0x495b63, 0x788b90], rocks: 0x9baeb8, growth: 0.82 }
});

export class FarmSimulation {
  constructor(savedState = null) {
    this.size = 8;
    this.day = 1;
    this.minutes = 8 * 60;
    this.elapsed = 0;
    this.actions = 0;
    this.totalHarvested = 0;
    this.robot = { x: 0, y: 0, direction: 'North', energy: 100 };
    this.drones = [{ id: 'drone-1', name: 'Drone 01', robot: this.robot, script: '', status: 'idle' }];
    this.activeDroneId = 'drone-1';
    this.nextDroneNumber = 2;
    this.money = 120;
    this.biome = 'meadow';
    this.unlockedBiomes = ['meadow'];
    this.inventory = { carrot: 0, wheat: 0, wood: 0, hay: 0, pumpkin: 0, potato: 0, tomato: 0, corn: 0, sunflower: 0, cabbage: 0, beet: 0, seeds: 64 };
    this.unlocked = ['carrot', 'basic'];
    this.research = {
      quickGrowth: false,
      pumpkin: false,
      tree: false,
      expanded: false,
      megaExpanded: false,
      desertBiome: false,
      alpineBiome: false,
      tomato: false,
      corn: false,
      sunflower: false,
      cabbage: false,
      beet: false,
      turbo: false
    };
    this.grid = [];
    this._makeGrid();
    if (savedState) this.restore(savedState);
  }

  getDrone(id = this.activeDroneId) {
    return this.drones.find(drone => drone.id === id) || null;
  }

  setActiveDrone(id) {
    const next = this.getDrone(id);
    if (!next) throw new Error('Unknown drone: ' + id + '.');
    const current = this.getDrone(this.activeDroneId);
    if (current) current.robot = this.robot;
    this.activeDroneId = next.id;
    this.robot = next.robot;
    return next;
  }

  addDrone() {
    if (this.drones.length >= 4) throw new Error('Your fleet is full. Maximum fleet size is 4 drones.');
    const cost = 80;
    if (this.money < cost) throw new Error('Hiring a drone costs ' + cost + ' coins.');
    const occupied = new Set(this.drones.map(drone => drone.robot.x + ',' + drone.robot.y));
    const preferred = [
      [this.size - 1, 0], [0, this.size - 1], [this.size - 1, this.size - 1],
      [Math.floor(this.size / 2), 0], [0, Math.floor(this.size / 2)]
    ];
    const candidates = [...preferred];
    for (let y = 0; y < this.size; y += 1) {
      for (let x = 0; x < this.size; x += 1) candidates.push([x, y]);
    }
    const position = candidates.find(([x, y]) => !occupied.has(x + ',' + y));
    if (!position) throw new Error('No free launch tile is available.');
    const number = this.nextDroneNumber++;
    const drone = {
      id: 'drone-' + number,
      name: 'Drone ' + String(number).padStart(2, '0'),
      robot: { x: position[0], y: position[1], direction: 'North', energy: 100 },
      script: '',
      status: 'idle'
    };
    this.money -= cost;
    this.actions += 1;
    this.drones.push(drone);
    return drone.name + ' joined the fleet for ' + cost + ' coins.';
  }

  _makeGrid() {
    this.grid = [];
    for (let y = 0; y < this.size; y += 1) {
      const row = [];
      for (let x = 0; x < this.size; x += 1) {
        row.push({ ground: 'grassland', crop: null, water: 0, fertilizer: 0 });
      }
      this.grid.push(row);
    }
    const starters = [
      [2, 1, 'wheat', 1], [3, 1, 'wheat', 0.65], [5, 2, 'carrot', 1],
      [6, 2, 'carrot', 0.78], [1, 4, 'wheat', 1], [2, 4, 'wheat', 0.55],
      [6, 5, 'carrot', 0.45], [7, 6, 'tree', 0.4], [4, 6, 'wheat', 1], [0, 6, 'grass', 1], [1, 6, 'grass', 1]
    ];
    for (const [x, y, type, growth] of starters) {
      const cell = this.grid[y][x];
      cell.ground = 'soil';
      cell.crop = { type, growth, watered: 0 };
    }
  }

  cell(x = this.robot.x, y = this.robot.y) {
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= this.size || y >= this.size) {
      throw new Error('Drone is outside the farm boundary.');
    }
    return this.grid[y][x];
  }

  move(direction) {
    const dir = String(direction || this.robot.direction).replace(/^Directions\./, '');
    const delta = {
      North: [0, -1], East: [1, 0], South: [0, 1], West: [-1, 0]
    }[dir];
    if (!delta) throw new Error('Unknown direction: ' + dir);
    const nx = this.robot.x + delta[0];
    const ny = this.robot.y + delta[1];
    if (nx < 0 || ny < 0 || nx >= this.size || ny >= this.size) {
      throw new Error('Farm boundary reached at (' + this.robot.x + ', ' + this.robot.y + ').');
    }
    const blockingDrone = this.drones.find(drone =>
      drone.id !== this.activeDroneId &&
      ['running', 'complete'].includes(drone.status) &&
      drone.robot.x === nx && drone.robot.y === ny
    );
    if (blockingDrone) {
      throw new Error('Route blocked by ' + blockingDrone.name + ' at (' + nx + ', ' + ny + ').');
    }
    this.robot.x = nx;
    this.robot.y = ny;
    this.robot.direction = dir;
    this.robot.energy = Math.max(0, this.robot.energy - 0.03);
    this.actions += 1;
    return 'Drone moved ' + dir + ' → (' + nx + ', ' + ny + ')';
  }

  turnLeft() {
    const dirs = ['North', 'West', 'South', 'East'];
    this.robot.direction = dirs[(dirs.indexOf(this.robot.direction) + 1) % 4];
    this.actions += 1;
    return 'Drone turned left.';
  }

  turnRight() {
    const dirs = ['North', 'East', 'South', 'West'];
    this.robot.direction = dirs[(dirs.indexOf(this.robot.direction) + 1) % 4];
    this.actions += 1;
    return 'Drone turned right.';
  }

  till() {
    const cell = this.cell();
    if (cell.crop) throw new Error('Tile already contains ' + cell.crop.type + '.');
    if (cell.ground === 'soil') return 'Soil is already prepared.';
    cell.ground = 'soil';
    this.actions += 1;
    return 'Soil prepared.';
  }

  plant(entity) {
    const key = String(entity || 'Carrot').split('.').pop().toLowerCase();
    if (!CROP_INFO[key]) throw new Error('Unknown crop: ' + entity);
    if (key === 'pumpkin' && !this.research.pumpkin) throw new Error('Pumpkin technology is locked.');
    if (key === 'tree' && !this.research.tree) throw new Error('Tree technology is locked.');
    if (['tomato', 'corn', 'sunflower', 'cabbage', 'beet'].includes(key) && !this.research[key]) {
      throw new Error(key[0].toUpperCase() + key.slice(1) + ' seed technology is locked.');
    }
    const requiredBiome = CROP_BIOMES[key];
    if (requiredBiome && this.biome !== requiredBiome) {
      throw new Error(CROP_INFO[key].label + ' grows only in the ' + BIOME_INFO[requiredBiome].name + '.');
    }
    const cell = this.cell();
    if (cell.ground !== 'soil') throw new Error('Use till() before planting.');
    if (cell.crop) throw new Error('This tile is already occupied.');
    if (this.inventory.seeds <= 0) throw new Error('No seeds left. Harvest more crops or unlock seed production.');
    this.inventory.seeds -= 1;
    cell.crop = { type: key, growth: 0.025, watered: 0 };
    this.actions += 1;
    return 'Planted ' + key + ' at (' + this.robot.x + ', ' + this.robot.y + ').';
  }

  harvest() {
    const cell = this.cell();
    if (!cell.crop) return 'Nothing to harvest.';
    if (cell.crop.growth < 1) return 'Crop is not ready yet.';
    const crop = cell.crop;
    const info = CROP_INFO[crop.type] || CROP_INFO.carrot;
    const amount = info.yield + (cell.fertilizer > 0 ? 1 : 0);
    if (crop.type === 'tree') this.inventory.wood += amount;
    else if (crop.type === 'grass') this.inventory.hay += amount;
    else this.inventory[crop.type] = (this.inventory[crop.type] || 0) + amount;
    this.inventory.seeds += crop.type === 'tree' ? 0 : 1;
    this.totalHarvested += amount;
    cell.crop = null;
    cell.fertilizer = 0;
    this.actions += 1;
    return 'Harvested ' + crop.type + ' × ' + amount + '.';
  }

  water() {
    const cell = this.cell();
    if (!cell.crop) return 'No crop to water.';
    cell.crop.growth = Math.min(1, cell.crop.growth + 0.18);
    cell.crop.watered = 1;
    cell.water = 1;
    this.actions += 1;
    return 'Watered ' + cell.crop.type + '.';
  }

  fertilize() {
    const cell = this.cell();
    if (!cell.crop) throw new Error('There is no crop on this tile.');
    if (this.inventory.hay < 2) throw new Error('Fertilizer requires 2 hay.');
    this.inventory.hay -= 2;
    cell.crop.growth = Math.min(1, cell.crop.growth + 0.25);
    cell.fertilizer = 1;
    this.actions += 1;
    return 'Fertilizer applied.';
  }

  canHarvest() {
    const crop = this.cell().crop;
    return Boolean(crop && crop.growth >= 1);
  }

  getEntityType() {
    const crop = this.cell().crop;
    return crop ? 'Entities.' + crop.type[0].toUpperCase() + crop.type.slice(1) : 'Entities.None';
  }

  getGroundType() {
    return this.cell().ground === 'soil' ? 'Grounds.Soil' : 'Grounds.Grassland';
  }

  getWorldSize() {
    return this.size;
  }

  numItems(item) {
    const name = String(item || '').split('.').pop().toLowerCase();
    if (name === 'seed' || name === 'seeds') return this.inventory.seeds;
    return Number(this.inventory[name] || 0);
  }

  executeAction(name, args = []) {
    const action = String(name);
    if (action === 'move') return this.move(args[0]);
    if (action === 'turn_left') return this.turnLeft();
    if (action === 'turn_right') return this.turnRight();
    if (action === 'till') return this.till();
    if (action === 'plant') return this.plant(args[0]);
    if (action === 'harvest') return this.harvest();
    if (action === 'water') return this.water();
    if (action === 'fertilize') return this.fertilize();
    if (action === 'sell') return this.sellAll();
    if (action === 'buy_seeds') return this.buySeeds(args[0]);
    if (action === 'do_a_flip') {
      this.actions += 1;
      return 'Drone performed a flip.';
    }
    if (action === 'clear') return 'Console cleared.';
    throw new Error('Unknown command: ' + action + '()');
  }

  update(deltaMs) {
    const dt = Math.min(100, Math.max(0, deltaMs));
    this.elapsed += dt;
    this.minutes += dt / 1600;
    if (this.minutes >= 24 * 60) {
      this.minutes -= 24 * 60;
      this.day += 1;
    }
    for (const row of this.grid) {
      for (const cell of row) {
        if (!cell.crop || cell.crop.growth >= 1) continue;
        const info = CROP_INFO[cell.crop.type] || CROP_INFO.carrot;
        const biomeBoost = this.biome === 'desert'
          ? (['tomato', 'corn', 'sunflower'].includes(cell.crop.type) ? 1.2 : 0.82)
          : this.biome === 'alpine'
            ? (['cabbage', 'beet'].includes(cell.crop.type) ? 1.18 : 0.78)
            : 1;
        const boost = (this.research.quickGrowth ? 1.35 : 1) * biomeBoost * (cell.water > 0 ? 1.7 : 1);
        cell.crop.growth = Math.min(1, cell.crop.growth + dt / info.growthTime * boost);
        if (cell.water > 0) {
          cell.water = Math.max(0, cell.water - dt / (this.biome === 'desert' ? 8000 : 12000));
        }
      }
    }
    for (const drone of this.drones) {
      drone.robot.energy = Math.min(100, drone.robot.energy + dt / 2500);
    }
  }

  researchList() {
    return [
      { id: 'quickGrowth', title: 'Growth regulator', icon: '✦', description: 'Crops grow 35% faster in every biome.', cost: { hay: 8, carrot: 8 } },
      { id: 'pumpkin', title: 'Pumpkin cultivation', icon: '🎃', description: 'Unlock pumpkin seeds and a new crop.', cost: { carrot: 15, wheat: 8 } },
      { id: 'tree', title: 'Tree nursery', icon: '🌳', description: 'Plant trees and harvest wood.', cost: { carrot: 10, wheat: 10 } },
      { id: 'tomato', title: 'Tomato genetics', icon: '🍅', description: 'Unlock a fast, high-yield desert crop.', cost: { carrot: 8, wheat: 8 } },
      { id: 'corn', title: 'Drought-resistant corn', icon: '🌽', description: 'Unlock corn, adapted to hot dry fields.', cost: { wheat: 10, potato: 6 } },
      { id: 'sunflower', title: 'Sunflower cultivation', icon: '🌻', description: 'Unlock a valuable sun-loving crop.', cost: { wheat: 12, carrot: 8 } },
      { id: 'cabbage', title: 'Cold-season cabbage', icon: '🥬', description: 'Unlock a hardy crop for alpine plots.', cost: { hay: 8, potato: 6 } },
      { id: 'beet', title: 'Root crop selection', icon: '🫜', description: 'Unlock nutritious alpine beets.', cost: { carrot: 8, wheat: 6 } },
      { id: 'desertBiome', title: 'Desert expedition', icon: '🏜️', description: 'Unlock Sunscorch Desert and its warm growing conditions.', cost: { carrot: 12, wheat: 12 } },
      { id: 'alpineBiome', title: 'Alpine expedition', icon: '❄️', description: 'Unlock Frostpine Ridge and cold-weather growing.', cost: { wood: 8, pumpkin: 3 } },
      { id: 'turbo', title: 'Rotor tuning', icon: '⚡', description: 'Improve drone movement energy and execution speed.', cost: { wood: 8, wheat: 10 } },
      { id: 'expanded', title: 'Farm expansion', icon: '▦', description: 'Expand the farm from 8×8 to 10×10 tiles.', cost: { wood: 12, hay: 18 } },
      { id: 'megaExpanded', title: 'Frontier plots', icon: '🏡', description: 'Expand the farm again, from 10×10 to 12×12 tiles.', cost: { wood: 20, hay: 24, wheat: 12 } }
    ];
  }

  unlock(id) {
    const tech = this.researchList().find(item => item.id === id);
    if (!tech) throw new Error('Unknown research.');
    if (this.research[id]) throw new Error('Technology already unlocked.');
    for (const [resource, amount] of Object.entries(tech.cost)) {
      if ((this.inventory[resource] || 0) < amount) throw new Error('Not enough ' + resource + '.');
    }
    for (const [resource, amount] of Object.entries(tech.cost)) this.inventory[resource] -= amount;
    this.research[id] = true;
    if (id === 'desertBiome') this.unlockedBiomes.push('desert');
    if (id === 'alpineBiome') this.unlockedBiomes.push('alpine');
    if (id === 'expanded') this.expandWorld(10);
    if (id === 'megaExpanded') this.expandWorld(12);
    return tech.title + ' unlocked.';
  }

  expandWorld(targetSize = 10) {
    const nextSize = Math.max(this.size, Math.min(16, Math.floor(targetSize)));
    this.size = nextSize;
    for (let y = 0; y < this.size; y += 1) {
      if (!this.grid[y]) this.grid[y] = [];
      for (let x = 0; x < this.size; x += 1) {
        if (!this.grid[y][x]) this.grid[y][x] = { ground: 'grassland', crop: null, water: 0, fertilizer: 0 };
      }
    }
    this.grid.length = this.size;
    for (const drone of this.drones) {
      drone.robot.x = Math.min(drone.robot.x, this.size - 1);
      drone.robot.y = Math.min(drone.robot.y, this.size - 1);
    }
  }

  getBiomeInfo() {
    return BIOME_INFO[this.biome] || BIOME_INFO.meadow;
  }

  biomeList() {
    return Object.values(BIOME_INFO).map(biome => ({
      ...biome,
      unlocked: this.unlockedBiomes.includes(biome.id),
      current: this.biome === biome.id
    }));
  }

  switchBiome(id) {
    const key = String(id || '').toLowerCase();
    if (!BIOME_INFO[key]) throw new Error('Unknown biome: ' + key + '.');
    if (!this.unlockedBiomes.includes(key)) throw new Error(BIOME_INFO[key].name + ' is locked. Complete its expedition research first.');
    if (this.biome === key) return 'Already exploring ' + BIOME_INFO[key].name + '.';
    this.biome = key;
    this.actions += 1;
    return 'Travelled to ' + BIOME_INFO[key].name + '.';
  }

  marketPrices() {
    return {
      carrot: { label: 'Carrot', icon: '🥕', price: 8 },
      wheat: { label: 'Wheat', icon: '🌾', price: 6 },
      pumpkin: { label: 'Pumpkin', icon: '🎃', price: 18 },
      potato: { label: 'Potato', icon: '🥔', price: 10 },
      tomato: { label: 'Tomato', icon: '🍅', price: 15 },
      corn: { label: 'Corn', icon: '🌽', price: 14 },
      sunflower: { label: 'Sunflower', icon: '🌻', price: 19 },
      cabbage: { label: 'Cabbage', icon: '🥬', price: 16 },
      beet: { label: 'Beet', icon: '🫜', price: 13 },
      wood: { label: 'Wood', icon: '🪵', price: 14 },
      hay: { label: 'Hay', icon: '🌿', price: 2 }
    };
  }

  getMoney() {
    return this.money;
  }

  sell(resource, amount = null) {
    const key = String(resource || '').toLowerCase();
    const item = this.marketPrices()[key];
    if (!item) throw new Error('This resource cannot be sold: ' + key + '.');
    const available = Number(this.inventory[key] || 0);
    const quantity = amount == null ? available : Math.floor(Number(amount));
    if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('Sale quantity must be a positive number.');
    if (quantity > available) throw new Error('Not enough ' + key + ' in storage.');
    if (quantity === 0) throw new Error('There is nothing to sell.');
    const earned = quantity * item.price;
    this.inventory[key] = available - quantity;
    this.money += earned;
    this.actions += 1;
    return 'Sold ' + item.label.toLowerCase() + ' × ' + quantity + ' for ' + earned + ' coins.';
  }

  sellAll() {
    let earned = 0;
    let sold = 0;
    for (const [key, item] of Object.entries(this.marketPrices())) {
      const quantity = Number(this.inventory[key] || 0);
      if (quantity > 0) {
        this.inventory[key] = 0;
        earned += quantity * item.price;
        sold += quantity;
      }
    }
    if (!sold) return 'Storage is empty. Nothing to sell.';
    this.money += earned;
    this.actions += 1;
    return 'Sold ' + sold + ' items for ' + earned + ' coins.';
  }

  buySeeds(amount = 10) {
    const quantity = Math.floor(Number(amount));
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > 100) {
      throw new Error('Buy between 1 and 100 seed units at a time.');
    }
    const cost = quantity * 4;
    if (this.money < cost) throw new Error('Not enough coins. Need ' + cost + ' coins.');
    this.money -= cost;
    this.inventory.seeds += quantity;
    this.actions += 1;
    return 'Bought ' + quantity + ' seed units for ' + cost + ' coins.';
  }

  getState() {
    return {
      size: this.size, day: this.day, minutes: this.minutes, elapsed: this.elapsed, money: this.money,
      biome: this.biome, unlockedBiomes: [...this.unlockedBiomes],
      actions: this.actions, totalHarvested: this.totalHarvested,
      robot: { ...this.robot }, activeDroneId: this.activeDroneId,
      drones: this.drones.map(drone => ({
        id: drone.id, name: drone.name, robot: { ...drone.robot },
        script: drone.script || '', status: 'idle'
      })),
      inventory: { ...this.inventory },
      unlocked: [...this.unlocked], research: { ...this.research },
      grid: this.grid.map(row => row.map(cell => ({
        ground: cell.ground, crop: cell.crop ? { ...cell.crop } : null,
        water: cell.water || 0, fertilizer: cell.fertilizer || 0
      })))
    };
  }

  restore(state) {
    if (!state || !Array.isArray(state.grid) || !state.grid.length) return;
    const allowedSize = Math.max(4, Math.min(16, Number(state.size) || 8));
    this.size = allowedSize;
    this.grid = Array.from({ length: allowedSize }, (_, y) =>
      Array.from({ length: allowedSize }, (_, x) => {
        const source = state.grid[y] && state.grid[y][x];
        if (!source) return { ground: 'grassland', crop: null, water: 0, fertilizer: 0 };
        return {
          ground: source.ground === 'soil' ? 'soil' : 'grassland',
          crop: source.crop && CROP_INFO[source.crop.type] ? { ...source.crop } : null,
          water: Number(source.water) || 0, fertilizer: Number(source.fertilizer) || 0
        };
      })
    );
    this.money = Number.isFinite(Number(state.money)) ? Math.max(0, Number(state.money)) : 120;
    this.unlockedBiomes = Array.isArray(state.unlockedBiomes) ? [...new Set(['meadow', ...state.unlockedBiomes.filter(id => BIOME_INFO[id])])] : ['meadow'];
    this.biome = BIOME_INFO[state.biome] && this.unlockedBiomes.includes(state.biome) ? state.biome : 'meadow';
    this.day = Math.max(1, Number(state.day) || 1);
    this.minutes = Number(state.minutes) || 480;
    this.elapsed = Number(state.elapsed) || 0;
    this.actions = Number(state.actions) || 0;
    this.totalHarvested = Number(state.totalHarvested) || 0;
    const legacyRobot = { ...this.robot, ...(state.robot || {}) };
    legacyRobot.x = Math.max(0, Math.min(this.size - 1, Math.floor(legacyRobot.x || 0)));
    legacyRobot.y = Math.max(0, Math.min(this.size - 1, Math.floor(legacyRobot.y || 0)));
    if (Array.isArray(state.drones) && state.drones.length) {
      const usedIds = new Set();
      this.drones = state.drones.slice(0, 4).map((source, index) => {
        let id = /^drone-\d+$/.test(String(source.id || '')) ? String(source.id) : 'drone-' + (index + 1);
        if (usedIds.has(id)) id = 'drone-' + (index + 1);
        usedIds.add(id);
        const robot = { x: 0, y: 0, direction: 'North', energy: 100, ...(source.robot || {}) };
        robot.x = Math.max(0, Math.min(this.size - 1, Math.floor(Number(robot.x) || 0)));
        robot.y = Math.max(0, Math.min(this.size - 1, Math.floor(Number(robot.y) || 0)));
        robot.direction = ['North', 'East', 'South', 'West'].includes(robot.direction) ? robot.direction : 'North';
        robot.energy = Math.max(0, Math.min(100, Number(robot.energy) || 0));
        const number = Number(id.split('-')[1]) || index + 1;
        this.nextDroneNumber = Math.max(this.nextDroneNumber, number + 1);
        return {
          id, name: String(source.name || ('Drone ' + String(number).padStart(2, '0'))).slice(0, 40),
          robot, script: String(source.script || '').slice(0, 50000), status: 'idle'
        };
      });
      if (!this.drones.some(drone => drone.id === 'drone-1')) {
        this.drones.unshift({ id: 'drone-1', name: 'Drone 01', robot: legacyRobot, script: '', status: 'idle' });
        this.drones = this.drones.slice(0, 4);
      }
      this.activeDroneId = this.drones.some(drone => drone.id === state.activeDroneId)
        ? state.activeDroneId : 'drone-1';
      this.robot = this.getDrone(this.activeDroneId).robot;
    } else {
      this.robot = legacyRobot;
      this.drones = [{ id: 'drone-1', name: 'Drone 01', robot: this.robot, script: '', status: 'idle' }];
      this.activeDroneId = 'drone-1';
      this.nextDroneNumber = 2;
    }
    this.inventory = { ...this.inventory, ...(state.inventory || {}) };
    this.unlocked = Array.isArray(state.unlocked) ? state.unlocked : this.unlocked;
    this.research = { ...this.research, ...(state.research || {}) };
  }
}

export { CROP_INFO, RESOURCE_KEYS };
