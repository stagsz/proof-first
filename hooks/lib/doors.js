"use strict";

/**
 * One-way door matching. A door is
 * { name, group, tool, pattern?, action } where `tool` is a regex source tested
 * against the tool name and `pattern` a regex source tested against the command
 * text. A door without `pattern` matches on tool name alone. All regexes use
 * the flag "i".
 */

function commandText(toolInput) {
  return toolInput && typeof toolInput.command === "string" ? toolInput.command : "";
}

function doorMatches(door, toolName, text) {
  if (!new RegExp(door.tool, "i").test(toolName)) return false;
  if (door.pattern === undefined) return true;
  return new RegExp(door.pattern, "i").test(text);
}

function matchDoor(doors, toolName, toolInput) {
  const name = typeof toolName === "string" ? toolName : "";
  const text = commandText(toolInput);
  let firstAsk = null;
  for (const door of doors) {
    if (!doorMatches(door, name, text)) continue;
    if (door.action === "deny") return door;
    if (firstAsk === null) firstAsk = door;
  }
  return firstAsk;
}

module.exports = { commandText, matchDoor };
