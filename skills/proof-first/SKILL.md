---
name: proof-first
description: Use when building, changing or delivering anything (code, a page, a report, a slide deck, an automation), and before saying that work is done, fixed, passing or ready.
---

# Proof first

Done means proven. Tests and type checks do not settle it.

## Choose a level

State the chosen level in one line at the start ("Level: full"). Obey a level the user forces, in either direction.

| Level | When | What to do |
|-------|------|------------|
| `trivial` | A typo, wording, a question, a one-line change with no behaviour | No loop. |
| `small` | One behaviour changed, reversible | Proof definition and inline proof in the reply (the real command and its output). No `.proof/` folder, no verifier. |
| `full` | A feature, anything spanning several files, any deliverable handed to someone else, anything the user will rely on without looking | The whole loop below, including the verifier. |

## The full loop

1. **Proof definition, before building.** Write what will be shown and what "good" means. See [proof-by-deliverable.md](proof-by-deliverable.md).
2. **Build.**
3. **Use it as a user would.** Save evidence files (screenshot images, command output) to `.proof/<YYYY-MM-DD>-<task-slug>/builder/`, plus `builder/proof.md` listing what you checked and saw. A substitute check (stubs, reading code) is not the proof; if real use is impossible, say so.
4. **Dispatch the `independent-verifier` agent.** Its brief contains these four items, plus its `verifier/` output path, and nothing else:
   - the user's original request, in the user's words
   - the proof definition
   - where the deliverable is and how to start it
   - the project's feature map, if one exists

   Leave out your reasoning, summary, claimed result and `builder/` path. Tell it: write only to `.proof/<YYYY-MM-DD>-<task-slug>/verifier/` and do not open `builder/`.
5. **Report.** Give the verifier's verdict, every defect it found (including ones in code you did not write) and the evidence path. Do not soften a FAIL: say so, fix it, verify again.

## The small loop

Proof definition (see [proof-by-deliverable.md](proof-by-deliverable.md)), change, then the real command and its output in the reply.

## One-way doors

Sending, deleting, paying and publishing always get the user's approval. The hook catches shell commands and named tools only; for a click or a call inside a script, name the door and ask first.

## Corrections

When the user corrects something you got wrong before, offer `/proof-first:check-from-correction`.

## Project memory

Save check steps that worked to `.claude/skills/verify-<project>/SKILL.md`. Keep the feature map in `docs/feature-map.md` (`/proof-first:feature-map`) and checks in `checks/`. Create these without asking and say that you did. Use and update existing ones. Never overwrite an existing file without confirmation. On first use at the `full` level, ask once before adding `.proof/` to `.gitignore`.

## Red flags

| Thought | Reality |
|---------|---------|
| "My stubbed test passes, so it works." | A stub checks the logic you imagined, not the real page. |
| "The browser would not run it, so a script check will do." | Say the real use was not done. Do not report done. |
| "I checked it myself; a verifier adds nothing." | The builder does not grade. Dispatch the verifier. |
| "Evidence in the reply is enough." | At `full`, save files under `builder/`. |
| "That defect was already there; not my task." | Report it to the user anyway. |
