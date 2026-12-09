"""Checks the film's sound without ears: can a speech recognizer follow the narration in the final mix, is the music in time and in key, do the effects land on their cues, and is the MP4's audio in sync.

Usage: verify.py <demo.mp4> <events.json> <vo.json> <durations.json> <stems-dir>
Prints one JSON report. <stems-dir>/score.json (written by synth.py) gives the key and tempo to check against.
"""
import difflib
import json
import os
import re
import subprocess
import sys
import tempfile

import numpy as np
import soundfile as sf
from scipy import signal

mp4, events_file, vo_file, durations_file, stems = sys.argv[1:6]
events = json.load(open(events_file))
lines = {line["id"]: line for line in json.load(open(vo_file))}
durations = json.load(open(durations_file))
report = {}

# ---- 1. The audio as a viewer gets it: decoded from the MP4
wav = tempfile.NamedTemporaryFile(suffix=".wav", delete=False).name
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", mp4, "-ac", "2", "-ar", "44100", wav], check=True)
mix, sr = sf.read(wav)
ref, _ = sf.read(f"{stems}/mix.wav")
n = min(len(mix), len(ref), sr * 60)
corr = signal.correlate(mix[:n, 0], ref[:n, 0], mode="full", method="fft")
lag = int(np.argmax(corr)) - (n - 1)
report["mp4_audio_offset_ms"] = round(lag / sr * 1000, 1)
# The decoded samples hide a stream that starts late, so compare the streams' start times too.
probe = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,start_time", "-of", "json", mp4], capture_output=True, text=True, check=True).stdout)
starts = {s["codec_type"]: float(s.get("start_time", 0) or 0) for s in probe["streams"]}
report["mp4_audio_starts_after_video_ms"] = round((starts.get("audio", 0) - starts.get("video", 0)) * 1000, 1)
report["mp4_clipped_samples"] = int((np.abs(mix) >= 0.999).sum())

# ---- 2. Speech recognition on the full mix, music and effects included
from faster_whisper import WhisperModel  # noqa: E402

model = WhisperModel("large-v3-turbo", device="cpu", compute_type="int8")

NUMBERS = {"1": "one", "2": "two", "3": "three", "4": "four", "5": "five", "6": "six", "7": "seven", "8": "eight", "9": "nine", "10": "ten", "13": "thirteen", "15": "fifteen", "20": "twenty"}


def norm(text):
    text = re.sub(r"\s+", " ", text.lower().replace("-", " "))
    for a, b in (("to do", "todo"), ("any time", "anytime")):
        text = text.replace(a, b)
    tokens = re.findall(r"[a-z0-9']+", text)
    return [NUMBERS.get(t, t).replace("'", "") for t in tokens]


def edits(a, b):
    """Edit distance between two token lists."""
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        prev, row[0] = row[0], i
        for j, y in enumerate(b, 1):
            prev, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, prev + (x != y))
    return row[-1]


def heard(audio):
    """Every word the recognizer hears, in order."""
    # The recognizer gets samples, not a file path: its own file loader fails with this PyAV version.
    speech = signal.resample_poly(audio.mean(axis=1), 16000, sr).astype(np.float32)
    segments, _ = model.transcribe(speech, vad_filter=False, beam_size=5, language="en", condition_on_previous_text=False)
    return norm(" ".join(seg.text for seg in segments))


def differences(a, b):
    return [f"{' '.join(a[i1:i2]) or '-'} => {' '.join(b[j1:j2]) or '-'}" for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes() if op != "equal"]


# The same recognizer on the voice alone and on the full mix, each as one transcript of the whole film.
# With a human voice it mishears a few words either way, so the number that matters is what the music and effects add.
voice_only, _ = sf.read(f"{stems}/voice.wav")
cues = sorted(events["voice"], key=lambda c: c["t"])
expected = [word for cue in cues for word in norm(lines[cue["id"]].get("say", lines[cue["id"]]["text"]))]
in_mix, in_voice = heard(mix), heard(voice_only)
report["asr_words"] = len(expected)
report["asr_word_errors_voice_alone_vs_captions"] = edits(expected, in_voice)
report["asr_word_errors_mix_vs_captions"] = edits(expected, in_mix)
report["asr_words_changed_by_music_and_effects"] = edits(in_voice, in_mix)
report["asr_voice_alone_vs_captions"] = differences(expected, in_voice)
report["asr_mix_vs_voice_alone"] = differences(in_voice, in_mix)
# Each line starts at its cue: the voice stem goes from silence to speech there.
level = np.abs(voice_only).max(axis=1)
starts = [float(np.argmax(level[int((cue["t"] - 0.05) * sr) :] > 0.02) / sr - 0.05) for cue in cues]
report["voice_starts_after_cue_s"] = {"min": round(min(starts), 2), "max": round(max(starts), 2)}

