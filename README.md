# proof-first

A Claude Code plugin that makes Claude prove its work before it says the work is done. It has a skill, an independent-verifier agent, a hook that asks before one-way doors, three commands and an optional video-proof script.

## What it does

1. Done means proven: tests and type checks do not settle it.
2. Before building, Claude writes a proof definition: what will be shown and what "good" means for this deliverable.
3. After building, Claude uses the result as a user would and saves the evidence under `.proof/<date>-<task>/builder/`.
4. A fresh `independent-verifier` agent, given only the request, the proof definition, the deliverable and the feature map, judges the work and checks the neighbouring features.
5. Sending, deleting, paying and publishing always stop for your approval, and a correction from you can be turned into a check that fails if the mistake returns.

## Why

An agent that says "done" after its own tests pass has checked the logic it imagined, not the thing you will use. The usual results are a page that renders but whose button does nothing, a report whose total no longer matches its rows, or a fix that breaks the control next to it. proof-first changes what "done" means: the work was used the way you would use it, a second agent that never saw the builder's reasoning judged it, and the evidence is in files you can open.

## What is in the plugin

| Part | File | Role |
|------|------|------|
| Skill | `skills/proof-first/SKILL.md` | The rules Claude follows: choose a level, write the proof definition, use the result, dispatch the verifier, report. |
| Proof table | `skills/proof-first/proof-by-deliverable.md` | What counts as proof for each kind of deliverable. |
| Agent | `agents/independent-verifier.md` | Judges finished work with a fresh context and ends with a fixed verdict block. |
| Hook | `hooks/one-way-door.js`, `hooks/default-doors.json` | Asks you before a tool call that deletes, sends, publishes or pays. |
| Commands | `commands/*.md` | `/proof-first:verify`, `/proof-first:feature-map`, `/proof-first:check-from-correction`. |
| Script | `scripts/record.js` | Optional video of the verifier's check (Windows, needs `ffmpeg`). |

## Requirements

- Claude Code with plugin support.
- Node.js on PATH. The hook and the video script run with `node` and use only Node's standard library, so there is nothing to `npm install`. The tests were last run on Node 24.
- Optional: `ffmpeg` on PATH on Windows, for video proof.

