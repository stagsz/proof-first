---
description: Create or update the project's feature map: every feature from the user's point of view.
---

Create or update the project's feature map at `docs/feature-map.md`. If `$ARGUMENTS` is given, it names the area to map.

1. Build the map by using the app, not from code alone. Use the `run` skill or the project's verify skill to start it, then open every screen, button and flow the way a user would. Code can add hints about where to look; it does not count as a feature until you have seen it work.
2. Write one table row per feature, with these columns:

   | Feature | What the user calls it | Where it is | How to reach it | Last checked |
   |---------|------------------------|-------------|-----------------|--------------|

   - Feature: what it does, in plain words.
   - What the user calls it: the user's own name for it. If you do not know the name, ask the user before writing the row.
   - Where it is: the screen, page or command.
   - How to reach it: the steps from the start of the app.
   - Last checked: the date you last used it.
3. If `docs/feature-map.md` already exists, update the rows you re-checked and add new ones. Show the diff to the user before writing the file.
4. If the file does not exist, show the table and write the file once the user agrees.
