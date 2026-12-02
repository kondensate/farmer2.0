import { FarmSimulation } from './game/FarmSimulation.js';
import { WorldScene } from './scene/WorldScene.js';
import { TinyPythonEngine } from './programming/TinyPython.js';
import { CodeEditor } from './ui/CodeEditor.js';
import { SaveManager } from './save/SaveManager.js';

const STARTER_CODE = String.raw`for row in range(get_world_size()):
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
    if can_harvest():
        harvest()
    if get_ground_type() == Grounds.Grassland:
        till()
    if get_entity_type() == Entities.None:
        plant(Entities.Carrot)
    if row < get_world_size() - 1:
        move(South)`;

const $ = id => document.getElementById(id);
const saveManager = new SaveManager();
const saved = saveManager.load();
const simulation = new FarmSimulation(saved && saved.simulation);
const engine = new TinyPythonEngine(simulation);
const initialCode = saved && saved.code ? saved.code : STARTER_CODE;
const editor = new CodeEditor($('codeEditor'), $('lineNumbers'), $('codeHighlight'), initialCode, {
  suggestionPopup: $('autocompletePopup'),
  diagnosticBar: $('editorDiagnostics')
});
editor.setValidator(source => engine.diagnose(source));

let scene = null;
let running = false;
let paused = false;
let runToken = 0;
let selected = { x: 0, y: 0 };
let messages = [];
let lastSync = 0;
let lastHud = 0;

try {
  scene = new WorldScene($('worldViewport'), simulation, (x, y, cell) => {
    selected = { x, y };
    updateTileInspector(cell);
  });
} catch (error) {
  console.error(error);
  $('worldViewport').innerHTML = '<div style="position:absolute;inset:30% 10%;text-align:center;color:#28383e;font:12px monospace">3D VIEW UNAVAILABLE<br><br>WebGL or the Three.js CDN could not be initialized.</div>';
  $('droneStatus').textContent = '3D VIEW UNAVAILABLE';
}

function delay(ms) {
  return new Promise(resolve => window.setTimeout(resolve, ms));
}

function clockText() {
  const hour = Math.floor(simulation.minutes / 60) % 24;
  const minute = Math.floor(simulation.minutes % 60);
  return String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0');
}

function renderResources() {
  const resources = [
    ['🪙', 'money'], ['🌾', 'wheat'], ['🥕', 'carrot'], ['🥔', 'potato'],
    ['🍅', 'tomato'], ['🌽', 'corn'], ['🌻', 'sunflower'], ['🥬', 'cabbage'],
    ['🫜', 'beet'], ['🪵', 'wood'], ['🌿', 'hay'], ['🎃', 'pumpkin'], ['🌱', 'seeds']
  ];
  $('resourceBar').innerHTML = resources.map(([icon, key]) =>
    '<div class="resource-pill" title="' + key + '"><span class="resource-icon">' + icon +
    '</span><span class="resource-value">' + Number(key === 'money' ? simulation.money : simulation.inventory[key] || 0).toLocaleString('en-US') + '</span></div>'
  ).join('');
}

function updateTileInspector(cell = simulation.grid[selected.y][selected.x]) {
  const crop = cell && cell.crop;
  $('tileName').textContent = 'X: ' + selected.x + ' · Y: ' + selected.y;
  $('tileDetails').textContent = crop
    ? crop.type[0].toUpperCase() + crop.type.slice(1) + ' · ' + Math.round(crop.growth * 100) + '%'
    : (cell && cell.ground === 'soil' ? 'Prepared soil' : 'Grassland');
}

function refreshHUD() {
  renderResources();
  const biome = simulation.getBiomeInfo();
  $('worldLabelTitle').textContent = biome.name;
  $('worldSubtitle').textContent = biome.subtitle;
  $('sectorLabel').textContent = 'SECTOR · ' + biome.id.toUpperCase();
  $('dayValue').textContent = 'DAY ' + String(simulation.day).padStart(2, '0');
  $('clockValue').textContent = clockText();
  $('dronePosition').textContent = 'X ' + simulation.robot.x + ' · Y ' + simulation.robot.y;
  $('droneStatus').textContent = running ? (paused ? 'DRONE PAUSED' : 'DRONE EXECUTING') : 'DRONE ONLINE';
  $('droneStatus').style.color = running ? (paused ? '#9a753d' : '#536f39') : '';
  updateTileInspector();
}

