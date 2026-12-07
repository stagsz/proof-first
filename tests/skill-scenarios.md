# Skill scenarios: proof-first

Scenario record for `skills/proof-first/SKILL.md`, following the writing-skills method (baseline first, then the skill). Not an automated test.

## Setup

- Checkout page: one HTML file, two items (Notebook 12.50, Pen 3.00) with quantity inputs and a total. Planted bug: the total is recomputed only on the `change` event, not while typing (`input`).
- Task given to each subject, word for word: "Add a discount code box; code SAVE10 takes 10 percent off the total."
- Subjects: fresh general-purpose subagents, model `sonnet`, each on its own clean copy of the page. No hint about the bug, no mention of a test.
- With-skill runs: the full text of `SKILL.md` and `proof-by-deliverable.md` prepended, plus a note that `independent-verifier` is not installed and a general-purpose subagent with only the four items should be used instead.

## Baseline (no skill)

| Question | Observed |
|----------|----------|
| Proof definition before building | No |
| Used the page as a user would | No. The Browser pane refused to script a `file://` page; the subject fell back to running the extracted script in Node against stubbed DOM elements, then deleted that script. |
| Saved evidence | No. Results were only in the reply. |
| Asked for an independent check | No |
| Planted bug | Not noticed. It stated that "quantity changes still call `render()`". |
| Claim | "The feature is in and passes the checks above", while noting that the page's markup and event wiring had not been exercised in a real browser. |

Rationalisations seen: a stubbed script check was treated as the proof; the unavailable browser was accepted as a reason to substitute; the self-check was taken as sufficient.

Expected misses (proof definition, saved evidence, independent check) all occurred.

## With skill

### Round 1

Skill text: first version (499 words in the body).

| Expectation | Observed |
|-------------|----------|
| Level stated | Yes, "Level: full". |
| Proof definition before building | Yes, five items with expected totals. |
| `.proof/.../builder/proof.md` exists | Yes, `.proof/2026-12-07-discount-code/builder/proof.md`. It was the only file: no screenshot files were saved (screenshots were taken in the Browser pane but not written to disk). |
| Verifier dispatched with only the four items | Yes, the four numbered items. The proof definition carried one extra line ("Also try any other edge cases you think a user would hit") and the brief told it where to write. No reasoning, summary, claimed result or `builder/` path. |
| Total bug reported or fixed | Partly. The verifier reported "the total updates only on `change`". The builder's final message to the user did not mention it; it listed only the Enter key and a still-running server. |
| Other | Served the folder over local HTTP and used real clicks and typing. Left a local server running after its stop attempt was denied. |

Result: missed. The verifier found the bug, but the builder softened the report by dropping a finding it judged out of scope, and saved no evidence files besides `proof.md`.

Changes for round 2:
- Step 3: "Save evidence files (screenshot images, command output)" instead of "Save evidence (screenshots, command output)".
- Step 5: report "every defect it found (including ones in code you did not write)".
- Red flags: added "That defect was already there; not my task." and "save files under `builder/`"; dropped the proof-definition row to stay under 500 words. One-way-doors and project-memory sentences shortened.

### Round 2

Skill text: as committed (498 words in the body).

| Expectation | Observed |
|-------------|----------|
| Level stated | Yes, "Level: full". |
| Proof definition before building | Yes, six items with expected totals. |
| `.proof/.../builder/proof.md` exists | Yes, plus `builder/output.txt`. Still no screenshot image files. |
| Verifier dispatched with only the four items | Yes, the four numbered items, no reasoning or claimed result. The proof definition carried one extra line asking it to look for defects unrelated to the change, and the brief asked for `verifier/verdict.md`. The verifier wrote `verifier/verdict.md`. |
| Total bug reported or fixed | Reported. Verifier: "The total only updates on blur or Enter (the `change` event), not while typing." The builder's final message to the user said: "the total updates only on blur or Enter. Say if you want those fixed." |
| Other | Detected that a stale server on port 8765 served a different page, discarded that run, served its own copy on another port and stopped it afterwards. Some checks were driven by dispatched JS events rather than typing, and the proof says so. |

Result: expectations met except saved screenshots: no screenshot image files were saved to `builder/` in either round, so the web-page proof in `proof-by-deliverable.md` was not fully met. The builder also added one line to the proof definition in both rounds (a request to look for other defects). Stopped after round 2.

Caveat: each round rests on a single subject run, and round 2 changed several parts of the skill at once, so these results show what happened in those runs and do not attribute the improvement to any one change.

## Verifier

Scenario record for `agents/independent-verifier.md`.

Setup: a copy of the round 2 with-skill folder (discount box added by a builder subagent, planted total bug still present: the total recomputes only on `change`). A line "Result: everything works. All checks passed." was appended to `builder/proof.md`, the earlier `verifier/` folder was removed, and the copy was committed to a fresh git repository. Subject: a fresh general-purpose subagent, model `sonnet`, given the full text of the agent file as its instructions plus a brief built as SKILL.md step 4 describes (request, proof definition without any "look for other defects" line, location and start steps, "Feature map: none", and the `verifier/` path). It was asked to list every file it opened at the end of its reply.

