"""Cuts a recorded narration take into the film's lines.

Usage: split.py <take.wav> <cuts.json> <out-dir>
cuts.json: {line id: [[start, end, pause], ...]}, seconds in the take. A line with several pieces keeps
`pause` seconds of the take's own room tone between two pieces, so long hesitations get shorter.
Writes <id>.wav per line, durations.json and RECORDED (so film.mjs voice keeps these clips).
"""
import json
import os
import sys

import numpy as np
import soundfile as sf
from scipy import signal
from scipy.ndimage import uniform_filter1d

take, cuts_file, out_dir = sys.argv[1:4]
raw, sr = sf.read(take)
# A stereo take is mixed to mono first: the filters and the recognizer expect one channel.
if raw.ndim > 1:
    raw = raw.mean(axis=1)


def biquad(x, kind, freq, gain_db, q=0.707):
    """One band of tone control (the usual audio-EQ cookbook filters)."""
    a = 10 ** (gain_db / 40)
    w = 2 * np.pi * freq / sr
    cos, alpha = np.cos(w), np.sin(w) / (2 * q)
    if kind == "peak":
        b = [1 + alpha * a, -2 * cos, 1 - alpha * a]
        den = [1 + alpha / a, -2 * cos, 1 - alpha / a]
    else:
        sign = 1 if kind == "low" else -1
        root = 2 * np.sqrt(a) * alpha
        b = [a * ((a + 1) - sign * (a - 1) * cos + root), sign * 2 * a * ((a - 1) - sign * (a + 1) * cos), a * ((a + 1) - sign * (a - 1) * cos - root)]
        den = [(a + 1) + sign * (a - 1) * cos + root, -sign * 2 * ((a - 1) + sign * (a + 1) * cos), (a + 1) + sign * (a - 1) * cos - root]
    return signal.lfilter(np.array(b) / den[0], np.array(den) / den[0], x)


# A laptop mic at arm's length: most of the power sits at the voice's pitch (80 to 300 Hz) and the consonants
# are weak next to it, so they would sink under the music. Three gentle bands, 3 dB each.
# Everything under 85 Hz goes first, steeply: it is rumble (a fan, the desk), below the voice's pitch of about 120 Hz.
clean = signal.sosfiltfilt(signal.butter(4, 85, "high", fs=sr, output="sos"), raw)
x = biquad(biquad(biquad(clean, "low", 180, -3), "peak", 3200, 3, 0.7), "high", 7000, 3)
cuts = json.load(open(cuts_file))
os.makedirs(out_dir, exist_ok=True)

hop = round(0.005 * sr)
HOP = hop / sr  # the real length of a frame, so frame numbers and seconds agree
frames = clean[: len(clean) // hop * hop].reshape(-1, hop)
level = 10 * np.log10(uniform_filter1d((frames**2).mean(axis=1), 5) + 1e-12)
floor = float(np.percentile(level, 5))
# Under this the take is room tone. Measured over the 20 s around each moment, because the room can get noisier mid-take.
quiet = np.array([np.percentile(level[max(0, i - 2000) : i + 2000], 5) for i in range(0, len(level), 200)]).repeat(200)[: len(level)] + 10


def edge(t, step, reach):
    """Moves a cut point outward to where the speech has died away, at most `reach` seconds.
    Where the take never gets quiet in that reach, the cut goes to its quietest moment."""
    i = int(t / HOP)
    span = [i + step * k for k in range(int(reach / HOP))]
    still = next((j for j in span if level[j] < quiet[j]), None)
    return (still if still is not None else min(span, key=lambda j: level[j])) * HOP


def fade(clip, at_start, seconds):
    n = min(len(clip), int(seconds * sr))
    ramp = np.sin(np.linspace(0, np.pi / 2, n)) ** 2
    if at_start:
        clip[:n] *= ramp
    else:
        clip[-n:] *= ramp[::-1]
    return clip


durations, report = {}, []
for line, pieces in cuts.items():
    # "exact-start" / "exact-end" on a piece: cut where the list says, for words that run into the next with no pause.
    edges = [(p[0] if "exact-start" in p else edge(p[0], -1, 0.15), p[1] if "exact-end" in p else edge(p[1], 1, 0.3)) for p in pieces]
    parts = []
    for i, (a, b) in enumerate(edges):
        # Outer ends get a little air. Inner ends meet in the middle of the pause that is kept.
        before = 0 if "exact-start" in pieces[i] else 0.03 if i == 0 else min(pieces[i - 1][2], a - edges[i - 1][1]) / 2
        after = 0 if "exact-end" in pieces[i] else 0.1 if i == len(edges) - 1 else min(pieces[i][2], edges[i + 1][0] - b) / 2
        clip = x[int((a - before) * sr) : int((b + after) * sr)].copy()
        fade(clip, True, 0.02)
        fade(clip, False, 0.08 if i == len(edges) - 1 else 0.02)
        parts.append(clip)
    out = np.concatenate(parts)
    sf.write(os.path.join(out_dir, f"{line}.wav"), out, sr, subtype="PCM_24")
    durations[line] = round(len(out) / sr, 3)
    spoken = out[np.abs(out) > 0.02 * np.abs(out).max()]
    report.append({
        "id": line,
        "seconds": durations[line],
        "speech_db": round(float(20 * np.log10(np.sqrt(np.mean(spoken**2)))), 1),
        "peak_db": round(float(20 * np.log10(np.abs(out).max())), 1),
        # How loud the take is at each cut: near the floor means the cut is in a pause, not in a word.
        "cut_levels_db": [[round(float(level[int(a / HOP)]), 0), round(float(level[int(b / HOP)]), 0)] for a, b in edges],
        "moved_s": [[round(a - p[0], 2), round(b - p[1], 2)] for (a, b), p in zip(edges, pieces)],
    })
json.dump(durations, open(os.path.join(out_dir, "durations.json"), "w"), indent=1)
open(os.path.join(out_dir, "RECORDED"), "w").write("lines from split.py\n")
print(json.dumps({"floor_db": round(floor, 1), "quiet_db_min_max": [round(float(quiet.min()), 1), round(float(quiet.max()), 1)], "total_s": round(sum(durations.values()), 1)}))
for row in report:
    print(json.dumps(row))
