"""Original music, sound effects and the final mix for the film. Everything is synthesized here: no samples, no downloads.

Usage:
  synth.py <events.json> <vo-dir> <out-dir> --score <score.json>
      events.json comes from the film page: duration, voice [{id, t}], sfx [{name, t, gain}], cues [{name, t0, t1}].
      Writes voice.wav, music.wav, sfx.wav (stems, same length) and mix.wav into <out-dir>.
  synth.py --preview <score.json> <out.wav> [seconds]
      Music only, with a short made-up film (title, groove, a time-lapse, outro), so a person can hear a score before it is used.

score.json sets the song: bpm, key, mode, phrases, arp, drums, layer gains and the bell motif. See scores/*.json.
"""
import json
import os
import sys

import numpy as np
import soundfile as sf
from scipy import signal
from scipy.ndimage import maximum_filter1d, minimum_filter1d, uniform_filter1d

SR = 44100
rng = np.random.default_rng(7)


def hz(note):
    return 440.0 * 2 ** ((note - 69) / 12)


def seconds(n):
    return np.arange(int(n * SR)) / SR


def lowpass(x, cutoff, order=2):
    return signal.sosfilt(signal.butter(order, cutoff, "low", fs=SR, output="sos"), x, axis=0)


def highpass(x, cutoff, order=2):
    return signal.sosfilt(signal.butter(order, cutoff, "high", fs=SR, output="sos"), x, axis=0)


def bandpass(x, lo, hi, order=2):
    return signal.sosfilt(signal.butter(order, [lo, hi], "band", fs=SR, output="sos"), x, axis=0)


def adsr(n, attack, decay, sustain, release):
    """Envelope of n samples: the release is the last part of the note."""
    a, d, r = int(attack * SR), int(decay * SR), int(release * SR)
    s = max(n - a - d - r, 0)
    env = np.concatenate([np.linspace(0, 1, a, endpoint=False), np.linspace(1, sustain, d, endpoint=False), np.full(s, sustain), np.linspace(sustain, 0, r)])
    return env[:n] if len(env) >= n else np.pad(env, (0, n - len(env)))


def stereo(mono, pan=0.0):
    """Equal-power pan, -1 left to 1 right."""
    angle = (pan + 1) * np.pi / 4
    return np.stack([mono * np.cos(angle), mono * np.sin(angle)], axis=1)


def place(track, clip, at, gain=1.0):
    start = int(at * SR)
    if start >= len(track) or start + len(clip) <= 0:
        return
    if start < 0:
        clip, start = clip[-start:], 0
    end = min(len(track), start + len(clip))
    track[start:end] += clip[: end - start] * gain


def reverb_ir(length=2.2, bright=4500, seed=3):
    """A hall-like impulse response: decaying noise, darker in the tail."""
    local = np.random.default_rng(seed)
    n = int(length * SR)
    noise = local.standard_normal((n, 2))
    decay = np.exp(-np.arange(n) / (length * SR / 6.5))[:, None]
    ir = lowpass(noise * decay, bright)
    ir[: int(0.012 * SR)] *= np.linspace(0, 1, int(0.012 * SR))[:, None]
    return ir / np.sqrt((ir**2).sum())


def reverb(x, ir, wet):
    tail = signal.fftconvolve(x, ir, mode="full", axes=0)[: len(x)]
    return x + tail * wet


def delay(x, time, feedback=0.4, repeats=5, pingpong=True):
    out = x.copy()
    step = int(time * SR)
    for i in range(1, repeats + 1):
        echo = np.zeros_like(x)
        if i * step >= len(x):
            break
        echo[i * step :] = x[: len(x) - i * step] * feedback**i
        if pingpong and i % 2:
            echo = echo[:, ::-1]
        out += echo
    return out


def automation(points, n):
    """A gain curve from (time, value) breakpoints."""
    times = np.array([p[0] for p in points]) * SR
    values = np.array([p[1] for p in points])
    return np.interp(np.arange(n), times, values)


