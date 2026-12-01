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

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'farm-automation-mobile.png' });

  if (pageErrors.length) throw new Error('Browser errors: ' + pageErrors.join(' | '));
  console.log('Browser smoke test passed:', JSON.stringify(rendererInfo), 'program:', execution, 'viewport: 390×844');
} finally {
  await browser.close();
}
