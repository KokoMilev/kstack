---
name: excalidraw-png
description: Draw an Excalidraw diagram of the current topic, render it to a PNG under .context/, check it, and embed it in the chat reply. Use when the user says "make an excalidraw", "draw it", "save as png and attach", or asks for a diagram they can keep or share.
---

Explain the current topic with one Excalidraw diagram saved as a PNG and shown inline in the reply.

## Steps

1. Write the elements as a JSON array to `.context/excalidraw/<slug>.json` in the current workspace. Use the same element format as the Excalidraw MCP `create_view` tool (rectangles with `label`, arrows with relative `points`). Building the array with a short Python script is easier than typing JSON by hand.
2. Render it:
   ```sh
   PATH=/opt/homebrew/bin:$PATH node ~/.claude/skills/excalidraw-png/render.mjs .context/excalidraw/<slug>.json .context/<slug>.png
   ```
   The script drops `cameraUpdate`, `restoreCheckpoint`, and `delete` entries, so a JSON written for `create_view` works unchanged. It needs the Playwright Chromium in `~/Library/Caches/ms-playwright` and network access to esm.sh.
3. Open the PNG with the Read tool and check it before showing it. Look for labels sitting on arrowheads, arrows that start or end in empty space, and text cut off at box edges. Fix the JSON and render again.
4. Embed it in the final reply with the absolute path:
   `![<title>](</abs/path/to/.context/<slug>.png>)`

## Style

Follow the Style and Drawing order sections of [show-me-excalidraw](../show-me-excalidraw/SKILL.md): grayscale, a title plus a one-line concrete subtitle, real names from the code, numbered arrow labels, 5 to 9 boxes, one dashed note box at the bottom, no emoji.

A few layout rules that came from fixing real renders:

- Leave at least 200px between boxes that have a labeled arrow between them, or the label covers the arrowhead.
- When you move a box, move every arrow that starts or ends on it. Arrows don't follow boxes.
- No unicode arrows like `→` in labels. The hand-drawn font may not render them. Write the words.

## After the diagram

Two to five short lines under the image. One sentence on what it shows, then only what the labels can't carry.
