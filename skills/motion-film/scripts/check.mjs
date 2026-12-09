#!/usr/bin/env node
// Plays the self-contained page like a viewer: poster, play, chapter jump, keys, step mode. node check.mjs <demo.html> <out-dir>
// Read the JSON: afterPlay3s must move, pausedHolds true, atEnd equal to the full length, errors empty.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'package.json'));
const { chromium } = require('playwright');
const [html, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 200)));
const t0 = Date.now();
await page.goto(`file://${path.resolve(html)}`);
await page.evaluate(() => window.__ready);
const loadMs = Date.now() - t0;
const time = () => page.locator('#time').innerText();
const shot = (name) => page.screenshot({ path: path.join(outDir, `${name}.jpg`), type: 'jpeg', quality: 70 });
const report = { loadMs };
await shot('1-poster');
report.poster = await time();
await page.locator('#poster button').click();
await page.waitForTimeout(3000);
report.afterPlay3s = await time();
report.audio = await page.evaluate(() => window.__audio());
await page.mouse.move(640, 700);
await page.waitForTimeout(400);
await shot('2-playing-with-bar');
// Jump to the last chapter through the film's own rail.
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(1500);
const segs = await page.locator('.rail-seg').count();
report.chapters = segs;
if (segs > 1) {
  // The rail only shows during the chapters, so wait for it before clicking.
  await page.locator('.rail-seg').nth(segs - 1).click({ timeout: 8000 }).catch((e) => errors.push(`rail click ${e.message.slice(0, 120)}`));
  await page.waitForTimeout(1500);
  report.afterRailLast = await time();
}
await shot('3-rail-jump');
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(1200);
report.afterArrowRight = await time();
// Back into the middle of the second voice line (or the first), so the caption test does not land in a pause.
const cap = await page.evaluate(() => { const c = window.__film.captions; const pick = c[1] ?? c[0]; return pick ? { at: (pick.t0 + pick.t1) / 2 - 1, duration: window.__film.duration } : null; });
const bar = await page.locator('#scrub').boundingBox();
await page.mouse.click(bar.x + bar.width * ((cap ? Math.max(0, cap.at) / cap.duration : 0.3)), bar.y + bar.height / 2);
if (!(await page.evaluate(() => document.getElementById('play').innerHTML.includes('M6 4.5')))) await page.keyboard.press(' ');
await page.keyboard.press('c');
await page.waitForTimeout(1000);
report.captionShown = await page.locator('.caption').innerText().catch(() => '');
await shot('4-captions');
await page.keyboard.press(' ');
await page.waitForTimeout(600);
const a = await time();
await page.waitForTimeout(900);
report.pausedHolds = a === (await time());
await page.keyboard.press('s');
report.stepPressed = await page.locator('#steps').getAttribute('aria-pressed');
await page.keyboard.press('m');
report.musicPressed = await page.locator('#music').getAttribute('aria-pressed');
// Scrub near the end and let it finish.
const box = await page.locator('#scrub').boundingBox();
await page.mouse.click(box.x + box.width * 0.985, box.y + box.height / 2);
await page.keyboard.press('s');
await page.keyboard.press(' ');
await page.waitForTimeout(4500);
report.atEnd = await time();
await shot('5-end');
report.cta = (await page.locator('a.cta').count()) ? await page.locator('a.cta').first().getAttribute('href') : null;
report.errors = errors.slice(0, 8);
console.log(JSON.stringify(report, null, 1));
await browser.close();
