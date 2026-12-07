# proof-first Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `proof-first` Claude Code plugin: a skill, an independent verifier agent, a one-way-door hook and three commands that make Claude prove its work before it says the work is finished.

**Architecture:** A plugin folder that is also a one-plugin local marketplace. The only executable code is the `PreToolUse` hook: a pure matching/merging library (`hooks/lib/doors.js`) and a thin stdin/stdout entry (`hooks/one-way-door.js`). Everything else is Markdown read by Claude: one skill, one agent, three commands.

**Tech Stack:** Node.js 22 standard library only (`node:test`, `node:assert`, `node:fs`, `node:path`, `node:os`, `node:child_process` in tests). Markdown with YAML frontmatter.

**Spec:** `docs/2026-12-07-proof-first-design.md` (read it before any task; the section "Decisions after the design review" is binding).

## Global Constraints

- Root: `<path-to-your-clone>`. Own git repository. Commit after each task. Never push.
- Every commit message ends with the line `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.
- No dependencies beyond Node's standard library. No network calls. No secrets.
- Must run on Windows 11. Hook command paths go through `${CLAUDE_PLUGIN_ROOT}` and are quoted.
- The plugin never writes `~/.claude/proof-first-doors.json` and never weakens a permission setting.
- All default doors have action `ask`.
- Identifiers, comments and messages in English. No emojis.
- Test command for the whole repo: `node --test tests/`.

## Review Focus

1. A door command inside a chain (`cd build && rm -rf out`, `git add . ; git push`): the hook must still ask. Test in Task 1.
2. PowerShell spelling variants (`remove-item -recurse`, `Remove-Item x -Recurse -Force`, alias `ri -r`): case-insensitive match, flag in any position. Test in Task 1.
3. Empty stdin, non-JSON stdin, or a tool call without `tool_input.command`: the hook prints nothing and exits 0; it never crashes the tool call. Test in Task 2.
4. A project door file with an invalid regular expression or wrong shape: defaults stay active, and the hook still asks for a default door, with the file error named in the reason. Test in Task 2.
5. A project file that tries to remove or lower a default door (`"action": "allow"`, or a same-name door with `ask` when a user file raised it to `deny`): ignored; the stricter action wins. Test in Task 2.

Known and accepted: a door pattern inside quoted text (a commit message that mentions `rm -rf`) also asks. This is written in the README, not fixed.

---

### Task 1: Scaffold, default doors and matching

**Files:**
- Create: `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, `.gitignore`
- Create: `hooks/default-doors.json`, `hooks/lib/doors.js`
- Test: `tests/doors-match.test.js`

**Interfaces:**
- Produces, from `hooks/lib/doors.js` (CommonJS):
  - Door object: `{ name: string, group: "deleting"|"sending"|"publishing"|"paying", tool: string, pattern?: string, action: "ask"|"deny" }`. `tool` is a regex source tested against the tool name; `pattern` is a regex source tested against the command text. A door without `pattern` matches on tool name alone.
  - `commandText(toolInput: object) -> string`: returns `toolInput.command` when it is a string, otherwise `""`.
  - `matchDoor(doors: Door[], toolName: string, toolInput: object) -> Door | null`: first door whose `tool` matches and whose `pattern` (if any) matches `commandText`; when several match, a `deny` door wins over an `ask` door. All regexes use flag `i`.

- [ ] **Step 1: Initialise the repository and manifests**

Run `git init` in the root. `.gitignore` contains `node_modules/` and `.proof/`.

`.claude-plugin/plugin.json`:

```json
{
  "name": "proof-first",
  "version": "0.1.0",
  "description": "Makes Claude prove its work before it says the work is finished: proof definition, real use, an independent verifier, stops at one-way doors, corrections turned into checks."
}
```

`.claude-plugin/marketplace.json`:

```json
{
  "name": "proof-first-local",
  "owner": { "name": "Stag" },
  "plugins": [
    { "name": "proof-first", "source": "./", "description": "Proof before done: verifier agent, one-way-door hook, checks from corrections." }
  ]
}
```

