import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, devices } from 'playwright';
import { preview } from 'vite';
import { defaults } from '../src/config.mjs';

const directory = 'work/proofs';
await mkdir(directory, { recursive: true });
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
let browser;
const errors = [];
const checks = [];
const base = `http://127.0.0.1:${server.httpServer.address().port}/`;

function monitor(page) {
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
}

function phase(page, expected) {
  return page.waitForFunction(value => document.querySelector('#stage').dataset.phase === value, expected);
}

async function shot(page, name) {
  await page.screenshot({ path: `${directory}/${name}.png`, fullPage: true, timeout: 15000 });
}

try {
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
  monitor(page);
  await page.goto(base);
  await phase(page, 'ready');
  assert.equal(await page.title(), 'Baseline');
  const glInfo = await page.locator('#court').evaluate(canvas => {
    const gl = canvas.getContext('webgl2');
    return [gl?.getParameter(gl.VERSION), gl?.drawingBufferWidth, gl?.drawingBufferHeight];
  });
  assert.match(glInfo[0], /WebGL 2/);
  assert.ok(glInfo[1] > 900 && glInfo[2] > 480);
  assert.equal((await page.request.get(`${base}assets/game-data/VT4.exe`)).status(), 404);
  assert.equal((await page.request.get(`${base}config/pc-runtime.json`)).status(), 404);
  await shot(page, '01-clay-desktop');
  checks.push('WebGL 2 / built preview / private paths return 404');

  console.log('Chromium: keyboard and score');
  await page.locator('#main-action').click();
  await page.keyboard.down('Space');
  await page.waitForFunction(() => Number(document.querySelector('#power').value) >= 0.6);
  await page.keyboard.press('z');
  await page.keyboard.up('Space');
  await phase(page, 'rally');
  await page.keyboard.press('Escape');
  await phase(page, 'paused');
  const frozen = await page.locator('#court').screenshot();
  await page.waitForTimeout(330);
  assert.deepEqual(await page.locator('#court').screenshot(), frozen, 'paused frame must remain visually frozen');
  await shot(page, '02-rally-paused');
  await page.locator('#overlay-action').click();
  await phase(page, 'rally');
  await page.waitForFunction(() => document.querySelector('#rally-stat').textContent.trim().startsWith('2') ||
    document.querySelector('#stage').dataset.phase === 'point');
  await phase(page, 'point');
  assert.match(await page.locator('#score-rows tr:nth-child(2) td:last-child').textContent(), /15/);
  await shot(page, '03-point-score');
  await page.locator('#overlay-action').click();
  await phase(page, 'ready');
  checks.push('Keyboard charge and serve / AI return / paused frame / point scoring / next point');

  console.log('Chromium: surfaces and settings');
  await page.locator('button[data-court="vale-grass"]').click();
  assert.equal(await page.locator('#venue').textContent(), 'Vale');
  await shot(page, '04-grass-desktop');
  await page.reload();
  await phase(page, 'ready');
  assert.equal(await page.locator('#stage').getAttribute('data-court'), 'vale-grass');
  await page.locator('button[data-court="harbor-hard"]').click();
  await shot(page, '05-hard-desktop');
  await page.locator('#help').click();
  assert.equal(await page.locator('#controls').evaluate(dialog => dialog.open), true);
  await page.locator('#controls button').click();
  checks.push('All three surfaces / local preference / help dialog');

  console.log('Chromium: touch layout');
  const mobile = await browser.newPage({ ...devices['Pixel 7'], locale: 'fr-FR' });
  monitor(mobile);
  await mobile.goto(base);
  await phase(mobile, 'ready');
  assert.equal(await mobile.title(), 'Ligne de fond');
  assert.ok(await mobile.locator('#touch').isVisible());
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await shot(mobile, '06-clay-mobile-fr');
  await mobile.locator('[data-input="flat"]').tap();
  await phase(mobile, 'rally');
  checks.push('Narrow touch layout / French localization / touch serve');

  console.log('Chromium: JSON overrides and gamepad');
  const pad = await browser.newPage({ viewport: { width: 1100, height: 760 } });
  monitor(pad);
  await pad.addInitScript(() => {
    const gamepad = { connected: false, axes: [0, 0], buttons: Array.from({ length: 10 }, () => ({ pressed: false })) };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [gamepad] });
    globalThis.fixturePad = gamepad;
  });
  const modified = structuredClone(defaults);
  modified.rules.match.gamesPerSet = modified.rules.match.tiebreakAt = 2;
  modified.controls.players[0].gamepad.buttonMap.flat = 4;
  modified.courts.defaultCourt = 'harbor-hard';
  modified.display.hud.showStamina = false;
  await pad.route('**/config/*.json', route => {
    const key = new URL(route.request().url()).pathname.split('/').pop().replace('.json', '');
    return route.fulfill({ json: modified[key] });
  });
  await pad.goto(base);
  await phase(pad, 'ready');
  assert.equal(await pad.locator('#stage').getAttribute('data-court'), 'harbor-hard');
  assert.equal(await pad.locator('#match-format').textContent(), '1 × 2');
  assert.equal(await pad.locator('#stamina-block').isVisible(), false);
  await pad.evaluate(() => {
    fixturePad.connected = true;
    fixturePad.buttons[4].pressed = true;
  });
  await phase(pad, 'rally');
  await pad.evaluate(() => {
    fixturePad.buttons[4].pressed = false;
    fixturePad.buttons[9].pressed = true;
  });
  await phase(pad, 'paused');
  checks.push('Gamepad API fixture / JSON input remap, rules, default court and HUD options');
  assert.deepEqual(errors, []);
  const result = { browser: browser.version(), webgl: glInfo, checks };
  await writeFile(`${directory}/chromium.json`, JSON.stringify(result, null, 2) + '\n');
  console.log(result);
} finally {
  await browser?.close();
  server.httpServer.closeAllConnections();
  await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
}
