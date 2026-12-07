# proof-first: design

Date: 2026-12-07. Status: draft, awaiting approval.

## Intent

A Claude Code plugin that makes Claude prove its work is right before it says
the work is finished. The source is a video transcript with five rules. The
owner chose to build the rules with enforcement, because the transcript's own
fifth rule says that a text rule is something an agent can read and still skip.

## The five rules

1. Done means proven. Before work starts, state what proof looks like for this
   task. Show that proof before claiming the task is finished.
2. Use it the way a real person would. Tests and type checks do not settle it.
   Open the app, the deck or the report, or run one real example of the
   automation from start to end. Keep a feature map. Save the steps that worked.
3. The builder does not grade. A fresh agent that did not see the build
   conversation judges the result.
4. One-way doors get a human look. Sending, deleting, paying and publishing
   cannot be undone, so they always stop for the user. Reversible actions do not.
5. Corrections become checks. When the user corrects Claude on something it got
   wrong before, Claude writes a check that fails automatically, not another
   rule line.

## Goals

- One plugin, usable in any project: code, slide decks, reports, automations.
- Rules 3, 4 and 5 have a component that does the work, not only text.
- Works on Windows 11 with Node.js (present on the owner's machine). No other
  runtime dependency.
- Evidence is saved in the project, so the user can look at it later.

## Non-goals

- Video on machines without `ffmpeg`, or on systems other than Windows. There
  the evidence is screenshots and command output only.
- Recording the whole desktop. Only one named window is recorded.
- A second model as reviewer (the transcript mentions Codex). The verifier is a
  fresh Claude agent.
- A hook that blocks "done" until evidence exists. A Stop hook cannot judge
  reliably whether a turn claimed completion or whether evidence is adequate.
  Rule 1 is carried by the skill and the verifier. This can be added later.
- Replacing the built-in `run` skill or `/code-review`. The plugin tells Claude
  to use them where they fit.

## Anti-goals

- A hook that asks so often that the user starts approving without reading.
  The default one-way-door list is short and specific.
- A verifier that receives the builder's reasoning. Then it grades the story,
  not the result.
- Checks that repeat the implementation back to itself. A check from rule 5
  must fail when the bug is put back.

## Approaches considered

| Approach | Description | Trade-off | Chosen |
|----------|-------------|-----------|--------|
| A. One skill | One `SKILL.md` with the five rules | Fast, but nothing enforces it | No |
| B. Skill plus enforcement | Skill, verifier agent, one-way-door hook, commands | More to build and test; rules 3 to 5 have real components | Yes (owner's choice) |
| C. Five small skills | One skill per rule | Uneven triggering; rules lose their order | No |

## Components

Plugin name: `proof-first`. Location: `<path-to-your-clone>`,
its own git repository, never pushed without the owner's request. The folder is
also a local marketplace (`.claude-plugin/marketplace.json`) so it installs with
`/plugin marketplace add <path>` then `/plugin install proof-first`.

```
proof-first/
  .claude-plugin/plugin.json
  .claude-plugin/marketplace.json
  skills/proof-first/SKILL.md
  skills/proof-first/proof-by-deliverable.md
  agents/independent-verifier.md
  commands/verify.md
  commands/feature-map.md
  commands/check-from-correction.md
  hooks/hooks.json
  hooks/one-way-door.js
  hooks/default-doors.json
  tests/one-way-door.test.js
  docs/
```

### 1. Skill `proof-first` (rules 1, 2 and the order of work)

Triggers when Claude is about to build, change or deliver something, and when
it is about to say work is finished. It tells Claude to:

1. Write the proof definition before building: what will be shown, and what
   "good" means. `proof-by-deliverable.md` gives the expected proof per type:

   | Deliverable | Proof |
   |-------------|-------|
   | Web page or app | Screenshot of it working; each changed control used; links followed |
   | CLI or library | The real command run, with its output |
   | Report or analysis | Each number traced to its source cell, file or query |
   | Slide deck | Every slide opened and screenshotted |
   | Automation | One real example run from start to end, with the output |

2. Build.
3. Use the result as a user would, and save evidence to
   `.proof/<YYYY-MM-DD>-<task-slug>/` in the project (screenshots, command
   output, `proof.md` listing what was checked).
4. Call the `independent-verifier` agent (rule 3).
5. Only then report done, with the verdict and the evidence path. If the
   verifier fails the work, say so and fix it; do not soften the verdict.

Steps that worked for checking this project (how to start the app, where to
click) are saved as a project skill at `.claude/skills/verify-<project>/SKILL.md`
so later checks run the same way. If the project already has such a skill, it
is used and updated, not duplicated.

### 2. Agent `independent-verifier` (rule 3)

A subagent with a fresh context. The brief it receives contains only:

- the user's original request, in the user's words
- the proof definition
- where the deliverable is and how to start it
- the project's feature map, if one exists

It does not receive the builder's reasoning, summary or claimed result. It uses
the deliverable as a user would, checks neighbouring features from the feature
map for regressions, and returns a verdict: PASS or FAIL, what it checked, what
it could not check, and evidence paths. It writes only inside `.proof/`. It does
not fix anything.

### 3. Hook `one-way-door` (rule 4)

A `PreToolUse` hook, a Node script. It reads the tool call from stdin and
matches it against a door list:

- `hooks/default-doors.json`: the default list.
- `.claude/one-way-doors.json` in the project: optional additions and overrides.

Each door has a name, the tool it applies to, a pattern, and an action:
`ask` (the user must approve this call) or `deny` (hard block). Defaults are
all `ask`. Default doors, grouped as in the transcript:

| Group | Examples matched |
|-------|------------------|
| Deleting | `rm -rf`, `Remove-Item -Recurse`, `git reset --hard`, `git clean -f`, `git push --force`, `git branch -D`, SQL `DROP` and `TRUNCATE`, MCP tools named `delete_*` or `trash_*` |
| Sending | MCP tools named `send_*`, `reply`, `forward`; `Send-MailMessage` |
| Publishing | `git push`, `npm publish`, `gh release create`, `gh pr merge`, deploys to production |
| Paying | MCP tools from payment servers that create a charge, payout or transfer |

No match: the hook exits silently and the call proceeds under the normal
permission mode. A malformed project file makes the hook report the error and
fall back to the defaults; it never fails open by crashing.

### 4. Commands

- `/proof-first:verify` runs the verifier agent on the current change on demand.
- `/proof-first:feature-map` creates or updates `docs/feature-map.md` in the
  project: every feature from the user's point of view, the names the user uses
  for it, where it is, and how to reach it. It is built by using the app, not
  by reading the code alone.
- `/proof-first:check-from-correction` (rule 5) takes the correction the user
  just gave and writes a deterministic check for it in the project's own test
  framework. Where the project has none (a deck, a report), it writes a script
  under `checks/` that one command runs. It then proves the check works: break
  the thing on purpose, see the check fail, restore, see it pass. The skill
  tells Claude to offer this command when the user repeats a correction.

### 5. Optional video proof (added 2026-12-07, approved by the owner)

`scripts/record.js` wraps `ffmpeg` screen capture (`gdigrab`, Windows).

- `node record.js --check` exits 0 when `ffmpeg` is on the PATH and the system
  is Windows, otherwise 1 with one line saying why.
- `node record.js --title "<window title>" --out <file.mp4> --seconds <n>`
  records that one window for a fixed time and then stops by itself, so the
  file is always finalised. `n` is 1 to 300. The window is named by title; the
  whole desktop is never recorded.

In a full loop the verifier runs `--check`. If video is available and the
deliverable has a window (an app, a page in a browser, a deck), it starts the
recording in the background, performs its check, and saves
`.proof/<task>/verifier/proof.mp4`. Screenshots and command output are saved
as well, because a video cannot be searched. If video is not available, or the
recording fails, the verifier says so under "Not checked" and continues; a
failed recording is never a reason for FAIL or for skipping the check.

`ffmpeg` is an optional external tool, not a dependency: the plugin works
without it.

## Decisions after the design review

These are the designer's calls, not the owner's, until the owner approves them.

1. When the full loop applies. Three levels, chosen by Claude and stated in one
   line at the start of the task:
   - Trivial (typo, wording, a question, a one-line change with no behaviour):
     no loop.
   - Small (one behaviour changed, reversible): proof definition and inline
     proof in the reply (the real command and its output). No `.proof/` folder,
     no verifier.
   - Full (a feature, anything spanning several files, any deliverable handed
     to someone else, anything the user will rely on without looking):
     the whole loop including the verifier.
   The user can force a level in either direction.
2. The verifier does not read the builder's evidence. Layout is
   `.proof/<task>/builder/` and `.proof/<task>/verifier/`. The verifier
   collects its own evidence and writes only in its own folder. The brief
   tells it not to open `builder/`.
3. Door overrides. The project file `.claude/one-way-doors.json` can add doors
   and raise `ask` to `deny`. It cannot remove a default door or lower one,
   because Claude can edit project files. Removing or lowering a default is
   done only in the user-level file `~/.claude/proof-first-doors.json`, which
   the plugin never writes.
4. Running rule 5 checks. Each `checks/` folder gets a `run-all` script. In a
   full loop the verifier runs the project's test suite and `checks/run-all`
   and reports the result in its verdict. A failing check is a FAIL.
5. Limit of the hook. The hook covers shell commands and named MCP tools only.
   One-way doors reached another way (a click in a browser, a call inside a
   script Claude wrote) are covered by the skill text: Claude names the door
   and asks before acting. This gap is accepted and written in the README.
6. Files the plugin creates in a project. `.proof/` is meant to be untracked:
   on first use Claude asks once whether to add `.proof/` to `.gitignore`.
   `docs/feature-map.md`, `checks/` and `.claude/skills/verify-<project>/` are
   created without asking, and Claude says so. Existing files are never
   overwritten without the user's confirmation.

## Testing the plugin itself

- `one-way-door.js`: unit tests with Node's built-in test runner. Each default
  door has a matching and a non-matching case. Malformed input and a malformed
  project file are covered.
- Skill and agent: scenario runs with subagents, with and without the skill,
  per the superpowers writing-skills method. One scenario plants a bug the
  builder does not mention and checks that the verifier reports it.
- Final proof for this plugin follows its own rules: install it locally, run it
  on a small real task, save the evidence.

## Constraints

- Hook commands must run under Windows; paths go through `${CLAUDE_PLUGIN_ROOT}`.
- No secrets, no network calls, no dependencies beyond Node's standard library.
- The plugin does not weaken any permission setting; it only adds stops.

## Left to the builder

- Exact wording of the skill description and of each door pattern.
- The hook's JSON output shape, taken from the current Claude Code hook
  documentation at build time, not from memory.
- The format of `feature-map.md` beyond the fields listed above.
