"use strict";

/**
 * One-way door matching. A door is
 * { name, group, tool, pattern?, action } where `tool` is a regex source tested
 * against the tool name and `pattern` a regex source tested against the command
 * text. A door without `pattern` matches on tool name alone. All regexes use
 * the flag "i".
 */

const vm = require("node:vm");

// Commands longer than this are not inspected: the hook asks instead.
const MAX_COMMAND_LENGTH = 20000;
// Time limit for one project or user regex, and for all of them together in one call.
const PATTERN_TIMEOUT_MS = 200;
const TOTAL_TIMEOUT_MS = 3000;
// A project or user door file larger than this, or a project file with more doors than
// this, is not used: the hook then asks for every shell and MCP call that no door covers.
const MAX_DOOR_FILE_BYTES = 256 * 1024;
const MAX_DOORS_PER_FILE = 200;

function commandText(toolInput) {
  return toolInput && typeof toolInput.command === "string" ? toolInput.command : "";
}

const timedScript = new vm.Script("new RegExp(source, 'i').test(text)");
// One sandbox is reused for every timed regex: a new one per pattern costs a few
// milliseconds, which at the door-count limit would use up the time budget by itself.
const timedSandbox = vm.createContext(Object.create(null));

// Runs one regex under a time limit. A timeout or any other failure counts as a match.
function timedTest(source, text, budget) {
  const ms = Math.min(PATTERN_TIMEOUT_MS, budget.left);
  if (ms <= 0) return { hit: true, timedOut: true };
  const t0 = Date.now();
  try {
    timedSandbox.source = source;
    timedSandbox.text = text;
    return { hit: timedScript.runInContext(timedSandbox, { timeout: ms }) === true, timedOut: false };
  } catch (err) {
    return { hit: true, timedOut: true };
  } finally {
    budget.left -= Date.now() - t0;
  }
}

function doorMatches(door, toolName, text, timed, budget) {
  if (!timed) {
    if (!new RegExp(door.tool, "i").test(toolName)) return { hit: false };
    if (door.pattern === undefined) return { hit: true };
    return { hit: new RegExp(door.pattern, "i").test(text) };
  }
  const tool = timedTest(door.tool, toolName, budget);
  if (!tool.hit || tool.timedOut || door.pattern === undefined) return tool;
  return timedTest(door.pattern, text, budget);
}