# ---- 3. Music: tempo and key
music, _ = sf.read(f"{stems}/music.wav")
mono = music.mean(axis=1)
groove = next((c["t0"] for c in events["cues"] if c["name"] == "groove"), 0)
outro_at = next((c["t0"] for c in events["cues"] if c["name"] == "outro"), events["duration"])
# The groove up to the outro, at most 40 s. Under 6 s there are too few beats to measure.
t0, t1 = groove + 1, min(groove + 41, outro_at, events["duration"])
if t1 - t0 >= 6:
    _, _, spec = signal.stft(mono[int(t0 * sr) : int(t1 * sr)], fs=sr, nperseg=2048, noverlap=2048 - 441)
    mag = np.abs(spec)
    flux = np.maximum(mag[:, 1:] - mag[:, :-1], 0).sum(axis=0)
    flux = flux - flux.mean()
    ac = signal.correlate(flux, flux, mode="full")[len(flux) - 1 :]
    frame_rate = sr / 441
    lags = np.arange(len(ac)) / frame_rate
    band = (lags >= 60 / 180) & (lags <= 60 / 60)
    measured = 60 / lags[band][np.argmax(ac[band])]
    report["music_tempo_bpm"] = round(float(measured), 1)
else:
    measured = None
    report["music_tempo_bpm"] = None

_, _, spec = signal.stft(mono, fs=sr, nperseg=8192, noverlap=4096)
mag = np.abs(spec) ** 2
freqs = np.fft.rfftfreq(8192, 1 / sr)
keep = (freqs > 100) & (freqs < 2500)
pitch = np.round(12 * np.log2(freqs[keep] / 440.0) + 69).astype(int) % 12
energy = mag[keep].sum(axis=1)
chroma = np.array([energy[pitch == k].sum() for k in range(12)])
chroma /= chroma.sum()
names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
score = json.load(open(f"{stems}/score.json")) if os.path.exists(f"{stems}/score.json") else {"key": "D", "mode": "major", "bpm": 100}
flats = {"Db": "C#", "Eb": "D#", "Gb": "F#", "Ab": "G#", "Bb": "A#"}
tonic = names.index(flats.get(score["key"], score["key"]))
steps = {"major": [0, 2, 4, 5, 7, 9, 11], "minor": [0, 2, 3, 5, 7, 8, 10], "dorian": [0, 2, 3, 5, 7, 9, 10], "mixolydian": [0, 2, 4, 5, 7, 9, 10]}[score["mode"]]
in_key = {names[(tonic + s) % 12] for s in steps}
report["music_expected"] = {"key": f"{score['key']} {score['mode']}", "bpm": score["bpm"]}
# Soft or no drums often read as half or double time, which is the same tempo to a listener.
if measured:
    ratio = measured / float(score["bpm"])
    report["music_tempo_matches_score"] = any(abs(ratio - k) < 0.04 * k for k in (0.5, 1.0, 2.0))
report["music_energy_in_key_pct"] = round(100 * sum(c for c, name in zip(chroma, names) if name in in_key), 1)
report["music_strongest_notes"] = [names[i] for i in np.argsort(chroma)[::-1][:5]]


def level(x, t0, t1):
    seg = x[int(max(t0, 0) * sr) : int(max(t1, 0) * sr)]
    if len(seg) < sr // 2:
        return None
    return round(float(20 * np.log10(np.sqrt(np.mean(seg**2)) + 1e-12)), 1)


breaks = [c for c in events["cues"] if c["name"] == "break"]
outro = next((c["t0"] for c in events["cues"] if c["name"] == "outro"), events["duration"] - 6)
report["music_low_end_db"] = {
    "intro (no drums)": level(signal.sosfilt(signal.butter(4, 120, "low", fs=sr, output="sos"), mono), 2, groove - 1),
    "groove": level(signal.sosfilt(signal.butter(4, 120, "low", fs=sr, output="sos"), mono), groove + 2, groove + 20),
    "break (no drums)": level(signal.sosfilt(signal.butter(4, 120, "low", fs=sr, output="sos"), mono), breaks[0]["t0"] + 1.5, breaks[0]["t1"] - 1) if breaks else None,
    "outro (no drums)": level(signal.sosfilt(signal.butter(4, 120, "low", fs=sr, output="sos"), mono), outro + 2, events["duration"] - 1),
}

# ---- 4. Effects on their cues
sfx, _ = sf.read(f"{stems}/sfx.wav")
env = np.abs(sfx).max(axis=1)
silent = np.percentile(env, 50)
hits = 0
for event in events["sfx"]:
    i = int(event["t"] * sr)
    window = env[i : i + int(0.25 * sr)]
    if len(window) and window.max() > max(silent * 8, 0.004):
        hits += 1
report["sfx_events"] = len(events["sfx"])
report["sfx_events_audible_at_cue"] = hits
swooshes = [e["t"] for e in events["sfx"] if e["name"] == "swoosh"]
report["swoosh_peaks_dbfs"] = {f"{t:.1f}s": round(float(20 * np.log10(env[int(t * sr) : int((t + 1) * sr)].max() + 1e-9)), 1) for t in swooshes}
kinds = {}
for event in events["sfx"]:
    kinds[event["name"]] = kinds.get(event["name"], 0) + 1
report["sfx_kinds"] = kinds
print(json.dumps(report, indent=1))
