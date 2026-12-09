"""Transcribes the recorded take with word times. Usage: transcribe.py <take.wav> <words.json>"""
import json
import sys

import numpy as np
import soundfile as sf
from faster_whisper import WhisperModel
from scipy import signal

take, out = sys.argv[1:3]
audio, sr = sf.read(take)
# A stereo take is mixed to mono first: the filters and the recognizer expect one channel.
if audio.ndim > 1:
    audio = audio.mean(axis=1)
speech = signal.resample_poly(audio, 16000, sr).astype(np.float32)
speech /= max(1e-9, np.abs(speech).max())
model = WhisperModel(sys.argv[3] if len(sys.argv) > 3 else "small.en", device="cpu", compute_type="int8")
segments, _ = model.transcribe(speech, word_timestamps=True, vad_filter=False, beam_size=5, condition_on_previous_text=False)
words = [{"t0": round(w.start, 2), "t1": round(w.end, 2), "w": w.word.strip(), "p": round(w.probability, 2)} for seg in segments for w in seg.words]
json.dump(words, open(out, "w"), indent=0)
line, last = [], 0.0
for w in words:
    if line and w["t0"] - last > 0.7:
        print(f"{line[0]['t0']:7.2f}-{last:7.2f}  " + " ".join(x["w"] for x in line))
        line = []
    line.append(w)
    last = w["t1"]
print(f"{line[0]['t0']:7.2f}-{last:7.2f}  " + " ".join(x["w"] for x in line))
