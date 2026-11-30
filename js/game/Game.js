import {CONFIG,CROPS} from '../config.js';
import {World} from '../world/World.js';
import {Robot} from '../robot/Robot.js';
import {EventBus} from '../core/EventBus.js';

export class Game {
  constructor(data) {
    this.events = new EventBus();
    this.world = data?.world ? World.from(data.world) : new World();
    this.robot = new Robot(data?.robot);
    this.money = data?.money ?? CONFIG.start.money;
    this.day = data?.day ?? 1;
    this.minute = data?.minute ?? 480;
    this.xp = data?.xp ?? 0;
    this.seeds = data?.seeds ?? {...CONFIG.start.seeds};
    this.inventory = data?.inventory ?? {};
    this.harvested = data?.harvested ?? 0;
    this.weather = data?.weather || 'clear';
    this.unlocked = data?.unlocked ?? ['carrot','potato'];
    this.research = data?.research ?? 0;
    this.workCount = data?.workCount ?? this.robot.commands ?? 0;
    this.paused = false;
    this.running = false;
    this.lastMessage = 'Ферма готова к работе.';
  }

  tick() {
    if (this.paused) return;
    this.minute += 10;
    if (this.minute >= 1440) { this.minute -= 1440; this.day++; }
    this.world.tick(this.weather);
    this.events.emit('change');
  }

  action(type, arg) {
    const tile = this.world.get(this.robot.x, this.robot.y);
    if (!tile) throw Error('Робот находится вне карты');
    if (type === 'plant') {
      if (!this.unlocked.includes(arg)) throw Error('Культура не открыта');
      if ((this.seeds[arg] || 0) < 1) throw Error('Нет семян: ' + arg);
      if (!this.robot.spend(2)) throw Error('У робота закончилась энергия');
      if (!this.world.plant(tile.x, tile.y, arg)) { this.robot.energy += 2; throw Error('Нельзя посадить здесь'); }
      this.seeds[arg]--;
      this.lastMessage = 'Посажено: ' + CROPS[arg].name;
    } else if (type === 'harvest') {
      const crop = tile.crop;
      if (!crop?.ready) throw Error('Нет готового урожая');
      if (!this.robot.spend(2)) throw Error('У робота закончилась энергия');
      const result = this.world.harvest(tile.x, tile.y);
      this.inventory[result.type] = (this.inventory[result.type] || 0) + result.amount;
      this.harvested += result.amount;
      this.xp += result.amount;
      this.lastMessage = 'Собрано ' + result.amount + ' · ' + result.type;
    } else if (type === 'water') {
      if (!this.robot.spend(1)) throw Error('У робота закончилась энергия');
      this.world.water(tile.x, tile.y);
      this.lastMessage = 'Полив выполнен';
    } else if (type === 'fertilize') {
      if (!this.world.fertilize(tile.x, tile.y)) throw Error('Удобрение уже внесено');
      if (!this.robot.spend(1)) { tile.fertilizer = 0; throw Error('У робота закончилась энергия'); }
      this.lastMessage = 'Удобрение внесено';
    } else {
      throw Error('Неизвестное игровое действие: ' + type);
    }
    this.workCount++;
    this.events.emit('change');
  }

  sell(cropName, amount) {
    if (!Number.isInteger(amount) || amount <= 0) throw Error('Количество должно быть положительным целым числом');
    if ((this.inventory[cropName] || 0) < amount) throw Error('Недостаточно товара');
    const spec = Object.values(CROPS).find(c => c.name === cropName);
    if (!spec) throw Error('Неизвестный товар');
    this.inventory[cropName] -= amount;
    this.money += spec.sell * amount;
    this.lastMessage = 'Продано ' + amount + ' · ' + cropName;
    this.events.emit('change');
  }

  buySeed(cropName, amount) {
    if (!Number.isInteger(amount) || amount <= 0) throw Error('Количество должно быть положительным целым числом');
    const crop = CROPS[cropName];
    if (!crop || !this.unlocked.includes(cropName)) throw Error('Культура недоступна');
    const cost = crop.seed * amount;
    if (this.money < cost) throw Error('Недостаточно монет');
    this.money -= cost;
    this.seeds[cropName] = (this.seeds[cropName] || 0) + amount;
    this.events.emit('change');
  }

  serialize() {
    return {
      version: 1, world: this.world.serialize(), robot: this.robot.serialize(),
      money: this.money, day: this.day, minute: this.minute, xp: this.xp,
      seeds: this.seeds, inventory: this.inventory, harvested: this.harvested,
      weather: this.weather, unlocked: this.unlocked, research: this.research,
      workCount: this.workCount
    };
  }

  static load(data) {
    if (!data || data.version !== 1 || !data.world || !data.robot) throw Error('Формат сохранения не поддерживается');
    return new Game(data);
  }
}