---
name: premise-check
description: "Find the one early design choice that makes a PR bigger than its goal, trace the lines that exist only because of it, and show the smaller version. Use for 'is this too complex', 'why so many lines', 'it smells like a bad implementation', when two fix rounds in a row patch the same choice, or in /review-debate when the user doubts the approach."
---

# Premise check

Works on a PR or a plan, the user's own or someone else's. Post nothing. Edit nothing until the user decides.

1. Write the goal in one sentence, as what a user sees.
2. Group the changed hunks by design choice, tests included. For a PR, get totals with `git diff --numstat <base>...<head>`. For a plan, count steps instead of lines.
3. Find the root choice. Ask of each change: "Would this exist if the change it depends on were gone?" The first change in that chain is the root. Example: a backend function inserts the row, so it needs a robot pin, so it needs a worker pool.
4. Check whether an existing role, flow or plainer UX meets the goal for the same user. Cite `path:line`. If nothing simpler works, or the platform forces the choice, report why and stop there.
5. Count distinct fixes to the chain across PR threads, council rounds and commits. Repeated fixes point at the choice to question. They are not proof.
6. Estimate the saving in lines, or steps for a plan: what goes away minus what the simpler version adds. Name what the simpler version loses, including any check it drops and the mistakes that check catches today.

## Output

Use `plain-talk`:

1. The root choice, the lines or plan steps it costs, and whether the doubt is right.
2. One Excalidraw PNG with "Goes away", "Stays" and "Changes" columns.
3. The chain as numbered steps, with the fixes from step 5.
4. What the simpler version loses.
5. The decision:
   - The user's own PR or plan: ask whether to keep the choice.
   - Someone else's PR or plan: draft one question in the user's casual voice, with the simpler path's `path:line` and the saving. For a PR, say where to post it. Verdict: "request changes" if the simpler version is clearly safe, otherwise "ask first".

In `/review-debate`, run this during setup and save it as user point U1.