# ------------------------------------------------------------------ sound effects
def fx_click():
    t = seconds(0.05)
    body = np.sin(2 * np.pi * 1900 * t) * np.exp(-t * 160)
    snap = highpass(rng.standard_normal(len(t)), 3000) * np.exp(-t * 420) * 0.5
    return stereo((body + snap) * 0.5)


def fx_key(i=0):
    t = seconds(0.035)
    pitch = 2300 + (i * 97 % 500)
    tone = np.sin(2 * np.pi * pitch * t) * np.exp(-t * 260)
    snap = highpass(rng.standard_normal(len(t)), 4000) * np.exp(-t * 600) * 0.35
    return stereo((tone + snap) * 0.28, pan=(i % 3 - 1) * 0.25)


def fx_pop():
    t = seconds(0.16)
    freq = 240 + 420 * np.exp(-t * 34)
    tone = np.sin(2 * np.pi * np.cumsum(freq) / SR) * np.exp(-t * 26)
    return stereo(tone * 0.55)


def fx_tick():
    t = seconds(0.06)
    return stereo(np.sin(2 * np.pi * 2600 * t) * np.exp(-t * 120) * 0.3)


def fx_drop(i=0):
    t = seconds(0.14)
    freq = 110 + 170 * np.exp(-t * 40)
    tone = np.sin(2 * np.pi * np.cumsum(freq) / SR) * np.exp(-t * 34)
    tap = highpass(rng.standard_normal(len(t)), 2500) * np.exp(-t * 500) * 0.2
    return stereo((tone + tap) * 0.5, pan=0.35)


def fx_thud():
    t = seconds(0.22)
    freq = 62 + 90 * np.exp(-t * 30)
    tone = np.sin(2 * np.pi * np.cumsum(freq) / SR) * np.exp(-t * 20)
    return stereo(tone * 0.6)


def fx_paper():
    t = seconds(0.2)
    flutter = 0.6 + 0.4 * np.sin(2 * np.pi * 34 * t)
    noise = bandpass(rng.standard_normal(len(t)), 1800, 7000) * np.sin(np.pi * t / t[-1]) ** 1.5 * flutter
    return stereo(noise * 0.22, pan=0.4)


def sweep(length, f0, f1, f2, peak=0.45, width=0.7):
    """Noise through a band that sweeps f0 to f1 to f2, panned left to right: a swoosh."""
    n = int(length * SR)
    noise = rng.standard_normal(n)
    out = np.zeros(n)
    block = 256
    pos = np.linspace(0, 1, n)
    centre = np.where(pos < peak, f0 * (f1 / f0) ** (pos / peak), f1 * (f2 / f1) ** ((pos - peak) / (1 - peak)))
    zi = None
    for start in range(0, n, block):
        fc = centre[start]
        sos = signal.butter(2, [fc / (1 + width), min(fc * (1 + width), SR / 2 - 200)], "band", fs=SR, output="sos")
        if zi is None:
            zi = signal.sosfilt_zi(sos) * 0
        out[start : start + block], zi = signal.sosfilt(sos, noise[start : start + block], zi=zi)
    env = np.where(pos < peak, (pos / peak) ** 2.2, ((1 - pos) / (1 - peak)) ** 1.6)
    out *= env
    pan = np.linspace(-0.7, 0.7, n)
    angle = (pan + 1) * np.pi / 4
    return np.stack([out * np.cos(angle), out * np.sin(angle)], axis=1)


def fx_swoosh():
    air = sweep(0.95, 260, 5200, 700, peak=0.46)
    t = seconds(0.95)
    sub = np.sin(2 * np.pi * np.cumsum(90 - 45 * t) / SR) * np.exp(-((t - 0.44) ** 2) / 0.012) * 0.5
    return air * 0.9 + stereo(sub)


def fx_whoosh_soft():
    return sweep(0.5, 500, 3200, 900, peak=0.4) * 0.45


def fx_riser():
    n = int(1.6 * SR)
    pos = np.linspace(0, 1, n)
    air = sweep(1.6, 400, 7000, 5000, peak=0.92, width=0.5) * 0.35
    tone = np.sin(2 * np.pi * np.cumsum(220 * 2 ** (pos * 1.5)) / SR) * pos**2 * 0.08
    return air + stereo(tone)


