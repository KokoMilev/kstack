---
name: review-debate
description: "Review a PR with a council of models that review in parallel, then argue over each other's comments until only the useful ones are left. Ends with a plain-talk report of what the PR changes, at most three draft comments and their expected diffs. Use for /review-debate, 'debate this PR with the council', or a council review that should filter out noise."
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
4. If the user raised their own points, save them to `user-points.md` with ids U1, U2, and so on. If they doubt the approach itself, run `premise-check` first and save its result as U1.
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

1. Lists comments with ids `<member>-1`, `<member>-2`, and so on. Each has a `path:line`, the defect, and a concrete failure: the input or state, the wrong result, and who notices. Code or shipped docs that do not do what the description promises count. A quoted repo rule counts only when it is about code or shipped docs.
2. Does not raise these as comments: the PR title or body, missing screenshots or evidence, a missing test with no failing case behind it, naming, style, or a cost with no failure. It may list them in one "Minor" line at the end, at most three items.
3. Gives each comment a severity:
   - `blocking`: a wrong result in normal use, or data loss. I would hold the merge.
   - `should fix`: a wrong result under a named, realistic condition. I want it fixed in this PR.
   - `nit`: nobody would notice the difference in production.
4. Says whether it agrees with each open review thread and each user point, with evidence.
5. Lists defects in code the PR did not change under "Ticket candidates", not as comments.

Zero comments is a complete review.

When all reports arrive, merge them into `comments.md`. Join comments that describe the same failure and need the same fix into one id (C1, C2, and so on). Keep distinct failures separate even on the same line. Note which members raised each one and their severity.

## Round 2: cross-examine

Start one fresh delegate per member in parallel with `comments.md` and every round 1 report. Report: `round-2-argue-<member>.md`.

Each member rules on every comment it did not raise, and may restate its own:

- `keep`: the defect is real and this PR should fix it.
- `drop`: give the reason. Wrong when checked against the code, handled elsewhere, speculative input, a style preference with no quoted rule, pre-existing, out of scope, or not worth a comment (true, but a nit, a PR body point or a test gap).
- `downgrade`: real, but a lower severity. Say which.

A true comment is not enough to keep. Say what breaks if the author ignores it. It must check the code before it argues. It concedes when it finds no real counterargument. It may add at most one comment that every member missed, only if it is `blocking` or `should fix`, because nobody cross-examines it.

## Ruling

After round 2, rule on every comment yourself by reading the code. Do not count votes. Write `ruling.md` with one line per comment: `keep`, `minor`, `drop` or `unsure`, and the reason.

- Keep a comment only if it names a real failure in code or shipped docs that this PR changed, and the arguments against it fail when checked against the code. Give each kept comment your own severity.
- Mark `minor` anything true that does not meet that bar: nits, PR body points, test gaps. Minor items are not comments.
- Drop a pre-existing defect from the PR review. List it as a ticket candidate instead.
- Drop a comment that only an unrealistic input triggers, such as a field named after an internal sentinel.
- Mark `unsure` only when the code cannot settle it. Say what evidence would.

## Round 3: only for unsure

Run it only if `unsure` comments remain. Start one fresh delegate per member with the ruling and every report. Each one defends or concedes each `unsure` comment with new evidence. Rule again. Every comment still `unsure` after round 3 becomes `drop`.

## Output

Write the final reply with the [plain-talk](../plain-talk/SKILL.md) skill. Show the PR, not the council: no scores, no per-member sections, no member ids or C ids. Number the shown comments 1, 2, 3.

The verdict comes from the ruling. Any `blocking` comment: request changes. Only `should fix`: approve after fixes. Nothing kept: approve. Use "do not merge" only when the approach itself is wrong.

### Diagram

Draw one diagram of the PR's change with `excalidraw-png`. Never draw members, scores or comment lists.

- Top row: the flow or structure before. Bottom row: after. Use real names from the code. Give changed boxes a darker fill. At most 9 boxes.
- Pin each shown comment as a small numbered circle on the box it affects. No arrows from comments. A comment about docs or text gets no pin.

Draw no diagram when the PR changes no flow and no structure, such as a rename, a docs change, a config value or a fix inside one function. Test: if you cannot name three steps or parts the PR adds, removes or reconnects, skip it.

### Reply order

1. **Gist.** One sentence on what the PR does, one on the verdict.
2. **What the PR does.** Two to four lines, before then after, and the diagram.
3. **Comments to post.** At most 3, worst first. Never cut a `blocking` comment to fit the cap. Give each one:
   - A plain title and the severity.
   - What goes wrong: the trigger, the result, and who notices. Two sentences.
   - Where to post it: `path:line`, "reply in the existing thread" when a bot or a person already opened one there, or "general PR comment".
   - A draft in the user's voice: one or two sentences, casual, first person. Phrase it as a question when it rests on the author's intent.
   - The diff you expect the author to push, when it is short. Otherwise name the change in one line.
   - After the fix: one sentence on the new behavior.
4. **After you resolve them.** One or two sentences on the state of the PR and the verdict then.
5. **Not shown.** One line with counts and the path to `ruling.md`, for example "Not shown: 3 minor, 4 dropped, reasons in `<path>/ruling.md`. Say 'show minor' to see them." Add one line for ticket candidates when there are any.
6. **Council.** One line: members, effort, comments raised and comments kept.

Keep the reply without diffs to about 40 lines.

Post nothing to the PR. The user decides what to post.
