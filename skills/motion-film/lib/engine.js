// Film engine: every pixel is a function of the time t, so the film can be scrubbed and rendered frame by frame.
'use strict';

const W = 1920;
const H = 1080;
const SCREEN_W = 1440;
const SCREEN_H = 900;
const BAR = 46;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, p) => a + (b - a) * p;
const el = (tag, cls, parent, html) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (html != null) node.innerHTML = html;
  if (parent) parent.appendChild(node);
  return node;
};

const EASE = {
  lin: (p) => p,
  in: (p) => p * p * p,
  out: (p) => 1 - (1 - p) ** 3,
  io: (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2),
  out5: (p) => 1 - (1 - p) ** 5,
  io5: (p) => (p < 0.5 ? 16 * p ** 5 : 1 - (-2 * p + 2) ** 5 / 2),
  back: (p) => 1 + 2.4 * (p - 1) ** 3 + 1.4 * (p - 1) ** 2,
  // Settles past the target once, like a card dropped into place.
  spring: (p) => 1 - Math.cos(p * Math.PI * 2.6) * Math.exp(-p * 5.2),
};

// Keyframes [[time, value, ease]], held before the first and after the last. The ease belongs to the segment that ends at its keyframe.
class Track {
  constructor(keys) {
    this.k = keys.map(([t, v, e]) => ({ t, v, e: EASE[e ?? 'io'] })).sort((a, b) => a.t - b.t);
  }
  at(t) {
    const k = this.k;
    if (t <= k[0].t) return k[0].v;
    const last = k[k.length - 1];
    if (t >= last.t) return last.v;
    let i = 1;
    while (k[i].t < t) i += 1;
    const a = k[i - 1];
    const b = k[i];
    return lerp(a.v, b.v, b.e((t - a.t) / (b.t - a.t)));
  }
}

class Film {
  constructor(stage) {
    this.stage = stage;
    this.anims = [];
    this.scenes = [];
    this.updaters = [];
    this.sfx = [];
    this.chapters = [];
    this.captions = [];
    this.duration = 0;
    this.images = new Map();
  }

  // A scene's element exists only between its times, so off-screen scenes cost nothing.
  scene(id, t0, t1, cls = '') {
    const node = el('div', `scene ${cls}`, this.stage);
    node.dataset.scene = id;
    this.scenes.push({ node, t0, t1, on: null });
    this.duration = Math.max(this.duration, t1);
    return node;
  }

  // Animates x, y, s, sx, sy, r, o and any --css-variable of one element.
  anim(node, tracks, fn) {
    const built = {};
    for (const [key, keys] of Object.entries(tracks)) built[key] = new Track(keys);
    this.anims.push({ node, tracks: built, fn, shown: null });
    return node;
  }

  each(fn) {
    this.updaters.push(fn);
  }

  sound(name, t, gain = 1) {
    this.sfx.push({ name, t: Math.round(t * 1000) / 1000, gain });
  }

  image(name) {
    const src = window.__ASSETS__.images[name];
    if (!src) throw new Error(`no image ${name}`);
    // The build embeds only the images the script asked for.
    (this.used ??= new Set()).add(name);
    return src;
  }

  render(t) {
    this.t = t;
    for (const scene of this.scenes) {
      const on = t >= scene.t0 && t < scene.t1;
      if (on !== scene.on) {
        scene.node.style.display = on ? '' : 'none';
        scene.on = on;
      }
    }
    for (const a of this.anims) {
      const v = {};
      for (const key in a.tracks) v[key] = a.tracks[key].at(t);
      const style = a.node.style;
      // Only an element with its own opacity track decides its visibility. Others follow their parent.
      if ('o' in v) {
        const shown = v.o > 0.003;
        if (shown !== a.shown) {
          style.visibility = shown ? 'inherit' : 'hidden';
          a.shown = shown;
        }
        if (!shown) continue;
        style.opacity = v.o;
      }
      if ('x' in v || 'y' in v || 's' in v || 'r' in v || 'sx' in v || 'sy' in v) {
        const sx = (v.s ?? 1) * (v.sx ?? 1);
        const sy = (v.s ?? 1) * (v.sy ?? 1);
        style.transform = `translate3d(${(v.x ?? 0).toFixed(2)}px,${(v.y ?? 0).toFixed(2)}px,0) rotate(${(v.r ?? 0).toFixed(3)}deg) scale(${sx.toFixed(4)},${sy.toFixed(4)})`;
      }
      for (const key in v) if (key.startsWith('--')) style.setProperty(key, v[key].toFixed(4));
      if (a.fn) a.fn(v, t);
    }
    for (const fn of this.updaters) fn(t);
  }
}

