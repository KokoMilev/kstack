#!/bin/bash
# Runs JS in the recorder with page, ctx, h, fs and path in scope. Run it from the film folder.
#   run.sh -f snippet.js     or     run.sh '<js body>'     or     run.sh --ping
# PORT picks the recorder (default 9477). T is the timeout in seconds (default 900): raise it for a snippet that waits longer.
# FILM_DIR is the film folder (default .).
BASE="http://127.0.0.1:${PORT:-9477}"
TOKEN=$(cat "${FILM_DIR:-.}/rec/.token" 2>/dev/null) || { echo "no rec/.token: start the recorder for this film first" >&2; exit 1; }
post() { curl -sS --fail-with-body --max-time "${T:-900}" -X POST -H "X-Recorder-Token: $TOKEN" -H 'Content-Type: application/javascript' "$@"; }
case "$1" in
  --ping) post "$BASE/ping" ;;
  --quit) post "$BASE/quit" ;;
  -f) post --data-binary @"$2" "$BASE/eval" ;;
  *) post --data-binary "$1" "$BASE/eval" ;;
esac
