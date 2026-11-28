---
name: council
description: Trigger this if the user says 'council'.
---

# Council

Before an audit, address outstanding PR comments, fix known issues, and run
relevant checks. Give council the updated implementation; do not defer known
fixes until reviews return. If the user wants to discard the implementation
and explore new ideas, skip fixes to code being replaced.

Bring in delegates to help with the user's request, usually for review or
feedback. The user picks the council members. Never pick them yourself.

## Picking the members

If the user's message already names the members, use those and skip the
question. Names given for one run do not change the saved default.

Otherwise, read `~/.config/council/members.md`. If it lists members and
effort, use them, say so in one line, and skip the question.

Otherwise, in T3 Code, call `orchestrator_capabilities` to list the providers
and models you can reach. Then ask the user with `AskUserQuestion`, using
`multiSelect: true`, which models sit on the council. Offer the latest
flagship model from each available provider as options, for example Claude
Opus, GPT Sol, and Gemini Pro. The user can type others through "Other". Ask
a second question for reasoning effort if the models support it, with high
as the first option. Ask a third question: save these picks as the default?
On yes, write the members and effort to `~/.config/council/members.md`.

Use exactly the models the user picked. If one is unavailable, report it and
ask again instead of substituting. Remember the picks for later rounds in the
same conversation. Do not ask again each round unless the user wants a
different council.

## Running the council

In T3 Code, use `delegate_task` to start one delegate per chosen model in
parallel. Elsewhere, use the harness's subagent tools.

### The brief

Write one brief per round to a `council/` folder in the scratchpad, for
example `council/round-1-brief.md`. Each delegate gets a pointer to it and its
own report path, such as `council/round-1-<member>.md`. The brief has:

1. The request and the scope.
2. `USER DECISIONS. Not open for debate.` Quote each choice the user made,
   and each finding settled in an earlier round with the reason for the
   ruling.
3. For a code review, the branch, base and head SHA. A finding is a defect
   with the input or state and the wrong result, or a broken written repo
   rule. Cite `path:line`. Style preferences are not findings.
4. From round 2 on, a `Since round N` section: the diff file since the last
   round, the earlier report paths, and each accepted and rejected finding
   with the reason. Reviewers read only the changes since their last review.
5. The delegate rules:
   - Do the work yourself. Start no agents.
   - Read-only. Write only your report file. No commits, pushes or posts.
   - Check each claim against the code before writing it.
   - Plain, short sentences. No praise or padding.
   - For a code review, give a score out of 10. 10 means no findings.
   - End your reply with `REPORT <path>`.

### Checking findings

Do not wait idle. When a report arrives, check each finding against the code
while the other delegates still run. Accept or reject each one with a reason.
Settle disagreements between members by reading the code, not by vote.
Reject a finding that undoes a user decision. Add each rejected finding to
the next brief's settled list so no one raises it again. Do not edit files
while a delegate still reviews the same checkout.

Count each full review pass as one round.
A fresh review after fixes starts a new round.

If the work ends in a pull request, put the results in the PR description.
Put this section before the model and harness line at the end, with one row
per chosen member:

```markdown
## Council review

Rounds: 2

| Delegate | Round 1 | Round 2 |
| --- | --- | --- |
| Claude Opus | 7/10 | 9/10 |
| GPT Sol | 8/10 | 10/10 |
```

If a delegate gives no score, write `no score`. Do not invent one.
If the PR is open, edit the description. Do not post a comment for this.
If there is no PR, put the same results in the final reply only.

After every delegate reports, apply the accepted findings and start the next
round.

Stop when every member scores 9 or higher and the round produced no accepted
findings.
A missing score means that round cannot pass. For open questions without
scores, stop when no member raises a new point. Stop after round 8 even if
the target is not met. Then show the scores and the open findings, and name
the decision the user needs to make.

Do not let repeated reviews result in scope creep. It is your job to fight to
keep scope limited.

## Final report

When the council ends, close with a plain-language wrap-up before the score
table. Write it for someone who did not read any round. Use short sentences
and no jargon.

1. The conclusion in one or two sentences: what the council agreed is the
   answer or the final version.
2. What the council agreed on: the points every member backed.
3. What changed across the rounds, and why: "Round 1 said X was wrong, so we
   changed it to Y."
4. What is still open: points members disagreed on, things nobody reviewed
   (for example a final version that got no fresh round), and assumptions you
   made for the user.
5. What the user does next, as a short list.

The score table is evidence, not the answer. Never end on the table alone.
