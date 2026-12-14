# Your own voice

Use these when the narration is a person's own recording instead of Kokoro. They need the skill's `.venv` (run `setup.sh`). Run them with `"$SKILL/.venv/bin/python" "$SKILL/voice/<script>.py"`, where `SKILL` is the skill folder.

1. Record the whole script in one go as a WAV file, `take.wav`. Pauses and restarts are fine. Mono or stereo both work.
2. `transcribe.py take.wav words.json` writes every word with its time.
3. `regions.py take.wav regions.json` lists the spoken stretches and what is said in each.
4. Write `cuts.json` from those: `{ "<line id>": [[start, end, pause], ...] }`, in seconds of the take. A line can have several pieces. `pause` is the room tone kept between two pieces, so long hesitations get shorter. When words run together, add `"exact-start"` or `"exact-end"` to a piece.
5. `split.py take.wav cuts.json lines` cuts the lines and writes `durations.json` and `RECORDED`.
6. `check_lines.py lines vo.json` transcribes each clip on its own. Each clip must hold exactly its line's words. Fix `cuts.json` until it does.
7. With two takes, cut both, run `compare.py lines1 lines2 vo.json compare.json` to compare pace, pitch, loudness and what a recognizer hears, then write `pick.json` (`{ "<line id>": 1 or 2 }`). `pick.py pick.json lines1 lines2 <dir>/audio/vo` builds the narration. The person picks which take sounds better. The numbers only help.
8. Copy or pick the lines into `<dir>/audio/vo`. Because of the `RECORDED` file, `film.mjs voice` only measures them.

`vo.json` texts are the captions. Make them match what the person actually said.

Keep the recordings out of git. They are the person's voice.
