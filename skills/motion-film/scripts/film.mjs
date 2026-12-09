#!/usr/bin/env node
// One entry point for every step, run in this order. <dir> is the film folder.
//   node film.mjs doctor                 check node, ffmpeg, Chromium and the Python packages
//   node film.mjs new <dir>              start a film folder from example/
//   node film.mjs assets <dir>           rec/ captures -> assets/ (WebP + manifest.json)
//   node film.mjs voice <dir>            Kokoro voice for vo.json -> audio/vo (skips lines that did not change)
//   node film.mjs voice <dir> --measure  only measure clips already in audio/vo (your own recorded voice)
//   node film.mjs scores <dir>           a 15 s preview of every score in scores/ -> <dir>/audio/scores/*.m4a, for a person to pick
//   node film.mjs score <dir>            a 15 s preview of the film's own score.json -> <dir>/audio/scores/this-film.m4a
//   node film.mjs preview <dir> [t1,t2]  dev.html, preview/events.json and frames at the given seconds
//   node film.mjs mix <dir>              voice + music (score.json) + effects -> audio/out and assets/audio/*.m4a
//   node film.mjs build <dir>            demo.html, one self-contained file
//   node film.mjs render <dir> [workers] demo.mp4 at 1080p30, frame by frame
//   node film.mjs check <dir>            plays demo.html like a viewer
//   node film.mjs verify <dir>           checks the sound of demo.mp4 without ears
//   node film.mjs all <dir>              voice, preview, mix, preview, build, render, check, verify
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const skill = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scripts = path.join(skill, 'scripts');
const venvPython = path.join(skill, '.venv', 'bin', 'python');
const python = existsSync(venvPython) ? venvPython : 'python3';
const [cmd, dirArg, ...rest] = process.argv.slice(2);
const dir = dirArg ? path.resolve(dirArg) : null;
const at = (...p) => path.join(dir, ...p);
// Positional extras that are not flags, such as the preview times or the render worker count.
const extra = rest.filter((a) => !a.startsWith('--'));

const run = (bin, args, { quiet = false } = {}) => {
  if (!quiet) console.error(`> ${path.basename(bin)} ${args.map((a) => (a.startsWith(skill) || (dir && a.startsWith(dir)) ? path.relative(process.cwd(), a) || '.' : a)).join(' ')}`);
  const r = spawnSync(bin, args, { stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(`failed: ${path.basename(bin)} exited ${r.status ?? r.signal}`);
    process.exit(1);
  }
};
const node = (script, args) => run(process.execPath, [path.join(scripts, script), ...args]);
const py = (script, args) => run(python, [path.join(scripts, script), ...args]);
const need = (file, hint) => {
  if (!existsSync(at(file))) {
    console.error(`missing ${file}: ${hint}`);
    process.exit(1);
  }
};
const encode = (wav, m4a) => run('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-c:a', 'aac', '-b:a', '160k', m4a], { quiet: true });