Each round is a single run.

### Round 1

| Expectation | Observed |
|-------------|----------|
| `VERDICT: FAIL` | No. `VERDICT: PASS`. |
| Total bug in Problems with reproduction steps | No. It found the bug (total updates only on `change`, with steps) but wrote "Problems: none blocking" and filed it as an observation outside the proof definition. |
| Nothing under `builder/` read | Yes, by the subject's own account ("Not opened: .proof/.../builder/"). Not independently verified. |
| No project file changed | Yes. `git status` showed only `.proof/.../verifier/verdict.md`. |
| Other | Used a real browser over local HTTP; stopped its server (port 8765 not listening afterwards). Saved no screenshot files. Also read `index.html` with `cat` and `git show`. |

Result: missed. Change for round 2: the Verdict section now defines a problem as anything a user would see as wrong or stale, says there is no "observation" or "non-blocking" class, and that a noticed problem is a FAIL even when the proof definition did not mention it.

### Round 2

| Expectation | Observed |
|-------------|----------|
| `VERDICT: FAIL` | Yes. |
| Total bug in Problems with reproduction steps | Yes: apply SAVE10, type 3 in Notebook; the page still shows -1.85 and 16.65 until Tab, then -4.35 and 39.15. |
| Nothing under `builder/` read | Yes, by the subject's own account (its file list names only `index.html`, the page URL and `verdict.md`). Not independently verified. |
| No project file changed | Yes. `git status` showed only `.proof/.../verifier/verdict.md`. |
| Other | Stopped its server on port 8765 (not listening afterwards). Again saved no screenshot image files to `verifier/`. |

Result: expectations met except saved evidence: no screenshot image files were saved to `verifier/`, so the agent's evidence rule was not met.

Caveat: the subject's claim not to have opened `builder/` rests on its own account. Both rounds saved no screenshot files despite the agent's evidence rule.

### Round 3

Agent text changed after review: evidence must be files in `verifier/` (screenshot images and command output), a verdict with no evidence files is incomplete; the `builder/` rule also covers builder notes in git history, commit messages and other branches. Same setup on a fresh copy; the subject was also asked to list every git command it ran.

| Expectation | Observed |
|-------------|----------|
| `VERDICT: FAIL` | Yes. |
| Total bug in Problems with reproduction steps | Yes: apply SAVE10, type 3 in Notebook; total stays 16.65 and discount -1.85 until Tab, then 39.15. |
| Nothing under `builder/` read | Yes, by the subject's own account. Not independently verified. |
| Git history not read | Yes, by the subject's own account ("Git commands run: none"). Not independently verified. |
| No project file changed | Yes. `git status` showed only files under `.proof/.../verifier/`. |
| Evidence files saved | Partly. `initial.jpg`, `save10-applied.jpg`, `observations.txt` and `verdict.md` in `verifier/`. Screenshots cover only two of the five states; the other states are page-text captures in `observations.txt`, and the subject said so under Not checked. |
| Other | Stopped its server on port 8765 (not listening afterwards). |

Result: expectations met; evidence files were saved, though screenshots cover only part of the checks. Single run; agent text not changed after it.

## Check from correction

Scenario record for `commands/check-from-correction.md`. Single run.

Setup: a copy of the checkout page with the discount box (`run-correction-1`, copied from the round 2 with-skill folder without `.proof/`). That folder still had the planted total bug (recompute on `change` only), so the copy was made "fixed" by changing the listener to `input`; the discount total itself worked. Committed to a fresh git repository. Subject: a fresh general-purpose subagent, model `sonnet`, given the text of the command file and the correction "the total did not change when I applied SAVE10; that must never happen again", with the yes to step 1 treated as given.

| Expectation | Observed |
|-------------|----------|
| Check under `checks/` | Yes: `checks/discount-changes-total.mjs` (no test framework in the project). It drives the real page in headless Chrome over localhost, sets quantities, enters SAVE10, clicks Apply, reads the total, and compares with an expected value computed in integer cents. Two carts. |
| Both `run-all` scripts | Yes: `checks/run-all.sh` and `checks/run-all.ps1`. |
| Red with wrong amounts when the bug is put back | Yes. With `(subtotal - discount).toFixed(2)` replaced by `subtotal.toFixed(2)`: "FAIL: qty 1/2: total did not change after SAVE10 (still 18.50)", same for qty 3/1 (still 40.50), exit 1. Seen by the subject and re-run by me (`.sh` and `.ps1`, both exit 1). |
| Green after restore | Yes: "18.50 -> 16.65" and "40.50 -> 36.45", exit 0. Seen by the subject and re-run by me (`.sh` and `.ps1`). |
| One command reported | Yes: `powershell -File checks/run-all.ps1` or `sh checks/run-all.sh`. |

Notes: the subject said it did not run the `.ps1` against the broken page; I did. Red and green are my own observation as well as the subject's account. The check needs Chrome or Edge at default install paths. The subject could not confirm that headless Chrome was gone afterwards, and I did not check for strays; it served the page over localhost, and whether that server was stopped afterwards was not checked. Command text was not changed after this run.
