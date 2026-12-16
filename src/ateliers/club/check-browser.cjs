/** Run against a local Vite instance only. Uses Playwright installed in the test environment. */
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { chromium } = require('playwright');

const host = new URL(process.argv[2] || 'http://127.0.0.1:8273');
assert(['127.0.0.1', 'localhost', '[::1]'].includes(host.hostname) && host.protocol === 'http:');
const key = 'veldschaak.clubavond.v1';
const failures = [];

function watch(p) {
  p.setDefaultTimeout(7500);
  p.on('pageerror', err => failures.push(err.message));
  p.on('console', e => { if (e.type() === 'error') failures.push(e.text().slice(0, 150)); });
}

async function makeContext(browser, opts) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, ...opts });
  await ctx.route('**/*', route => {
    const { origin, protocol } = new URL(route.request().url());
    if (origin === host.origin || ['data:', 'blob:'].includes(protocol)) return route.continue();
    failures.push('Onverwacht extern verzoek naar ' + origin);
    return route.abort();
  });
  return ctx;
}

function club(p) {
  watch(p);
  const button = name => p.getByRole('button', { name, exact: typeof name === 'string' });
  const click = async name => button(name).click();
  async function enter() {
    await p.goto(host.href);
    await click('Ateliers');
    await click(/Clubavond/);
    await p.locator('.club-page').waitFor();
  }
  async function play(line) {
    const input = p.getByRole('textbox', { name: /Zet typen/ });
    for (const move of line.split(' ')) {
      await input.fill(move);
      await input.press('Enter');
    }
  }
  async function square(sq) {
    const board = p.locator('.club-board .vs-motion-board');
    await board.scrollIntoViewIfNeeded();
    const box = await board.boundingBox();
    assert(box && box.width >= 280 && Math.abs(box.width - box.height) <= 1);
    const file = sq.charCodeAt(0) - 97;
    const rank = Number(sq[1]);
    const x = box.x + (file + .5) * box.width / 8;
    const y = box.y + (8.5 - rank) * box.height / 8;
    if (await p.evaluate(() => navigator.maxTouchPoints > 0)) await p.touchscreen.tap(x, y);
    else await p.mouse.click(x, y);
  }
  async function fits() {
    const sizes = await p.evaluate(() => {
      const rail = document.querySelector('.club-rail');
      const oob = [...document.querySelectorAll('.club-page :is(button,input,h1,h2)')]
        .filter(el => el.getBoundingClientRect().right > innerWidth + 1 || el.getBoundingClientRect().left < -1);
      return { overflow: document.body.scrollWidth - innerWidth, offscreen: oob.map(el => el.innerText), rail: rail?.clientWidth };
    });
    assert(sizes.overflow <= 1, JSON.stringify(sizes));
    assert.deepEqual(sizes.offscreen, []);
  }
  const stored = () => p.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
  const score = () => p.locator('.club-digits').allTextContents();
  async function reset() {
    await click('Nieuwe reeks');
    await click('Reeks wissen');
    await button('Start de reeks').waitFor();
    assert.equal(await stored(), null);
  }
  return { button, click, enter, play, square, fits, stored, score, reset };
}

