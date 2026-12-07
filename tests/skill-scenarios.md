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