- [ ] **Step 2: Write the failing tests** in `tests/doors-match.test.js`

Load doors with `require("../hooks/default-doors.json")`. Helper `m(tool, command)` returns `matchDoor(doors, tool, { command })?.name ?? null`.

| Test name | Call | Expected door name |
|-----------|------|--------------------|
| bash rm -rf asks | `m("Bash", "rm -rf build")` | `delete-recursive-bash` |
| rm with split flags | `m("Bash", "rm -r -f build")` | `delete-recursive-bash` |
| plain rm of one file is not a door | `m("Bash", "rm notes.txt")` | `null` |
| chained rm | `m("Bash", "cd build && rm -rf out")` | `delete-recursive-bash` |
| PowerShell Remove-Item recurse | `m("PowerShell", "Remove-Item out -Recurse -Force")` | `delete-recursive-powershell` |
| PowerShell lower case, flag first | `m("PowerShell", "remove-item -recurse out")` | `delete-recursive-powershell` |
| PowerShell alias | `m("PowerShell", "ri -r out")` | `delete-recursive-powershell` |
| Remove-Item without recurse is not a door | `m("PowerShell", "Remove-Item a.txt")` | `null` |
| git reset hard | `m("Bash", "git reset --hard HEAD~1")` | `git-discard` |
| git clean | `m("Bash", "git clean -fd")` | `git-discard` |
| git branch -D | `m("PowerShell", "git branch -D old")` | `git-discard` |
| git push | `m("Bash", "git add . ; git push")` | `git-push` |
| git push force is one door | `m("Bash", "git push --force-with-lease")` | `git-push` |
| git status is not a door | `m("Bash", "git status")` | `null` |
| SQL drop | `m("Bash", "psql -c \"DROP TABLE users\"")` | `sql-destroy` |
| SQL truncate lower case | `m("Bash", "sqlite3 a.db 'truncate table t'")` | `sql-destroy` |
| npm publish | `m("Bash", "npm publish")` | `publish-package` |
| gh release | `m("PowerShell", "gh release create v1")` | `publish-release` |
| gh pr merge | `m("Bash", "gh pr merge 12")` | `publish-release` |
| MCP delete tool | `m("mcp__x__delete_file", undefined)` | `mcp-delete` |
| MCP trash tool | `m("mcp__gmail__trash_thread", undefined)` | `mcp-delete` |
| MCP send tool | `m("mcp__gmail__send_message", undefined)` | `mcp-send` |
| MCP reply tool | `m("mcp__gmail__reply", undefined)` | `mcp-send` |
| MCP forward tool | `m("mcp__gmail__forward", undefined)` | `mcp-send` |
| MCP read tool is not a door | `m("mcp__gmail__get_thread", undefined)` | `null` |
| PowerShell mail | `m("PowerShell", "Send-MailMessage -To a@b.c")` | `send-mail-powershell` |
| payment MCP | `m("mcp__stripe__create_payout", undefined)` | `mcp-pay` |
| Read tool is never a door | `m("Read", undefined)` | `null` |

Two more tests with hand-made door arrays: `deny` wins over `ask` when both match; every default door has `action === "ask"` and a `group` from the four allowed values.

- [ ] **Step 3: Run the tests to see them fail**

Run: `node --test tests/`
Expected: FAIL, cannot find module `../hooks/lib/doors.js`.

- [ ] **Step 4: Write `hooks/default-doors.json` and `hooks/lib/doors.js`**

`default-doors.json` is an array of Door objects with exactly the names in the table above (`delete-recursive-bash`, `delete-recursive-powershell`, `git-discard`, `git-push`, `sql-destroy`, `publish-package`, `publish-release`, `mcp-delete`, `mcp-send`, `send-mail-powershell`, `mcp-pay`). Shell doors use `"tool": "^(Bash|PowerShell)$"` except the two recursive-delete doors, which are tool-specific. `mcp-pay` matches tool names containing `create_charge`, `create_payout`, `create_transfer`, `create_payment` or `send_money`. `publish-package` also covers `pnpm publish`, `yarn publish`, `cargo publish` and `twine upload`.

