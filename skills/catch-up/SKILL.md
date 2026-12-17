---
name: catch-up
description: "Tell me where an old thread stands, in plain words, and whether the work is still needed. Changes nothing until I say yes. Use when I say 'catch up', 'catch me up' or /catch-up about the current thread."
---

<!-- Adapted from t3dotgg/tstack@b4260d8 skills/catch-up (MIT). -->

# Catch up

Get me back into an old thread fast. Find out where the work stands and whether it still matters. Tell me in a few plain sentences and recommend one next step.

Trigger only when I ask about the current thread. If I say "catch me up on X" and X is something else, answer the question and skip this skill.

## Change nothing until I say yes

"Catch up" asks for a summary. It does not authorize any change. Until I approve a step, do not:

- rebase, push or reset any branch,
- close, comment on or edit any PR or issue,
- stop processes, delete branches or unwatch PRs,
- settle the thread.

Never post on GitHub at all. When a step needs a comment, draft it in chat in my plain casual voice, one or two sentences. I post it myself.

## 1. Find the work

Read the thread first. Note the goal, the last decision and what was left unfinished.

Then find the code, if there is any:

- PRs. In T3 Code, call `list_thread_pull_requests`. Elsewhere, take the PR links and branch names from the thread and look them up with `gh pr view`. Check and report every PR. Mark the ones whose author is the authenticated GitHub user as mine. Never close a PR that is not mine. Rebase or push one only if I name that PR in my approval. A plain "yes" covers only steps on my own PRs.
- The local branch. Use it only if the thread names it or created it. A clean checkout on some other branch may belong to other work. Note its intended base if the thread names one.
- Local state. Note dirty files, unpushed commits and stashes. Do not touch them.

If the thread has no branch and no PR, skip to step 3 and summarize the thread.

## 2. Check the work against live state

Fetch `origin`. Record each PR's head SHA and target branch now. Check each PR on its own. Check a branch with no PR the same way, against its intended base, and give it a verdict too. If that base is unknown, say so.

- Is it merged, or closed without merging? If closed, read why. A reviewer may have asked for a replacement.
- Does the problem still exist on the target branch? Use the real target. A fix on main does not make a release-branch backport obsolete. For a stacked PR, the target is the parent PR's branch.
- Did someone else already fix it? Only a merged fix counts as proof. Another open PR is a reason to look, not to drop.
- Did the target branch change in a way that breaks this approach? Look for changed APIs, moved or deleted files, and new rules the code now has to follow. A clean rebase does not prove the code still fits.
- What are the CI and review states right now?

Give each PR or branch one verdict:

- **Done.** Merged, or already closed with nothing left to do.
- **Drop.** An open PR or a branch with no PR, with clear evidence that it is obsolete, such as a merged fix or deleted code. Borderline cases are not Drop.
- **Rework.** The goal still holds, but the code no longer fits. Name the smallest rewrite.
- **Continue.** Still needed and still fits. It may only need a rebase.
- **Unknown.** A branch with no PR whose base the thread never names. Say what would settle it.

A PR closed without merging gets the same fit check. If the bug is still there, give it Rework or Continue and say what replacement it needs.

Whether the work is worth my time is my call. Give your opinion in the summary, but do not use it as a reason to Drop.

If GitHub access fails, give the last known state and say what you could not check.

## 3. Tell me

Use `plain-talk`. Keep it short enough to read in 15 seconds. No commit logs and no diff play-by-play.

1. One sentence on what this work is and where it stands.
2. A link to each PR, with its verdict, CI and review state, and whether it is mine. A branch with no PR gets its name and verdict.
3. Up to three blockers or things left to do. Include dirty files, unpushed commits and stashes.
4. Your opinion on whether it is worth my time, if you have one.
5. One recommended next step, then the other options in one line.

If you recommend actions, list each one as its own step so I can approve them one by one. For example: "Close #123. Update #124 onto main." For a branch with no PR, give the commands for me to run instead, following the branch rule in step 4. Include any comment drafts. Then wait.

## 4. After I say yes

Do only the steps I approved.

Before any step on a PR, fetch and read the PR's head and target from GitHub, not from git. If you cannot read them, or either changed since you recorded it, stop and catch me up again. After your own push, the SHA you pushed becomes the recorded head, including for steps I approve in a later message.

- **Update a PR.** One approved step that rebases, checks and pushes in one go. Make a disposable worktree at the recorded PR head, not my local branch. Local commits I never pushed stay out, and you tell me about them. Rebase onto the real target with `git rebase --no-update-refs origin/<target>`, so no other branch moves. If the rebase hits a conflict, stop and push nothing. Compare the old and new ranges with `git range-diff`, and run focused checks for the touched area. If the range-diff shows a change you did not expect, or a check fails, push nothing. Right before pushing, read the PR's head and target from GitHub again and stop if either changed. Then push with `git push --force-with-lease=<PR branch>:<recorded SHA> origin HEAD:<PR branch>`. Remove the worktree either way. Tell me the result in a few lines, what the range-diff showed and which checks ran, whether it pushed or not.
- **A branch with no PR.** Never rebase, push or delete it. Give me the exact commands to run, starting with `git fetch --prune origin` and naming the directory to run them in. Include a rebase command onto the remote base only if the base is known and still exists after the fetch. If the base is unknown, give no rebase command. Say if a command switches my checkout. If the branch has commits on no remote, say so next to the delete command.
- **Close.** Close only my own PRs and issues. Close them without a comment. Give me the one-line reason as a draft to post. If another open PR replaces mine, leave the shared issue open for that PR to close.
- **Clean up.** Stop only resources this thread started, by their recorded task ID, PID after you check its command line, or branch name. Never stop things by port, process name or pattern. Leave shared data and my dirty files alone, and tell me about them. In T3 Code, call `unwatch_pull_request` for each closed PR.
- **Settle.** Settle only if I approved it, every approved step succeeded, and nothing is left dirty or unpushed. Then call `t3_thread_organize` with `settle` as your last tool call and send a one-line receipt. Otherwise say what is left and leave the thread open.