![Recording of a browser being driven through a web app's sign-in, error and not-found pages during a verification run](proof-verdict-demo.gif)

## Install

In Claude Code:

```
/plugin marketplace add stagsz/proof-first
/plugin install proof-first@proof-first
```

The first line adds this GitHub repository (https://github.com/stagsz/proof-first) as a marketplace. The marketplace and the plugin are both named `proof-first`, so the second line reads `proof-first@proof-first` (plugin, then marketplace).

Restart Claude Code afterwards. Then do the install check below.

To install from a local clone instead, give the folder path: `/plugin marketplace add <path-to-your-clone>`.

### Update and remove

```
/plugin marketplace update proof-first
/plugin uninstall proof-first@proof-first
```

## How a task runs

At the `full` level a task goes through five steps:

1. **Proof definition.** Before building, Claude writes what it will show you and what "good" means, using the table under "What counts as proof".
2. **Build.**
3. **Builder's own proof.** Claude uses the result as a user would and saves screenshots and command output to `.proof/<date>-<task>/builder/`, with a `proof.md` that lists what it checked and saw. Stubs and reading the code do not count; if real use is impossible, Claude must say so.
4. **Independent verifier.** A fresh agent receives four things only: your request in your words, the proof definition, where the deliverable is and how to start it, and the feature map if one exists. It does not get the builder's reasoning or claimed result and may not open `builder/`. It uses the deliverable, runs the project's tests and `checks/`, tries the neighbouring features, and writes its evidence and verdict to `.proof/<date>-<task>/verifier/`.
5. **Report.** Claude gives you the verdict unchanged, every defect found (including ones in code it did not write) and the evidence path. A FAIL is reported as a FAIL, then fixed and verified again.

The verifier changes no project file and commits nothing.

## What counts as proof

| Deliverable | Proof | What "good" must name |
|-------------|-------|-----------------------|
| Web page or app | Screenshot of it working; each changed control used; links followed | Each changed control, the value it showed, and each neighbouring control that still works |
| CLI or library | The real command run, with its output | The exact command, its input and the expected output or exit code |
| Report or analysis | Each number traced to its source cell, file or query | The source of each number |
| Slide deck | Every slide opened and screenshotted | Each slide by number and what it must show |
| Automation | One real example run from start to end, with the output | The example input, the expected end result and where it appears |

When `ffmpeg` is available, a video of the check is added to the listed proof.

## Files it creates in your project

| Path | What | When |
|------|------|------|
| `.proof/<date>-<task>/builder/` | The builder's evidence and `proof.md` | Each `full` task |
| `.proof/<date>-<task>/verifier/` | The verifier's evidence, `verdict.md` and `proof.mp4` if recorded | Each `full` task |
| `docs/feature-map.md` | One row per feature from the user's point of view | `/proof-first:feature-map` |
| `checks/` | Checks written from your corrections | `/proof-first:check-from-correction`, when the project has no test framework |
| `.claude/skills/verify-<project>/SKILL.md` | Check steps that worked for this project | As Claude learns them |

Claude creates these without asking and says that it did. It does not overwrite an existing file without your confirmation, and it asks once before adding `.proof/` to `.gitignore`.

## The three levels

Claude states its level in one line at the start ("Level: full"). You can force a level in either direction.

| Level | When | What happens |
|-------|------|--------------|
| `trivial` | A typo, wording, a question, a one-line change with no behaviour | No loop. |
| `small` | One behaviour changed, reversible | Proof definition and the real command with its output in the reply. No `.proof/` folder, no verifier. |
| `full` | A feature, several files, anything handed to someone else or relied on without looking | The whole loop: proof definition, build, own proof in `builder/`, verifier, report. |

## Commands

| Command | What it does |
|---------|--------------|
| `/proof-first:verify [what to verify]` | Builds a brief of four items (your request, the proof definition, where the deliverable is and how to start it, the feature map path) and dispatches `independent-verifier`. Shows its verdict unchanged and lists every problem on FAIL. |
| `/proof-first:feature-map [area]` | Creates or updates `docs/feature-map.md`, one row per feature from the user's point of view, built by using the app. Shows the diff before changing an existing file. |
| `/proof-first:check-from-correction [correction]` | States your correction as one testable sentence, writes a check in the project's test framework (or under `checks/`), and proves the check by putting the mistake back and showing it fail, then pass. |

## One-way doors

A `PreToolUse` hook (`hooks/one-way-door.js`) asks you before a tool call that matches a door. It never approves a call and never changes its input. All default doors in `hooks/default-doors.json` are `ask`:

| Door | Group | Catches |
|------|-------|---------|
| `delete-recursive-bash` | deleting | `rm` with `-r`, `-R`, `-rf` or `--recursive`, flag anywhere after `rm` |
| `delete-recursive-powershell` | deleting | `Remove-Item` and its aliases with `-Recurse` (or a prefix of it) |
| `delete-recursive-cmd` | deleting | `rd`, `rmdir`, `del` or `erase` with `/s` |
| `git-discard` | deleting | `git reset --hard`, `git clean -f`, `git branch -d`/`-D`/`--delete` |
| `git-push` | publishing | `git push`, also after global options such as `git -C repo` or `git --no-pager` |
| `sql-destroy` | deleting | `drop table`, `drop database`, `drop schema`, `truncate table` |
| `publish-package` | publishing | `npm`, `pnpm`, `yarn` or `cargo publish`, `twine upload` |
| `publish-release` | publishing | `gh release create`/`delete`/`edit`/`upload`, `gh pr merge` |
| `deploy` | publishing | `vercel ... --prod`, `wrangler deploy`/`publish`, `terraform apply`, `docker push` |
| `destroy-infra` | deleting | `terraform destroy`, `kubectl delete`, `gh repo delete` |
| `mcp-delete` | deleting | MCP tools whose name has a `delete`, `trash`, `destroy` or `remove` word |
| `mcp-pay` | paying | MCP tools named `create_charge`, `create_payout`, `create_transfer`, `create_payment`, `send_money` |
| `mcp-send` | sending | MCP tools whose name has a `send`, `reply` or `forward` word |
| `mcp-publish` | publishing | MCP tools whose name has a `publish` or `share` word |
| `send-mail-powershell` | sending | `Send-MailMessage` |

Every shell door applies to both the Bash and the PowerShell tool, so `powershell -Command "..."` from Bash and `bash -c '...'` or `wsl ...` from PowerShell are caught too. A command also matches inside a chain (`&&`, `;`, `|`), a group or subshell (`(cd repo && git push)`), quotes (`sh -c 'rm -rf x'`, `ssh host "..."`) and backticks.

The deploy and destroy list is partial: it names a few well-known tools only. Add your own deploy command as a project or user door (see below).

A door has this shape:

| Field | Meaning |
|-------|---------|
| `name` | Unique name. |
| `group` | `deleting`, `publishing`, `paying`, `sending` or your own word. |
| `tool` | Regex tested against the tool name (case-insensitive). |
| `pattern` | Optional regex tested against the command text. Without it the door matches on tool name alone. |
| `action` | `ask` or `deny`. |

If several doors match, `deny` wins over `ask`. On `deny` the reason tells Claude to ask you to do it yourself.

The hook never crashes a tool call, and it fails towards asking:

- A door file that cannot be read or parsed is skipped, the defaults stay in place, and the problem is reported in a `systemMessage` on every shell or MCP call (and in the prompt text when a door matches) until you fix the file. A UTF-8 byte-order mark, which Windows PowerShell 5.1 writes, is accepted.
- If the plugin's own `default-doors.json` cannot be read or holds an invalid door, every Bash, PowerShell and MCP call asks, with the reason "door list unreadable".
- A command longer than 20,000 characters is not inspected: the hook asks (or denies, if a `deny` door covers that tool) with the reason "command too long to inspect".
- Project and user patterns run under a time limit of 200 ms each (3 s per call in total). A pattern that runs out of time counts as a match: the call asks, or is denied if that door says `deny`.
- A project or user door file larger than 256 KB is not read, and a project file with more than 200 doors is not used. When a project file is left out this way, every shell and MCP call that no other door covers asks, because the doors in that file are not in force.

### Project file: `.claude/one-way-doors.json`

The hook reads this file from the project root (`CLAUDE_PROJECT_DIR`) and from the current working directory, and applies both when they differ. A project file can only add doors or raise an existing door from `ask` to `deny`. It cannot remove or weaken a default.

```json
{
  "doors": [
    { "name": "deploy-prod", "group": "publishing", "tool": "^(Bash|PowerShell)$", "pattern": "\\bmake\\s+deploy\\b", "action": "ask" },
    { "name": "git-push", "action": "deny" }
  ]
}
```

Regexes inside JSON strings need every backslash doubled (`\\s`, `\\b`), as in `hooks/default-doors.json`.

The second entry raises the default `git-push` door to `deny` by name, so it keeps working when a plugin update changes the default pattern. A full entry that repeats `group`, `tool` and `pattern` exactly with `"action": "deny"` also works. Any other change to an existing door is skipped with a warning.

### User file: `~/.claude/proof-first-doors.json`

On Windows `~/.claude` is `%USERPROFILE%\.claude`. Only you can weaken the defaults. The plugin never writes this file; create it by hand. `disable` removes default doors by name, and an entry in `doors` adds a door or replaces one with the same name.

```json
{
  "disable": ["publish-package"],
  "doors": [
    { "name": "fly-deploy", "group": "publishing", "tool": "^(Bash|PowerShell)$", "pattern": "\\bfly\\s+deploy\\b", "action": "ask" }
  ]
}
```

The user file is applied after the project file.

## Verdict format

The verifier ends its reply with this block and saves it as `verifier/verdict.md`:

```
VERDICT: PASS | FAIL
Checked: <what was done, one line each>
Not checked: <what could not be checked, and why>
Problems: <each with how to reproduce, or "none">
Evidence: <paths>
```

PASS needs every item of the proof definition shown working and no problem found. There is no "observation" class: anything a user would see as wrong goes under Problems and makes the verdict FAIL.

## Video proof (optional)

`scripts/record.js` records an mp4 of the screen area where one named window is. The verifier runs `node scripts/record.js --check` first and only records when it exits 0. It writes the video to `.proof/<date>-<task>/verifier/proof.mp4`.

- Windows only, with `ffmpeg` on PATH. `ffmpeg` and PowerShell are started by absolute path, and the working directory and relative PATH entries are skipped, so a file named `ffmpeg.exe` inside the project is never run.
- It records the screen area of the window, never the whole desktop by request (`--title desktop` is refused). The window must stay in front and unobstructed for the whole recording; anything that overlaps it is recorded too. If several windows have the same title, it records the first and prints a note.
- Exit codes: 0 recorded (or, for `--check`, video available); 1 not available or the window lookup failed; 2 bad arguments or no window with that title; 3 the video is entirely black; 4 ffmpeg failed or ran out of time (recording length plus 60 seconds).
- An entirely black video is rejected with exit code 3, and the verifier then lists the video under Not checked. When the black check itself cannot run, the script says "black check not run" and the verifier does not rely on the video.
- Not tested on mixed-DPI or multi-monitor setups.

## Install check (owner)

These depend on the Claude Code host and cannot be shown by `node --test`. Confirm them after installing and record the result in `.proof/2026-12-07-plugin-install/builder/proof.md`:

- A `git push` in the Bash tool, a `Remove-Item -Recurse` in the PowerShell tool and an MCP send tool each prompt; a harmless command does not.
- `${CLAUDE_PLUGIN_ROOT}` is substituted inside the agent body (`agents/independent-verifier.md` runs `node "${CLAUDE_PLUGIN_ROOT}/scripts/record.js"`). If it is not, the verifier cannot find the script; pass the script path in the brief from `commands/verify.md` instead.
- A `/proof-first:verify` run writes its video, if any, under `.proof/<date>-<task>/verifier/`.
- A broken `.claude/one-way-doors.json` shows its `systemMessage` warning on a harmless command.
- A project door applies when the session has changed into a subdirectory.

## Development

Run the tests from the repository root:

```
node --test
```

There are 223 tests and no dependencies. They cover the default doors, door matching, loading and merging of the project and user files, the hook's entry point, and the argument parsing and command line of the recording script. `tests/skill-scenarios.md` holds the scenarios used to test the skill's wording by hand.

| Folder | Contents |
|--------|----------|
| `.claude-plugin/` | Plugin and marketplace manifests |
| `skills/`, `agents/`, `commands/` | The skill, the verifier agent and the three commands |
| `hooks/` | The hook, its door-matching library and the default door list |
| `scripts/` | The video recording script |
| `tests/` | The test suite |
| `docs/` | The design and the build plan |

## Limits

- The door list is a net for the common forms, not a sandbox. Forms that are not caught include `find -delete`, `git tag -d`, `git stash drop`, `git checkout -- .`, `git restore .`, `[IO.Directory]::Delete(...)`, `gh api -X DELETE`, `curl -X DELETE`, `dropdb` and `delete from`. Add a project or user door for any you use.
- The deploy and destroy doors name a few tools only (Vercel, Wrangler, Terraform, kubectl, Docker, `gh repo delete`). Add your own.
- The recursive flag of `rm`, `Remove-Item`, `rd` or `del` must come within 100 arguments of the command name, and `git` may take at most 20 global options before the subcommand; longer forms are not caught.
- MCP tool names are matched by words separated by `_` or `-`. camelCase names (`deleteFile`, `sendMessage`) are not caught, nor are `uninstall_*`, `create_refund` or `execute_sql`. `create_event` in a calendar, which can send invitations, is not a door. Some harmless tools ask (`list_trash`, `forward_port`, `send_feedback`, `create_payment_link`).
- The hook sees shell commands (Bash, PowerShell) and named MCP tools only. A click in a browser or a call inside a script is not seen; Claude is told to name those doors and ask first. It does not watch Write or Edit either, so an edit to `~/.claude/proof-first-doors.json` or to the plugin's own `default-doors.json` is not stopped by the hook.
- Quoted text that mentions a door command also asks. A commit message, an `echo` or SQL inside a string that contains `git push` or `drop table` triggers the prompt.
- A pipeline such as `Get-ChildItem -Recurse | Remove-Item` is not detected as a recursive delete, because `-Recurse` is not on the `Remove-Item` side.
- `git branch -d` also asks, although it only deletes a merged branch. `git rm -r --cached` also asks.
- Not verified in the host: what Claude Code does when the hook exceeds its 10-second timeout, and whether `systemMessage` is shown for a `PreToolUse` hook. The limits above keep the hook well inside the timeout.
- The browser checks written by `/proof-first:check-from-correction` depend on the project's own tooling. If the project has none, Claude must say so rather than substitute a weaker check.
- There is no second model. The verifier is a fresh agent with a clean context, but it runs on the same model family as the builder.
- Video proof is limited as described above.
