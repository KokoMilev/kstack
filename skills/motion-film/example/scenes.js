// The film's script: what shows when. Times are seconds on the film's clock.
// Every frame comes from rec/ through assets/manifest.json. B[frame][control] is the box h.snap stored for that control.
(() => {
  'use strict';
  const { el, Device } = window.FilmKit;
  const k = window.FilmKit.start();
  const { film, A, B, say, line, cue, set, center, column, clock, wipe, card, chapter } = k;
  const config = k.config;
  k.backdrop();

  // ---------- Intro: a title card while the first line plays ----------
  const C1 = say('intro', 1.0) + 0.8;
  card('intro', 0, C1, { brand: config.brand, title: ['Build a report', 'in one click.'], sub: 'From an empty board to six charts.' });
  wipe(C1);
  cue('groove', C1);

  // ---------- Product stage: one browser window for every chapter ----------
  const product = film.scene('product', C1, 999);
  const dev = new Device(film, product, { x: 520, y: 52, w: 1340 });
  dev.url(0, (config.url ?? '').replace(/^https?:\/\//, ''));
  dev.cam(0, 0, 'full');

  // ---------- Chapter 1: Create ----------
  let c = C1;
  chapter('Create', c);
  {
    const add = center(B['10-board'].add);
    const create = center(B['12-typed'].create);
    dev.show(c - 1, '10-board', 0);
    const said = say('new', c + 0.4);
    // The chapter ends when both the typing and the line are done. The column ends there too, or it overlaps the next one.
    const typedAt = c + 2.4 + Object.keys(A.clips).filter((name) => name.startsWith('p-type-')).length * 0.09;
    const next = Math.max(typedAt + 1.0, said + 0.4);
    column(product, c + 0.2, next, { step: [1, 'Create'], head: ['Name your', 'report.'], text: 'Any name works. You can change it later.' });
    dev.cursorAt(c, 900, 700).showCursor(c + 0.4, c + 999);
    dev.moveTo(c + 0.6, 0.9, add.x, add.y + 3).click(c + 1.6);
    dev.show(c + 1.63, '11-dialog', 0.2);
    film.sound('whoosh-soft', c + 1.63, 0.7);
    dev.cam(c + 1.7, 1.1, B['11-dialog'].dialog, { pad: 120, max: 1.8 });
    const typed = k.type(dev, c + 2.4, 'type-', 0.09);
    dev.show(typed, '12-typed', 0);
    dev.moveTo(typed + 0.2, 0.6, create.x, create.y + 2).click(typed + 0.95);
    c = next;
  }

  // ---------- Chapter 2: Build, the real wait as a time-lapse ----------
  chapter('Build', c);
  {
    // The real wait, from the recorder's marks. A missing mark is a capture bug, so stop instead of showing a made-up time.
    if (A.times.builtAt == null || A.times.buildClickedAt == null) throw new Error('no buildClickedAt/builtAt marks in rec/meta.json');
    const seconds = Math.round((A.times.builtAt - A.times.buildClickedAt) / 1000);
    const lapse = set('lapse:build');
    dev.show(c, '13-building', 0.25);
    dev.cam(c + 0.1, 1.1, 'full');
    film.sound('pop', c + 0.2);
    const said = say('building', c + 0.5);
    const done = Math.max(c + 6.5, said + 0.3);
    const end = Math.max(done + 4.4, done + 0.4 + line('ready').dur + 0.6);
    column(product, c + 0.2, end, { step: [2, 'Build'], head: ['It builds', 'itself.'], text: 'Four sources, six charts.' });
    clock(product, c + 0.4, end, c + 1.2, done, seconds, 'the speed of the real job');
    dev.loop(c + 0.25, c + 1.2, set('building-card'), 20);
    dev.lapse(c + 1.2, done, lapse);
    cue('lapse', c + 1.2, done);
    film.sound('riser', c + 1.0, 0.8);
    dev.show(done, '14-ready', 0.4);
    film.sound('success', done, 0.9);
    const open = B['14-ready'].open;
    dev.cam(done + 0.2, 1.1, B['14-ready'].card, { pad: 140, max: 1.7 });
    dev.ring(done + 0.8, done + 4.2, open);
    say('ready', done + 0.4);
    dev.moveTo(done + 1.0, 0.8, open.x + open.w / 2, open.y + open.h / 2);
    c = end;
  }

  // ---------- Outro ----------
  const OUTRO = c;
  const END = OUTRO + 1.0 + line('outro').dur + 2.0;
  wipe(OUTRO);
  cue('outro', OUTRO);
  const s = card('outro', OUTRO, END + 1, { brand: config.brand, title: ['One click.', 'One report.'] });
  say('outro', OUTRO + 0.8);
  if (config.url) {
    const link = el('a', 'cta', s);
    // film.json url can be a bare host or a full URL. The link shows it without the scheme.
    link.href = /^https?:\/\//.test(config.url) ? config.url : `https://${config.url}`;
    link.target = '_blank';
    link.rel = 'noreferrer';
    link.textContent = config.url.replace(/^https?:\/\//, '').replace(/\/$/, '');
    k.fade(link, OUTRO + 2.0, END + 1, { dy: 24, inDur: 0.7 });
  }
  film.sound('success', OUTRO + 2.1, 0.8);

  film.scenes.find((scene) => scene.node === product).t1 = OUTRO;
  k.finish({ end: END, chaptersEnd: OUTRO, poster: 2.4, railParent: product, railFrom: C1 });
})();
