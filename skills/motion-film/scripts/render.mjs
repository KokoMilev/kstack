#!/usr/bin/env node
// Renders the film to MP4 one frame at a time, so no frame is dropped: node render.mjs <dev.html> <mix.wav> <out.mp4> [workers]
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'package.json'));
const { chromium } = require('playwright');
const [html, audio, out, workersArg] = process.argv.slice(2);
const FPS = 30;
const workers = Math.max(1, Math.floor(Number(workersArg) || 3));
const work = path.join(path.dirname(path.resolve(out)), '.render');
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });

const browser = await chromium.launch();
const probe = await browser.newPage();
await probe.goto(`file://${path.resolve(html)}?render=1`);
await probe.evaluate(() => window.__ready);
const duration = await probe.evaluate(() => window.__film.duration);
await probe.close();
const total = Math.ceil(duration * FPS);
const started = Date.now();

// Each worker renders a run of frames into its own H.264 segment. The segments share one encoder setup, so they join without a re-encode.
const segment = async (index) => {
  const from = Math.floor((total * index) / workers);
  const to = Math.floor((total * (index + 1)) / workers);
  const file = path.join(work, `seg${index}.mp4`);
  const ffmpeg = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-g', '60', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  const closed = new Promise((resolve, reject) => ffmpeg.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ${code}`)))));
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.goto(`file://${path.resolve(html)}?render=1`);
  await page.evaluate(() => window.__ready);
  for (let frame = from; frame < to; frame++) {
    await page.evaluate((t) => window.__seek(t), frame / FPS);
    const shot = await page.screenshot({ type: 'jpeg', quality: 96 });
    if (!ffmpeg.stdin.write(shot)) await new Promise((resolve) => ffmpeg.stdin.once('drain', resolve));
    if (index === 0 && (frame - from) % 300 === 0) console.error(`worker 0: ${frame - from}/${to - from} frames, ${Math.round((Date.now() - started) / 1000)} s`);
  }
  ffmpeg.stdin.end();
  await closed;
  await page.close();
  return file;
};
const files = await Promise.all(Array.from({ length: workers }, (_, i) => segment(i)));
await browser.close();
writeFileSync(path.join(work, 'list.txt'), files.map((f) => `file '${f}'`).join('\n'));
const mux = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(work, 'list.txt'), '-i', audio, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', out], { encoding: 'utf8' });
if (mux.status !== 0) { console.error(mux.stderr); process.exit(1); }
rmSync(work, { recursive: true, force: true });
console.log(JSON.stringify({ out, frames: total, seconds: Math.round((Date.now() - started) / 1000) }));