// A browser window that shows captured frames. The bar stays put and the page zooms inside the view, with a cursor and highlights in screen pixels.
class Device {
  constructor(film, parent, { x, y, w }) {
    this.film = film;
    this.x = x;
    this.y = y;
    this.vw = w;
    this.vh = (w * SCREEN_H) / SCREEN_W;
    this.k0 = w / SCREEN_W;
    this.root = el('div', 'device', parent);
    Object.assign(this.root.style, { left: `${x}px`, top: `${y}px`, width: `${w}px` });
    this.bar = el('div', 'device-bar', this.root, '<i></i><i></i><i></i><div class="device-url"><svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg><span></span></div>');
    this.urlText = this.bar.querySelector('span');
    this.view = el('div', 'device-view', this.root);
    this.view.style.height = `${this.vh}px`;
    this.screen = el('div', 'screen', this.view);
    this.frameLayer = el('div', 'layer', this.screen);
    this.patchLayer = el('div', 'layer', this.screen);
    this.fxLayer = el('div', 'layer', this.screen);
    this.cursor = el('div', 'cursor', this.screen, '<svg viewBox="0 0 28 28"><path d="M6 3.5 L6 22 L10.8 17.6 L13.9 24.6 L17 23.2 L13.9 16.4 L20.4 16.2 Z" fill="#fff" stroke="#0b0f17" stroke-width="1.6" stroke-linejoin="round"/></svg>');
    this.frames = [];
    this.patches = [];
    this.cams = [];
    this.moves = [];
    this.clicks = [];
    this.urls = [];
    this.cursorOn = [];
    this.imgs = new Map();
    film.each((t) => this.update(t));
  }

  img(name, layer, clip) {
    let node = this.imgs.get(name);
    if (!node) {
      node = el('img', 'shot', layer);
      node.decoding = 'async';
      node.src = this.film.image(name);
      if (clip) Object.assign(node.style, { left: `${clip.x}px`, top: `${clip.y}px`, width: `${clip.w}px`, height: `${clip.h}px` });
      node.style.visibility = 'hidden';
      this.imgs.set(name, node);
    }
    return node;
  }

  // Shows a full frame from t on, cross-faded over `fade` seconds.
  show(t, name, fade = 0.22) {
    this.frames.push({ t, name, fade });
    this.frames.sort((a, b) => a.t - b.t);
    this.img(name, this.frameLayer);
    return this;
  }

  // Frames spread evenly over [t0, t1], each dissolving into the next: a time-lapse.
  lapse(t0, t1, names) {
    const step = (t1 - t0) / names.length;
    names.forEach((name, i) => this.show(t0 + i * step, name, i === 0 ? 0.2 : step));
    return this;
  }

  // A crop that sits over the frame between t0 and t1.
  patch(t0, t1, name) {
    this.patches.push({ t0, t1, names: [name], fps: 0 });
    this.img(name, this.patchLayer, window.__ASSETS__.clips[name]);
    return this;
  }

  // A burst of crops that loops, so a progress bar keeps moving on a still frame.
  loop(t0, t1, names, fps = 18) {
    for (const name of names) this.img(name, this.patchLayer, window.__ASSETS__.clips[name]);
    this.patches.push({ t0, t1, names, fps });
    return this;
  }

  url(t, text) {
    this.urls.push({ t, text });
    return this;
  }

