#!/usr/bin/env node
// Long-lived recorder: one headless Chromium that runs JS snippets sent to it over HTTP, so an agent can drive a live app step by step.
//   node recorder.mjs <film-dir> [--port 9477] [--init sign-in.mjs] [--storage state.json] [--scale 2] [--light|--dark]
//   scripts/run.sh -f capture/01-start.js
// Output goes to <film-dir>/rec: shots/ (full frames), patches/ (crops), lapse/<name>/ (time-lapse frames), look/ (small frames for the agent), meta.json, log.jsonl.
// --init loads a module whose default export `async (ctx, h) => {}` signs in, for example by seeding storage. Keep that file out of git.
import { createRequire } from 'node:module';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, '..', 'package.json'));
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const DIR = path.resolve(args[0] ?? '.', 'rec');
const PORT = Number(flag('port', 9477));
const SHOTS = path.join(DIR, 'shots');
const PATCHES = path.join(DIR, 'patches');
const LAPSE = path.join(DIR, 'lapse');
const LOOK = path.join(DIR, 'look');
for (const d of [SHOTS, PATCHES, LAPSE, LOOK]) fs.mkdirSync(d, { recursive: true });
const LOG = path.join(DIR, 'log.jsonl');
const META = path.join(DIR, 'meta.json');
const log = (event) => fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), ...event }) + '\n');

// The film's Device shows a 1440x900 screen, so frames are captured at that size. Scale 2 keeps text sharp under a push-in.
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: Number(flag('scale', 2)),
  colorScheme: args.includes('--dark') ? 'dark' : 'light',
  ...(flag('storage') ? { storageState: path.resolve(flag('storage')) } : {}),
});
ctx.setDefaultTimeout(20_000);
// Registered before --init, so a kill during a slow sign-in stops the recorder. Playwright's own handler closes only the browser.
process.on('SIGTERM', async () => { await browser.close().catch(() => {}); process.exit(0); });

let page = await ctx.newPage();
const consoleErrors = [];
const watch = (p) => {
  p.on('console', (m) => { if (m.type() === 'error') consoleErrors.push({ at: Date.now(), url: p.url(), text: m.text().slice(0, 400) }); });
  p.on('pageerror', (e) => consoleErrors.push({ at: Date.now(), url: p.url(), text: `pageerror ${e.message}`.slice(0, 400) }));
  p.on('response', (r) => { if (r.status() >= 400 && !/\.(png|svg|woff2?)(\?|$)/.test(r.url())) consoleErrors.push({ at: Date.now(), text: `${r.status()} ${r.request().method()} ${r.url().slice(0, 220)}` }); });
};
watch(page);
ctx.on('page', (p) => { watch(p); log({ event: 'newpage', url: p.url() }); });