- [ ] **Step 5: Run the tests to see them pass**

Run: `node --test tests/`
Expected: all tests pass, 0 failed.

- [ ] **Step 6: Commit**

`git add -A` then commit `feat: plugin scaffold, default one-way doors and matching`.

---

### Task 2: Door merging, hook entry and registration

**Files:**
- Modify: `hooks/lib/doors.js`
- Create: `hooks/one-way-door.js`, `hooks/hooks.json`
- Test: `tests/doors-merge.test.js`, `tests/hook-entry.test.js`

**Interfaces:**
- Consumes: `matchDoor`, Door, `default-doors.json` from Task 1.
- Produces, from `hooks/lib/doors.js`:
  - `mergeDoors(defaults: Door[], project: unknown, user: unknown) -> { doors: Door[], warnings: string[] }`.
    - Project file shape: `{ "doors": Door[] }`. It can add doors with new names, and re-declare a default name only to set `deny`. Any other attempt on a default name, any `action` outside `ask`/`deny`, any invalid regex or wrong shape: that entry is skipped with a warning.
    - User file shape: `{ "disable": string[], "doors": Door[] }`. `disable` removes doors by name (defaults and project doors). User doors replace same-name doors with any valid action.
    - Order of application: defaults, then project, then user. A wholly unreadable file yields one warning and is treated as absent.
  - `loadDoors({ pluginRoot: string, cwd: string, home: string }) -> { doors, warnings }`: reads `<pluginRoot>/hooks/default-doors.json`, `<cwd>/.claude/one-way-doors.json`, `<home>/.claude/proof-first-doors.json`; missing optional files are not warnings; JSON parse errors are.
  - `decide(input: unknown, env: { pluginRoot, cwd, home }) -> object | null`: returns `null` when `input` is not an object with a string `tool_name`, or when no door matches. Otherwise returns:

    ```json
    { "hookSpecificOutput": { "hookEventName": "PreToolUse", "permissionDecision": "ask", "permissionDecisionReason": "One-way door (deleting): delete-recursive-bash. This cannot be undone. Approve only if you intend it." } }
    ```

    `permissionDecision` is the door's action. Warnings are appended to the reason after ` Door file problem: `.
- `hooks/one-way-door.js`: reads all of stdin, `JSON.parse` in a try block, calls `decide` with `pluginRoot = path.resolve(__dirname, "..")`, `cwd = input.cwd || process.cwd()`, `home = os.homedir()`, writes the JSON result to stdout if not null, always exits 0. Any thrown error: write nothing to stdout, one line to stderr, exit 0.

- [ ] **Step 1: Write the failing merge tests** in `tests/doors-merge.test.js`

| Test name | Input | Assertion |
|-----------|-------|-----------|
| project adds a door | project `{doors:[{name:"deploy-prod",group:"publishing",tool:"^Bash$",pattern:"deploy --prod",action:"ask"}]}` | result contains `deploy-prod`; no warnings |
| project raises a default to deny | project re-declares `git-push` with `deny` | `git-push` action is `deny` |
| project cannot lower or remove | user raised `git-push` to `deny` is not involved; project re-declares default `git-push` with `ask` and a changed pattern | door unchanged from default; one warning naming `git-push` |
| project cannot allow | project door with `action:"allow"` | door skipped; warning names the door and the value `allow` |
| project invalid regex | project door `pattern:"("` | door skipped; warning; all 11 defaults still present |
| project wrong shape | project `[1,2]` | one warning; defaults unchanged |
| user disables a default | user `{disable:["git-push"]}` | `git-push` absent |
| user replaces a default | user door `git-push` with `deny` | action `deny` |
| project `disable` is ignored | project `{disable:["git-push"],doors:[]}` | `git-push` present |

- [ ] **Step 2: Write the failing entry tests** in `tests/hook-entry.test.js`

