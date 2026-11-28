---
name: show-me-excalidraw
description: Explain the current topic with one hand-drawn Excalidraw diagram rendered inline through the Excalidraw MCP connector, plus a few lines of text.
disable-model-invocation: true
---

Help the user understand the current topic of conversation with one Excalidraw diagram. Skip the preamble and keep prose brief. Draw the smallest diagram that makes the key point clear.

## Tools

The Excalidraw connector has two tools:

- `read_me` returns the element format and drawing rules. Call it once per session before the first `create_view`, and follow what it says over anything below.
- `create_view` takes a JSON array of Excalidraw elements and renders it inline as a widget. Elements stream in the order you list them, so the order is the drawing order the user watches.

If neither tool is available, say so in one line, tell the user to run `claude mcp add --transport http --scope user excalidraw https://mcp.excalidraw.com/mcp`, and fall back to the `show-me` skill.

Every `create_view` call returns a `checkpointId`. When the user asks to change the diagram, start the next array with `{"type":"restoreCheckpoint","id":"<checkpointId>"}`, then `delete` the ids that change and add new ones. Don't redraw from scratch.

## Pick the shape

- Components talking to each other, or a request moving through a system: boxes and numbered arrows.
- A call tree or ownership hierarchy: boxes top to bottom, parent above children.
- A before/after change: two columns side by side, with the changed boxes marked.
- State changes: one box per state, arrows labeled with the event that causes the move.

If the point is a short algorithm or a small diff, a text block from `show-me` is clearer than a drawing. Use that instead.

## Style

Match this look unless the user asks for something else:

- Grayscale. Black strokes, white or light gray fills. Use one fill shade to highlight the box the question is about.
- A title at the top and a one-line subtitle under it that states the concrete case ("resolving example.com to an IP address", not "overview").
- Rounded rectangles with real names from the code: file names, function names, service names.
- Arrows labeled with a step number and a few words: `1 · cached?`, `3 · ask for .com`. Solid arrows for requests, dashed arrows for responses or return values.
- At most one dashed note box at the bottom for the rule that holds across the whole diagram.
- 5 to 9 boxes. If it needs more, the diagram is answering more than one question. Split it or cut.
- Leave space between boxes so arrow labels don't overlap a box edge.
- Font size 16 or more for labels, 20 or more for the title. Text no lighter than `#757575`. No emoji, the font can't render them.
- Camera sizes must be 4:3: 400x300, 600x450, 800x600, or 1200x900. Pad the camera past the content so edges don't get cut.

## Drawing order

1. Camera on the title and subtitle.
2. The box where the flow starts.
3. Each step's arrow, then the box it points to, in step order. Move the camera along with the flow if the diagram is wide.
4. The note box last.
5. A final camera that fits the whole diagram.

## After the diagram

Write two to five short lines under it. Say what the diagram shows in one sentence, then walk the numbered steps only where a label can't carry the point. Don't repeat every label in prose.
