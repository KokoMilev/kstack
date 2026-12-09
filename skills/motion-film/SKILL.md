---
name: motion-film
description: Make a narrated motion-graphics film of a real web app, as one self-contained interactive demo.html and a 1080p MP4, with a custom score, sound effects, time-lapses of long waits and camera moves. Use when the user asks for a demo video, product film, walkthrough video or "a video like the provisioning one", and the film needs music, effects or a sped-up wait. For a plain step-by-step screenshot tour without music, a simpler demo tool is enough.
---

# Motion film

The film is a web page where every frame is a function of the time `t`. The same page plays in the browser with chapters and captions, and it renders frame by frame to an MP4. So the HTML and the video never drift apart.

Everything on screen comes from a real run of the app. A headless browser captures frames while the agent drives the app, and the film plays them back with a cursor, zooms, labels and time-lapses on top.

## Before you start

Ask the user, in one message:

1. Who watches it, and what should they know after one viewing?
2. Which app, which flow, and is there an account the film may use? Every action in the flow really happens.
3. How long? Default is under 3 minutes.
4. Voice: Kokoro (a local AI voice, the default), or their own recorded voice?

Do not ask about music yet. The music gets picked by ear in step 5.

`SKILL` below is the folder this SKILL.md is in. It may be in the project (`.claude/skills/motion-film`) or global (`~/.claude/skills/motion-film`). Use the real path. The commands below use two shell helpers. An agent's shell forgets them, and the current folder, between calls, so start every command with these lines:

```sh
SKILL=/abs/path/to/motion-film
film() { node "$SKILL/scripts/film.mjs" "$@"; }
rec() { FILM_DIR=<dir> "$SKILL/scripts/run.sh" "$@"; }
```

Install once per machine. It needs Node 20+, ffmpeg, uv and espeak-ng on PATH (on a Mac: `brew install node ffmpeg uv espeak-ng`):

```sh
"$SKILL/setup.sh"      # npm + Chromium + .venv, then runs the doctor. Safe to run again.
film doctor
```

`<dir>` is the absolute path of the film folder, for example `$PWD/.context/film/<slug>`. Keep it out of git. It holds screenshots of a real account.

## Steps

### 1. Start the folder

`film new <dir>` copies `example/`, a finished 27-second film of a made-up app (`app/index.html`). Run it end to end once if this is your first film on the machine. It is the quickest way to see every piece work. It has no `score.json` yet, on purpose: step 5 picks one.

Then replace the example's parts:

| File | What it is |
| --- | --- |
| `film.json` | Title, poster text, `brand` line, `url` for the address bar and closing link (bare host or full URL), optional `logo` (path of an .svg file in the film folder) and `font` (`{ "family", "file" }`, path of a .woff2 in the film folder) |
| `theme.css` | `--accent`, `--accent-ink`, `--glow-2`, `--font`, plus styles only this film uses |
| `vo.json` | `[{ id, text, say? }]`. `text` is the caption. `say` is the spoken wording when it must differ |
| `score.json` | The music. Written in step 5 |
| `capture/*.js` | Snippets the recorder runs, one per stretch of the flow |
| `scenes.js` | The script: what shows when |

### 2. Capture the real run

```sh
cd <dir>
T=3 rec --ping >/dev/null 2>&1 && { echo "a recorder already runs for this film: use it, or rec --quit first"; exit 1; }
node "$SKILL/scripts/recorder.mjs" . [--port 9477] [--init sign-in.mjs] [--storage state.json] > recorder.log 2>&1 &
pid=$!
# Ready once it owns its port and wrote rec/.token. If it died (busy port, a throw in --init) or 60 tries pass, show why and stop.
for i in $(seq 60); do T=3 rec --ping >/dev/null 2>&1 && break; kill -0 $pid 2>/dev/null || break; sleep 1; done
T=3 rec --ping >/dev/null 2>&1 || { kill $pid 2>/dev/null && echo "recorder not ready after 60 tries (a slow --init?), stopped it"; cat recorder.log; exit 1; }
rec -f capture/01-new.js      # snippet paths are relative to the folder you run rec from
```

The recorder is one long-lived Chromium at 1440x900, scale 2. `rec` (`run.sh`) sends a snippet with `page`, `ctx`, `h`, `fs` and `path` in scope and prints its return value as JSON. Only `run.sh` can call it, because each recorder writes a secret to `rec/.token` once it owns its port. A second film recording at the same time needs `--port 9478` on the recorder and `PORT=9478` on every `rec` call, including the ping. A snippet that waits more than 15 minutes needs `T=<seconds> rec ...`, or the reply is cut off.

The `h` helpers:

- `h.snap(name, { key: selector })`: a film frame, plus the box of each control the cursor will visit.
- `h.box(selector)`: one control's box `{ x, y, w, h }`, to build a crop from.
- `h.patch(name, clip)`: a crop over a frame. Use it for typing, one crop per letter, named `type-01`, `type-02` and so on.
- `h.burst(name, clip, frames, gapMs)`: quick crops of one element, so a moving bar can loop.
- `h.lapse.start(name, everyMs)` and `h.lapse.stop()`: a time-lapse of a long wait. A new start of the same name replaces its old frames.
- `h.mark(key)`: a named moment in ms, for example `buildClickedAt` and `builtAt`. The film shows the real length of the wait from these. Use names no snap uses.
- `h.sleep(ms)`, `h.use(page)` (switch to a tab the app opened, from `ctx.pages()`), `h.pages()`.
- `h.look(name)`, `h.controls()`, `h.text(sel)`, `h.errors()`: for you, to see the page. Open `rec/look/*.jpg` with Read after each snippet.

