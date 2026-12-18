# kStack

The skills I actually use in Claude Code and T3 Code, pulled out of `~/.claude/skills` so they live in git instead of on one laptop.

I picked them by counting calls across about 800 of my own Claude Code sessions. Skills I wrote once and never called stayed out.

Most of these exist because I'm a junior engineer and long walls of agent text don't land for me. So half the stack makes answers shorter and plainer, or draws them. The other half gets several models to argue before anything reaches me.

## Install

```bash
npx skills add KokoMilev/kstack
```

Add `--global` to install across projects, or `--skill plain-talk unslop excalidraw-png` to install plain-talk with its dependencies.

`excalidraw-png` needs one extra step. Run `npm install` in its folder, then `npx playwright install chromium`. The render script looks for the Mac arm64 Chromium build, so it only works on Apple Silicon for now.

`motion-film` needs Node 20+, ffmpeg and uv. Run its `setup.sh` once. It installs Chromium and a Python 3.12 venv with the voice and speech models, about 1 GB.

## Skills

| Skill | Calls | What it does |
| --- | --- | --- |
| [plain-talk](skills/plain-talk/SKILL.md) | 221 | Explain with plain language, hand-drawn Excalidraw diagrams, or UI sketches. |
| [council](skills/council/SKILL.md) | 93 | Send a plan, a diff or a question to reviewers on different models, in rounds, until they score it 9 or higher. |
| [opinion](skills/opinion/SKILL.md) | new | Ask the council members one question in a single round. No fixes, scores or repeat rounds. |
| [excalidraw-png](skills/excalidraw-png/SKILL.md) | 82 | Draw the topic as an Excalidraw diagram, render it to a PNG, check it, and embed it in the reply. |
| [bro](skills/bro/SKILL.md) | 28 | Restate the last answer in plain words. |
| [pr-debate](skills/pr-debate/SKILL.md) | 20 | Review a PR with a reviewer, a skeptic and a judge on three different models. Only the comments the judge keeps reach me. |
| [review-debate](skills/review-debate/SKILL.md) | new | Review a PR with the council, then have the members argue over each other's comments. Only the ones that hold up against the code reach me, with draft comments and the diffs I expect. |
| [resolving-merge-conflicts](skills/resolving-merge-conflicts/SKILL.md) | 6 | Resolve a merge or rebase conflict by reading why each side changed, then run the checks. |
| [show-me-excalidraw](skills/show-me-excalidraw/SKILL.md) | 4 | Draw one diagram inline through the Excalidraw MCP connector. `excalidraw-png` uses its style rules. |
| [motion-film](skills/motion-film/SKILL.md) | new | Make a narrated film of a real web app, with a score picked by ear, sound effects and time-lapses of long waits. You get one offline HTML page and an MP4 from the same timeline. |
| [premise-check](skills/premise-check/SKILL.md) | new | Find the one early design choice that makes a PR or plan bigger than its goal, and show the smaller version. |
| [catch-up](skills/catch-up/SKILL.md) | new | Tell me where an old thread stands and whether the work still matters. It changes nothing until I say yes. |
| [unslop](skills/unslop/SKILL.md) | 2 | Cut AI tells from prose. The call count is low because my global `CLAUDE.md` applies it to every answer. |

`council`, `opinion`, `pr-debate` and `review-debate` start delegates through T3 Code's `delegate_task`, so they need T3 Code and its `t3-code` MCP server. `catch-up` also works outside T3 Code, but there it finds PRs only from the links and branch names in the thread and cannot settle the thread.

## Credit

A lot of this started from [bStack](https://github.com/0xr3ngar/bstack). `bro` and `unslop` began as copies of its skills, and `council` began as an early version of its `swarm`. `catch-up` is adapted from the skill of the same name in [tstack](https://github.com/t3dotgg/tstack). The "Don't break meaning" section of `unslop` comes from [rstack](https://github.com/ruudandriessen/rstack). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Fork it and rewrite whatever annoys you.