  // Camera keyframe: a screen rect to frame, or 'full'. The move starts at t and takes dur seconds.
  cam(t, dur, target, { pad = 50, ease = 'io', max = 2.1 } = {}) {
    let cam = { cx: SCREEN_W / 2, cy: SCREEN_H / 2, z: 1 };
    if (target !== 'full') {
      const z = clamp(Math.min(SCREEN_W / (target.w + pad * 2), SCREEN_H / (target.h + pad * 2)), 1, max);
      cam = { cx: target.x + target.w / 2, cy: target.y + target.h / 2, z };
    }
    this.cams.push({ t, dur, ...cam, ease: EASE[ease] });
    this.cams.sort((a, b) => a.t - b.t);
    return this;
  }

  camAt(t) {
    const cams = this.cams;
    let state = cams[0] ?? { cx: SCREEN_W / 2, cy: SCREEN_H / 2, z: 1 };
    for (let i = 0; i < cams.length; i++) {
      const c = cams[i];
      if (t < c.t) break;
      const from = i === 0 ? c : state;
      const p = c.dur > 0 ? c.ease(clamp((t - c.t) / c.dur)) : 1;
      state = { cx: lerp(from.cx, c.cx, p), cy: lerp(from.cy, c.cy, p), z: Math.exp(lerp(Math.log(from.z), Math.log(c.z), p)) };
      if (p < 1) break;
    }
    // The page always covers the view, so a push-in near an edge stops at the edge.
    const K = this.k0 * state.z;
    const tx = clamp(this.vw / 2 - K * state.cx, this.vw - K * SCREEN_W, 0);
    const ty = clamp(this.vh / 2 - K * state.cy, this.vh - K * SCREEN_H, 0);
    return { K, tx, ty };
  }

  // Stage position of a screen point at time t, for labels that follow the camera.
  toStage(t, x, y) {
    const { K, tx, ty } = this.camAt(t);
    return { x: this.x + tx + K * x, y: this.y + BAR + ty + K * y, K };
  }

  cursorAt(t, x, y) {
    this.moves.push({ t, dur: 0, x, y });
    return this;
  }

  moveTo(t, dur, x, y, bend = 0.14) {
    this.moves.push({ t, dur, x, y, bend });
    return this;
  }

  showCursor(t0, t1) {
    this.cursorOn.push([t0, t1]);
    return this;
  }

  click(t, { sound = 'click' } = {}) {
    this.clicks.push(t);
    if (sound) this.film.sound(sound, t);
    return this;
  }

  // An outline that draws attention to a control between t0 and t1.
  ring(t0, t1, box, { pad = 6, radius = 10 } = {}) {
    const node = el('div', 'ring', this.fxLayer);
    Object.assign(node.style, { left: `${box.x - pad}px`, top: `${box.y - pad}px`, width: `${box.w + pad * 2}px`, height: `${box.h + pad * 2}px`, borderRadius: `${radius}px` });
    this.film.anim(node, { o: [[t0, 0], [t0 + 0.3, 1, 'out'], [t1 - 0.3, 1], [t1, 0, 'in']], s: [[t0, 1.14], [t0 + 0.5, 1, 'out5']] });
    return this;
  }

  // Dims the screen except one box.
  spot(t0, t1, box, { pad = 10, radius = 14, dim = 0.62 } = {}) {
    const node = el('div', 'spot', this.fxLayer);
    Object.assign(node.style, { left: `${box.x - pad}px`, top: `${box.y - pad}px`, width: `${box.w + pad * 2}px`, height: `${box.h + pad * 2}px`, borderRadius: `${radius}px` });
    node.style.setProperty('--dim', dim);
    this.film.anim(node, { o: [[t0, 0], [t0 + 0.45, 1, 'out'], [t1 - 0.4, 1], [t1, 0, 'in']] });
    return this;
  }