To capture again, run `rec --quit` first, then delete `rec/`, start the recorder again and run every snippet again. Old crops would otherwise stay in the film. Deleting `rec/` while the recorder runs also deletes its token, and then nothing can reach it.

Sign-in: put it in an `--init` module (`export default async (ctx, h) => { ... }`) or a Playwright `--storage` file. Keep both out of git and out of the film folder's shared copies. Never print a token.

Stop with `rec --quit`. Then `film assets <dir>` turns `rec/` into `assets/` (WebP and `manifest.json`).

`rec/meta.json` holds `name: { at, url, boxes }` per snap, `patch:<name>: { at, clip }`, `burst:<name>: { clip, frames, times }` and each mark as a number. In the film:

- A snap is the image `name`, with its boxes in `A.boxes[name]`.
- A crop becomes the image `p-<name>`, and each burst frame becomes `p-<burst>-00`, `p-<burst>-01` and so on, with their boxes in `A.clips`.
- `A.sets[<burst>]` and `A.sets['lapse:<name>']` list frames in order. Time-lapse frames are named `l-<name>-0000`.
- `A.times` holds the marks.

### 3. Write the voice, then record it

Write `vo.json` before `scenes.js`. One short line per beat, in the user's words.

- **Kokoro:** `film voice <dir>`. It re-renders only the lines that changed.
- **Their own voice:** see `voice/README.md`. The cut lines go in `audio/vo` with a `RECORDED` file, and `film voice <dir>` then only measures them. It never overwrites a recording.

Do this before you time the scenes. Until `audio/vo/durations.json` exists, `build.mjs` guesses each line's length from its word count, and `guessedLineLengths` in its output lists those lines.

### 4. Write scenes.js

Start from `example/scenes.js`. It uses the common blocks. `lib/kit.js` and `lib/engine.js` have the rest, each with a one-line comment.

`const k = FilmKit.start()` gives you:

- `say(id, t)` starts a line and returns its end. Lay out each beat from that, so scenes wait for the voice. An id missing from `vo.json` makes `film preview` fail with that message.
- `card`, `column`, `clock`, `tag`, `type`, `wipe`, `rise`, `fade` and `backdrop` draw on the stage.
- `chapter(label, t)` starts a chapter. `finish({ end, chaptersEnd, poster, railParent, railFrom })` closes the film and draws the rail and captions.
- `cue(name, t0, t1)` drives the music. `groove` starts the drums, `lapse` adds fast hats over a time-lapse, `break` drops the drums and `outro` ends the groove.
- `film.sound(name, t, gain)` plays an effect: `click`, `key`, `pop`, `tick`, `drop`, `thud`, `paper`, `swoosh`, `whoosh-soft`, `riser` or `success`.

`new Device(film, parent, { x, y, w })` is the browser window. Its methods take screen pixels from `B[frame][control]`:

- `show(t, frame, fade)` shows a frame.
- `lapse(t0, t1, frames)` plays a time-lapse.
- `patch` and `loop` lay crops over the frame.
- `cam(t, dur, box | 'full', { pad, max })` moves the camera.
- `cursorAt`, `moveTo`, `click`, `showCursor`, `ring`, `spot` and `url` handle the cursor, highlights and address bar.

Rules that came from the first film:

- Move the camera only to answer an action. Use one wipe style.
- A long wait becomes a time-lapse with `clock()` showing the real length from `A.times`. Never invent a duration.
- Put the wipe at the exact second one scene ends and the next starts.
- A `column` ends where its chapter ends, or two headings show at once.

### 5. Pick the music by ear

`film scores <dir>` writes a 15-second preview of every preset in `scores/` to `<dir>/audio/scores/*.m4a`. Each preset has a `mood` line. Tell the user which one you'd pick for their audience and why, give them the paths, and let them listen and choose. You cannot hear, so their choice is final. Copy the pick to `<dir>/score.json`. If they ask for changes, edit `bpm`, `key`, `mode`, `phrases` (Roman numerals), `arp`, `drums` (`four`, `half` or `none`) or the `layers` gains, then `film score <dir>` renders `audio/scores/this-film.m4a` for them to hear again.

### 6. Preview, look, fix

`film preview <dir> 2,8.5,14` builds `dev.html`, writes `preview/events.json` and captures frames at those seconds (old frames are deleted first). It fails on any page error. Open the frames with Read. Check every cut, camera move and line of type. To see several at once, `ffmpeg -pattern_type glob -i 'preview/t*.jpg' -vf 'scale=640:-1,tile=3x3' preview/sheet.jpg`. Fix `scenes.js` and preview again.

### 7. Finish

`film all <dir> --keep-voice` runs preview, mix, preview, build, render, check and verify in the right order. Each step also runs alone (`film mix <dir>` and so on).

It passes when:

- `check` shows `afterPlay3s` moving, `pausedHolds: true`, a `captionShown` text, `atEnd` equal to the full length and no `errors`.
- `verify` shows `mp4_audio_offset_ms` and `mp4_audio_starts_after_video_ms` near 0, `mp4_clipped_samples` 0, `asr_word_errors_mix_vs_captions` close to the voice-alone number, `music_tempo_matches_score: true` (half or double time counts) and `music_energy_in_key_pct` above 85. A film whose groove is under 6 s gets `music_tempo_bpm: null`, which is fine.

Deliver `demo.html` (one file, plays offline) and `demo.mp4`. Say how long it is, which score was used, and anything you could not check.

## Changing a film later

Edit `scenes.js`, `vo.json` or `score.json`, then rerun from the step that file feeds: voice (3), preview (6), then `film all <dir> --keep-voice`. New screens need a new recorder run. Fixes to `lib/` reach every film on its next build.