def bell(note, length=1.4, gain=1.0):
    t = seconds(length)
    f = hz(note)
    partials = [(1, 1.0, 3.2), (2.0, 0.45, 4.5), (3.01, 0.22, 6.5), (4.2, 0.12, 9.0)]
    tone = sum(a * np.sin(2 * np.pi * f * k * t) * np.exp(-t * d) for k, a, d in partials)
    tone *= np.minimum(t / 0.004, 1)
    return tone * gain * 0.3


def fx_success(ir):
    out = np.zeros((int(2.2 * SR), 2))
    for i, (note, pan) in enumerate([(78, -0.3), (83, 0.3), (90, 0.0)]):
        place(out, stereo(bell(note, 1.6, 1.0 - i * 0.2), pan), i * 0.1)
    return reverb(out, ir, 0.5)


# Set by measuring each kind's peak in the stem over its full length: the wipe's swoosh sat above the voice.
TRIM = {"swoosh": 0.5, "click": 0.7, "key": 0.75, "riser": 0.75, "tick": 1.8, "paper": 1.4}


def build_sfx(events, n, ir):
    track = np.zeros((n, 2))
    makers = {
        "click": lambda i: fx_click(),
        "key": fx_key,
        "pop": lambda i: fx_pop(),
        "tick": lambda i: fx_tick(),
        "drop": fx_drop,
        "thud": lambda i: fx_thud(),
        "paper": lambda i: fx_paper(),
        "swoosh": lambda i: fx_swoosh(),
        "whoosh-soft": lambda i: fx_whoosh_soft(),
        "riser": lambda i: fx_riser(),
        "success": lambda i: fx_success(ir),
    }
    for i, event in enumerate(events):
        maker = makers.get(event["name"])
        if not maker:
            print(f"no sound for {event['name']}", file=sys.stderr)
            continue
        place(track, maker(i), event["t"], event.get("gain", 1.0) * TRIM.get(event["name"], 1.0))
    return reverb(track, ir, 0.07)


