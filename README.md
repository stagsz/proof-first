# proof-first

A Claude Code plugin that makes Claude prove its work before it says the work is done. It has a skill, an independent-verifier agent, a hook that asks before one-way doors, three commands and an optional video-proof script.

## What it does

1. Done means proven: tests and type checks do not settle it.
2. Before building, Claude writes a proof definition: what will be shown and what "good" means for this deliverable.
3. After building, Claude uses the result as a user would and saves the evidence under `.proof/<date>-<task>/builder/`.
4. A fresh `independent-verifier` agent, given only the request, the proof definition, the deliverable and the feature map, judges the work and checks the neighbouring features.
5. Sending, deleting, paying and publishing always stop for your approval, and a correction from you can be turned into a check that fails if the mistake returns.

## Install

In Claude Code:

```
/plugin marketplace add <path-to-your-clone>\proof-first
/plugin install proof-first@proof-first-local
```

Restart Claude Code afterwards. Then do the install check below. Run the tests from the repository root with `node --test`. The plugin uses only Node's standard library.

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

- Windows only, with `ffmpeg` on PATH.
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