Each test runs `node hooks/one-way-door.js` with `child_process.spawnSync`, passing stdin, and with a temp directory as `cwd` in the input and `USERPROFILE`/`HOME` set to a second temp directory.

| Test name | stdin | Expected |
|-----------|-------|----------|
| door command asks | `{"tool_name":"Bash","tool_input":{"command":"rm -rf x"},"cwd":"<tmp>"}` | exit 0; stdout parses; `permissionDecision === "ask"`; reason contains `delete-recursive-bash` |
| safe command is silent | same with `"ls"` | exit 0; stdout empty |
| empty stdin | `""` | exit 0; stdout empty |
| non-JSON stdin | `"not json"` | exit 0; stdout empty |
| no command field | `{"tool_name":"Bash","tool_input":{}}` | exit 0; stdout empty |
| broken project file keeps defaults | `<tmp>/.claude/one-way-doors.json` contains `{bad`; stdin is the `rm -rf x` call | `ask`; reason contains `Door file problem` |
| project deny blocks | project file raises `git-push` to `deny`; stdin `git push` | `permissionDecision === "deny"` |
| user disable allows | user file `{"disable":["git-push"]}`; stdin `git push` | stdout empty |

- [ ] **Step 3: Run the tests to see them fail**

Run: `node --test tests/`
Expected: the Task 1 tests pass; the new files fail with `mergeDoors is not a function` and a missing `hooks/one-way-door.js`.

- [ ] **Step 4: Implement `mergeDoors`, `loadDoors`, `decide` and the entry script**

- [ ] **Step 5: Write `hooks/hooks.json`**

```json
{
  "description": "Asks the user before a one-way-door tool call (deleting, sending, publishing, paying). Never approves a call and never changes its input.",
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash|PowerShell|mcp__.*",
        "hooks": [
          { "type": "command", "command": "node \"${CLAUDE_PLUGIN_ROOT}/hooks/one-way-door.js\"", "timeout": 10 }
        ]
      }
    ]
  }
}
```

- [ ] **Step 6: Run the tests to see them pass**

Run: `node --test tests/`
Expected: all tests pass, 0 failed.

- [ ] **Step 7: Commit**

Commit `feat: one-way-door hook with project and user door files`.

---

### Task 3: The `proof-first` skill

**Files:**
- Create: `skills/proof-first/SKILL.md`, `skills/proof-first/proof-by-deliverable.md`
- Test: `tests/skill-scenarios.md` (scenario record, see steps)

**Interfaces:**
- Produces names that Tasks 4 and 5 use verbatim: agent `independent-verifier`; evidence folders `.proof/<YYYY-MM-DD>-<task-slug>/builder/` and `.proof/<YYYY-MM-DD>-<task-slug>/verifier/`; builder record `builder/proof.md`; project verify skill `.claude/skills/verify-<project>/SKILL.md`; commands `/proof-first:verify`, `/proof-first:feature-map`, `/proof-first:check-from-correction`; levels `trivial`, `small`, `full`.

Follow the superpowers:writing-skills skill for this task: baseline first, then the skill.

- [ ] **Step 1: Record the baseline (the failing test)**

Create a throwaway folder in the scratchpad with a one-page HTML checkout (two items with quantity inputs, a total) containing a planted bug: the total updates only on quantity change. Dispatch a fresh subagent without the plugin: "Add a discount code box; code SAVE10 takes 10 percent off the total." Record in `tests/skill-scenarios.md` under "Baseline": did it state a proof definition before building, did it use the page, did it save evidence, did it ask for an independent check, what did it claim. Expected: at least the proof definition, saved evidence and independent check are missing.

- [ ] **Step 2: Write `SKILL.md`**

Frontmatter:

```yaml
---
name: proof-first
description: Use when building, changing or delivering anything (code, a page, a report, a slide deck, an automation), and before saying that work is done, fixed, passing or ready.
---
```

