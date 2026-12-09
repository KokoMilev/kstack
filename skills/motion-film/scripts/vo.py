"""Render voice-over lines with the local Kokoro voice.

Usage: vo.py <lines.json> <out-dir>
lines.json: [{"id": "intro", "text": "...", "say": "spoken wording, optional", "voice": "af_heart", "speed": 1.0}, ...]
Writes <out-dir>/<id>.wav (24 kHz mono) and <out-dir>/durations.json. A line is rendered again only when its text, voice or speed changed.
With --measure, or when <out-dir>/RECORDED exists (a person's own voice, from voice/pick.py), it renders nothing and only measures the clips.
"""
import hashlib
import json
import os
import sys
import warnings

warnings.filterwarnings("ignore")

# The bundled espeak library can point at its build machine's data folder and fail on a missing `phontab`.
# A system espeak-ng (brew install espeak-ng, apt install espeak-ng) avoids that, so use it when there is one.
import espeakng_loader  # noqa: E402

for lib, data in (
    ("/opt/homebrew/lib/libespeak-ng.dylib", "/opt/homebrew/share/espeak-ng-data"),
    ("/usr/local/lib/libespeak-ng.dylib", "/usr/local/share/espeak-ng-data"),
    ("/usr/lib/x86_64-linux-gnu/libespeak-ng.so.1", "/usr/lib/x86_64-linux-gnu/espeak-ng-data"),
    ("/usr/lib/aarch64-linux-gnu/libespeak-ng.so.1", "/usr/lib/aarch64-linux-gnu/espeak-ng-data"),
):
    if os.path.exists(lib) and os.path.isdir(data):
        espeakng_loader.get_library_path = lambda lib=lib: lib
        espeakng_loader.get_data_path = lambda data=data: data
        break

import numpy as np  # noqa: E402
import soundfile as sf  # noqa: E402

lines = json.load(open(sys.argv[1]))
out_dir = sys.argv[2]
os.makedirs(out_dir, exist_ok=True)
if "--measure" in sys.argv or os.path.exists(os.path.join(out_dir, "RECORDED")):
    missing = [line["id"] for line in lines if not os.path.exists(os.path.join(out_dir, f"{line['id']}.wav"))]
    if missing:
        sys.exit(f"no clip for: {', '.join(missing)}")
    durations = {}
    for line in lines:
        info = sf.info(os.path.join(out_dir, f"{line['id']}.wav"))
        durations[line["id"]] = round(info.frames / info.samplerate, 3)
    json.dump(durations, open(os.path.join(out_dir, "durations.json"), "w"), indent=1)
    print(json.dumps(durations))
    sys.exit(0)
cache_file = os.path.join(out_dir, "cache.json")
cache = json.load(open(cache_file)) if os.path.exists(cache_file) else {}
from kokoro import KPipeline  # noqa: E402

pipelines = {}
durations = {}
for line in lines:
    voice = line.get("voice", "af_heart")
    speed = float(line.get("speed", 1.0))
    # `say` is the spoken wording when it differs from the caption, for a word the voice reads badly.
    spoken = line.get("say", line["text"])
    key = hashlib.sha256(f"{voice}|{speed}|{spoken}".encode()).hexdigest()[:16]
    out = os.path.join(out_dir, f"{line['id']}.wav")
    if cache.get(line["id"]) != key or not os.path.exists(out):
        lang = voice[0]
        if lang not in pipelines:
            pipelines[lang] = KPipeline(lang_code=lang, repo_id="hexgrad/Kokoro-82M")
        chunks = [audio for _, _, audio in pipelines[lang](spoken, voice=voice, speed=speed)]
        audio = np.concatenate([np.asarray(c, dtype=np.float32) for c in chunks])
        sf.write(out, audio, 24000)
        cache[line["id"]] = key
        print(f"rendered {line['id']}", file=sys.stderr)
    info = sf.info(out)
    durations[line["id"]] = round(info.frames / info.samplerate, 3)
json.dump(cache, open(cache_file, "w"))
json.dump(durations, open(os.path.join(out_dir, "durations.json"), "w"), indent=1)
print(json.dumps(durations))