const meta = fs.existsSync(META) ? JSON.parse(fs.readFileSync(META, 'utf8')) : {};
const saveMeta = () => fs.writeFileSync(META, JSON.stringify(meta, null, 1));
// Crops must stay inside the 1440x900 screen, or the screenshot fails.
const inside = (clip) => {
  const x = Math.max(0, clip.x);
  const y = Math.max(0, clip.y);
  return { x, y, width: Math.min(1440, clip.x + clip.w) - x, height: Math.min(900, clip.y + clip.h) - y };
};
const box = async (target) => {
  const loc = typeof target === 'string' ? page.locator(target).first() : target;
  const b = await loc.boundingBox();
  return b && { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
};

let lapse = null;
const h = {
  dir: DIR,
  meta,
  saveMeta,
  use: (p) => { page = p; return p.url(); },
  pages: () => ctx.pages().map((p, i) => ({ i, url: p.url() })),
  errors: (n = 15) => consoleErrors.slice(-n),
  box,
  // A film frame plus the boxes of the controls the cursor will visit. meta[name] = { at, url, boxes }.
  async snap(name, targets = {}) {
    const boxes = {};
    for (const [key, sel] of Object.entries(targets)) boxes[key] = await box(sel);
    await page.screenshot({ path: path.join(SHOTS, `${name}.jpg`), type: 'jpeg', quality: 92 });
    meta[name] = { at: Date.now(), url: page.url(), boxes };
    saveMeta();
    log({ event: 'snap', name, url: page.url() });
    return boxes;
  },
  // A small crop over a frame, for typing. meta['patch:<name>'] = { at, clip }.
  async patch(name, clip) {
    await page.screenshot({ path: path.join(PATCHES, `${name}.jpg`), type: 'jpeg', quality: 90, clip: inside(clip) });
    const c = inside(clip);
    meta[`patch:${name}`] = { at: Date.now(), clip: { x: c.x, y: c.y, w: c.width, h: c.height } };
    saveMeta();
  },
  // Quick crops of one element, so a moving bar can loop on a still frame. meta['burst:<name>'] = { clip, frames, times }.
  async burst(name, clip, frames = 28, gapMs = 40) {
    const times = [];
    for (let i = 0; i < frames; i++) {
      await page.screenshot({ path: path.join(PATCHES, `${name}-${String(i).padStart(2, '0')}.jpg`), type: 'jpeg', quality: 88, clip: inside(clip) });
      times.push(Date.now());
      await h.sleep(gapMs);
    }
    const c = inside(clip);
    meta[`burst:${name}`] = { clip: { x: c.x, y: c.y, w: c.width, h: c.height }, frames, times };
    saveMeta();
  },
  // A named moment, in ms. The film reads A.times.<key> to show the real length of a wait, for example createdAt - createClickedAt.
  mark(key) {
    if (meta[key] && typeof meta[key] === 'object') throw new Error(`mark: ${key} is already a snap or crop name`);
    meta[key] = Date.now();
    saveMeta();
    log({ event: 'mark', key });
    return meta[key];
  },
  // A small frame for the agent to look at. Not used in the film.
  async look(name = 'look') {
    const file = path.join(LOOK, `${name}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 60, scale: 'css' });
    return file;
  },
  // The visible controls with their boxes, to choose selectors and cursor targets from.
  async controls() {
    return page.evaluate(() => {
      const sel = 'a, button, [role="button"], [role="menuitem"], [role="tab"], input, select, textarea, summary, [role="row"]';
      const norm = (s) => (s ?? '').trim().replace(/\s+/g, ' ');
      const out = [];
      for (const el of document.querySelectorAll(sel)) {
        const r = el.getBoundingClientRect();
        if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > innerHeight) continue;
        const st = getComputedStyle(el);
        if (st.visibility === 'hidden' || st.display === 'none') continue;
        out.push({ tag: el.tagName.toLowerCase(), text: norm(el.innerText || el.getAttribute('aria-label') || el.getAttribute('placeholder') || '').slice(0, 70), box: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] });
      }
      return out.slice(0, 120);
    });
  },
  text: (sel = 'body') => page.locator(sel).first().innerText().then((t) => t.replace(/\n{2,}/g, '\n').slice(0, 4000)),
  lapse: {
    // One frame every `everyMs` until stop(), so a long wait can be cut into a time-lapse.
    // A new start replaces earlier frames of the same name, so a recapture never mixes two runs. { resume: true } keeps them.
    start(name, everyMs = 5000, { resume = false, ...opts } = {}) {
      // The name becomes a folder that start() may delete, so it must be one plain folder name inside rec/lapse.
      if (typeof name !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(name)) throw new Error(`lapse name must start with a letter or digit, then letters, digits, - or _: ${JSON.stringify(name)}`);
      if (lapse) clearInterval(lapse.timer);
      const dir = path.join(LAPSE, name);
      if (!resume) fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
      const target = page;
      const state = { name, n: fs.readdirSync(dir).filter((f) => f.endsWith('.jpg')).length, busy: false, started: Date.now() };
      const tick = async () => {
        if (state.busy) return;
        state.busy = true;
        try {
          const file = path.join(dir, `${String(state.n).padStart(4, '0')}.jpg`);
          await target.screenshot({ path: file, type: 'jpeg', quality: 86, ...opts });
          fs.appendFileSync(path.join(dir, 'frames.jsonl'), JSON.stringify({ n: state.n, at: Date.now() }) + '\n');
          state.n += 1;
        } catch (e) { consoleErrors.push({ at: Date.now(), text: `lapse ${e.message.slice(0, 120)}` }); }
        state.busy = false;
      };
      state.timer = setInterval(tick, everyMs);
      tick();
      lapse = state;
      log({ event: 'lapse-start', name, everyMs });
      return { dir };
    },
    stop() {
      if (!lapse) return null;
      clearInterval(lapse.timer);
      const done = { name: lapse.name, frames: lapse.n, seconds: Math.round((Date.now() - lapse.started) / 1000) };
      log({ event: 'lapse-stop', ...done });
      lapse = null;
      return done;
    },
    status: () => lapse && { name: lapse.name, frames: lapse.n, seconds: Math.round((Date.now() - lapse.started) / 1000) },
  },
  log,
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
};

if (flag('init')) {
  const init = await import(pathToFileURL(path.resolve(flag('init'))).href);
  await init.default(ctx, h);
  log({ event: 'init', file: path.basename(flag('init')) });
}

// /eval runs any JS it gets, so only run.sh may call it: a per-run secret in rec/.token (mode 0600), and no browser requests.
// A web page cannot set the custom header without a CORS preflight, which this server never answers.
const TOKEN = crypto.randomBytes(24).toString('hex');
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
http.createServer(async (req, res) => {
  const reply = (code, value) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(value, null, 1) + '\n'); };
  const host = req.headers.host ?? '';
  const sent = Buffer.from(String(req.headers['x-recorder-token'] ?? ''));
  const allowed = req.method === 'POST' && !req.headers.origin && (host === `127.0.0.1:${PORT}` || host === `localhost:${PORT}`) && sent.length === TOKEN.length && crypto.timingSafeEqual(sent, Buffer.from(TOKEN));
  if (!allowed) return reply(403, { ok: false, error: 'forbidden' });
  let body = '';
  for await (const chunk of req) body += chunk;
  if (req.url === '/ping') return reply(200, { ok: true, pages: h.pages(), lapse: h.lapse.status() });
  if (req.url === '/quit') { reply(200, { ok: true }); await browser.close().catch(() => {}); process.exit(0); }
  try {
    const result = await new AsyncFunction('page', 'ctx', 'h', 'fs', 'path', body)(page, ctx, h, fs, path);
    reply(200, { ok: true, result: result ?? null });
  } catch (e) {
    reply(200, { ok: false, error: String(e?.message ?? e).slice(0, 1500) });
  }
}).on('error', async (e) => {
  // Most often the port is taken by another film's recorder. Leave its token alone and stop.
  console.error(`recorder: ${e.message}. Use --port <n> and PORT=<n> for a second film.`);
  await browser.close().catch(() => {});
  process.exit(1);
}).listen(PORT, '127.0.0.1', () => {
  // The token is written only once this recorder owns the port, so run.sh --ping succeeding means it is ready.
  fs.writeFileSync(path.join(DIR, '.token'), TOKEN, { mode: 0o600 });
  console.log(`recorder on ${PORT}, out ${DIR}`);
});

process.on('unhandledRejection', (e) => console.error('unhandled', e));
