// Building blocks a film's scenes.js uses. Call FilmKit.start() once at the top of scenes.js and k.finish() at the end.
(() => {
  'use strict';
  const { el, clamp, Film } = window.FilmKit;

  window.FilmKit.start = () => {
    const A = window.__ASSETS__;
    const stage = document.getElementById('stage');
    const film = new Film(stage);
    window.__film = film;
    film.voice = [];
    film.cues = [];
    const round = (t) => Math.round(t * 1000) / 1000;
    const LINES = Object.fromEntries((A.timeline.lines ?? []).map((line) => [line.id, line]));

    // A named span for the music: 'groove' (drums start), 'lapse' (fast hats over a time-lapse), 'break' (drums drop out), 'outro'.
    const cue = (name, t0, t1 = t0) => film.cues.push({ name, t0: round(t0), t1: round(t1) });
    // Starts a voice-over line and returns when it ends, so the next beat can wait for it.
    const say = (id, at) => {
      if (!LINES[id]) throw new Error(`say: no line "${id}" in vo.json`);
      const line = LINES[id];
      film.voice.push({ id, t: round(at) });
      film.captions.push({ t0: at, t1: at + line.dur + 0.3, text: line.text });
      return at + line.dur;
    };
    const line = (id) => {
      if (!LINES[id]) throw new Error(`line: no line "${id}" in vo.json`);
      return LINES[id];
    };
    const set = (name) => A.sets[name] ?? [];
    const center = (box) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });

    // Two soft glows that drift with the clock, and a fine grain, under everything.
    const backdrop = () => {
      const glowA = el('div', 'glow glow-a', stage);
      const glowB = el('div', 'glow glow-b', stage);
      el('div', 'grain', stage);
      film.each((t) => {
        glowA.style.transform = `translate3d(${(Math.sin(t * 0.19) * 110).toFixed(1)}px,${(Math.cos(t * 0.13) * 70).toFixed(1)}px,0)`;
        glowB.style.transform = `translate3d(${(Math.cos(t * 0.16) * 100).toFixed(1)}px,${(Math.sin(t * 0.11) * 80).toFixed(1)}px,0)`;
      });
    };

    // Lines of big type that rise out of their own baseline.
    const rise = (parent, tag, cls, lines, t0, t1, { gap = 0.075, dist = 90 } = {}) => {
      const node = el(tag, cls, parent);
      lines.forEach((text, i) => {
        const wrap = el('span', 'line', node);
        const inner = el('span', '', wrap);
        inner.textContent = text;
        const a = t0 + i * gap;
        film.anim(inner, { y: [[a, dist], [a + 0.7, 0, 'out5']], o: [[a, 0], [a + 0.01, 1], [t1 - 0.3, 1], [t1, 0, 'in']] });
      });
      return node;
    };
    const fade = (node, t0, t1, { dy = 14, inDur = 0.5 } = {}) =>
      film.anim(node, { o: [[t0, 0], [t0 + inDur, 1, 'out'], [t1 - 0.3, 1], [t1, 0, 'in']], y: [[t0, dy], [t0 + inDur + 0.1, 0, 'out5']] });

    // Chevron wipe: covers the stage at time t, so a cut at t is hidden under it.
    const wipes = el('div', 'scene', stage);
    wipes.style.zIndex = 40;
    const wipe = (t, { sound = true } = {}) => {
      const a = el('div', 'wipe wipe-a', wipes);
      film.anim(a, { x: [[t - 0.62, -2470], [t, -250, 'in'], [t + 0.1, -250], [t + 0.72, 1960, 'out']], o: [[t - 0.63, 0], [t - 0.62, 1], [t + 0.72, 1], [t + 0.73, 0]] });
      if (sound) film.sound('swoosh', t - 0.42);
    };

    // A full-bleed title card: brand line, big rising title, one sub line. The card is gone at t1, so put a wipe at t1.
    const card = (id, t0, t1, { brand, title, sub, cls = 'card-accent' }) => {
      const s = film.scene(id, t0, t1, cls);
      // The type holds until after t1, so it never fades out on screen before the wipe covers it.
      const hold = t1 + 1;
      if (brand != null) {
        const node = el('div', 'brandline', s, `${window.__LOGO__ ?? ''}${window.__LOGO__ ? '<i></i>' : ''}<span></span>`);
        node.lastChild.textContent = brand;
        fade(node, t0 + 0.15, hold, { dy: 0 });
      }
      rise(s, 'h1', 'title', title, t0 + 0.4, hold, { gap: 0.11, dist: 190 });
      if (sub) {
        const p = el('p', 'title-sub', s);
        p.textContent = sub;
        fade(p, t0 + 1.6, hold, { dy: 24, inDur: 0.7 });
      }
      return s;
    };

    // Left column beside the browser window: a step marker, a headline and one supporting line per beat.
    const column = (parent, t0, t1, { step, head, text }) => {
      const node = el('div', 'say', parent);
      if (step) {
        const mark = el('div', 'say-step', node, `<b>${step[0]}</b><span></span>`);
        mark.lastChild.textContent = step[1];
        fade(mark, t0, t1, { dy: 0 });
      }
      rise(node, 'h2', '', head, t0 + 0.1, t1, { dist: 74 });
      if (text) {
        const p = el('p', '', node);
        p.textContent = text;
        fade(p, t0 + 0.45, t1);
      }
      return node;
    };

    // The real length of a long job, counted up while the film plays it fast. seconds comes from A.times marks.
    const clock = (parent, t0, t1, runFrom, runTo, seconds, note) => {
      const times = Math.max(1, Math.round(seconds / (runTo - runFrom)));
      const node = el('div', 'clock', parent);
      const time = el('div', 'clock-time', node);
      const row = el('div', 'clock-note', node);
      const speed = el('b', '', row);
      el('span', '', row).textContent = note;
      const bar = el('div', 'clock-bar', node, '<i></i>');
      speed.textContent = `${times}x`;
      fade(node, t0, t1);
      film.anim(node, { '--p': [[runFrom, 0], [runTo, 1, 'lin']] }, (v) => {
        const now = Math.round(v['--p'] * seconds);
        const text = `${Math.floor(now / 60)}:${String(now % 60).padStart(2, '0')}`;
        if (time.textContent !== text) time.textContent = text;
        bar.firstChild.style.setProperty('--p', v['--p'].toFixed(4));
      });
      return node;
    };

    // A label that points at a screen point and follows the camera. side: left, right, up or down of the point.
    const tag = (dev, parent, t0, t1, at, html, side = 'left', { dx = 0, dy = 0 } = {}) => {
      const node = el('div', `tag ${side}`, parent, html);
      film.anim(node, { o: [[t0, 0], [t0 + 0.3, 1, 'out'], [t1 - 0.25, 1], [t1, 0, 'in']], s: [[t0, 0.86], [t0 + 0.5, 1, 'back']] }, (v, t) => {
        const p = dev.toStage(t, at.x, at.y);
        const w = node.offsetWidth;
        const h = node.offsetHeight;
        const ox = side === 'left' ? -w - 22 : side === 'right' ? 22 : -w / 2;
        const oy = side === 'up' ? -h - 22 : side === 'down' ? 22 : -h / 2;
        node.style.transform = `translate3d(${(p.x + ox + dx).toFixed(1)}px,${(p.y + oy + dy).toFixed(1)}px,0) scale(${v.s.toFixed(4)})`;
      });
      return node;
    };

    // Typing: one crop per letter (h.patch names '<prefix>01', '<prefix>02', ...), each with a key sound. Returns when it ends.
    const type = (dev, t0, prefix, per = 0.09) => {
      const letters = Object.keys(A.clips).filter((name) => name.startsWith(`p-${prefix}`)).sort();
      letters.forEach((name, i) => {
        dev.patch(t0 + i * per, t0 + (i + 1) * per + (i === letters.length - 1 ? 0.3 : 0), name);
        film.sound('key', t0 + i * per, 0.8);
      });
      return t0 + letters.length * per;
    };

    const chapters = [];
    const chapter = (label, t0) => {
      if (chapters.length) chapters[chapters.length - 1].t1 = t0;
      chapters.push({ label, t0, t1: t0 + 1 });
    };

    // Closes the film: last chapter ends at chaptersEnd, the rail sits in railParent and fades in at railFrom, captions on top.
    const finish = ({ end, chaptersEnd, poster = 0, railParent = null, railFrom = 0 }) => {
      if (chapters.length) chapters[chapters.length - 1].t1 = chaptersEnd ?? end;
      film.duration = end;
      film.chapters = chapters;
      film.poster = poster;
      if (railParent && chapters.length) {
        const rail = el('div', 'rail', railParent);
        const segs = chapters.map((ch, i) => {
          const seg = el('div', 'rail-seg', rail, '<i class="fill"></i><em></em><span></span>');
          seg.dataset.i = i;
          seg.children[1].textContent = i + 1;
          seg.children[2].textContent = ch.label;
          return seg;
        });
        film.anim(rail, { o: [[railFrom + 0.2, 0], [railFrom + 0.9, 1, 'out']], y: [[railFrom + 0.2, 30], [railFrom + 1.0, 0, 'out5']] });
        film.each((t) => {
          chapters.forEach((ch, i) => {
            const p = clamp((t - ch.t0) / (ch.t1 - ch.t0));
            const state = t >= ch.t1 ? 'done' : t >= ch.t0 ? 'now' : '';
            if (segs[i].dataset.state !== state) {
              segs[i].dataset.state = state;
              segs[i].className = `rail-seg ${state}`;
            }
            segs[i].firstChild.style.setProperty('--p', state === 'done' ? 0 : p.toFixed(4));
          });
        });
      }
      const caption = el('div', 'caption', stage);
      caption.style.zIndex = 30;
      film.each((t) => {
        const current = film.captions.find((cap) => t >= cap.t0 && t < cap.t1);
        const text = current?.text ?? '';
        if (caption.textContent !== text) caption.textContent = text;
      });
    };

    return { film, stage, A, B: A.boxes, config: A.config ?? {}, cue, say, line, set, center, backdrop, rise, fade, wipe, card, column, clock, tag, type, chapter, chapters, finish };
  };
})();