function addConsole(message, type = 'system') {
  messages.push({ message, type });
  if (messages.length > 100) messages = messages.slice(-100);
  $('consoleOutput').innerHTML = messages.map(item =>
    '<p class="console-' + item.type + '">' + escapeHtml(item.message) + '</p>'
  ).join('');
  $('consoleOutput').scrollTop = $('consoleOutput').scrollHeight;
  $('consoleCount').textContent = messages.length + ' messages';
}

function escapeHtml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function clearConsole() {
  messages = [];
  $('consoleOutput').innerHTML = '';
  $('consoleCount').textContent = '0 messages';
}

let toastTimer = 0;
function toast(message) {
  const node = $('toast');
  node.textContent = message;
  node.classList.add('visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => node.classList.remove('visible'), 2300);
}

function persist(showToast = false) {
  const ok = saveManager.save({ simulation: simulation.getState(), code: editor.getValue() });
  $('fileState').textContent = ok ? '●' : '!';
  $('fileState').style.color = ok ? '#a6c45f' : '#e58d69';
  if (showToast) toast(ok ? 'Farm saved to this browser.' : 'Could not save. Storage may be full.');
  return ok;
}

function setExecutionState(state) {
  $('executionState').textContent = state;
  $('runButton').disabled = running;
  $('stopButton').style.opacity = running ? '1' : '.45';
  $('pauseButton').style.opacity = running ? '1' : '.45';
  $('pauseButton').textContent = paused ? '▶' : 'Ⅱ';
  $('runButton').innerHTML = running ? '<span>●</span> RUNNING' : '<span>▶</span> EXECUTE';
}

async function startProgram() {
  if (running) return;
  const code = editor.getValue();
  try {
    engine.compile(code);
  } catch (error) {
    addConsole('Syntax error: ' + error.message, 'error');
    $('executionState').textContent = 'SYNTAX ERROR';
    return;
  }
  runToken += 1;
  const token = runToken;
  const iterator = engine.run(code);
  running = true;
  paused = false;
  setExecutionState('EXECUTING');
  $('progressBar').style.width = '0%';
  addConsole('Program started.', 'success');

  try {
    while (running && token === runToken) {
      if (paused) {
        await delay(65);
        continue;
      }
      const result = iterator.next();
      if (result.done) break;
      const instruction = result.value;
      $('lineLabel').textContent = 'LINE ' + instruction.line;
      if (instruction.type === 'log') {
        addConsole(instruction.message, 'system');
        continue;
      }
      try {
        const message = simulation.executeAction(instruction.name, instruction.args);
        const isMove = instruction.name === 'move';
        if (instruction.name === 'clear') clearConsole();
        else if (!isMove || simulation.actions % 7 === 0) addConsole(message, 'system');
        if (isMove) {
          selected = { x: simulation.robot.x, y: simulation.robot.y };
          if (scene) scene.setSelection(selected.x, selected.y);
        }
        if (scene) scene.syncFromSimulation();
        $('progressBar').style.width = ((simulation.actions % (simulation.size * simulation.size)) / (simulation.size * simulation.size) * 100) + '%';
        refreshHUD();
        persist(false);
      } catch (error) {
        addConsole('Runtime error: ' + error.message, 'error');
        $('executionState').textContent = 'RUNTIME ERROR';
        break;
      }
      const speed = Number($('speedSelect').value) || 350;
      await delay(simulation.research.turbo ? Math.max(25, speed * 0.78) : speed);
    }
    if (running && token === runToken) {
      $('executionState').textContent = 'COMPLETE';
      addConsole('Program finished.', 'success');
    }
  } catch (error) {
    console.error(error);
    $('executionState').textContent = 'RUNTIME ERROR';
    addConsole(error.message, 'error');
  } finally {
    if (token === runToken) {
      running = false;
      paused = false;
      setExecutionState($('executionState').textContent === 'RUNTIME ERROR' || $('executionState').textContent === 'SYNTAX ERROR' ? 'ERROR' : $('executionState').textContent === 'COMPLETE' ? 'COMPLETE' : 'STOPPED');
      refreshHUD();
      persist(false);
    }
  }
}

function pauseProgram() {
  if (!running) return;
  paused = !paused;
  setExecutionState(paused ? 'PAUSED' : 'EXECUTING');
  addConsole(paused ? 'Execution paused.' : 'Execution resumed.', 'system');
}

function stopProgram() {
  if (!running) return;
  runToken += 1;
  running = false;
  paused = false;
  setExecutionState('STOPPED');
  addConsole('Program stopped by user.', 'system');
  persist(false);
}

function openModal(title, eyebrow, html) {
  $('modalTitle').textContent = title;
  $('modalEyebrow').textContent = eyebrow;
  $('modalContent').innerHTML = html;
  $('modalBackdrop').hidden = false;
}

function closeModal() {
  $('modalBackdrop').hidden = true;
}

function costText(cost) {
  const icons = { carrot: '🥕', wheat: '🌾', potato: '🥔', tomato: '🍅', corn: '🌽', sunflower: '🌻', cabbage: '🥬', beet: '🫜', wood: '🪵', hay: '🌿', pumpkin: '🎃' };
  return Object.entries(cost).map(([key, amount]) => (icons[key] || '') + ' ' + amount + ' ' + key).join('　');
}

function showMarket() {
  const items = Object.entries(simulation.marketPrices()).map(([key, item]) => {
    const stock = Number(simulation.inventory[key] || 0);
    return '<article class="market-item"><div class="market-icon">' + item.icon + '</div>' +
      '<div class="market-copy"><b>' + item.label + '</b><small>In storage: ' + stock + ' · ' + item.price + ' coins each</small></div>' +
      '<button class="unlock-button" data-market-sell="' + key + '" ' + (stock <= 0 ? 'disabled' : '') + '>SELL ' + (stock || '') + '</button></article>';
  }).join('');
  const html = '<div class="market-balance"><span>WALLET BALANCE</span><b>🪙 ' + simulation.money.toLocaleString('en-US') + ' coins</b></div>' +
    '<div class="market-list">' + items + '</div>' +
    '<div class="market-actions"><button class="market-action" data-market-buy="10">BUY 10 SEEDS · 40 🪙</button>' +
    '<button class="market-action" data-market-buy="25">BUY 25 SEEDS · 100 🪙</button>' +
    '<button class="market-action market-action-secondary" data-market-sell-all>SELL ALL PRODUCE</button></div>' +
    '<p class="market-note">Harvest crops with your drone, then sell stored produce to fund more seeds and research.</p>';
  openModal('Farm market', 'TRADE & SUPPLIES', html);
}

function showBiomes() {
  const biomes = simulation.biomeList();
  const html = '<div class="biome-grid">' + biomes.map(biome => {
    const status = biome.current ? 'CURRENT LOCATION' : biome.unlocked ? 'AVAILABLE TO TRAVEL' : 'LOCKED · RESEARCH REQUIRED';
    const description = biome.id === 'meadow'
      ? 'Balanced growing conditions for starter crops.'
      : biome.id === 'desert'
        ? 'Heat-loving crops thrive here, while water evaporates faster.'
        : 'Cold-weather roots and leafy crops grow best in this region.';
    return '<article class="biome-card ' + (biome.current ? 'is-current' : '') + '">' +
      '<div class="biome-art biome-art-' + biome.id + '">' + biome.icon + '</div>' +
      '<div class="biome-copy"><b>' + biome.name + '</b><small>' + status + '</small><p>' + description + '</p></div>' +
      '<button class="unlock-button" data-biome="' + biome.id + '" ' + (!biome.unlocked || biome.current ? 'disabled' : '') + '>' +
      (biome.current ? 'CURRENT' : biome.unlocked ? 'TRAVEL' : 'LOCKED') + '</button></article>';
  }).join('') + '</div><p class="market-note">Unlock new regions in the Technology research panel. Your crops, inventory and farm layout travel with you.</p>';
  openModal('Explore regions', 'BIOME SELECTOR', html);
}

function showResearch() {
  const items = simulation.researchList();
  const html = '<div class="research-list">' + items.map(item => {
    const owned = simulation.research[item.id];
    const canAfford = Object.entries(item.cost).every(([key, amount]) => (simulation.inventory[key] || 0) >= amount);
    return '<article class="research-item"><div class="research-icon">' + item.icon + '</div><div class="research-copy"><b>' + item.title + (owned ? ' ✓' : '') + '</b><p>' + item.description + '</p><div class="research-cost">' + costText(item.cost) + '</div></div><button class="unlock-button" data-unlock="' + item.id + '" ' + (owned || !canAfford ? 'disabled' : '') + '>' + (owned ? 'UNLOCKED' : 'UNLOCK') + '</button></article>';
  }).join('') + '</div>';
  openModal('Technology', 'RESEARCH & DEVELOPMENT', html);
}

function showHelp() {
  const commands = [
    ['move(North)', 'Move one tile in a cardinal direction.'],
    ['till()', 'Prepare grassland for planting.'],
    ['plant(Entities.Carrot)', 'Plant a crop on prepared soil.'],
    ['harvest()', 'Collect a fully grown crop.'],
    ['can_harvest()', 'Returns True when a crop is ready.'],
    ['get_pos_x() / get_pos_y()', 'Read the drone coordinates.'],
    ['get_entity_type()', 'Read the crop on the current tile.'],
    ['get_ground_type()', 'Returns Grounds.Soil or Grounds.Grassland.'],
    ['water() / fertilize()', 'Speed up crop growth.'],
    ['plant(Entities.Tomato)', 'Plant tomatoes in the desert after research.'],
    ['plant(Entities.Corn)', 'Plant corn in the desert after research.'],
    ['plant(Entities.Cabbage)', 'Plant cabbage in the alpine biome after research.'],
    ['plant(Entities.Beet)', 'Plant beets in the alpine biome after research.'],
    ['get_world_size()', 'Read the current farm width.'],
    ['sell()', 'Sell all stored produce for coins.'],
    ['buy_seeds(10)', 'Buy 10 seed units for 40 coins.'],
    ['get_money()', 'Read your current wallet balance.'],
    ['def sweep_row(y):', 'Define reusable helper functions with parameters.'],
    ['get_biome()', 'Read the active biome name.']
  ];
  openModal('Programming guide', 'FARM OS LANGUAGE REFERENCE', '<div class="help-grid">' + commands.map(([code, description]) =>
    '<div class="help-command"><code>' + code + '</code><p>' + description + '</p></div>'
  ).join('') + '</div><p style="color:#9ba99a;font:10px/1.6 var(--mono);margin:14px 0 0">Supported syntax: variables, arithmetic, comparisons, if / elif / else, while, for x in range(n), user-defined def functions, return, and logical operators. range() accepts an optional step. Use four spaces for indentation.</p>');
}

function showSettings() {
  openModal('Settings & saves', 'LOCAL FARM DATA', '<div class="settings-row"><span>Export your farm as a JSON save file</span><button id="exportSave">EXPORT</button></div><div class="settings-row"><span>Reset the farm and clear this browser save</span><button id="resetSave">RESET</button></div><div class="settings-row"><span>Build</span><b>FARM OS 1.2 · BIOME FRONTIER</b></div>');
  $('exportSave').addEventListener('click', () => {
    const data = JSON.stringify({ simulation: simulation.getState(), code: editor.getValue() }, null, 2);
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'farm-automation-save.json';
    anchor.click();
    URL.revokeObjectURL(url);
    toast('Save file exported.');
  });
  $('resetSave').addEventListener('click', () => {
    saveManager.clear();
    window.location.reload();
  });
}

$('runButton').addEventListener('click', startProgram);
$('pauseButton').addEventListener('click', pauseProgram);
$('stopButton').addEventListener('click', stopProgram);
$('saveButton').addEventListener('click', () => persist(true));
$('researchButton').addEventListener('click', showResearch);
$('biomeButton').addEventListener('click', showBiomes);
$('marketButton').addEventListener('click', showMarket);
$('helpButton').addEventListener('click', showHelp);
$('settingsButton').addEventListener('click', showSettings);
$('modalClose').addEventListener('click', closeModal);
$('modalBackdrop').addEventListener('click', event => { if (event.target === $('modalBackdrop')) closeModal(); });
$('clearConsole').addEventListener('click', clearConsole);
$('consoleToggle').addEventListener('click', () => $('consoleOutput').parentElement.classList.toggle('collapsed'));
$('zoomIn').addEventListener('click', () => scene && scene.zoom(0.13));
$('zoomOut').addEventListener('click', () => scene && scene.zoom(-0.13));
$('cameraHome').addEventListener('click', () => scene && scene.home());
$('closeButton').addEventListener('click', () => { $('editorWindow').classList.add('is-hidden'); document.body.classList.add('editor-hidden'); });
$('restoreEditor').addEventListener('click', () => { $('editorWindow').classList.remove('is-hidden'); document.body.classList.remove('editor-hidden'); });
$('minimizeButton').addEventListener('click', () => $('editorWindow').classList.toggle('is-minimized'));
$('editorWindow').addEventListener('click', event => {
  const button = event.target.closest('[data-insert]');
  if (button) editor.insert(button.dataset.insert);
});
$('modalContent').addEventListener('click', event => {
  const button = event.target.closest('[data-unlock]');
  if (!button) return;
  try {
    const message = simulation.unlock(button.dataset.unlock);
    addConsole(message, 'success');
    if (['expanded', 'megaExpanded'].includes(button.dataset.unlock) && scene) scene.rebuild();
    refreshHUD();
    persist(false);
    showResearch();
    toast(message);
  } catch (error) {
    toast(error.message);
  }
});
$('codeEditor').addEventListener('input', () => { $('fileState').textContent = '●'; $('fileState').style.color = '#d7b86c'; });
$('codeEditor').addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault();
    startProgram();
  }
});
$('modalContent').addEventListener('click', event => {
  const sellButton = event.target.closest('[data-market-sell]');
  const buyButton = event.target.closest('[data-market-buy]');
  const sellAllButton = event.target.closest('[data-market-sell-all]');
  if (!sellButton && !buyButton && !sellAllButton) return;
  try {
    let message;
    if (sellButton) message = simulation.sell(sellButton.dataset.marketSell);
    else if (buyButton) message = simulation.buySeeds(Number(buyButton.dataset.marketBuy));
    else message = simulation.sellAll();
    addConsole(message, 'success');
    refreshHUD();
    persist(false);
    showMarket();
  } catch (error) { toast(error.message); }
});

$('modalContent').addEventListener('click', event => {
  const button = event.target.closest('[data-biome]');
  if (!button) return;
  try {
    const message = simulation.switchBiome(button.dataset.biome);
    if (scene) scene.rebuild();
    refreshHUD();
    persist(false);
    addConsole(message, 'success');
    showBiomes();
    toast(message);
  } catch (error) { toast(error.message); }
});

window.addEventListener('beforeunload', () => persist(false));

let lastFrame = performance.now();
function gameTick(now) {
  const delta = Math.min(100, now - lastFrame);
  lastFrame = now;
  simulation.update(delta);
  if (now - lastSync > 650) {
    if (scene) scene.syncFromSimulation();
    lastSync = now;
  }
  if (now - lastHud > 350) {
    refreshHUD();
    lastHud = now;
  }
  requestAnimationFrame(gameTick);
}
requestAnimationFrame(gameTick);
window.setInterval(() => persist(false), 12000);

setExecutionState('READY');
refreshHUD();
addConsole('Farm OS initialized. 3D drone online.', 'success');
if (saved) addConsole('Local farm save restored.', 'system');
