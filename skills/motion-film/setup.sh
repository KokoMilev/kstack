#!/bin/bash
# Installs what the film scripts need into this folder: node_modules (Playwright + Chromium) and .venv (Python 3.12).
# Needs node 20+, ffmpeg and uv. On a Mac: brew install node ffmpeg uv espeak-ng
set -euo pipefail
cd "$(dirname "$0")"
command -v ffmpeg >/dev/null || { echo "install ffmpeg first (brew install ffmpeg)" >&2; exit 1; }
command -v uv >/dev/null || { echo "install uv first (brew install uv)" >&2; exit 1; }
command -v espeak-ng >/dev/null || echo "warning: no espeak-ng. Kokoro may fail on a missing phontab. brew install espeak-ng or apt install espeak-ng" >&2
npm install --no-audit --no-fund
npx playwright install chromium
[ -d .venv ] || uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -r requirements.txt
node scripts/film.mjs doctor
