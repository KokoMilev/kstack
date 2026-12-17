---
name: pr-debate
description: "Review a PR with three delegates on different models that argue over 2-3 rounds. A reviewer proposes comments, a skeptic argues they are noise, and a judge rules on each one. Use for /pr-debate, 'debate this PR', or an adversarial PR review."
disable-model-invocation: true
---

# PR debate

Three delegates review one diff. The reviewer proposes comments. The skeptic argues against each one. The judge rules on every comment after each round. The user sees a verdict and only the comments the judge keeps.

The delegates cannot message each other. You pass each report to the next one through files. Every round starts fresh delegates, so the brief must carry the earlier arguments.

## Picking the models

Each role runs on a different model, from a different provider where possible. A skeptic on the reviewer's model shares its blind spots.

If the user's message names the models, use those. Otherwise read `~/.config/pr-debate/models.md`. If it gives a model for each role, use them and say so in one line.

Otherwise call `orchestrator_capabilities` and ask with `AskUserQuestion`:

1. Which model is the reviewer?
2. Which model is the skeptic? Leave out the reviewer's pick.
3. Which model is the judge?
4. Save these as the default? On yes, write them to `~/.config/pr-debate/models.md`.

Offer the latest flagship model from each available provider. Use high effort. If a model is unavailable, report it and ask again instead of substituting.

## Setup

1. Find the target. With a PR number, run `gh pr view <n>` and `gh pr diff <n>`. With no argument, use the diff of the current branch against its base.
2. Save the diff to `<scratchpad>/pr-debate/diff.patch` and the PR title and description to `<scratchpad>/pr-debate/pr.md`.
3. List the repo docs that define the rules, such as `AGENTS.md`, `CONVENTIONS.md` and `CLAUDE.md`.
4. If the user raised their own points about the PR, save them to `<scratchpad>/pr-debate/user-points.md`. Give each an id (U1, U2, and so on).

Start each delegate with `delegate_task`, the chosen model in `target.model` and its effort in `target.options`. Give it the paths above, its report path and these rules:

- Do the work yourself. Start no agents.
- Read the diff and the repo only. Write only your report file. Edit nothing else, commit nothing and post nothing.
- Check each claim against the code before you write it. Cite `path:line`.
- Plain, short sentences. No praise or padding.
- End your reply with `REPORT <path>`.

Wait for each delegate before starting the next one.

## Round 1

1. Start the reviewer. It reads the diff, the description and the code around them, then lists review comments. Each comment has an id (R1, R2, and so on), a `file:line`, the problem, and a concrete failure scenario or the repo rule it breaks. Code that does not do what the description promises counts as a problem. It also checks each user point and says whether it holds, with evidence. It prefers a few strong comments over many weak ones. Report: `round-1-reviewer.md`.
2. Start the skeptic with the reviewer's report. It argues against every comment and every user point the reviewer upheld. For each id, it explains why the comment is wrong, handled elsewhere, speculative, a style preference with no written repo rule, or out of scope for this PR. It checks the code before it argues. It concedes only when it finds no real counterargument. Report: `round-1-skeptic.md`.
3. Start the judge with both reports. It rules `keep`, `drop` or `unsure` on each id, with one sentence of reasoning. A comment stays only if it names a real failure, a written repo rule, or a broken promise in the description, and the skeptic's argument fails when checked against the code. For each `unsure`, it says what evidence would decide it. Report: `round-1-judge.md`.
4. Show the user the judge's ruling as a short table.

## Round 2

1. Start a fresh reviewer with all round 1 reports. It can defend `drop` and `unsure` comments with new evidence from the code, concede them, or add at most two comments it missed.
2. Start a fresh skeptic with the round 1 reports and the new reviewer report. It argues against the defenses and the new comments.
3. Start a fresh judge with every report so far. It rules again on every open id.
4. Show the user the judge's ruling for the round.

Each role keeps the same model across rounds.

## Round 3

Run round 3 the same way as round 2, but only if the judge still has `unsure` comments. Otherwise stop. After round 3, every remaining `unsure` becomes `drop`.

## Output

Give the user:

1. The verdict first: "sign off", "look at these first" or "do not merge", and the gist in at most three lines.
2. The answer to each user point: holds or does not, with the judge's reason.
3. The comments the judge kept, worst first, each with its `file:line` and a short draft comment in the user's voice. Phrase a comment as a question when it rests on something the code cannot confirm, such as the author's intent.
4. One line per dropped comment with the judge's reason, so the user can restore one they disagree with.
5. Which model played each role.

Post nothing to the PR. The user decides what to post.

Write this final output with the [plain-talk](../plain-talk/SKILL.md) skill. Draw a diagram when the kept comment is a flow, such as a call chain.
