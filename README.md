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
/plugin marketplace add <path-to-your-clone>
/plugin install proof-first@proof-first-local
```

Restart Claude Code afterwards. Run the tests from the repository root with `node --test`. The plugin uses only Node's standard library.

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

A `PreToolUse` hook (`hooks/one-way-door.js`) asks you before a tool call that matches a door. It never approves a call and never changes its input. The defaults in `hooks/default-doors.json` cover recursive delete, `git reset --hard`, `git clean -f`, `git branch -d`, `git push`, SQL drop and truncate, package publish, `gh release` and `gh pr merge`, MCP tools that delete, pay or send, and `Send-MailMessage`.

A door has this shape:

| Field | Meaning |
|-------|---------|
| `name` | Unique name. |
| `group` | `deleting`, `publishing`, `paying`, `sending` or your own word. |
| `tool` | Regex tested against the tool name (case-insensitive). |
| `pattern` | Optional regex tested against the command text. Without it the door matches on tool name alone. |
| `action` | `ask` or `deny`. |

If several doors match, `deny` wins over `ask`. A broken file never crashes the tool call. The prompt text names the problem instead.

### Project file: `.claude/one-way-doors.json`

A project file can only add doors or raise an existing default door from `ask` to `deny`. It cannot remove or weaken a default.

```json
{
  "doors": [
    { "name": "deploy-prod", "group": "publishing", "tool": "^(Bash|PowerShell)$", "pattern": "\\bdeploy\\s+--prod\\b", "action": "ask" },
    { "name": "git-push", "group": "publishing", "tool": "^(Bash|PowerShell)$", "pattern": "(?:^|[;&|(\\s])git\\s+(?:-C\\s+\\S+\\s+)?push(?=\\s|$|;)", "action": "deny" }
  ]
}
```

Regexes inside JSON strings need every backslash doubled (`\\s`, `\\b`), as in `hooks/default-doors.json`.

The second entry raises the default `git-push` door to `deny`. It must repeat `group`, `tool` and `pattern` exactly. Any other change to a default door is skipped with a warning.

### User file: `~/.claude/proof-first-doors.json`

Only you can weaken the defaults. The plugin never writes this file; create it by hand. `disable` removes default doors by name, and an entry in `doors` adds a door or replaces one with the same name.

```json
{
  "disable": ["publish-package"],
  "doors": [
    { "name": "git-push", "group": "publishing", "tool": "^(Bash|PowerShell)$", "pattern": "(?:^|[;&|(\\s])git\\s+(?:-C\\s+\\S+\\s+)?push(?=\\s|$|;)", "action": "deny" }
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

`scripts/record.js` records an mp4 of the screen area where one named window is. The verifier runs `node scripts/record.js --check` first and only records when it exits 0.

- Windows only, with `ffmpeg` on PATH.
- It records the screen area of the window, never the whole desktop by request (`--title desktop` is refused). The window must stay in front and unobstructed for the whole recording; anything that overlaps it is recorded too.
- An entirely black video is rejected with exit code 3, and the verifier then lists the video under Not checked.
- Not tested on mixed-DPI or multi-monitor setups.

## Limits

- The hook sees shell commands (Bash, PowerShell) and named MCP tools only. A click in a browser or a call inside a script is not seen; Claude is told to name those doors and ask first.
- Quoted text that mentions a door command also asks. A commit message, an `echo` or SQL inside a string that contains `git push` or `drop table` triggers the prompt.
- A pipeline such as `Get-ChildItem -Recurse | Remove-Item` is not detected as a recursive delete, because `-Recurse` is not on the `Remove-Item` side.
- `git branch -d` also asks, although it only deletes a merged branch.
- The browser checks written by `/proof-first:check-from-correction` depend on the project's own tooling. If the project has none, Claude must say so rather than substitute a weaker check.
- There is no second model. The verifier is a fresh agent with a clean context, but it runs on the same model family as the builder.
- Video proof is limited as described above.
