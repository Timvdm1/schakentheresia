/** Optional: run with Playwright available and a local build server. No worker deployment. */
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const address = new URL(process.argv[2] || 'http://127.0.0.1:8270/');
assert(address.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(address.hostname));
const ateliers = ['Tactiekatelier', 'Partijfilm', 'Clubavond'];
const viewports = [[320, 760], [390, 844], [780, 850], [1024, 840], [1340, 950], [1440, 900], [1600, 1050]];

async function run() {
  const options = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
  const browser = await chromium.launch(options);
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const entry = page.getByRole('button', { name: 'Ateliers', exact: true });
    for (const [width, height] of viewports) {
      await page.setViewportSize({ width, height });
      await page.goto(address.href);
      await entry.waitFor();
      const railRight = await page.locator('.vs-rail-slot').evaluate(e => e.getBoundingClientRect().right);
      assert(railRight <= width + 1, 'Instellingen vallen buiten beeld op ' + width + ' px');
      await entry.click();
      for (const name of ateliers) {
        await page.getByRole('button', { name: new RegExp(name) }).click();
        await page.getByRole('heading', { name, exact: true }).waitFor();
        const bodyWidth = await page.evaluate(() => document.documentElement.scrollWidth);
        assert(bodyWidth <= width + 1, name + ' loopt horizontaal over op ' + width + ' px');
        await page.getByRole('button', { name: /^(Ateliers|Terug naar (de )?ateliers)$/i }).first().click();
        await page.getByRole('heading', { name: 'Ateliers', exact: true }).waitFor();
      }
      await page.getByRole('button', { name: 'Terug naar Veldschaak' }).click();
      await entry.waitFor();
    }
    await page.getByRole('button', { name: '2P', exact: true }).click();
    const box = await page.locator('.vs-motion-board').first().boundingBox();
    assert(box);
    const square = (file, rank) => page.mouse.click(box.x + (file.charCodeAt(0) - 97 + 0.5) * box.width / 8,
      box.y + (8 - rank + 0.5) * box.height / 8);
    await square('e', 2);
    await square('e', 4);
    await page.getByRole('button', { name: 'e4', exact: true }).waitFor();
    await entry.waitFor({ state: 'hidden' });
    assert.deepEqual(errors, []);
    console.log('Ateliernavigatie werkt op zeven breedtes en blijft weg tijdens een partij.');
  } finally { await browser.close(); }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
