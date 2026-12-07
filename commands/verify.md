---
description: Have a fresh agent verify the current change.
---

Verify the current change with the `independent-verifier` agent. If `$ARGUMENTS` is given, it names what to verify.

1. Build the brief from this conversation. It holds these four items, plus the output path `.proof/<YYYY-MM-DD>-<task-slug>/verifier/`, and nothing else:
   - the user's request, in the user's words
   - the proof definition
   - where the deliverable is and how to start it
   - the project's feature map path, if one exists

   Leave out your reasoning, summary and claimed result. Do not give the `builder/` path as something to read; name that folder only as forbidden. Tell it to write only to the `verifier/` path (all of its files, the video included) and not to open `builder/`.
2. Dispatch `independent-verifier` with that brief.
3. Show its verdict block unchanged.
4. On FAIL, list every problem it found, with its reproduction steps, without softening.
