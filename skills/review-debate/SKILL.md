---
name: review-debate
description: "Review a PR with a council of models that review in parallel, then argue over each other's comments until only the useful ones are left. Ends with a plain-talk report, draft comments and the expected diffs. Use for /review-debate, 'debate this PR with the council', or a council review that should filter out noise."
disable-model-invocation: true
---

# Review debate

The council members review one PR on their own. Then each member argues against the other members' comments. You check every disputed comment against the code and rule on it. The user sees only the comments that survive, explained with `plain-talk`.

The delegates cannot message each other. You pass reports between them through files. Every round starts fresh delegates, so each brief carries the earlier arguments.

## Picking the members

If the user's message names the members, use those. Otherwise read `~/.config/council/members.md`. If it lists members and effort, use them and say so in one line.

Otherwise call `orchestrator_capabilities` and ask with `AskUserQuestion` (`multiSelect: true`) which models sit on the council. Offer the latest flagship model from each available provider. Ask for effort with high first. Ask whether to save the picks to `~/.config/council/members.md`.

Use high effort when the user names members but no effort. If a model is unavailable, report it and ask again instead of substituting.

## Setup

1. Find the target. With a PR number or URL, read it with `pull_request_read` (body, threads, checks). Check out the PR head in the current worktree only when the worktree is clean. With no argument, use the current branch against its base.
2. Save to `<scratchpad>/review-debate/`:
   - `diff.patch`: the diff from the merge-base to the head.
   - `pr.md`: title, description, head SHA, base, merge-base, and the open review threads with their `path:line`.
3. List the repo docs that hold the rules, such as `AGENTS.md`, `CONVENTIONS.md`, `REVIEWER.md` and `WRITING.md`.
4. If the user raised their own points, save them to `user-points.md` with ids U1, U2, and so on.
5. Read the diff yourself while round 1 runs, so you can check findings when they arrive.

Every delegate gets these rules:

- Do the work yourself. Start no agents.
- Read-only. Write only your report file. No commits, pushes, checkouts or posts.
- Check each claim against the code before you write it. Cite `path:line`.
- A repo rule counts only when you quote it with its `path:line`. Do not invent rules.
- Plain, short sentences. No praise or padding.
- End your reply with `REPORT <path>`.

## Round 1: review

Start one delegate per member in parallel with `delegate_task`. Report: `round-1-review-<member>.md`.

Each reviewer:

1. Lists comments with ids `<member>-1`, `<member>-2`, and so on. Each has a `path:line`, the defect, and a concrete failure (input or state, then the wrong result) or a quoted repo rule. Code that does not do what the description promises counts.
2. Gives each comment a severity: blocking, low or nit.
3. Says whether it agrees with each open review thread and each user point, with evidence.
4. Says which comments are about code the PR did not change. Those are pre-existing.
5. Gives a score out of 10. 10 means no comments. It says in one line what cost the points.

When all reports arrive, merge them into `comments.md`. Join duplicates into one id (C1, C2, and so on) and note which members raised each one. Keep each member's original severity.

## Round 2: cross-examine

Start one fresh delegate per member in parallel with `comments.md` and every round 1 report. Report: `round-2-argue-<member>.md`.

Each member rules on every comment it did not raise, and may restate its own:

- `keep`: the defect is real and this PR should fix it.
- `drop`: give the reason. Wrong when checked against the code, handled elsewhere, speculative input, a style preference with no quoted rule, pre-existing, or out of scope.
- `downgrade`: real, but a lower severity. Say which.

It must check the code before it argues. It concedes when it finds no real counterargument. It may add at most one comment that every member missed.

## Ruling

After round 2, rule on every comment yourself by reading the code. Do not count votes. Write `ruling.md` with one line per comment: `keep`, `drop` or `unsure`, and the reason.

- Keep a comment only if it names a real failure, a quoted repo rule, or a broken promise in the description, and the arguments against it fail when checked against the code.
- Drop a pre-existing defect from the PR review. List it as a ticket candidate instead.
- Drop a comment that only an unrealistic input triggers, such as a field named after an internal sentinel.
- Mark `unsure` only when the code cannot settle it. Say what evidence would.

## Round 3: only for unsure

Run it only if `unsure` comments remain. Start one fresh delegate per member with the ruling and every report. Each one defends or concedes each `unsure` comment with new evidence. Rule again. Every comment still `unsure` after round 3 becomes `drop`.

## Output

Write the final reply with the `plain-talk` skill (`~/.claude/skills/plain-talk/SKILL.md`). Draw the diagram with `excalidraw-png`: one box per member with its score and what cost the points, arrows to the comments that survived.

Give the user, in this order:

1. The verdict in one or two sentences: "approve", "request changes" or "do not merge". A score below 9 from any member means not approved, even when nothing blocks.
2. Per member: its score, what cost the points, and which of its comments the council dropped and why.
3. The kept comments, worst first. For each:
   - Where to post it: `path:line`, or "reply in the existing thread" when a bot or a person already opened one there, or "general PR comment".
   - A draft in the user's voice: one or two sentences, casual, first person. Phrase it as a question when it rests on the author's intent.
   - The diff you expect the author to push. No diff for a comment that asks for process, such as a rebase or screenshots.
4. One line per dropped comment with the reason, so the user can restore one.
5. Ticket candidates: pre-existing defects found on the way.
6. The score table:

   ```markdown
   | Member | Round 1 score | Comments raised | Comments kept |
   | --- | --- | --- | --- |
   ```

Post nothing to the PR. The user decides what to post.
