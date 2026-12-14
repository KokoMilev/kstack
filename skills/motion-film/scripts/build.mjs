#!/usr/bin/env node
// Builds the film page from a film folder.
//   node build.mjs <film-dir> dev   -> <film-dir>/dev.html, which loads images and audio from assets/ (fast to iterate)
//   node build.mjs <film-dir>       -> <film-dir>/demo.html, one self-contained file
// Reads from the skill: lib/engine.js, lib/kit.js, lib/player.js, lib/film.css, lib/template.html.
// Reads from the film: film.json, scenes.js, theme.css (optional), vo.json, assets/, audio/vo/durations.json, preview/events.json.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const lib = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'lib');
const dir = path.resolve(process.argv[2] ?? '.');
const dev = process.argv[3] === 'dev';
const has = (f) => existsSync(path.join(dir, f));
const read = (f) => readFileSync(path.join(dir, f), 'utf8');
const readLib = (f) => readFileSync(path.join(lib, f), 'utf8');
const b64 = (f) => readFileSync(path.join(dir, f)).toString('base64');
const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const config = JSON.parse(read('film.json'));
const manifest = has('assets/manifest.json') ? JSON.parse(read('assets/manifest.json')) : { images: {}, clips: {}, sets: {}, boxes: {}, times: {} };
// Real clip lengths once the voice exists. Before that each line gets a guess from its word count, so record the voice before you time the music.
const durations = has('audio/vo/durations.json') ? JSON.parse(read('audio/vo/durations.json')) : {};
const lines = JSON.parse(read('vo.json'));
const guessed = lines.filter((line) => durations[line.id] == null).map((line) => line.id);
const timeline = { lines: lines.map((line) => ({ id: line.id, text: line.text, dur: durations[line.id] ?? Math.max(1.5, line.text.split(' ').length * 0.38) })) };
const audioFiles = ['voice', 'music', 'sfx'].filter((n) => has(`assets/audio/${n}.m4a`));

const assets = { config, clips: manifest.clips, sets: manifest.sets, boxes: manifest.boxes, times: manifest.times, timeline, images: {}, audio: {} };
if (dev) {
  for (const [name, file] of Object.entries(manifest.images)) assets.images[name] = `assets/${file}`;
  for (const name of audioFiles) assets.audio[name] = `assets/audio/${name}.m4a`;
} else {
  // Only the frames the script shows, as listed by `shot.mjs --events` from the dev build.
  if (!has('preview/events.json')) throw new Error('no preview/events.json: run film.mjs preview first');
  const used = new Set(JSON.parse(read('preview/events.json')).used);
  for (const [name, file] of Object.entries(manifest.images)) if (used.has(name)) assets.images[name] = `data:image/webp;base64,${b64(`assets/${file}`)}`;
  for (const name of audioFiles) assets.audio[name] = `data:audio/mp4;base64,${b64(`assets/audio/${name}.m4a`)}`;
}
const fontFamily = config.font?.family ?? 'Inter';
const font = config.font?.file && has(config.font.file)
  ? `<style>@font-face{font-family:'${fontFamily}';font-style:normal;font-weight:100 900;font-display:block;src:url(data:font/woff2;base64,${b64(config.font.file)}) format('woff2');}</style>`
  : '';
for (const key of ['logo', 'font']) {
  const file = key === 'font' ? config.font?.file : config.logo;
  if (file && !has(file)) console.error(`warning: film.json ${key} file ${file} not found in the film folder, so it is left out`);
}
const logo = config.logo && has(config.logo) ? read(config.logo).replace(/fill="white"/g, 'fill="currentColor"').replace(/<svg /, '<svg class="logo" ') : '';
const css = readLib('film.css') + (has('theme.css') ? `\n${read('theme.css')}` : '');
const js = [readLib('engine.js'), readLib('kit.js'), read('scenes.js'), readLib('player.js')].join('\n;\n');
const poster = config.poster ?? {};
// Function replacers, because a string replacement reads $' and $& in the film's own code as patterns.
const html = readLib('template.html')
  .replace('<!--TITLE-->', () => escapeHtml(config.title ?? 'Film'))
  .replace('<!--POSTER-->', () => `${escapeHtml(poster.title ?? 'Play the film')}<small>${escapeHtml(poster.sub ?? '')}</small>`)
  .replace('<!--FONT-->', () => font)
  .replace('<!--CSS-->', () => `<style>${css}</style>`)
  .replace('<!--ASSETS-->', () => `<script>window.__ASSETS__=${JSON.stringify(assets).replace(/</g, '\\u003c')};window.__LOGO__=${JSON.stringify(logo).replace(/</g, '\\u003c')};</script>`)
  .replace('<!--JS-->', () => `<script>${js.replace(/<\/script/g, '<\\/script')}</script>`);
const out = path.join(dir, dev ? 'dev.html' : 'demo.html');
writeFileSync(out, html);
console.log(JSON.stringify({ out, megabytes: Math.round(Buffer.byteLength(html) / 1e5) / 10, images: Object.keys(assets.images).length, audio: audioFiles, guessedLineLengths: guessed }));