# ------------------------------------------------------------------ music
NOTES = {"C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5, "F#": 6, "Gb": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11}
SCALES = {"major": [0, 2, 4, 5, 7, 9, 11], "minor": [0, 2, 3, 5, 7, 8, 10], "dorian": [0, 2, 3, 5, 7, 9, 10], "mixolydian": [0, 2, 4, 5, 7, 9, 10]}
ROMAN = {"i": 0, "ii": 1, "iii": 2, "iv": 3, "v": 4, "vi": 5, "vii": 6}
# The first film's song: vi, IV, I, V in D major at 100 BPM, with the bright groove. A score.json changes any of it.
SCORE = {
    "bpm": 100,
    "key": "D",
    "mode": "major",
    "phrases": [["vi", "IV", "I", "V"], ["IV", "V", "vi", "I"]],
    "arp": [0, 2, 1, 2, 3, 2, 1, 2, 0, 2, 1, 3, 2, 3, 1, 2],
    "arp_octave": 12,
    "drums": "four",
    "pad_cutoff": 1300,
    "motif": [2, 1, 0, -3],
    "layers": {"pad": 1.0, "arp": 1.0, "bass": 1.0, "drums": 1.0, "fast_hats": 1.0, "bell": 1.0},
    "seed": 7,
}


def fold(note, low, high):
    while note < low:
        note += 12
    while note >= high:
        note -= 12
    return note


def scale_note(tonic, scale, step):
    """The MIDI note `step` scale steps above (or below) the tonic."""
    return tonic + 12 * (step // 7) + scale[step % 7]


def chord(numeral, tonic, scale):
    """A seventh chord on a Roman numeral, voiced between G3 and D5, with its root for the bass. [root, [notes]] passes through."""
    if isinstance(numeral, list):
        return numeral[0], numeral[1]
    degree = ROMAN[numeral.lower().rstrip("7")]
    notes = sorted(fold(scale_note(tonic, scale, degree + i), 55, 74) for i in (0, 2, 4, 6))
    return fold(scale_note(tonic, scale, degree), 28, 40), notes


def load_score(path):
    """Reads a score.json over the defaults and sets the tempo, key and phrases the music uses."""
    global BPM, BEAT, BAR, STEP, PHRASES, ARP, rng, SCORE
    score = {**SCORE, **(json.load(open(path)) if path else {})}
    score["layers"] = {**SCORE["layers"], **score.get("layers", {})}
    SCORE = score
    BPM = float(score["bpm"])
    BEAT = 60 / BPM
    BAR = BEAT * 4
    STEP = BEAT / 4
    tonic = NOTES[score["key"]] + 60
    scale = SCALES[score["mode"]]
    PHRASES = [[chord(numeral, tonic, scale) for numeral in phrase] for phrase in score["phrases"]]
    ARP = score["arp"]
    rng = np.random.default_rng(score["seed"])
    # The motif moves by scale steps from its first note, so it keeps its shape in any key.
    first = fold(scale_note(tonic, scale, score["motif"][0]), 69, 81)
    shift = first - scale_note(tonic, scale, score["motif"][0])
    score["motif_notes"] = [scale_note(tonic, scale, step) + shift for step in score["motif"]]
    return score


load_score(None)


def saw(freq, n, detune=0.0):
    phase = np.cumsum(np.full(n, freq * 2 ** (detune / 1200))) / SR
    return 2 * (phase % 1) - 1


def chords(total_bars):
    """The chord of each bar: the first phrase three times, then the last phrase once."""
    out = []
    for bar in range(total_bars):
        phrase = PHRASES[-1] if (bar // 4) % 4 == 3 else PHRASES[0]
        out.append(phrase[bar % len(phrase)])
    return out


def build_pad(prog, n):
    track = np.zeros((n, 2))
    length = int((BAR + 1.2) * SR)
    env = adsr(length, 0.7, 0.4, 0.8, 1.3)
    for bar, (_, notes) in enumerate(prog):
        voice = np.zeros((length, 2))
        for i, note in enumerate(notes):
            f = hz(note)
            left = saw(f, length, -7) + 0.6 * np.sin(2 * np.pi * f / 2 * seconds(length / SR)[:length])
            right = saw(f, length, 7) + 0.6 * np.sin(2 * np.pi * f / 2 * seconds(length / SR)[:length])
            spread = 0.35 + 0.1 * i
            voice[:, 0] += left * (1 - spread / 2) + right * (spread / 2)
            voice[:, 1] += right * (1 - spread / 2) + left * (spread / 2)
        place(track, voice * env[:, None] * 0.045, bar * BAR)
    track = lowpass(track, SCORE["pad_cutoff"], 2)
    wobble = 1 + 0.12 * np.sin(2 * np.pi * 0.11 * np.arange(n) / SR)
    return track * wobble[:, None]


def pluck(note, length=0.5, bright=1.0):
    n = int(length * SR)
    t = np.arange(n) / SR
    f = hz(note)
    tone = 0.6 * np.sin(2 * np.pi * f * t) + 0.3 * (2 * np.abs(2 * ((f * t) % 1) - 1) - 1) + 0.16 * bright * np.sin(2 * np.pi * 2 * f * t) + 0.08 * bright * np.sin(2 * np.pi * 3 * f * t)
    return tone * np.exp(-t * 9) * np.minimum(t / 0.003, 1)


def build_arp(prog, n):
    octave = SCORE["arp_octave"]
    track = np.zeros((n, 2))
    for bar, (_, notes) in enumerate(prog):
        for step, index in enumerate(ARP[:16]):
            index = index % len(notes)
            accent = 1.0 if step % 4 == 0 else 0.62 if step % 2 == 0 else 0.42
            note = notes[index] + octave
            place(track, stereo(pluck(note) * accent * 0.16, pan=0.5 * np.sin(step * 1.7)), bar * BAR + step * STEP)
    return delay(track, BEAT * 0.75, feedback=0.36, repeats=4)


def build_bass(prog, n):
    track = np.zeros(n)
    pattern = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0]
    for bar, (root, _) in enumerate(prog):
        for step, hit in enumerate(pattern):
            if not hit:
                continue
            length = int(STEP * 2.6 * SR)
            t = np.arange(length) / SR
            f = hz(root)
            tone = np.sin(2 * np.pi * f * t) + 0.35 * np.tanh(3 * np.sin(2 * np.pi * f * t)) + 0.2 * np.sin(2 * np.pi * 2 * f * t)
            tone *= adsr(length, 0.008, 0.12, 0.6, 0.12)
            place(track, tone * 0.2, bar * BAR + step * STEP)
    return stereo(lowpass(track, 420, 2))


def kick():
    t = seconds(0.32)
    freq = 46 + 110 * np.exp(-t * 38)
    body = np.sin(2 * np.pi * np.cumsum(freq) / SR) * np.exp(-t * 11)
    tap = highpass(rng.standard_normal(len(t)), 1500) * np.exp(-t * 300) * 0.12
    return np.tanh((body + tap) * 1.6) * 0.5


def clap(ir_short):
    t = seconds(0.26)
    noise = bandpass(rng.standard_normal(len(t)), 900, 5200)
    env = sum(np.exp(-np.maximum(t - d, 0) * 70) * (t >= d) for d in (0, 0.011, 0.023)) / 3
    return noise * env * 0.3


def hat(open_=False):
    t = seconds(0.22 if open_ else 0.05)
    noise = highpass(rng.standard_normal(len(t)), 7500, 4)
    return noise * np.exp(-t * (18 if open_ else 95)) * 0.11


def build_drums(total_bars, n, ir):
    kicks = np.zeros(n)
    tops = np.zeros((n, 2))
    k, c = kick(), None
    # "four": kick on every beat. "half": kick on 1 and 3, clap on 3 only, for a calmer film. "none": no drums.
    feel = SCORE["drums"]
    for bar in range(total_bars if feel != "none" else 0):
        base = bar * BAR
        for beat in (0, 1, 2, 3) if feel == "four" else (0, 2):
            place(kicks, k, base + beat * BEAT, 1.0 if beat in (0, 2) else 0.72)
        if bar % 4 == 3 and feel == "four":
            place(kicks, k, base + 3.5 * BEAT, 0.6)
        for beat in (1, 3) if feel == "four" else (2,):
            place(tops, stereo(clap(None), 0.08), base + beat * BEAT)
        for step in range(8):
            place(tops, stereo(hat(step == 7 and bar % 2 == 1), 0.3 if step % 2 else -0.2), base + step * BEAT / 2, 1.0 if step % 2 else 0.6)
    return stereo(kicks), reverb(tops, ir, 0.12), kicks


def build_fast_hats(total_bars, n):
    """Sixteenth-note hats and shaker: the film plays this layer while a long job runs fast."""
    track = np.zeros((n, 2))
    for bar in range(total_bars):
        for step in range(16):
            accent = 1.0 if step % 4 == 2 else 0.5
            place(track, stereo(hat() * accent * 0.9, 0.45 * (-1) ** step), bar * BAR + step * STEP)
    return track


def sidechain(kicks, n, depth=0.42):
    """Gain dip after each kick, so the bass and pad breathe with it."""
    env = np.abs(kicks)
    win = int(0.09 * SR)
    env = np.convolve(env, np.ones(win) / win, mode="same")
    env = env / (env.max() + 1e-9)
    return 1 - depth * np.clip(env * 3, 0, 1)


def build_music(events, n, ir):
    duration = n / SR
    total_bars = int(np.ceil(duration / BAR)) + 1
    prog = chords(total_bars)
    cues = events.get("cues", [])
    first = next((c["t0"] for c in cues if c["name"] == "groove"), 9.0)
    outro = next((c["t0"] for c in cues if c["name"] == "outro"), duration - 8)
    breaks = [(c["t0"], c["t1"]) for c in cues if c["name"] == "break"]
    lapses = [(c["t0"], c["t1"]) for c in cues if c["name"] == "lapse"]

    def gate(spans, on, off, fade=0.6, base=None):
        """Automation that is `on` inside the spans and `off` outside."""
        points = [(0, off if base is None else base)]
        for a, b in spans:
            points += [(max(a - fade, 0), points[-1][1]), (a, on), (b, on), (b + fade, off if base is None else base)]
        points.append((duration + 1, points[-1][1]))
        return automation(points, n)

    groove_spans = []
    cursor = first
    for a, b in sorted(breaks):
        groove_spans.append((cursor, a))
        cursor = b
    groove_spans.append((cursor, outro))

    pad = build_pad(prog, n)
    arp = build_arp(prog, n)
    bass = build_bass(prog, n)
    kick_st, tops, kicks = build_drums(total_bars, n, ir)
    fast = build_fast_hats(total_bars, n)

    groove = gate(groove_spans, 1.0, 0.0, fade=0.35)
    pump = 1 - (1 - sidechain(kicks, n)) * groove
    music = np.zeros((n, 2))
    gain = SCORE["layers"]
    pad, arp, bass, kick_st, tops = pad * gain["pad"], arp * gain["arp"], bass * gain["bass"], kick_st * gain["drums"], tops * gain["drums"]
    fast = fast * gain["fast_hats"]
    music += 1.5 * pad * pump[:, None] * automation([(0, 0.0), (1.8, 1.0), (outro, 1.0), (duration - 0.2, 0.75), (duration + 1, 0.0)], n)[:, None]
    music += 1.5 * arp * automation([(0, 0.0), (1.0, 0.0), (3.5, 0.55), (first, 0.7), (first + 0.1, 1.0), (outro, 1.0), (outro + 2.5, 0.55), (duration + 1, 0.3)], n)[:, None]
    music += 0.55 * bass * (pump * groove)[:, None]
    music += kick_st * groove[:, None] * 0.5
    music += 1.25 * tops * groove[:, None]
    music += fast * gate(lapses, 0.85, 0.0, fade=0.5)[:, None] * groove[:, None]

    # A soft bell answers the chord at the start of each phrase, while the groove plays and in the outro.
    motif = np.zeros((n, 2))
    for bar in range(0, total_bars, 4):
        for i, (note, at) in enumerate(zip(SCORE["motif_notes"], (0, 1.5, 2.0, 3.5))):
            place(motif, stereo(bell(note, 1.5, 0.5), 0.3 * (-1) ** i), bar * BAR + at * BEAT)
    music += gain["bell"] * reverb(motif, ir, 0.6) * automation([(0, 0.0), (1.5, 0.9), (first, 0.9), (first + 2, 0.5), (outro, 0.5), (outro + 1, 1.0), (duration + 1, 1.0)], n)[:, None]

    music = highpass(reverb(music, ir, 0.16), 38)
    # Fade in over the title, hold, and let the last chord ring out.
    music *= automation([(0, 0.0), (0.6, 1.0), (duration - 2.6, 1.0), (duration - 0.05, 0.0), (duration + 1, 0.0)], n)[:, None]
    return np.tanh(music * 1.35) / 1.35


# ------------------------------------------------------------------ mix
def envelope(x, attack=0.03, release=0.35):
    """How loud the voice is at each moment, for ducking the music under it."""
    level = np.abs(x).max(axis=1) if x.ndim == 2 else np.abs(x)
    win = int(0.02 * SR)
    level = np.convolve(level, np.ones(win) / win, mode="same")
    out = np.zeros_like(level)
    up, down = np.exp(-1 / (attack * SR)), np.exp(-1 / (release * SR))
    value = 0.0
    for i in range(0, len(level), 32):
        target = level[i : i + 32].max()
        coeff = up if target > value else down
        value = target + (value - target) * coeff**32
        out[i : i + 32] = value
    return out


def limit(x, ceiling=0.9, window=0.012):
    """Look-ahead peak limiter: turns the gain down just before a peak and back up after it, with no clipping."""
    size = int(window * SR)
    peak = maximum_filter1d(np.abs(x).max(axis=1), size=2 * size + 1)
    gain = np.minimum(1.0, ceiling / np.maximum(peak, 1e-9))
    gain = uniform_filter1d(minimum_filter1d(gain, size=2 * size + 1), size=size + 1)
    return x * gain[:, None]


def rms_db(x):
    return 20 * np.log10(np.sqrt(np.mean(x**2)) + 1e-12)


def preview(score_file, out, seconds=15.0):
    """The score on a made-up 15 s film: title, groove from 3 s, a time-lapse, outro for the last 4 s."""
    load_score(score_file)
    n = int(seconds * SR)
    events = {"duration": seconds, "cues": [{"name": "groove", "t0": 3.0, "t1": 3.0}, {"name": "lapse", "t0": 6.5, "t1": 9.5}, {"name": "outro", "t0": seconds - 4, "t1": seconds - 4}]}
    music = build_music(events, n, reverb_ir())
    music *= 10 ** ((-20.0 - rms_db(music)) / 20)
    sf.write(out, np.clip(limit(music, 0.89), -0.999, 0.999), SR, subtype="PCM_16")
    print(json.dumps({"out": out, "seconds": seconds, "bpm": BPM, "key": f"{SCORE['key']} {SCORE['mode']}"}))


def main():
    if sys.argv[1] == "--preview":
        return preview(sys.argv[2], sys.argv[3], float(sys.argv[4]) if len(sys.argv) > 4 else 15.0)
    events = json.load(open(sys.argv[1]))
    vo_dir, out_dir = sys.argv[2], sys.argv[3]
    load_score(sys.argv[sys.argv.index("--score") + 1] if "--score" in sys.argv else None)
    os.makedirs(out_dir, exist_ok=True)
    duration = events["duration"]
    n = int(duration * SR)
    ir = reverb_ir()

    # Voice: every clip at its start time, evened out and warmed a little.
    voice = np.zeros((n, 2))
    for line in events["voice"]:
        clip, rate = sf.read(os.path.join(vo_dir, f"{line['id']}.wav"))
        clip = signal.resample_poly(clip, SR, rate)
        clip = highpass(clip, 70)
        # Every line at the same speaking level, measured on the spoken parts only.
        spoken = clip[np.abs(clip) > 0.02 * np.abs(clip).max()]
        clip = clip * (0.1 / (np.sqrt(np.mean(spoken**2)) + 1e-9))
        place(voice, stereo(clip, 0.0) * np.sqrt(2), line["t"])
    voice = limit(voice, 0.7)
    voice = reverb(voice, reverb_ir(0.5, 6000, seed=5), 0.03)

    sfx = build_sfx(events["sfx"], n, ir)
    music = build_music(events, n, ir)

    # Levels: voice on top, music under it and lower still while someone speaks.
    voice *= 10 ** ((-19.5 - rms_db(voice[np.abs(voice).max(axis=1) > 0.02])) / 20)
    music *= 10 ** ((-34.0 - rms_db(music)) / 20)
    # A recorded voice has weaker consonants than the synthetic one had, so music and effects step back further under it.
    speaking = np.clip(envelope(voice) / 0.03, 0, 1)
    music *= (1 - 0.72 * speaking)[:, None]
    sfx *= 0.34 * (1 - 0.5 * speaking)[:, None]

    # One gain for every stem, so the page's three stems add up to the same mix as the video's.
    master = 10 ** (5.5 / 20)
    # Each stem is limited on its own too, because the page plays the stems, not the mix.
    stems = {"voice": limit(voice * master, 0.89), "music": limit(music * master, 0.89), "sfx": limit(sfx * master, 0.8)}
    mix = limit(stems["voice"] + stems["music"] + stems["sfx"], 0.89)
    peak = np.abs(mix).max()
    for name, stem in (*stems.items(), ("mix", mix)):
        sf.write(os.path.join(out_dir, f"{name}.wav"), np.clip(stem, -0.999, 0.999), SR, subtype="PCM_16")
    json.dump({"key": SCORE["key"], "mode": SCORE["mode"], "bpm": BPM}, open(os.path.join(out_dir, "score.json"), "w"))
    print(json.dumps({"seconds": round(duration, 2), "peak": round(float(peak), 3), "voice_rms": round(float(rms_db(voice)), 1), "music_rms": round(float(rms_db(music)), 1), "sfx_peak": round(float(np.abs(sfx).max()), 3)}))


if __name__ == "__main__":
    main()
