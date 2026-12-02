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
let selectedDroneId = simulation.activeDroneId || 'drone-1';
const initialDrone = simulation.getDrone(selectedDroneId) || simulation.drones[0];
selectedDroneId = initialDrone.id;
simulation.setActiveDrone(selectedDroneId);
if (!initialDrone.script && !(saved && saved.simulation && Array.isArray(saved.simulation.drones))) initialDrone.script = saved && saved.code ? saved.code : STARTER_CODE;
const editor = new CodeEditor($('codeEditor'), $('lineNumbers'), $('codeHighlight'), initialDrone.script, {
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
let workerRuns = [];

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

function activeDrone() {
  return simulation.getDrone(selectedDroneId) || simulation.drones[0];
}

function refreshDroneSelector() {
  const selector = $('droneSelect');
  if (!selector) return;
  selector.innerHTML = simulation.drones.map(drone =>
    '<option value="' + escapeHtml(drone.id) + '">' + escapeHtml(drone.name) + '</option>'
  ).join('');
  selector.value = selectedDroneId;
  selector.disabled = running;
}

function refreshHUD() {
  renderResources();
  const biome = simulation.getBiomeInfo();
  const drone = activeDrone();
  $('worldLabelTitle').textContent = biome.name;
  $('worldSubtitle').textContent = biome.subtitle;
  $('sectorLabel').textContent = 'SECTOR · ' + biome.id.toUpperCase();
  $('dayValue').textContent = 'DAY ' + String(simulation.day).padStart(2, '0');
  $('clockValue').textContent = clockText();
  $('dronePosition').textContent = 'X ' + drone.robot.x + ' · Y ' + drone.robot.y;
  const state = running && paused ? 'PAUSED' : drone.status.toUpperCase();
  $('droneStatus').textContent = drone.name.toUpperCase() + ' · ' + state;
  $('droneStatus').style.color = drone.status === 'running' ? (paused ? '#9a753d' : '#536f39') : '';
  refreshDroneSelector();
  updateTileInspector();
}

function selectDrone(id) {
  if (running) return;
  const current = activeDrone();
  current.script = editor.getValue();
  const next = simulation.setActiveDrone(id);
  selectedDroneId = next.id;
  editor.setValue(next.script || '');
  $('fileName').textContent = next.id.replace('-', '_') + '.py';
  selected = { x: next.robot.x, y: next.robot.y };
  refreshDroneSelector();
  if (scene) {
    scene.setSelection(selected.x, selected.y);
    scene.syncFromSimulation(true);
  }
  refreshHUD();
  persist(false);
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
  activeDrone().script = editor.getValue();
  const ok = saveManager.save({ simulation: simulation.getState(), code: editor.getValue() });
  $('fileState').textContent = ok ? '●' : '!';
  $('fileState').style.color = ok ? '#a6c45f' : '#e58d69';
  if (showToast) toast(ok ? 'Farm saved to this browser.' : 'Could not save. Storage may be full.');
  return ok;
}

function setExecutionState(state) {
  $('executionState').textContent = state;
  $('runButton').disabled = running;
  $('runFleetButton').disabled = running;
  $('stopButton').style.opacity = running ? '1' : '.45';
  $('pauseButton').style.opacity = running ? '1' : '.45';
  $('pauseButton').textContent = paused ? '▶' : 'Ⅱ';
  $('runButton').innerHTML = running ? '<span>●</span> RUNNING' : '<span>▶</span> EXECUTE';
  refreshDroneSelector();
}

async function runPrograms(droneIds, label) {
  if (running) return;
  activeDrone().script = editor.getValue();
  const drones = droneIds.map(id => simulation.getDrone(id)).filter(Boolean);
  const workers = drones.filter(drone => String(drone.script || '').trim());
  if (!workers.length) {
    toast('Assign a script to at least one drone first.');
    return;
  }

  for (const drone of workers) {
    try {
      engine.compile(drone.script);
    } catch (error) {
      addConsole(drone.name + ' syntax error: ' + error.message, 'error');
      simulation.setActiveDrone(selectedDroneId);
      $('executionState').textContent = 'SYNTAX ERROR';
      return;
    }
  }

  runToken += 1;
  const token = runToken;
  workerRuns = workers.map(drone => ({
    drone, iterator: engine.run(drone.script), state: 'running'
  }));
  for (const worker of workerRuns) worker.drone.status = 'running';
  running = true;
  paused = false;
  setExecutionState('EXECUTING');
  $('progressBar').style.width = '0%';
  addConsole(label + ' started · ' + workers.length + ' drone(s).', 'success');

  try {
    while (running && token === runToken && workerRuns.some(worker => worker.state === 'running')) {
      if (paused) {
        await delay(65);
        continue;
      }

      for (const worker of workerRuns) {
        if (worker.state !== 'running') continue;
        simulation.setActiveDrone(worker.drone.id);
        try {
          const result = worker.iterator.next();
          if (result.done) {
            worker.state = 'complete';
            worker.drone.status = 'complete';
            addConsole(worker.drone.name + ' completed its program.', 'success');
            continue;
          }

          const instruction = result.value;
          $('lineLabel').textContent = worker.drone.name.toUpperCase() + ' · LINE ' + instruction.line;
          if (instruction.type === 'log') {
            addConsole(worker.drone.name + ': ' + instruction.message, 'system');
          } else {
            const message = simulation.executeAction(instruction.name, instruction.args);
            const isMove = instruction.name === 'move';
            if (!isMove || simulation.actions % 7 === 0) {
              addConsole(worker.drone.name + ': ' + message, 'system');
            }
            if (isMove && worker.drone.id === selectedDroneId) {
              selected = { x: worker.drone.robot.x, y: worker.drone.robot.y };
              if (scene) scene.setSelection(selected.x, selected.y);
            }
          }
        } catch (error) {
          worker.state = 'error';
          worker.drone.status = 'error';
          addConsole(worker.drone.name + ' runtime error: ' + error.message, 'error');
        }
      }

      simulation.setActiveDrone(selectedDroneId);
      if (scene) scene.syncFromSimulation();
      $('progressBar').style.width = ((simulation.actions % (simulation.size * simulation.size)) / (simulation.size * simulation.size) * 100) + '%';
      refreshHUD();
      persist(false);

      if (workerRuns.some(worker => worker.state === 'running')) {
        const speed = Number($('speedSelect').value) || 350;
        await delay(simulation.research.turbo ? Math.max(25, speed * 0.78) : speed);
      }
    }

    if (running && token === runToken) {
      const hasErrors = workerRuns.some(worker => worker.state === 'error');
      $('executionState').textContent = hasErrors ? 'COMPLETE · ERRORS' : 'COMPLETE';
      addConsole(hasErrors ? 'Fleet finished with errors.' : 'All drone programs finished.', hasErrors ? 'error' : 'success');
    }
  } catch (error) {
    console.error(error);
    $('executionState').textContent = 'RUNTIME ERROR';
    addConsole(error.message, 'error');
  } finally {
    if (token === runToken) {
      running = false;
      paused = false;
      simulation.setActiveDrone(selectedDroneId);
      setExecutionState($('executionState').textContent.startsWith('COMPLETE') ? $('executionState').textContent : $('executionState').textContent === 'RUNTIME ERROR' ? 'ERROR' : 'STOPPED');
      if (scene) scene.syncFromSimulation();
      refreshHUD();
      persist(false);
    }
  }
}

function startProgram() {
  const drone = activeDrone();
  if (!drone) return;
  drone.script = editor.getValue();
  runPrograms([drone.id], drone.name + ' program');
}

function startFleetProgram() {
  activeDrone().script = editor.getValue();
  const assigned = simulation.drones.filter(drone => String(drone.script || '').trim());
  if (assigned.length < 2) {
    toast('Assign scripts to at least two drones in the Fleet panel.');
    return;
  }
  runPrograms(assigned.map(drone => drone.id), 'Fleet automation');
}

function pauseProgram() {
  if (!running) return;
  paused = !paused;
  setExecutionState(paused ? 'PAUSED' : 'EXECUTING');
  addConsole(paused ? 'Fleet paused.' : 'Fleet resumed.', 'system');
}

function stopProgram() {
  if (!running) return;
  runToken += 1;
  running = false;
  paused = false;
  for (const worker of workerRuns) {
    if (worker.state === 'running') {
      worker.state = 'stopped';
      worker.drone.status = 'stopped';
    }
  }
  simulation.setActiveDrone(selectedDroneId);
  setExecutionState('STOPPED');
  addConsole('Fleet stopped by user.', 'system');
  if (scene) scene.syncFromSimulation();
  refreshHUD();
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

const FLEET_TASKS = {
  harvest: {
    label: 'Harvest ready crop',
    code: `if can_harvest():
    harvest()
else:
    print('No ripe crop on this tile.')`
  },
  water: {
    label: 'Water current crop',
    code: `if get_entity_type() != Entities.None:
    water()
else:
    print('No crop on this tile.')`
  },
  plant: {
    label: 'Prepare and plant carrot',
    code: `if get_ground_type() == Grounds.Grassland:
    till()
if get_entity_type() == Entities.None:
    plant(Entities.Carrot)`
  }
};

function showFleet() {
  const drones = simulation.drones;
  const cards = drones.map(drone => {
    const hasScript = Boolean(String(drone.script || '').trim());
    const status = drone.status.toUpperCase();
    return '<article class="fleet-card">' +
      '<div class="fleet-card-head"><b>🚁 ' + escapeHtml(drone.name) + '</b><span class="fleet-status fleet-status-' + escapeHtml(drone.status) + '">' + status + '</span></div>' +
      '<div class="fleet-meta">X ' + drone.robot.x + ' · Y ' + drone.robot.y + '　BATTERY ' + Math.round(drone.robot.energy) + '%</div>' +
      '<p>' + (hasScript ? 'Program assigned · ' + String(drone.script.split(String.fromCharCode(10)).length) + ' lines' : 'No program assigned yet') + '</p>' +
      '<div class="fleet-actions">' +
        '<button class="market-action" data-fleet-edit="' + escapeHtml(drone.id) + '">EDIT CODE</button>' +
        '<button class="market-action market-action-secondary" data-fleet-task="harvest" data-drone-id="' + escapeHtml(drone.id) + '">HARVEST</button>' +
        '<button class="market-action market-action-secondary" data-fleet-task="water" data-drone-id="' + escapeHtml(drone.id) + '">WATER</button>' +
        '<button class="market-action market-action-secondary" data-fleet-task="plant" data-drone-id="' + escapeHtml(drone.id) + '">PLANT</button>' +
      '</div></article>';
  }).join('');
  const canHire = drones.length < 4 && simulation.money >= 80;
  const html = '<div class="fleet-summary"><div><span>ACTIVE FLEET</span><b>' + drones.length + ' / 4 DRONES</b></div><button class="market-action" data-fleet-hire ' + (canHire ? '' : 'disabled') + '>＋ HIRE DRONE · 80 🪙</button></div>' +
    '<div class="fleet-list">' + cards + '</div>' +
    '<p class="market-note">Each drone has its own location, battery and Python-like script. Choose a quick task or edit its program, then use RUN FLEET to interleave all assigned programs. Shared crops and storage make teamwork possible.</p>';
  openModal('Drone fleet', 'AUTONOMOUS WORKERS', html);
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
    ['get_biome()', 'Read the active biome name.'],
    ['Drone fleet', 'Hire up to four drones, give each its own script, then run all assigned scripts together.'],
    ['Fleet automation', 'The scheduler interleaves drone instructions; each drone keeps its own position and battery.']
  ];
  openModal('Programming guide', 'FARM OS LANGUAGE REFERENCE', '<div class="help-grid">' + commands.map(([code, description]) =>
    '<div class="help-command"><code>' + code + '</code><p>' + description + '</p></div>'
  ).join('') + '</div><p style="color:#9ba99a;font:10px/1.6 var(--mono);margin:14px 0 0">Supported syntax: variables, arithmetic, comparisons, if / elif / else, while, for x in range(n), user-defined def functions, return, and logical operators. range() accepts an optional step. Use four spaces for indentation.</p>');
}

function showSettings() {
  openModal('Settings & saves', 'LOCAL FARM DATA', '<div class="settings-row"><span>Export your farm, scripts and drone fleet as a JSON save file</span><button id="exportSave">EXPORT</button></div><div class="settings-row"><span>Reset the farm and clear this browser save</span><button id="resetSave">RESET</button></div><div class="settings-row"><span>Build</span><b>FARM OS 1.3 · DRONE FLEET</b></div>');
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
$('runFleetButton').addEventListener('click', startFleetProgram);
$('fleetButton').addEventListener('click', showFleet);
$('droneSelect').addEventListener('change', event => selectDrone(event.target.value));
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
  const hireButton = event.target.closest('[data-fleet-hire]');
  const editButton = event.target.closest('[data-fleet-edit]');
  const taskButton = event.target.closest('[data-fleet-task]');
  if (!hireButton && !editButton && !taskButton) return;

  if (hireButton) {
    try {
      const message = simulation.addDrone();
      refreshDroneSelector();
      if (scene) scene.syncFromSimulation(true);
      persist(false);
      showFleet();
      refreshHUD();
      toast(message);
    } catch (error) { toast(error.message); }
    return;
  }

  if (editButton) {
    selectDrone(editButton.dataset.fleetEdit);
    closeModal();
    return;
  }

  if (taskButton) {
    const drone = simulation.getDrone(taskButton.dataset.droneId);
    const task = FLEET_TASKS[taskButton.dataset.fleetTask];
    if (!drone || !task) return;
    drone.script = task.code;
    if (drone.id === selectedDroneId) editor.setValue(drone.script);
    persist(false);
    showFleet();
    toast(task.label + ' assigned to ' + drone.name + '.');
  }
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
$('codeEditor').addEventListener('input', () => {
  activeDrone().script = editor.getValue();
  $('fileState').textContent = '●';
  $('fileState').style.color = '#d7b86c';
});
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

refreshDroneSelector();
$('fileName').textContent = selectedDroneId.replace('-', '_') + '.py';
setExecutionState('READY');
refreshHUD();
addConsole('Farm OS initialized. ' + simulation.drones.length + ' drone(s) online.', 'success');
if (saved) addConsole('Local farm save restored.', 'system');
