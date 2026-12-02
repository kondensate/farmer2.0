import { chromium } from 'playwright';

const browser = await chromium.launch({
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader']
});

const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const pageErrors = [];
page.on('pageerror', error => pageErrors.push(error.message));

try {
  await page.goto('http://127.0.0.1:4173', { waitUntil: 'domcontentloaded' });
  await page.locator('#worldViewport canvas').waitFor({ state: 'attached', timeout: 45000 });

  const rendererInfo = await page.locator('#worldViewport canvas').evaluate(canvas => ({
    width: canvas.width,
    height: canvas.height,
    webgl2: Boolean(canvas.getContext('webgl2'))
  }));
  if (!rendererInfo.webgl2) throw new Error('The WebGL2 rendering context is unavailable.');
  if (rendererInfo.width < 100 || rendererInfo.height < 100) throw new Error('The 3D canvas has an invalid size.');

  const editor = page.locator('#codeEditor');
  const starterCode = await editor.inputValue();
  await editor.fill('harv');
  await page.locator('#autocompletePopup [data-completion="harvest"]').waitFor({ state: 'visible' });
  await editor.press('ArrowDown');
  await editor.press('Enter');
  if (await editor.inputValue() !== 'harvest') throw new Error('Autocomplete did not accept the selected command.');

  await editor.fill('if True:\nmove()');
  await page.locator('#editorDiagnostics:not([hidden])').waitFor({ state: 'visible' });
  if (!(await page.locator('#codeHighlight .code-line.has-error').count())) {
    throw new Error('Syntax error was not highlighted on the editor line.');
  }
  if (!(await page.locator('#lineNumbers .gutter-line.has-error').count())) {
    throw new Error('The gutter did not mark the syntax error line.');
  }
  const diagnosticText = await page.locator('#editorDiagnostics').textContent();
  if (!diagnosticText.includes('LINE 1')) throw new Error('Syntax diagnostic did not report its line number.');
  await editor.fill(starterCode);

  await page.locator('#speedSelect').selectOption('45');
  await page.locator('#runButton').click();
  await page.waitForFunction(() => {
    const label = document.querySelector('#executionState');
    return label && ['COMPLETE', 'ERROR'].includes(label.textContent);
  }, null, { timeout: 60000 });

  const execution = await page.locator('#executionState').textContent();
  if (execution !== 'COMPLETE') {
    const output = await page.locator('#consoleOutput').textContent();
    throw new Error('Starter program did not complete: ' + output);
  }

  await page.screenshot({ path: 'farm-automation-desktop.png' });

  await page.locator('#researchButton').click();
  await page.locator('#modalTitle').waitFor({ state: 'visible' });
  const title = await page.locator('#modalTitle').textContent();
  if (title !== 'Technology') throw new Error('Research dialog did not open.');
  await page.locator('#modalClose').click();

  await page.locator('#biomeButton').click();
  const biomeTitle = await page.locator('#modalTitle').textContent();
  if (biomeTitle !== 'Explore regions') throw new Error('Biome selector did not open.');
  const biomeCards = await page.locator('.biome-card').count();
  if (biomeCards !== 3) throw new Error('Expected three biome cards, found ' + biomeCards + '.');
  const currentBiome = await page.locator('#worldLabelTitle').textContent();
  if (currentBiome !== 'Meadow') throw new Error('Unexpected starting biome: ' + currentBiome);
  await page.locator('#modalClose').click();

  await page.locator('#fleetButton').click();
  if (await page.locator('#modalTitle').textContent() !== 'Drone fleet') {
    throw new Error('Drone fleet manager did not open.');
  }
  await page.locator('[data-fleet-hire]').click();
  if (await page.locator('.fleet-card').count() !== 2) {
    throw new Error('Hiring a drone did not add a second fleet card.');
  }
  await page.locator('[data-fleet-task="harvest"][data-drone-id="drone-1"]').click();
  await page.locator('[data-fleet-task="water"][data-drone-id="drone-2"]').click();
  await page.locator('#modalClose').click();
  await page.locator('#runFleetButton').click();
  await page.waitForFunction(() => {
    const state = document.querySelector('#executionState');
    return state && state.textContent.startsWith('COMPLETE');
  }, null, { timeout: 15000 });
  await page.locator('#fleetButton').click();
  if (await page.locator('.fleet-card').count() !== 2) {
    throw new Error('Fleet manager did not retain both drones.');
  }
  if (await page.locator('.fleet-status-complete').count() !== 2) {
    throw new Error('Both assigned drone programs did not complete.');
  }
  await page.locator('#modalClose').click();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'farm-automation-mobile.png' });

  if (pageErrors.length) throw new Error('Browser errors: ' + pageErrors.join(' | '));
  console.log('Browser smoke test passed:', JSON.stringify(rendererInfo), 'program:', execution, 'viewport: 390×844');
} finally {
  await browser.close();
}
