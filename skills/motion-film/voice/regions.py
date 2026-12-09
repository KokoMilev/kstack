"""Lists the spoken stretches of a take with what is said in each, to write the cut list from.

Usage: regions.py <take.wav> <out.json>
"""
import json
import sys

import numpy as np
import soundfile as sf
from faster_whisper import WhisperModel
from scipy import signal
from scipy.ndimage import uniform_filter1d

take, out = sys.argv[1:3]
x, sr = sf.read(take)
# A stereo take is mixed to mono first: the filters and the recognizer expect one channel.
if x.ndim > 1:
    x = x.mean(axis=1)
hop = round(0.005 * sr)
HOP = hop / sr  # the real length of a frame, so frame numbers and seconds agree
# Loudness is measured above 80 Hz: a low rumble (a fan, the desk) must not count as speech.
clean = signal.sosfilt(signal.butter(4, 80, 'high', fs=sr, output='sos'), x)
frames = clean[: len(clean) // hop * hop].reshape(-1, hop)
level = 10 * np.log10(uniform_filter1d((frames**2).mean(axis=1), 5) + 1e-12)
floor = float(np.percentile(level, 5))
speech = level > floor + 20

regions, start, quiet = [], None, 0
for i, on in enumerate(speech):
    if on:
        start = i if start is None else start
        quiet = 0
    elif start is not None:
        quiet += 1
        if quiet * HOP >= 0.28:
            regions.append([start * HOP, (i - quiet + 1) * HOP])
            start = None
if start is not None:
    regions.append([start * HOP, len(speech) * HOP])

regions = [r for r in regions if r[1] - r[0] >= 0.1]
model = WhisperModel("large-v3-turbo", device="cpu", compute_type="int8")
rows, last = [], 0.0
for a, b in regions:
    lead = min(a, 0.2)
    clip = signal.resample_poly(x[int((a - lead) * sr) : int((b + 0.2) * sr)], 16000, sr).astype(np.float32)
    clip = np.concatenate([np.zeros(4800, np.float32), clip / np.abs(clip).max(), np.zeros(4800, np.float32)])
    segments, _ = model.transcribe(clip, word_timestamps=True, vad_filter=False, beam_size=5, language="en", condition_on_previous_text=False)
    words = [(round(w.start + a - lead - 0.3, 2), w.word.strip()) for seg in segments for w in seg.words]
    # Short dips inside the stretch: where a sentence boundary can be cut.
    lo, hi = int(a / HOP), int(b / HOP)
    dips, d0 = [], None
    for i in range(lo, hi):
        if level[i] < floor + 28:
            d0 = i if d0 is None else d0
        elif d0 is not None:
            if (i - d0) * HOP >= 0.05:
                dips.append([round(d0 * HOP, 2), round(i * HOP, 2)])
            d0 = None
    row = {"t0": round(a, 2), "t1": round(b, 2), "gap": round(a - last, 2), "peak_db": round(float(level[lo:hi].max()), 0), "text": " ".join(w for _, w in words), "words": words, "dips": dips}
    rows.append(row)
    last = b
    print(f"{len(rows) - 1:2d} gap {row['gap']:5.2f}  {a:7.2f}-{b:7.2f} ({b - a:4.2f}) peak {row['peak_db']:4.0f}  {row['text']}")
json.dump({"floor_db": round(floor, 1), "regions": rows}, open(out, "w"), indent=0)
print("floor", round(floor, 1))
