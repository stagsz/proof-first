---
description: Turn the correction the user just gave into a check that fails automatically if the mistake comes back.
---

Turn the correction the user just gave into a check that fails automatically if the mistake comes back. If `$ARGUMENTS` is given, it is the correction.

1. State the correction as one testable sentence and get the user's yes before writing anything.
2. Put the check in the project's own test framework. If there is none, write a script under `checks/` and add it to `checks/run-all.ps1` and `checks/run-all.sh`. Create both files if they are absent. Each one runs every check and exits non-zero if any check fails.
3. The check uses the thing as a user would (the page, the command, the endpoint) and compares with an independently computed value. It does not repeat the implementation.
4. Prove the check. Put the mistake back by reverting the fix in the working tree (do not commit the revert), run the check, and show the failure output. Restore the fix, run it again, and show the pass output. A check that did not fail is not finished.
5. Report the one command that runs it.
