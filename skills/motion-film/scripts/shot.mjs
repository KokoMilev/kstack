#!/usr/bin/env node
// Preview frames of the film: node shot.mjs <html> <out-dir> <t1,t2,...> [--events]
import { createRequire } from 'node:module';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'package.json'));
const { chromium } = require('playwright');
const [html, outDir, times] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
// A failed preview must not leave the last run's timeline for mix and build to use.
if (process.argv.includes('--events')) rmSync(path.join(outDir, 'events.json'), { force: true });
// Frames from an earlier preview would mix into a tiled sheet, so start clean.
for (const f of readdirSync(outDir)) if (/^t\d.*\.jpg$/.test(f)) rmSync(path.join(outDir, f));
const browser = await chromium.launch();
const [vw, vh] = (process.env.SIZE ?? '1920x1080').split('x').map(Number);
const page = await browser.newPage({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(`file://${path.resolve(html)}?render=1`);
// A scenes.js that throws never reaches the player, so stop on the first page error instead of waiting for __ready.
let ready = false;
for (let waited = 0; waited < 60000 && !errors.length; waited += 100) {
  if ((ready = await page.evaluate(() => !!window.__ready).catch(() => false))) break;
  await page.waitForTimeout(100);
}
if (!ready && !errors.length) errors.push('the page never set window.__ready in 60 s: does scenes.js call FilmKit.start() and k.finish()?');
if (errors.length) {
  console.log(JSON.stringify({ errors: errors.slice(0, 6) }));
  await browser.close();
  process.exit(1);
}
await page.evaluate(() => window.__ready).catch((e) => errors.push(String(e)));
const info = await page.evaluate(() => ({ duration: window.__film?.duration, chapters: window.__film?.chapters, voice: window.__film?.voice, sfx: window.__film?.sfx, cues: window.__film?.cues, used: [...(window.__film?.used ?? [])] })).catch((e) => ({ error: String(e) }));
if (process.argv.includes('--events')) writeFileSync(path.join(outDir, 'events.json'), JSON.stringify(info, null, 1));
for (const t of (times ?? '').split(',').filter(Boolean).map(Number)) {
  await page.evaluate((time) => window.__seek(time), t);
  await page.screenshot({ path: path.join(outDir, `t${t.toFixed(2).padStart(7, '0')}.jpg`), type: 'jpeg', quality: 80 });
}
console.log(JSON.stringify({ duration: info.duration, chapters: info.chapters?.map((c) => `${c.label} ${c.t0.toFixed(1)}-${c.t1.toFixed(1)}`), errors: errors.slice(0, 6) }));
await browser.close();
// A broken scenes.js must stop film.mjs here, not at render.
if (errors.length || info.error || !info.duration) process.exit(1);