async function desktop(browser) {
  const ctx = await makeContext(browser);
  const p = await ctx.newPage();
  const { button, click, enter, play, square, fits, stored, score, reset } = club(p);
  await enter();
  const before = await p.evaluate(() => localStorage.getItem('veldschaak.recentGames'));
  await p.getByLabel('Naam speler 1').fill('Jip');
  await p.getByLabel('Naam speler 2').fill('jIp');
  assert(await button('Start de reeks').isDisabled());
  await p.getByLabel('Naam speler 2').fill('Jo');
  await p.getByLabel('3 + 2').check();
  await click('Start de reeks');
  await fits();
  assert.equal((await stored()).config.tempo, '3+2');
  await play('e5');
  await p.getByRole('alert').filter({ hasText: /zet mag niet/ }).waitFor();
  assert.deepEqual((await stored()).rounds[0].line, []);
  for (const sq of ['e7', 'e5']) await square(sq);
  await button('Wis 1 voorzet').waitFor();
  for (const sq of ['e2', 'e4']) await square(sq);
  await p.locator('.club-line li').nth(1).waitFor();
  assert.deepEqual((await stored()).rounds[0].line, ['e2e4', 'e7e5']);
  await click('Pauze');
  const stopped = await stored();
  assert(stopped.rounds[0].clock.b < 182000);
  await click('Hervat ronde 1');
  await click('Ateliers');
  await click(/Clubavond/);
  await click('Hervat ronde 1');
  await play('Pf3 Pc6');
  await enter();
  await click('Hervat ronde 1');
  assert.deepEqual((await stored()).rounds[0].line, ['e2e4', 'e7e5', 'g1f3', 'b8c6']);
  await click('Opgeven');
  await p.keyboard.press('Escape');
  await p.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal((await stored()).rounds[0].finish, null);
  await reset();
  console.log('✓ Naamcontrole, ongeldige invoer, echte voorzet, klok, pauze, verlaten, herladen, annuleren');

  await p.getByLabel('Naam speler 1').fill('Jip');
  await p.getByLabel('Naam speler 2').fill('Jo');
  await click('Start de reeks');
  await play('f3 e5 g4 Dh4#');
  await button('Start ronde 2').waitFor();
  assert.deepEqual(await score(), ['0', '1']);
  await enter();
  await click('Start ronde 2');
  assert.equal(await p.locator('.club-seat[data-active=true] strong').innerText(), 'Jo');
  await play('e4 e5 Lc4 Pc6 Dh5 Pf6 Dxf7');
  await p.getByText('Jo wint de reeks').waitFor();
  assert.deepEqual(await score(), ['0', '2']);
  await click(/^Ronde 1:/);
  assert.match(await p.locator('.club-result').innerText(), /Ronde 1 van 3/);
  assert.equal(await p.locator('.club-line li').count(), 4);
  const download = p.waitForEvent('download');
  await click('Bewaar PGN');
  const file = await download;
  assert.equal(file.suggestedFilename(), 'Clubavond.pgn');
  const pgn = await readFile(await file.path(), 'utf8');
  assert.match(pgn, /\[Round "1"\]\n\[White "Jip"\][^]*0-1\n\n\[Event/);
  assert.match(pgn, /\[Round "2"\]\n\[White "Jo"\][^]*Qxf7# 1-0/);
  await click('Revanche');
  assert.equal((await stored()).config.firstWhite, 1);
  assert.deepEqual(await score(), ['0', '0']);
  await reset();
  console.log('✓ Twee keer mat, herladen tussen rondes, kleurwissel, eindborden terugkijken, PGN en revanche');

  await click('Start de reeks');
  for (let i = 1; i <= 3; i++) {
    await click('Remise');
    await click('Remise accepteren');
    if (i !== 3) await click('Start ronde ' + (i + 1));
  }
  await p.getByText('Reeks gelijkgespeeld').waitFor();
  assert.deepEqual(await score(), ['1½', '1½']);
  await reset();
  await click('Start de reeks');
  const second = await ctx.newPage();
  const other = club(second);
  await other.enter();
  await other.click('Hervat ronde 1');
  await other.play('d4');
  await p.getByText('Reeks gewijzigd in een ander tabblad').waitFor();
  await p.bringToFront();
  await click('Open de laatste stand');
  await click('Hervat ronde 1');
  assert.deepEqual((await stored()).rounds[0].line, ['d2d4']);
  await second.close();
  await reset();
  assert.equal(await p.evaluate(() => localStorage.getItem('veldschaak.recentGames')), before);
  console.log('✓ Drie remises, gelijke eindstand, conflict in tweede tabblad en reguliere historie onaangeroerd');
  await ctx.close();
}

async function mobile(browser) {
  const ctx = await makeContext(browser, { hasTouch: true, isMobile: true, reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => localStorage.setItem('veldschaak.themeId', 'nocturne'));
  const p = await ctx.newPage();
  const { click, enter, square, fits, stored, score, reset } = club(p);
  const checkWidths = async () => {
    for (const width of [320, 375, 480, 481, 768, 871, 390]) {
      await p.setViewportSize({ width, height: 844 });
      await fits();
    }
  };
  await enter();
  await checkWidths();
  await p.getByLabel('Naam speler 1').fill('W'.repeat(20));
  await p.getByLabel('Naam speler 2').fill('Y'.repeat(20));
  await p.getByLabel('5 rondes').check();
  await p.getByLabel('1 + 0').check();
  await click('Wissel de startkleuren');
  await click('Start de reeks');
  assert.equal((await stored()).config.firstWhite, 1);
  assert.equal((await stored()).config.limit, 5);
  await checkWidths();
  assert.equal(await p.locator('.club-digits').first().evaluate(el => getComputedStyle(el).animationName), 'none');
  for (const sq of ['d2', 'd4']) await square(sq);
  assert.deepEqual((await stored()).rounds[0].line, ['d2d4']);
  await click('Opgeven');
  await click('Ja, opgeven');
  assert.deepEqual(await score(), ['0', '1']);
  await click('Start ronde 2');
  await checkWidths();
  await reset();
  await ctx.close();
  console.log('✓ Aanraking, donkere modus, minder beweging, 320–871 px, lange namen, vijf rondes, startkleuren en opgave');
}

async function flag(browser) {
  const ctx = await makeContext(browser);
  const p = await ctx.newPage();
  const { enter, click, stored, score } = club(p);
  await p.addInitScript(k => {
    localStorage.setItem(k, JSON.stringify({
      config: { names: ['Jip', 'Jo'], limit: 3, firstWhite: 0, tempo: '1+0' },
      rounds: [{ date: Date.now(), line: ['e2e4'], clock: { w: 60000, b: 250 }, finish: null }],
    }));
  }, key);
  await enter();
  await click('Hervat ronde 1');
  await p.getByText('Jip wint', { exact: true }).waitFor();
  assert.equal((await stored()).rounds[0].finish, 'timeout');
  assert.deepEqual(await score(), ['1', '0']);
  console.log('✓ Tijdoverschrijding na hervatting');
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  try {
    await desktop(browser);
    await mobile(browser);
    await flag(browser);
    assert.deepEqual(failures, []);
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
