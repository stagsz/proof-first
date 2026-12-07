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

const fs = require("node:fs");
const path = require("node:path");

const ACTIONS = ["ask", "deny"];

function isObject(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function regexProblem(source) {
  try {
    new RegExp(source, "i");
    return null;
  } catch (err) {
    return err.message;
  }
}

// Returns a problem description, or null when the door is well formed.
function doorProblem(door) {
  if (!isObject(door)) return "not an object";
  if (typeof door.name !== "string" || door.name === "") return "missing name";
  if (typeof door.group !== "string" || door.group === "") return "missing group";
  if (typeof door.tool !== "string") return "tool must be a string";
  if (door.pattern !== undefined && typeof door.pattern !== "string") return "pattern must be a string";
  if (!ACTIONS.includes(door.action)) return `action "${door.action}" is not ask or deny`;
  let bad = regexProblem(door.tool);
  if (bad) return `invalid tool regex: ${bad}`;
  if (door.pattern !== undefined) {
    bad = regexProblem(door.pattern);
    if (bad) return `invalid pattern regex: ${bad}`;
  }
  return null;
}

function label(door) {
  return isObject(door) && typeof door.name === "string" ? door.name : "(unnamed)";
}

function sameDoorExceptAction(a, b) {
  return a.group === b.group && a.tool === b.tool && a.pattern === b.pattern;
}

function applyProject(doors, project, warnings) {
  if (project === undefined || project === null) return;
  if (!isObject(project) || !Array.isArray(project.doors)) {
    warnings.push('project door file ignored: expected {"doors": [...]}');
    return;
  }
  for (const door of project.doors) {
    const problem = doorProblem(door);
    if (problem) {
      warnings.push(`project door ${label(door)} skipped: ${problem}`);
      continue;
    }
    const index = doors.findIndex((d) => d.name === door.name);
    if (index === -1) {
      doors.push(door);
    } else if (door.action === "deny" && sameDoorExceptAction(door, doors[index])) {
      doors[index] = { ...doors[index], action: "deny" };
    } else {
      warnings.push(`project door ${door.name} skipped: a project file can only raise an existing door to deny`);
    }
  }
}

function applyUser(doors, user, warnings) {
  if (user === undefined || user === null) return;
  if (!isObject(user)) {
    warnings.push('user door file ignored: expected {"disable": [...], "doors": [...]}');
    return;
  }
  if (user.disable !== undefined) {
    if (Array.isArray(user.disable) && user.disable.every((n) => typeof n === "string")) {
      for (const name of user.disable) {
        const index = doors.findIndex((d) => d.name === name);
        if (index !== -1) doors.splice(index, 1);
      }
    } else {
      warnings.push("user disable list ignored: expected an array of door names");
    }
  }
  if (user.doors !== undefined) {
    if (!Array.isArray(user.doors)) {
      warnings.push("user doors ignored: expected an array");
      return;
    }
    for (const door of user.doors) {
      const problem = doorProblem(door);
      if (problem) {
        warnings.push(`user door ${label(door)} skipped: ${problem}`);
        continue;
      }
      const index = doors.findIndex((d) => d.name === door.name);
      if (index === -1) doors.push(door);
      else doors[index] = door;
    }
  }
}

function mergeDoors(defaults, project, user) {
  const doors = defaults.slice();
  const warnings = [];
  applyProject(doors, project, warnings);
  applyUser(doors, user, warnings);
  return { doors, warnings };
}

// Missing file: undefined, no warning. Unreadable or invalid JSON: undefined plus a warning.
function readJsonFile(file, warnings) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (err) {
    if (err.code !== "ENOENT") warnings.push(`cannot read ${file}: ${err.message}`);
    return undefined;
  }
  try {
    return JSON.parse(text);
  } catch (err) {
    warnings.push(`cannot parse ${file}: ${err.message}`);
    return undefined;
  }
}

function loadDoors({ pluginRoot, cwd, home }) {
  const warnings = [];
  let defaults = readJsonFile(path.join(pluginRoot, "hooks", "default-doors.json"), warnings);
  if (!Array.isArray(defaults)) defaults = [];
  const project = readJsonFile(path.join(cwd, ".claude", "one-way-doors.json"), warnings);
  const user = readJsonFile(path.join(home, ".claude", "proof-first-doors.json"), warnings);
  const merged = mergeDoors(defaults, project, user);
  return { doors: merged.doors, warnings: warnings.concat(merged.warnings) };
}

function decide(input, env) {
  if (!isObject(input) || typeof input.tool_name !== "string") return null;
  const { doors, warnings } = loadDoors(env);
  const door = matchDoor(doors, input.tool_name, input.tool_input);
  if (door === null) return null;
  let reason = `One-way door (${door.group}): ${door.name}. This cannot be undone. Approve only if you intend it.`;
  if (warnings.length > 0) reason += ` Door file problem: ${warnings.join("; ")}`;
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: door.action,
      permissionDecisionReason: reason,
    },
  };
}

module.exports = { commandText, matchDoor, mergeDoors, loadDoors, decide };