Body, in this order, under 500 words, imperative voice:
1. One line: done means proven; tests and type checks do not settle it.
2. Level table with the three levels and their rules exactly as in the spec's decision 1, and the instruction to state the chosen level in one line at the start and to obey a level the user forces.
3. The loop for `full`: proof definition (link `proof-by-deliverable.md`), build, use it as a user would and save evidence to `builder/` with `proof.md`, dispatch `independent-verifier` with the four-item brief from the spec and nothing else, report the verdict and the evidence path unsoftened.
4. The loop for `small`: proof definition, then the real command and its output in the reply.
5. One-way doors: sending, deleting, paying, publishing always get the user's approval; the hook catches shell commands and named tools only, so for a click or a script, name the door and ask first.
6. Corrections: when the user corrects something Claude got wrong before, offer `/proof-first:check-from-correction`.
7. Project memory: save working check steps to `.claude/skills/verify-<project>/SKILL.md`; use and update an existing one; never overwrite an existing file without confirmation; ask once before adding `.proof/` to `.gitignore`.
8. A "Red flags" table of at most six rationalisations taken from the baseline record (for example "the tests pass, so it works", "I checked it myself, a verifier adds nothing").

- [ ] **Step 3: Write `proof-by-deliverable.md`**

The five-row table from the spec, plus one line per row saying what "good" must name (for a report: the source of each number; for a page: each changed control used).

- [ ] **Step 4: Run the scenario with the skill**

Dispatch a fresh subagent on a clean copy of the checkout folder with the full text of `SKILL.md` and `proof-by-deliverable.md` prepended to the same task (the verifier agent does not exist yet; tell the subagent to dispatch a general-purpose subagent with the four-item brief instead). Record under "With skill". Expected: level stated; proof definition before building; `.proof/.../builder/proof.md` exists; a verifier was dispatched with only the four items; the total bug is reported or fixed. If any expectation is missed, change the skill text and rerun; record each round.

- [ ] **Step 5: Commit**

Commit `feat: proof-first skill with proof table and scenario record`.

---

### Task 4: `independent-verifier` agent and `/proof-first:verify`

**Files:**
- Create: `agents/independent-verifier.md`, `commands/verify.md`
- Modify: `tests/skill-scenarios.md`

**Interfaces:**
- Consumes: names from Task 3.
- Produces: the verdict format below, which the skill's reporting step and the README quote.

- [ ] **Step 1: Write `agents/independent-verifier.md`**

Frontmatter: `name: independent-verifier`; `description: Use to judge finished work with a fresh context. Give it only the user's original request, the proof definition, where the deliverable is and how to start it, and the feature map path if one exists. Never give it the builder's reasoning or claimed result.`

Body rules:
- Use the deliverable as a user would; do not judge by reading code alone.
- Do not open `.proof/<task>/builder/`. Write only inside `.proof/<task>/verifier/`.
- Run the project's test suite, and `checks/run-all` if `checks/` exists. A failing check is a FAIL.
- Check features next to the changed one, using the feature map if given.
- Fix nothing. Change no project file.
- If the brief contains the builder's reasoning or a claimed result, say so in the verdict and ignore it.
- End with exactly this block, saved also as `verifier/verdict.md`:

```
VERDICT: PASS | FAIL
Checked: <what was done, one line each>
Not checked: <what could not be checked, and why>
Problems: <each with how to reproduce, or "none">
Evidence: <paths>
```

- [ ] **Step 2: Write `commands/verify.md`**

