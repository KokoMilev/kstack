---
name: opinion
description: "Ask the council members for their opinion on one question, in a single round. No fixes, scores or repeat rounds. Use for 'what does the council think', 'do you agree', 'get a second opinion', or /opinion."
---

# Opinion

1. Pick members as the `council` skill does: names in the message, else `~/.config/council/members.md`, else ask.
2. Write the question to `opinion/<slug>-brief.md` in the scratchpad. Include the question, the context paths to read, and the user's decisions that are not open for debate.
3. Start one `delegate_task` per member in parallel, with the brief path and a report path `opinion/<slug>-<member>.md`. Rules for each member:
   - Do the work yourself. Start no agents. Read-only. Write only your report.
   - Check each claim against the code or files. Cite `path:line`.
   - Give your answer first, in one or two sentences, then the evidence.
   - End your reply with `REPORT <path>`.
4. When all reports arrive, check any claim the answer depends on. Do not edit anything.

Reply with `plain-talk`: the answer most members back, the points they agree on, and any disagreement with who is right by the evidence. Give your own view when it differs. Run a second round only if the user asks.
