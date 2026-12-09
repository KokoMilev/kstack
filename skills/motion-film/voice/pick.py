"""Builds the film's narration from two cut takes.
Usage: pick.py <pick.json> <lines-dir-1> <lines-dir-2> <out-dir>   (pick.json: {line id: 1 or 2})
Writes <out-dir>/RECORDED, so film.mjs voice measures these clips and never replaces them with Kokoro."""
import json
import os
import shutil
import sys

pick_file, one, two, out_dir = sys.argv[1:5]
os.makedirs(out_dir, exist_ok=True)
durations = {}
for line, take in json.load(open(pick_file)).items():
    source = (one, two)[take - 1]
    shutil.copyfile(f"{source}/{line}.wav", f"{out_dir}/{line}.wav")
    durations[line] = json.load(open(f"{source}/durations.json"))[line]
json.dump(durations, open(f"{out_dir}/durations.json", "w"), indent=1)
open(f"{out_dir}/RECORDED", "w").write("lines from pick.py\n")
print(json.dumps(durations))
