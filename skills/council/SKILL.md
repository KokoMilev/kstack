---
name: council
description: "Run parallel rounds of review or feedback with models the user picks. Use when the user says 'council'."
---

# Council

Before an audit, address open PR comments, fix known issues and run the relevant checks. Skip fixes to code the user plans to replace.

## Members

1. Names in the user's message win for this run. They do not change the saved default.
2. Otherwise read `~/.config/council/members.md`. If it lists members and effort, use them and say so in one line.
3. Otherwise, in T3 Code, call `orchestrator_capabilities`. Then ask with `AskUserQuestion`:
   - Which models, with `multiSelect: true`. Offer the latest flagship of each available provider.
   - Which reasoning effort, high first, if the models support it.
   - Whether to save the picks. On yes, write the members and effort to `~/.config/council/members.md`.

Never pick members yourself. If a model is unavailable, report it and ask again. Never substitute. Keep the same council every round unless the user changes it.

## Each round

Write the brief to `council/round-N-brief.md` in the scratchpad. Start one `delegate_task` per member in parallel, or the harness's subagent tool outside T3 Code. Give each the brief path and its report path, `council/round-N-<member>.md`.

The brief has:

1. The request and the scope.
2. `USER DECISIONS. Not open for debate.` Quote each user choice and each settled finding with its reason.
3. For a code review, the branch, base and head SHA. A finding is a defect with the input or state and the wrong result, or a broken written repo rule, with `path:line`. Style preferences are not findings.
4. From round 2, `Since round N`: the diff since the last round, the earlier report paths, and each accepted and rejected finding with the reason. Reviewers limit findings to changes since their last review.
5. The delegate rules:
   - Do the work yourself. Start no agents.
   - Read-only. Write only your report file. No commits, pushes or posts.
   - Check each claim against the code before writing it.
   - Plain, short sentences. No praise or padding.
   - For a review, give a score out of 10. 10 means no findings.
   - End your reply with `REPORT <path>`.

## Checking findings

Check each report against the code as it arrives. Accept or reject each finding with a reason. Settle disagreements by reading the code, not by vote. Reject a finding that undoes a user decision or goes beyond the brief's scope. Add rejected findings to the next brief's settled list. Do not edit the checkout while any delegate still reviews it.

Before you accept a finding, ask whether an earlier fix or design choice caused it. When two rounds in a row trace back to the same choice, stop patching. Name the choice, say what removing it would cost, and ask the user whether to keep it.

After every delegate reports, apply the accepted findings and start the next round.

## Stopping

- Stop when every member scores 9 or higher and the round accepted no findings. A missing score cannot pass.
- For an open question without scores, stop when no member raises a new point.
- Stop after round 8 regardless. Show the scores and open findings, and name the decision the user needs to make.

## PR description

If the work ends in a PR, edit its description. Never post a comment for this. Put this section before the model and harness line at the end, one row per chosen member:

    ## Council review

    Rounds: 2

    | Delegate | Round 1 | Round 2 |
    | --- | --- | --- |
    | Claude Opus | 7/10 | 9/10 |
    | GPT Sol | 8/10 | 10/10 |

Write `no score` when a delegate gave none. Never invent one. With no PR, put the table in the final reply.

## Final reply

Use the `plain-talk` skill, in this order, then the score table. Never end on the table alone.

1. The conclusion in one or two sentences.
2. The points every member backed.
3. What changed across the rounds, and why.
4. What is still open: disagreements, anything no round reviewed, and assumptions you made.
5. What the user does next.

Draw a diagram when the answer is a flow or a structure.
