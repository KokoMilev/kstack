"""Transcribes every cut line on its own, to see that each clip holds its words and nothing else.
Usage: check_lines.py <lines-dir> <vo.json>"""
import json
import sys

import numpy as np
import soundfile as sf
from faster_whisper import WhisperModel
from scipy import signal

lines_dir, vo = sys.argv[1:3]
model = WhisperModel("large-v3-turbo", device="cpu", compute_type="int8")
for line in json.load(open(vo)):
    clip, sr = sf.read(f"{lines_dir}/{line['id']}.wav")
    if clip.ndim > 1:
        clip = clip.mean(axis=1)
    clip = signal.resample_poly(clip, 16000, sr).astype(np.float32)
    clip = np.concatenate([np.zeros(4800, np.float32), clip / np.abs(clip).max(), np.zeros(4800, np.float32)])
    segs, _ = model.transcribe(clip, vad_filter=False, beam_size=5, language="en", condition_on_previous_text=False)
    print(f"{line['id']:9s} {''.join(s.text for s in segs).strip()}")