  cursorPos(t) {
    const moves = this.moves;
    let pos = { x: moves[0]?.x ?? 0, y: moves[0]?.y ?? 0 };
    for (const m of moves) {
      if (t < m.t) break;
      if (m.dur === 0) {
        pos = { x: m.x, y: m.y };
        continue;
      }
      const p = EASE.io(clamp((t - m.t) / m.dur));
      // A slight arc reads as a hand, a straight line as a robot.
      const dx = m.x - pos.x;
      const dy = m.y - pos.y;
      const arc = Math.sin(p * Math.PI) * (m.bend ?? 0);
      pos = { x: lerp(pos.x, m.x, p) - dy * arc, y: lerp(pos.y, m.y, p) + dx * arc };
      if (p < 1) break;
    }
    return pos;
  }

  update(t) {
    if (this.root.offsetParent === null) return;
    const { K, tx, ty } = this.camAt(t);
    this.screen.style.transform = `translate3d(${tx.toFixed(2)}px,${ty.toFixed(2)}px,0) scale(${K.toFixed(5)})`;

    // Frames: the newest one on top, the one before it underneath while the fade runs.
    let top = -1;
    for (let i = 0; i < this.frames.length; i++) if (this.frames[i].t <= t) top = i;
    const visible = new Map();
    if (top >= 0) {
      const f = this.frames[top];
      const p = f.fade > 0 ? clamp((t - f.t) / f.fade) : 1;
      if (p < 1 && top > 0) visible.set(this.frames[top - 1].name, { o: 1, z: 1 });
      visible.set(f.name, { o: p, z: 2 });
    }
    for (const patch of this.patches) {
      if (t < patch.t0 || t >= patch.t1) continue;
      const index = patch.fps ? Math.floor((t - patch.t0) * patch.fps) % patch.names.length : 0;
      visible.set(patch.names[index], { o: 1, z: 3 });
    }
    for (const [name, node] of this.imgs) {
      const state = visible.get(name);
      const key = state ? `${state.o.toFixed(3)}:${state.z}` : 'off';
      if (node.dataset.k === key) continue;
      node.dataset.k = key;
      if (!state) {
        node.style.visibility = 'hidden';
      } else {
        node.style.visibility = 'visible';
        node.style.opacity = state.o;
        node.style.zIndex = state.z;
      }
    }

    let url = '';
    for (const u of this.urls) if (u.t <= t) url = u.text;
    if (this.urlText.textContent !== url) this.urlText.textContent = url;

    // Cursor and click ripples keep their size on the stage whatever the zoom.
    const on = this.cursorOn.some(([a, b]) => t >= a && t < b);
    this.cursor.style.visibility = on ? 'visible' : 'hidden';
    if (on) {
      const pos = this.cursorPos(t);
      let press = 1;
      for (const c of this.clicks) {
        const d = t - c;
        if (d > -0.07 && d < 0.22) press = d < 0 ? lerp(1, 0.8, (d + 0.07) / 0.07) : lerp(0.8, 1, EASE.out(d / 0.22));
      }
      this.cursor.style.transform = `translate3d(${pos.x.toFixed(2)}px,${pos.y.toFixed(2)}px,0) scale(${((press * 1.35) / K).toFixed(4)})`;
    }
    if (!this.rippleNodes) this.rippleNodes = this.clicks.map(() => el('div', 'ripple', this.screen));
    this.clicks.forEach((c, i) => {
      const node = this.rippleNodes[i];
      const d = t - c;
      if (d < 0 || d > 0.6) {
        if (node.style.visibility !== 'hidden') node.style.visibility = 'hidden';
        return;
      }
      const pos = this.cursorPos(c);
      const p = EASE.out(d / 0.6);
      node.style.visibility = 'visible';
      node.style.opacity = 1 - p;
      node.style.transform = `translate3d(${pos.x}px,${pos.y}px,0) scale(${(lerp(0.25, 1.5, p) / K).toFixed(4)})`;
    });
  }
}

window.FilmKit = { W, H, SCREEN_W, SCREEN_H, BAR, clamp, lerp, el, EASE, Track, Film, Device };
