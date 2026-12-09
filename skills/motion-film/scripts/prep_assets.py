"""Turn the recorder's captures into the film's image set.

Usage: prep_assets.py <film-dir>
Reads <film-dir>/rec (shots/, patches/, lapse/, meta.json) and writes <film-dir>/assets: WebP files and manifest.json with
images (name to file), clips (crop boxes in screen pixels), sets (ordered groups for bursts and time-lapses),
boxes (control positions per frame) and times (every number in meta.json, such as the marks h.mark() wrote).
"""
import json
import os
import sys

from PIL import Image

src, dst = os.path.join(sys.argv[1], "rec"), os.path.join(sys.argv[1], "assets")
os.makedirs(os.path.join(dst, "img"), exist_ok=True)
meta_file = os.path.join(src, "meta.json")
meta = json.load(open(meta_file)) if os.path.exists(meta_file) else {}


def listing(*parts):
    folder = os.path.join(src, *parts)
    return sorted(os.listdir(folder)) if os.path.isdir(folder) else []

manifest = {"images": {}, "clips": {}, "sets": {}, "boxes": {}, "times": {}}


def convert(path, name, width=None, quality=80):
    out = os.path.join(dst, "img", f"{name}.webp")
    if not os.path.exists(out) or os.path.getmtime(out) < os.path.getmtime(path):
        image = Image.open(path).convert("RGB")
        if width and image.width > width:
            image = image.resize((width, round(image.height * width / image.width)), Image.LANCZOS)
        image.save(out, "WEBP", quality=quality, method=6)
    manifest["images"][name] = f"img/{name}.webp"


# Full frames: 1.67x of the 1440 screen, enough for a 1.6x push-in at 1080p.
for file in listing("shots"):
    if file.endswith(".jpg"):
        name = file[:-4]
        convert(os.path.join(src, "shots", file), name, width=2400, quality=82)
        if isinstance(meta.get(name), dict):
            manifest["boxes"][name] = meta[name]["boxes"]

# Crops keep their 2x pixels: they are small and often shown zoomed.
for file in listing("patches"):
    if not file.endswith(".jpg"):
        continue
    name = file[:-4]
    convert(os.path.join(src, "patches", file), f"p-{name}", quality=84)
    info = meta.get(f"patch:{name}")
    if info:
        manifest["clips"][f"p-{name}"] = info["clip"]
for key, info in meta.items():
    if key.startswith("burst:"):
        burst = key[6:]
        names = [f"p-{burst}-{i:02d}" for i in range(info["frames"])]
        manifest["sets"][burst] = names
        for name in names:
            manifest["clips"][name] = info["clip"]

# Time-lapses: at most `keep` frames each, evenly picked, at screen width 1920.
keep = int(os.environ.get("LAPSE_KEEP", "36"))
lapse_dir = os.path.join(src, "lapse")
for lapse in listing("lapse"):
    files = sorted(f for f in listing("lapse", lapse) if f.endswith(".jpg"))
    if not files:
        continue
    picks = files if len(files) <= keep else [files[round(i * (len(files) - 1) / (keep - 1))] for i in range(keep)]
    names = []
    for file in picks:
        name = f"l-{lapse}-{file[:-4]}"
        convert(os.path.join(lapse_dir, lapse, file), name, width=1920, quality=74)
        names.append(name)
    manifest["sets"][f"lapse:{lapse}"] = names
    manifest["times"][f"lapse:{lapse}"] = {"frames": len(files)}

for key, value in meta.items():
    if isinstance(value, (int, float)):
        manifest["times"][key] = value
json.dump(manifest, open(os.path.join(dst, "manifest.json"), "w"), indent=1)
total = sum(os.path.getsize(os.path.join(dst, f)) for f in manifest["images"].values())
print(json.dumps({"images": len(manifest["images"]), "megabytes": round(total / 1e6, 1), "sets": {k: len(v) for k, v in manifest["sets"].items()}}))