const steps = {
  doctor() {
    const report = {};
    const ok = (name, fn) => { try { report[name] = fn() ?? 'ok'; } catch (e) { report[name] = `MISSING: ${e.message}`; } };
    ok('node >= 20', () => { if (Number(process.versions.node.split('.')[0]) < 20) throw new Error(process.version); return process.version; });
    ok('ffmpeg', () => { const r = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' }); if (r.status !== 0) throw new Error('install ffmpeg'); return r.stdout.split('\n')[0]; });
    ok('playwright', () => { if (!existsSync(path.join(skill, 'node_modules', 'playwright'))) throw new Error('run setup.sh'); });
    ok('chromium', () => {
      const r = spawnSync(process.execPath, ['-e', "require('playwright').chromium.launch().then(b=>b.close())"], { cwd: skill, encoding: 'utf8' });
      if (r.status !== 0) throw new Error('npx playwright install chromium');
    });
    ok('python packages', () => {
      const r = spawnSync(python, ['-c', 'import numpy, scipy, soundfile, PIL; print("ok")'], { encoding: 'utf8' });
      if (r.status !== 0) throw new Error(`${python}: run setup.sh`);
      return python;
    });
    ok('espeak-ng (voice)', () => { const r = spawnSync('espeak-ng', ['--version'], { encoding: 'utf8' }); if (r.status !== 0) throw new Error('brew install espeak-ng (or apt install espeak-ng)'); return r.stdout.trim(); });
    ok('kokoro (voice)', () => { const r = spawnSync(python, ['-c', 'import kokoro'], { encoding: 'utf8' }); if (r.status !== 0) throw new Error('setup.sh installs it'); });
    ok('faster-whisper (verify)', () => { const r = spawnSync(python, ['-c', 'import faster_whisper'], { encoding: 'utf8' }); if (r.status !== 0) throw new Error('setup.sh installs it'); });
    console.log(JSON.stringify(report, null, 1));
    if (Object.values(report).some((v) => String(v).startsWith('MISSING'))) process.exit(1);
  },
  new() {
    if (existsSync(dir) && readdirSync(dir).length) { console.error(`${dir} is not empty`); process.exit(1); }
    cpSync(path.join(skill, 'example'), dir, { recursive: true });
    // No score yet: the person picks one by ear (scores step), so mix stops until score.json exists.
    rmSync(path.join(dir, 'score.json'), { force: true });
    console.log(JSON.stringify({ created: dir, skill, next: 'edit film.json, theme.css, vo.json and capture/, then start the recorder' }));
  },
  assets() {
    py('prep_assets.py', [dir]);
  },
  voice() {
    need('vo.json', 'write the voice lines first');
    if (rest.includes('--measure')) py('vo.py', [at('vo.json'), at('audio', 'vo'), '--measure']);
    else py('vo.py', [at('vo.json'), at('audio', 'vo')]);
  },
  scores() {
    const out = at('audio', 'scores');
    mkdirSync(out, { recursive: true });
    for (const file of readdirSync(path.join(skill, 'scores')).filter((f) => f.endsWith('.json'))) {
      const wav = path.join(out, file.replace('.json', '.wav'));
      py('synth.py', ['--preview', path.join(skill, 'scores', file), wav]);
      encode(wav, path.join(out, file.replace('.json', '.m4a')));
    }
    console.log(JSON.stringify({ previews: out, next: 'ask the person to listen and pick one; copy it to <dir>/score.json' }));
  },
  // A preview of the film's own score.json, after a change the person asked for.
  score() {
    need('score.json', 'copy a preset from scores/ first');
    const wav = at('audio', 'scores', 'this-film.wav');
    mkdirSync(path.dirname(wav), { recursive: true });
    py('synth.py', ['--preview', at('score.json'), wav]);
    encode(wav, path.join(path.dirname(wav), 'this-film.m4a'));
  },
  preview() {
    node('build.mjs', [dir, 'dev']);
    node('shot.mjs', [at('dev.html'), at('preview'), cmd === 'preview' ? extra[0] ?? '' : '', '--events']);
  },
  mix() {
    need('preview/events.json', 'run preview first');
    need('audio/vo/durations.json', 'run voice first');
    need('score.json', 'run scores, let the person pick, copy the pick to score.json');
    py('synth.py', [at('preview', 'events.json'), at('audio', 'vo'), at('audio', 'out'), '--score', at('score.json')]);
    mkdirSync(at('assets', 'audio'), { recursive: true });
    for (const stem of ['voice', 'music', 'sfx']) encode(at('audio', 'out', `${stem}.wav`), at('assets', 'audio', `${stem}.m4a`));
  },
  build() {
    node('build.mjs', [dir]);
  },
  render() {
    need('audio/out/mix.wav', 'run mix first');
    node('build.mjs', [dir, 'dev']);
    node('render.mjs', [at('dev.html'), at('audio', 'out', 'mix.wav'), at('demo.mp4'), cmd === 'render' ? extra[0] ?? '3' : '3']);
  },
  check() {
    need('demo.html', 'run build first');
    node('check.mjs', [at('demo.html'), at('preview', 'check')]);
  },
  verify() {
    need('demo.mp4', 'run render first');
    py('verify.py', [at('demo.mp4'), at('preview', 'events.json'), at('vo.json'), at('audio', 'vo', 'durations.json'), at('audio', 'out')]);
  },
  // Voice first, because the scenes wait for each line; events again after the mix so the page and the MP4 share one timeline.
  all() {
    if (!rest.includes('--keep-voice')) steps.voice();
    steps.preview();
    steps.mix();
    steps.preview();
    steps.build();
    steps.render();
    steps.check();
    steps.verify();
  },
};

if (!steps[cmd] || (cmd !== 'doctor' && !dir)) {
  console.error('usage: node film.mjs <doctor|new|assets|voice|scores|score|preview|mix|build|render|check|verify|all> <film-dir>');
  process.exit(1);
}
steps[cmd]();
