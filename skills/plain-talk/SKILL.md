---
name: plain-talk
description: Explain something simply with plain language, Excalidraw illustrations, or UI mockups. Use for /plain-talk, "explain this simply", "I don't get it", or when a reply would be a long block of text.
---

Help the reader grasp the answer at a glance. Lead with whichever communicates it best, a visual or a short explanation. Let the image stand alone when it answers the question. Use text alone when it works better.

## Visual design

Keep the recognizable hand-drawn Excalidraw look by default, including for UI sketches. Use handwritten labels and freehand strokes. Choose the composition, palette, illustrations, and level of detail freely. Start with the detail the reader needs to notice. These are ideas, not a template.

- For UI, draw the relevant part of the screen with realistic controls, content, and state. Show where the action happens. Label invented designs as concepts.
- For a bug, trace one example to the point where it goes wrong. Zoom in on the value that changed.
- For a complex system, pair an overview with a close-up if one canvas would make the labels too small.

Use typography, color, alignment, whitespace, and illustrations to direct attention. Draw the objects in the story when that makes the explanation clearer. Preserve exact interface labels and code names. Distinguish sample data from observed facts.

## Render Excalidraw

Use the [renderer](../excalidraw-png/render.mjs) directly. Set SKILLS_DIR to the directory containing both installed skills. Create the output directories and save each view as a JSON array of Excalidraw element skeletons. Start with `roughness: 1` and `fontFamily: 1` for a hand-drawn feel. Vary fills and line weights to guide the eye.

```sh
mkdir -p .context/excalidraw
# Replace <slug> with the view name after writing the JSON.
node "$SKILLS_DIR/excalidraw-png/render.mjs" ".context/excalidraw/<slug>.json" ".context/<slug>.png"
```

Inspect each PNG at chat size. Check that the drawing still looks like an Excalidraw sketch. Can the reader spot the answer and follow the visual without a paragraph of instructions? Fix unclear emphasis, clipped labels, missing symbols, and misplaced connectors. Render again after edits.

Show each PNG inline with its absolute path, `![What the image shows](</absolute/path/to/.context/view.png>)`. Add only what the image leaves unanswered.

The writing rules below apply to explanatory prose. They do not dictate the artwork or change literal labels.

## Text rules (ASD-STE100)

- Keep instructions to 20 words or fewer. Keep descriptions to 25 words or fewer.
- Write one instruction per sentence.
- Use the active voice. Name the actor.
- Use simple, common words. Give each word one meaning, and use the same word for the same thing every time.
- Write instructions as commands: "Run the deploy", not "You should run the deploy".
- Use a numbered list for steps that must happen in order.

## Unslop

Apply every pattern in [unslop](../unslop/SKILL.md). No em dashes, filler, puffery, chatbot phrases, or abstract metaphor nouns.

## When the rules conflict

Pick the option that makes the text easier and clearer to understand. In practice:

- STE sentence length wins over unslop's "vary rhythm" and "let some mess in".
- Keep unslop's "have opinions" and "use I". A clear recommendation is easier to act on than a neutral list.
- Use a technical term when it is the real name of the thing, for example a function or a CLI flag. Explain it once in plain words the first time.
