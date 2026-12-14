"""Compares the cut lines of two takes: pace, pitch movement, loudness movement and what a recognizer hears.
Usage: compare.py <lines-dir-1> <lines-dir-2> <vo.json> <out.json>"""
import json
import sys

import numpy as np
import soundfile as sf
from faster_whisper import WhisperModel
from scipy import signal

dirs, vo, out = sys.argv[1:3], sys.argv[3], sys.argv[4]
ids = [line["id"] for line in json.load(open(vo))]
model = WhisperModel("large-v3-turbo", device="cpu", compute_type="int8")


def pitch(x, sr):
    """Pitch of each voiced 10 ms frame, from the autocorrelation peak between 70 and 320 Hz."""
    x = signal.sosfilt(signal.butter(4, [60, 900], "band", fs=sr, output="sos"), x)
    size, hop = int(0.04 * sr), int(0.01 * sr)
    lo, hi = int(sr / 320), int(sr / 70)
    loud = np.sqrt(np.mean(x**2)) * 0.25
    out = []
    for i in range(0, len(x) - size, hop):
        frame = x[i : i + size] * np.hanning(size)
        if np.sqrt(np.mean(frame**2)) < loud:
            continue
        ac = signal.correlate(frame, frame, mode="full", method="fft")[size - 1 :]
        if ac[0] <= 0:
            continue
        lag = lo + int(np.argmax(ac[lo:hi]))
        if ac[lag] / ac[0] > 0.5:
            out.append(sr / lag)
    return np.array(out)


def measure(path):
    x, sr = sf.read(path)
    if x.ndim > 1:
        x = x.mean(axis=1)
    clip = signal.resample_poly(x, 16000, sr).astype(np.float32)
    clip = np.concatenate([np.zeros(4800, np.float32), clip / np.abs(clip).max(), np.zeros(4800, np.float32)])
    segments, _ = model.transcribe(clip, vad_filter=False, beam_size=5, language="en", condition_on_previous_text=False)
    segments = list(segments)
    text = "".join(s.text for s in segments).strip()
    f0 = pitch(x, sr)
    med = float(np.median(f0)) if len(f0) else 0.0
    f0 = f0[(f0 > med / 1.8) & (f0 < med * 1.8)]  # drop octave slips
    semis = 12 * np.log2(f0 / med) if len(f0) else np.zeros(1)
    hop = int(0.02 * sr)
    lv = 10 * np.log10((x[: len(x) // hop * hop].reshape(-1, hop) ** 2).mean(axis=1) + 1e-12)
    spoken = lv[lv > lv.max() - 30]
    return {
        "seconds": round(len(x) / sr, 2),
        "text": text,
        "words_per_s": round(len(text.split()) / (len(spoken) * 0.02), 2),
        "pitch_hz": round(med),
        "pitch_spread_semitones": round(float(np.percentile(semis, 95) - np.percentile(semis, 5)), 1),
        "loudness_spread_db": round(float(np.percentile(spoken, 90) - np.percentile(spoken, 10)), 1),
        "recognizer_confidence": round(float(np.exp(np.mean([s.avg_logprob for s in segments]))), 2) if segments else 0,
    }


rows = {i: [measure(f"{d}/{i}.wav") for d in dirs] for i in ids}
json.dump(rows, open(out, "w"), indent=1)
for i, (a, b) in rows.items():
    print(f"{i}\n  1: {a['seconds']:5.2f}s {a['words_per_s']:4.2f} w/s  pitch {a['pitch_hz']:3d} Hz spread {a['pitch_spread_semitones']:4.1f} st  loud spread {a['loudness_spread_db']:4.1f}  conf {a['recognizer_confidence']:.2f}  {a['text']}\n  2: {b['seconds']:5.2f}s {b['words_per_s']:4.2f} w/s  pitch {b['pitch_hz']:3d} Hz spread {b['pitch_spread_semitones']:4.1f} st  loud spread {b['loudness_spread_db']:4.1f}  conf {b['recognizer_confidence']:.2f}  {b['text']}")
for k in ("words_per_s", "pitch_hz", "pitch_spread_semitones", "loudness_spread_db", "recognizer_confidence"):
    print(k, "take 1 mean", round(float(np.mean([r[0][k] for r in rows.values()])), 2), "take 2 mean", round(float(np.mean([r[1][k] for r in rows.values()])), 2), "take 2 higher in", sum(r[1][k] > r[0][k] for r in rows.values()), "of", len(rows))