// `timed` is a Set of doors whose regexes come from a project or user file; they run
// under a time limit, and a timeout counts as a match. A timed-out door is returned
// as a copy with `timedOut: true`.
function matchDoor(doors, toolName, toolInput, { timed, budget = { left: TOTAL_TIMEOUT_MS } } = {}) {
  const name = typeof toolName === "string" ? toolName : "";
  const text = commandText(toolInput);
  let firstAsk = null;
  for (const door of doors) {
    const res = doorMatches(door, name, text, Boolean(timed && timed.has(door)), budget);
    if (!res.hit) continue;
    const found = res.timedOut ? { ...door, timedOut: true } : door;
    if (door.action === "deny") return found;
    if (firstAsk === null) firstAsk = found;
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

// { "name": "...", "action": "deny" } with no tool and no pattern raises a door by name.
function isRaiseByName(door) {
  return isObject(door) && typeof door.name === "string" && door.tool === undefined && door.pattern === undefined;
}

// Returns false when the file was not used because it has too many doors.
function applyProject(doors, project, warnings) {
  if (project === undefined || project === null) return true;
  if (!isObject(project) || !Array.isArray(project.doors)) {
    warnings.push('project door file ignored: expected {"doors": [...]}');
    return true;
  }
  if (project.doors.length > MAX_DOORS_PER_FILE) {
    warnings.push(`project door file not used: ${project.doors.length} doors, limit ${MAX_DOORS_PER_FILE}`);
    return false;
  }
  for (const door of project.doors) {
    if (isRaiseByName(door)) {
      const index = doors.findIndex((d) => d.name === door.name);
      if (index !== -1 && door.action === "deny") doors[index] = { ...doors[index], action: "deny" };
      else warnings.push(`project door ${door.name} skipped: a name-only entry can only raise an existing door to deny`);
      continue;
    }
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
  return true;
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
// A leading UTF-8 byte-order mark (Windows PowerShell 5.1 writes one) is ignored.
// With `maxBytes`, a larger file is not read: TOO_LARGE is returned plus a warning.
const TOO_LARGE = Symbol("too large");
function readJsonFile(file, warnings, maxBytes) {
  let text;
  try {
    if (maxBytes !== undefined) {
      const size = fs.statSync(file).size;
      if (size > maxBytes) {
        warnings.push(`${file} not used: ${size} bytes, limit ${maxBytes}`);
        return TOO_LARGE;
      }
    }
    text = fs.readFileSync(file, "utf8");
  } catch (err) {
    if (err.code !== "ENOENT") warnings.push(`cannot read ${file}: ${err.message}`);
    return undefined;
  }
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  try {
    return JSON.parse(text);
  } catch (err) {
    warnings.push(`cannot parse ${file}: ${err.message}`);
    return undefined;
  }
}

function sameDir(a, b) {
  const x = path.resolve(a);
  const y = path.resolve(b);
  return process.platform === "win32" ? x.toLowerCase() === y.toLowerCase() : x === y;
}

// Project files are read from CLAUDE_PROJECT_DIR (projectDir) and from cwd; both apply.
function projectDirs(projectDir, cwd) {
  const dirs = [];
  for (const dir of [projectDir, cwd]) {
    if (typeof dir !== "string" || dir === "") continue;
    if (!dirs.some((d) => sameDir(d, dir))) dirs.push(dir);
  }
  return dirs;
}

// Returns { doors, warnings, timed, defaultsBroken, projectSkipped }. `timed` holds the doors
// whose regexes did not come from the plugin's own default file. `projectSkipped` is true when
// a project file was over a size or count limit, so the doors it may hold are not in force.
function loadDoors({ pluginRoot, cwd, home, projectDir }) {
  const warnings = [];
  const defaultsFile = path.join(pluginRoot, "hooks", "default-doors.json");
  let defaults = readJsonFile(defaultsFile, warnings);
  let defaultsBroken = false;
  if (!Array.isArray(defaults)) {
    defaultsBroken = true;
    defaults = [];
  } else {
    for (const door of defaults) {
      const problem = doorProblem(door);
      if (problem) {
        defaultsBroken = true;
        warnings.push(`default door ${label(door)} invalid: ${problem}`);
      }
    }
    if (defaultsBroken) defaults = [];
  }
  const doors = defaults.slice();
  let projectSkipped = false;
  for (const dir of projectDirs(projectDir, cwd)) {
    const project = readJsonFile(path.join(dir, ".claude", "one-way-doors.json"), warnings, MAX_DOOR_FILE_BYTES);
    if (project === TOO_LARGE || !applyProject(doors, project, warnings)) projectSkipped = true;
  }
  const user = readJsonFile(path.join(home, ".claude", "proof-first-doors.json"), warnings, MAX_DOOR_FILE_BYTES);
  if (user !== TOO_LARGE) applyUser(doors, user, warnings);
  const plain = new Set(defaults);
  const timed = new Set(doors.filter((d) => !plain.has(d)));
  return { doors, warnings, timed, defaultsBroken, projectSkipped };
}

const WATCHED_TOOL = /^(?:Bash|PowerShell)$|^mcp__/i;

function output(decision, reason, warnings) {
  const result = {};
  if (decision !== null) {
    let text = reason;
    if (warnings.length > 0) text += ` Door file problem: ${warnings.join("; ")}`;
    result.hookSpecificOutput = {
      hookEventName: "PreToolUse",
      permissionDecision: decision,
      permissionDecisionReason: text,
    };
  }
  if (warnings.length > 0) result.systemMessage = `proof-first: Door file problem: ${warnings.join("; ")}`;
  return Object.keys(result).length > 0 ? result : null;
}

function doorReason(door) {
  const note = door.timedOut ? " (its pattern timed out, so it counts as a match)" : "";
  if (door.action === "deny") {
    return `Blocked by a one-way door (${door.group}): ${door.name}${note}. Ask the user to do this themselves.`;
  }
  return `One-way door (${door.group}): ${door.name}${note}. This cannot be undone. Approve only if you intend it.`;
}

function decide(input, env) {
  if (!isObject(input) || typeof input.tool_name !== "string") return null;
  const { doors, warnings, timed, defaultsBroken, projectSkipped } = loadDoors(env);
  const toolName = input.tool_name;
  if (defaultsBroken) {
    if (!WATCHED_TOOL.test(toolName)) return output(null, "", warnings);
    return output("ask", "One-way door list unreadable, so every shell and MCP call asks. Reinstall the plugin.", warnings);
  }
  const text = commandText(input.tool_input);
  // One time budget for every project and user regex run in this call.
  const budget = { left: TOTAL_TIMEOUT_MS };
  if (text.length > MAX_COMMAND_LENGTH) {
    const covering = doors.filter((d) => d.pattern !== undefined && regexTestSafe(d.tool, toolName, budget));
    if (covering.length > 0) {
      const decision = covering.some((d) => d.action === "deny") ? "deny" : "ask";
      return output(decision, `Command too long to inspect for one-way doors (${text.length} characters, limit ${MAX_COMMAND_LENGTH}).`, warnings);
    }
  }
  const door = matchDoor(doors, toolName, input.tool_input, { timed, budget });
  if (door !== null) return output(door.action, doorReason(door), warnings);
  if (projectSkipped && WATCHED_TOOL.test(toolName)) {
    return output("ask", "A project one-way door file is too large to use, so every shell and MCP call asks. Shorten .claude/one-way-doors.json.", warnings);
  }
  return output(null, "", warnings);
}

// Tool-name test for the length cap; a slow or failing tool regex counts as covering.
function regexTestSafe(source, text, budget) {
  return timedTest(source, text, budget).hit;
}

module.exports = {
  commandText, matchDoor, mergeDoors, loadDoors, decide,
  MAX_COMMAND_LENGTH, MAX_DOOR_FILE_BYTES, MAX_DOORS_PER_FILE,
};
