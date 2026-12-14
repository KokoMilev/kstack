// Player: clock, audio, controls. The film itself is window.__film, built by scenes.js.
(() => {
  'use strict';
  const { W, H, clamp } = window.FilmKit;
  const film = window.__film;
  const A = window.__ASSETS__;
  const $ = (id) => document.getElementById(id);
  const fit = $('fit');
  const stage = $('stage');
  const viewport = $('viewport');
  const params = new URLSearchParams(location.search);
  const renderMode = params.has('render');
  if (renderMode) document.body.classList.add('render');
  if (params.has('cc')) document.body.classList.remove('no-cc');

  const layout = () => {
    // The control bar keeps its own 48 px under the picture, except when the page only renders frames.
    const s = Math.min(innerWidth / W, (innerHeight - (renderMode ? 0 : 48)) / H);
    fit.style.width = `${W * s}px`;
    fit.style.height = `${H * s}px`;
    stage.style.transform = `scale(${s})`;
  };
  addEventListener('resize', layout);
  layout();

  // Frame-by-frame rendering: set the time, then wait until every visible image is decoded.
  window.__seek = async (t) => {
    film.render(t);
    const shown = [...stage.querySelectorAll('img')].filter((img) => img.style.visibility !== 'hidden' && img.offsetParent !== null);
    await Promise.all(shown.map((img) => img.decode().catch(() => {})));
    return true;
  };
  window.__ready = Promise.all([...stage.querySelectorAll('img')].map((img) => (img.complete ? null : new Promise((done) => { img.onload = done; img.onerror = done; }))))
    .then(() => document.fonts.ready)
    .then(() => true);

  let t = 0;
  let playing = false;
  let started = false;
  // Before the first play the page shows the title card as a poster.
  film.render(renderMode ? 0 : (film.poster ?? 0));
  if (renderMode) return;

  // Audio: three stems on one clock, so voice and music can be switched off separately.
  let ctx = null;
  const buffers = {};
  const gains = {};
  let sources = [];
  let anchor = 0;
  const on = { voice: true, music: true };

  const loadAudio = async () => {
    if (ctx) return;
    ctx = new AudioContext();
    // The stems add up past full scale on loud moments, so a limiter sits before the output.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -4;
    limiter.knee.value = 4;
    limiter.ratio.value = 14;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;
    limiter.connect(ctx.destination);
    await Promise.all(Object.entries(A.audio).map(async ([name, url]) => {
      const data = await (await fetch(url)).arrayBuffer();
      buffers[name] = await ctx.decodeAudioData(data);
      gains[name] = ctx.createGain();
      gains[name].connect(limiter);
    }));
  };
  const applyGains = () => {
    if (gains.voice) gains.voice.gain.value = on.voice ? 1 : 0;
    if (gains.music) gains.music.gain.value = on.music ? 1 : 0;
  };
  const stopSources = () => {
    for (const source of sources) {
      try { source.stop(); } catch { /* already stopped */ }
    }
    sources = [];
  };
  const startSources = () => {
    stopSources();
    if (!ctx) return;
    for (const [name, buffer] of Object.entries(buffers)) {
      if (t >= buffer.duration) continue;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(gains[name]);
      source.start(0, t);
      sources.push(source);
    }
  };
  // For check.mjs: what the page decoded and whether the audio clock runs.
  window.__audio = () => ({ state: ctx?.state ?? 'none', seconds: ctx ? Math.round(ctx.currentTime * 10) / 10 : 0, playing: sources.length, stems: Object.fromEntries(Object.entries(buffers).map(([name, buffer]) => [name, Math.round(buffer.duration * 100) / 100])) });
  // The film's clock is the audio clock while audio plays, else the wall clock.
  const now = () => (ctx ? ctx.currentTime : performance.now() / 1000);

  const play = async () => {
    if (playing) return;
    await loadAudio().catch(() => { ctx = null; });
    if (ctx?.state === 'suspended') await ctx.resume();
    if (t >= film.duration - 0.05) t = 0;
    // Step mode paused just before a chapter's end: resume at the next chapter, or the same boundary pauses again.
    const ended = film.chapters.find((c) => Math.abs(t - (c.t1 - 0.001)) < 0.002);
    if (ended) t = ended.t1;
    started = true;
    applyGains();
    startSources();
    anchor = now() - t;
    playing = true;
    $('poster').classList.add('gone');
    paint();
    requestAnimationFrame(tick);
  };
  const pause = () => {
    if (!playing) return;
    playing = false;
    stopSources();
    paint();
  };
  const seek = (to) => {
    t = clamp(to, 0, film.duration);
    film.render(t);
    if (playing) {
      startSources();
      anchor = now() - t;
    }
    paint();
  };

  let stepMode = false;
  const chapterAt = (time) => film.chapters.findIndex((c) => time >= c.t0 && time < c.t1);
  const tick = () => {
    if (!playing) return;
    const before = t;
    t = now() - anchor;
    if (stepMode) {
      const was = chapterAt(before);
      if (was >= 0 && chapterAt(t) !== was && t >= film.chapters[was].t1) {
        t = film.chapters[was].t1 - 0.001;
        film.render(t);
        pause();
        return;
      }
    }
    if (t >= film.duration) {
      t = film.duration;
      film.render(t);
      pause();
      return;
    }
    film.render(t);
    paintTime();
    requestAnimationFrame(tick);
  };

  // Controls
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const scrub = $('scrub');
  const paintTime = () => {
    $('time').textContent = `${fmt(t)} / ${fmt(film.duration)}`;
    scrub.firstElementChild.style.transform = `scaleX(${t / film.duration})`;
    scrub.setAttribute('aria-valuenow', Math.round(t));
  };
  const paint = () => {
    paintTime();
    $('play').innerHTML = playing ? '<svg viewBox="0 0 24 24"><path d="M6 4.5h4v15H6zm8 0h4v15h-4z"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z"/></svg>';
  };
  for (const chapter of film.chapters) {
    const mark = document.createElement('b');
    mark.style.left = `${(chapter.t0 / film.duration) * 100}%`;
    scrub.appendChild(mark);
  }
  scrub.setAttribute('aria-valuemin', 0);
  scrub.setAttribute('aria-valuemax', Math.round(film.duration));
  const scrubTo = (e) => {
    const box = scrub.getBoundingClientRect();
    seek(((e.clientX - box.left) / box.width) * film.duration);
  };
  let dragging = false;
  scrub.addEventListener('pointerdown', (e) => { dragging = true; scrub.setPointerCapture(e.pointerId); scrubTo(e); });
  scrub.addEventListener('pointermove', (e) => dragging && scrubTo(e));
  scrub.addEventListener('pointerup', () => { dragging = false; });

  const toggle = (id, apply) => {
    const button = $(id);
    button.addEventListener('click', () => {
      const pressed = button.getAttribute('aria-pressed') !== 'true';
      button.setAttribute('aria-pressed', pressed);
      apply(pressed);
    });
    return button;
  };
  const buttons = {
    cc: toggle('cc', (v) => document.body.classList.toggle('no-cc', !v)),
    voice: toggle('voice', (v) => { on.voice = v; applyGains(); if (!v && document.body.classList.contains('no-cc')) buttons.cc.click(); }),
    music: toggle('music', (v) => { on.music = v; applyGains(); }),
    steps: toggle('steps', (v) => { stepMode = v; }),
  };
  $('play').addEventListener('click', () => (playing ? pause() : play()));
  $('poster').addEventListener('click', play);
  $('full').addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : viewport.requestFullscreen()));
  stage.addEventListener('click', (e) => {
    const seg = e.target.closest('.rail-seg');
    if (e.target.closest('a')) return;
    if (seg) {
      seek(film.chapters[Number(seg.dataset.i)].t0 + 0.01);
      if (!playing) play();
    } else if (playing) pause();
    else play();
  });

  const jump = (dir) => {
    const i = chapterAt(t);
    const starts = film.chapters.map((c) => c.t0);
    if (dir > 0) seek(starts.find((s) => s > t + 0.05) ?? film.duration - 0.05);
    else seek([...starts].reverse().find((s) => s < t - 1.5) ?? 0);
    return i;
  };
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === ' ' || key === 'k') { e.preventDefault(); if (playing) pause(); else play(); }
    else if (key === 'arrowright') jump(1);
    else if (key === 'arrowleft') jump(-1);
    else if (key === 'c') buttons.cc.click();
    else if (key === 'm') buttons.music.click();
    else if (key === 'v') buttons.voice.click();
    else if (key === 's') buttons.steps.click();
    else if (key === 'f') $('full').click();
  });

  paint();
})();