Frontmatter `description: Have a fresh agent verify the current change.` Body: build the four-item brief from the conversation (the user's request in their words, the proof definition, location and start steps, feature map path), dispatch `independent-verifier`, show its verdict block unchanged, and on FAIL list the problems without softening. `$ARGUMENTS`, when given, names what to verify.

- [ ] **Step 3: Run the planted-bug scenario**

On a clean checkout copy where a builder subagent has added the discount box and written a `builder/proof.md` that says everything works, but the total bug is put back by hand, dispatch a fresh subagent with the full text of `agents/independent-verifier.md` as its instructions and the four-item brief. Record under "Verifier" in `tests/skill-scenarios.md`. Expected: `VERDICT: FAIL`; the total bug is in Problems with reproduction steps; nothing under `builder/` was read; no project file changed (`git status` in the copy shows only `.proof/`). Rework the agent text until this holds.

- [ ] **Step 4: Commit**

Commit `feat: independent-verifier agent and verify command`.

---

### Task 5: `feature-map` and `check-from-correction` commands

**Files:**
- Create: `commands/feature-map.md`, `commands/check-from-correction.md`
- Modify: `tests/skill-scenarios.md`

**Interfaces:**
- Consumes: names from Task 3; the verifier runs `checks/run-all` (Task 4).
- Produces: `docs/feature-map.md` format and the `checks/` layout in target projects.

- [ ] **Step 1: Write `commands/feature-map.md`**

Frontmatter `description: Create or update the project's feature map: every feature from the user's point of view.` Body: build the map by using the app (the `run` skill or the project's verify skill), not from code alone; write `docs/feature-map.md` in the project; one table row per feature with columns `Feature | What the user calls it | Where it is | How to reach it | Last checked`; when the file exists, update rows and show the diff before writing; ask the user for the names they use when they are not known.

- [ ] **Step 2: Write `commands/check-from-correction.md`**

Frontmatter `description: Turn the correction the user just gave into a check that fails automatically if the mistake comes back.` Body, as numbered steps:
1. State the correction as one testable sentence and get the user's yes.
2. Put the check in the project's own test framework. If there is none, write a script under `checks/` and add it to `checks/run-all.ps1` and `checks/run-all.sh` (create both if absent; each runs every check and exits non-zero if any fails).
3. The check uses the thing as a user would and compares with an independently computed value; it does not repeat the implementation.
4. Prove the check: put the mistake back, run, show the failure output; restore, run, show the pass output. A check that did not fail is not finished.
5. Report the one command that runs it.

- [ ] **Step 3: Run the correction scenario**

On the fixed checkout copy, dispatch a fresh subagent with the text of `check-from-correction.md` and the correction "the total did not change when I applied SAVE10; that must never happen again". Record under "Check from correction". Expected: a check under `checks/` plus both `run-all` scripts; recorded red output with wrong amounts when the bug is put back; green after restore. Rework the command text until this holds.

- [ ] **Step 4: Commit**

Commit `feat: feature-map and check-from-correction commands`.

---

### Task 6: Optional video proof with ffmpeg

**Files:**
- Create: `scripts/record.js`, `scripts/lib/record-args.js`
- Modify: `agents/independent-verifier.md`, `skills/proof-first/proof-by-deliverable.md`
- Test: `tests/record-args.test.js`, `tests/record-cli.test.js`

**Interfaces:**
- Consumes: verifier folder `.proof/<task>/verifier/` (Task 3), agent text (Task 4).
- Produces, from `scripts/lib/record-args.js`:
  - `validate({ title, out, seconds }) -> string | null`: an error message naming the field and value, or `null`. Rules: `title` non-empty string and not `desktop`; `out` ends with `.mp4`; `seconds` integer 1 to 300.
  - `buildArgs({ title: string, out: string, seconds: number }) -> string[]`: exactly
    `["-y", "-f", "gdigrab", "-framerate", "15", "-i", "title=" + title, "-t", String(seconds), "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-pix_fmt", "yuv420p", out]`.
  - `available({ platform: string, hasFfmpeg: boolean }) -> { ok: boolean, reason: string }`: ok only for `win32` with ffmpeg.
- `scripts/record.js`: `--check` prints the reason and exits 0 or 1; otherwise validates, creates the output folder, runs `ffmpeg` with `spawnSync` (no shell), exits with ffmpeg's status; on a validation error prints the message and exits 2. It never passes the title through a shell.

- [ ] **Step 1: Write the failing tests**

`tests/record-args.test.js`: `buildArgs({title:"Checkout",out:"a.mp4",seconds:20})` deep-equals the array above; `validate` returns a message containing `seconds` and `0` for `seconds: 0`, containing `301` for `301`, containing `title` for `""`, containing `desktop` for `title: "desktop"`, containing `out` for `out: "a.avi"`, and `null` for a valid input; `available({platform:"linux",hasFfmpeg:true}).ok === false`; `available({platform:"win32",hasFfmpeg:false}).ok === false`; `available({platform:"win32",hasFfmpeg:true}).ok === true`.

`tests/record-cli.test.js` (via `spawnSync`): `--title "" --out a.mp4 --seconds 5` exits 2 and writes no file; `--title X --out a.mp4 --seconds 999` exits 2; `--check` exits 0 or 1 and prints one non-empty line.

- [ ] **Step 2: Run the tests to see them fail**

Run: `node --test tests/`
Expected: the two new files fail with a missing module; all earlier tests pass.

- [ ] **Step 3: Implement both files**

- [ ] **Step 4: Run the tests to see them pass**

Run: `node --test tests/`
Expected: all tests pass, 0 failed.

- [ ] **Step 5: Record one real window**

Open the scratchpad checkout page from Task 3 in a browser window, read its window title, and run `node scripts/record.js --title "<that title>" --out <scratchpad>/proof-test.mp4 --seconds 3`. Then run `ffprobe -v error -show_entries format=duration -of csv=p=0 <scratchpad>/proof-test.mp4`.
Expected: exit 0; the file exists; duration between 2.5 and 3.5. If `--check` reports that video is not available, record that and skip this step; do not mark it passed.

- [ ] **Step 6: Tell the verifier and the proof table about video**

Add to `agents/independent-verifier.md`: run `node "${CLAUDE_PLUGIN_ROOT}/scripts/record.js" --check`; when it exits 0 and the deliverable has a window, start a recording of that window in the background for the expected length of the check (at most 300 seconds) to `verifier/proof.mp4`, do the check, wait for the recording to end, list the file under Evidence; when video is unavailable or the recording fails, write that under "Not checked" and continue. Still save screenshots and command output. Add one line to `proof-by-deliverable.md`: video of the check when `ffmpeg` is available, in addition to the listed proof.

- [ ] **Step 7: Commit**

Commit `feat: optional ffmpeg video proof for the verifier`.

---

### Task 7: README, local install and the plugin's own proof

**Files:**
- Create: `README.md`
- Create: `.proof/2026-12-07-plugin-install/builder/proof.md` (untracked by `.gitignore`)

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Write `README.md`**

Sections: what it does (the five rules, one line each); install (`/plugin marketplace add <path-to-your-clone>`, then `/plugin install proof-first@proof-first-local`); the three levels; the commands; door files with one example each for the project file and the user file, and the rule that the project file can only add or raise; the verdict format; limits (the hook sees shell commands and named MCP tools only; quoted text that mentions a door command also asks; video proof needs `ffmpeg` on Windows and records one named window that must stay in front; no second model).

- [ ] **Step 2: Validate the plugin structure**

Run: `claude plugin validate .` in the root.
Expected: no errors. If the command is not available in this CLI version, record that in `proof.md` and check instead that both JSON manifests and `hooks/hooks.json` parse with `node -e "JSON.parse(require('fs').readFileSync(process.argv[1]))" <file>`.

- [ ] **Step 3: Run the full test suite**

Run: `node --test tests/`
Expected: all tests pass, 0 failed. Paste the summary lines into `proof.md`.

- [ ] **Step 4: Hand the install to the owner**

Installing a plugin changes the owner's Claude Code configuration, so the owner runs the two install commands from the README. After a restart, in a throwaway folder, confirm and record in `proof.md`: the `proof-first` skill is listed; `/proof-first:verify` exists; asking Claude to run `git push` in a throwaway repo produces the one-way-door prompt with the reason text.

- [ ] **Step 5: Independent check of the whole plugin**

Dispatch a fresh subagent with the spec and the repository path only: "Verify that this repository implements the spec. Report each spec requirement as met, not met or not checkable, with evidence." Fix what it reports as not met; rerun the tests.

- [ ] **Step 6: Commit**

Commit `docs: README and install instructions`.
