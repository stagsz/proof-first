"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { decide, loadDoors, mergeDoors, matchDoor, MAX_COMMAND_LENGTH } = require("../hooks/lib/doors.js");

const pluginRoot = path.resolve(__dirname, "..");
const defaults = require("../hooks/default-doors.json");

function tmp(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}
function writeDoors(dir, file, text) {
  fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(dir, ".claude", file), text);
}
function withDirs(fn) {
  const root = tmp("pf-proj-");
  const home = tmp("pf-home-");
  try {
    return fn({ root, home });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(home, { recursive: true, force: true });
  }
}
const bash = (command) => ({ tool_name: "Bash", tool_input: { command } });
const denyDoor = { name: "no-make-deploy", group: "publishing", tool: "^Bash$", pattern: "make\\s+deploy", action: "deny" };

test("project file is found through CLAUDE_PROJECT_DIR when cwd is a subdirectory", () => withDirs(({ root, home }) => {
  writeDoors(root, "one-way-doors.json", JSON.stringify({ doors: [denyDoor] }));
  const sub = path.join(root, "src", "deep");
  fs.mkdirSync(sub, { recursive: true });
  const out = decide(bash("make deploy"), { pluginRoot, cwd: sub, home, projectDir: root });
  assert.strictEqual(out.hookSpecificOutput.permissionDecision, "deny");
}));

test("project file from cwd still applies when CLAUDE_PROJECT_DIR is unset", () => withDirs(({ root, home }) => {
  writeDoors(root, "one-way-doors.json", JSON.stringify({ doors: [denyDoor] }));
  const out = decide(bash("make deploy"), { pluginRoot, cwd: root, home, projectDir: undefined });
  assert.strictEqual(out.hookSpecificOutput.permissionDecision, "deny");
}));

test("project files in both CLAUDE_PROJECT_DIR and cwd are both applied", () => withDirs(({ root, home }) => {
  const sub = path.join(root, "pkg");
  writeDoors(root, "one-way-doors.json", JSON.stringify({ doors: [denyDoor] }));
  writeDoors(sub, "one-way-doors.json", JSON.stringify({ doors: [{ ...denyDoor, name: "no-make-clean", pattern: "make\\s+clean" }] }));
  const env = { pluginRoot, cwd: sub, home, projectDir: root };
  assert.strictEqual(decide(bash("make deploy"), env).hookSpecificOutput.permissionDecision, "deny");
  assert.strictEqual(decide(bash("make clean"), env).hookSpecificOutput.permissionDecision, "deny");
  assert.strictEqual(loadDoors(env).warnings.length, 0);
}));

test("same directory as project dir and cwd is read once", () => withDirs(({ root, home }) => {
  writeDoors(root, "one-way-doors.json", JSON.stringify({ doors: [denyDoor] }));
  const res = loadDoors({ pluginRoot, cwd: root, home, projectDir: root + path.sep });
  assert.strictEqual(res.doors.filter((d) => d.name === denyDoor.name).length, 1);
  assert.deepStrictEqual(res.warnings, []);
}));

test("door files with a UTF-8 byte-order mark are read", () => withDirs(({ root, home }) => {
  writeDoors(root, "one-way-doors.json", "﻿" + JSON.stringify({ doors: [denyDoor] }));
  writeDoors(home, "proof-first-doors.json", "﻿" + JSON.stringify({ disable: ["git-push"] }));
  const env = { pluginRoot, cwd: root, home };
  assert.deepStrictEqual(loadDoors(env).warnings, []);
  assert.strictEqual(decide(bash("make deploy"), env).hookSpecificOutput.permissionDecision, "deny");
  assert.strictEqual(decide(bash("git push"), env), null);
}));

test("a broken door file is reported even when no door matches", () => withDirs(({ root, home }) => {
  writeDoors(root, "one-way-doors.json", "{bad");
  const out = decide(bash("ls"), { pluginRoot, cwd: root, home });
  assert.ok(out !== null);
  assert.strictEqual(out.hookSpecificOutput, undefined);
  assert.match(out.systemMessage, /Door file problem/);
  assert.match(out.systemMessage, /one-way-doors\.json/);
}));

test("deny reason does not invite approval", () => withDirs(({ root, home }) => {
  writeDoors(root, "one-way-doors.json", JSON.stringify({ doors: [denyDoor] }));
  const reason = decide(bash("make deploy"), { pluginRoot, cwd: root, home }).hookSpecificOutput.permissionDecisionReason;
  assert.doesNotMatch(reason, /Approve/);
  assert.match(reason, /Blocked/);
  assert.match(reason, /no-make-deploy/);
}));

test("a project raise by name alone survives a changed default pattern", () => {
  const res = mergeDoors(defaults, { doors: [{ name: "git-push", action: "deny" }] }, undefined);
  const door = res.doors.find((d) => d.name === "git-push");
  assert.strictEqual(door.action, "deny");
  assert.strictEqual(door.pattern, defaults.find((d) => d.name === "git-push").pattern);
  assert.deepStrictEqual(res.warnings, []);
});

test("a name-only project entry can not lower or invent a door", () => {
  const res = mergeDoors(defaults, { doors: [{ name: "git-push", action: "ask" }, { name: "nothing", action: "deny" }] }, undefined);
  assert.deepStrictEqual(res.doors, defaults);
  assert.strictEqual(res.warnings.length, 2);
});

test("user disable with non-string entries is ignored with a warning", () => {
  const res = mergeDoors(defaults, undefined, { disable: ["git-push", 5] });
  assert.ok(res.doors.find((d) => d.name === "git-push"));
  assert.strictEqual(res.warnings.length, 1);
});

test("unreadable default door list asks for every shell and MCP call", () => withDirs(({ root, home }) => {
  const badRoot = tmp("pf-plugin-");
  try {
    fs.mkdirSync(path.join(badRoot, "hooks"));
    fs.writeFileSync(path.join(badRoot, "hooks", "default-doors.json"), "[{bad");
    const env = { pluginRoot: badRoot, cwd: root, home };
    for (const input of [bash("ls"), { tool_name: "PowerShell", tool_input: { command: "dir" } }, { tool_name: "mcp__x__get" }]) {
      const out = decide(input, env).hookSpecificOutput;
      assert.strictEqual(out.permissionDecision, "ask");
      assert.match(out.permissionDecisionReason, /door list unreadable/);
    }
    assert.strictEqual(decide({ tool_name: "Read" }, env).hookSpecificOutput, undefined);
  } finally {
    fs.rmSync(badRoot, { recursive: true, force: true });
  }
}));

test("an invalid default door makes the list unreadable", () => withDirs(({ root, home }) => {
  const badRoot = tmp("pf-plugin-");
  try {
    fs.mkdirSync(path.join(badRoot, "hooks"));
    fs.writeFileSync(path.join(badRoot, "hooks", "default-doors.json"),
      JSON.stringify([{ name: "x", group: "deleting", tool: "^Bash$", pattern: "(", action: "ask" }]));
    const out = decide(bash("ls"), { pluginRoot: badRoot, cwd: root, home }).hookSpecificOutput;
    assert.strictEqual(out.permissionDecision, "ask");
    assert.match(out.permissionDecisionReason, /door list unreadable/);
  } finally {
    fs.rmSync(badRoot, { recursive: true, force: true });
  }
}));

test("a command over the length cap asks", () => withDirs(({ root, home }) => {
  const out = decide(bash("echo " + "a".repeat(MAX_COMMAND_LENGTH)), { pluginRoot, cwd: root, home }).hookSpecificOutput;
  assert.strictEqual(out.permissionDecision, "ask");
  assert.match(out.permissionDecisionReason, /too long to inspect/);
}));

test("a command over the length cap is denied when a deny door covers the tool", () => withDirs(({ root, home }) => {
  writeDoors(root, "one-way-doors.json", JSON.stringify({ doors: [{ name: "git-push", action: "deny" }] }));
  const out = decide(bash("echo " + "a".repeat(MAX_COMMAND_LENGTH)), { pluginRoot, cwd: root, home }).hookSpecificOutput;
  assert.strictEqual(out.permissionDecision, "deny");
}));

test("a catastrophic project pattern times out and counts as a match", () => withDirs(({ root, home }) => {
  const slow = { name: "slow", group: "deleting", tool: "^Bash$", pattern: "(a+)+$", action: "ask" };
  writeDoors(root, "one-way-doors.json", JSON.stringify({ doors: [slow] }));
  const t0 = Date.now();
  const out = decide(bash("a".repeat(40) + "!"), { pluginRoot, cwd: root, home }).hookSpecificOutput;
  assert.ok(Date.now() - t0 < 3000, "timed out pattern took too long");
  assert.strictEqual(out.permissionDecision, "ask");
  assert.match(out.permissionDecisionReason, /slow/);
  assert.match(out.permissionDecisionReason, /timed out/);
}));

test("a timed-out deny door denies", () => {
  const slow = { name: "slow", group: "deleting", tool: "^Bash$", pattern: "(a+)+$", action: "deny" };
  const door = matchDoor([slow], "Bash", { command: "a".repeat(40) + "!" }, { timed: new Set([slow]) });
  assert.strictEqual(door.action, "deny");
  assert.strictEqual(door.timedOut, true);
});

test("many slow project doors still finish well inside the hook timeout", () => {
  const slow = [];
  for (let i = 0; i < 40; i++) slow.push({ name: `slow${i}`, group: "deleting", tool: "^Bash$", pattern: "(a+)+$", action: "ask" });
  const t0 = Date.now();
  const door = matchDoor(slow, "Bash", { command: "a".repeat(40) + "!" }, { timed: new Set(slow) });
  assert.ok(Date.now() - t0 < 5000);
  assert.ok(door !== null);
});

const { MAX_DOOR_FILE_BYTES, MAX_DOORS_PER_FILE } = require("../hooks/lib/doors.js");

function manyDoors(count) {
  const doors = [];
  for (let i = 0; i < count; i++) doors.push({ ...denyDoor, name: `door-${i}`, pattern: `make +target${i}$` });
  return doors;
}

test("a project file at the door-count limit is used", () => withDirs(({ root, home }) => {
  writeDoors(root, "one-way-doors.json", JSON.stringify({ doors: manyDoors(MAX_DOORS_PER_FILE) }));
  const env = { pluginRoot, cwd: root, home };
  assert.strictEqual(decide(bash("make target7"), env).hookSpecificOutput.permissionDecision, "deny");
  assert.strictEqual(decide(bash("echo hello"), env), null);
}));

test("a project file over the door-count limit is not used and shell calls ask", () => withDirs(({ root, home }) => {
  writeDoors(root, "one-way-doors.json", JSON.stringify({ doors: manyDoors(MAX_DOORS_PER_FILE + 1) }));
  const env = { pluginRoot, cwd: root, home };
  const res = loadDoors(env);
  assert.strictEqual(res.projectSkipped, true);
  assert.strictEqual(res.doors.length, defaults.length);
  const out = decide(bash("echo hello"), env);
  assert.strictEqual(out.hookSpecificOutput.permissionDecision, "ask");
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /too large/);
  assert.match(out.systemMessage, new RegExp(`limit ${MAX_DOORS_PER_FILE}`));
}));

test("a project file over the size limit is not read and shell calls ask", () => withDirs(({ root, home }) => {
  const big = JSON.stringify({ doors: [denyDoor], pad: "x".repeat(MAX_DOOR_FILE_BYTES) });
  writeDoors(root, "one-way-doors.json", big);
  const env = { pluginRoot, cwd: root, home };
  const t0 = Date.now();
  const out = decide(bash("echo hello"), env);
  assert.ok(Date.now() - t0 < 2000);
  assert.strictEqual(out.hookSpecificOutput.permissionDecision, "ask");
  assert.match(out.systemMessage, new RegExp(`limit ${MAX_DOOR_FILE_BYTES}`));
}));

test("an oversized project file does not make unwatched tools ask, and default doors still apply", () => withDirs(({ root, home }) => {
  writeDoors(root, "one-way-doors.json", JSON.stringify({ doors: manyDoors(MAX_DOORS_PER_FILE + 1) }));
  const env = { pluginRoot, cwd: root, home };
  const read = decide({ tool_name: "Read", tool_input: { file_path: "a.txt" } }, env);
  assert.strictEqual(read.hookSpecificOutput, undefined);
  const plain = loadDoors({ pluginRoot, cwd: home, home });
  const first = defaults.find((d) => d.action === "deny") || defaults[0];
  assert.ok(plain.doors.includes(first) || plain.doors.some((d) => d.name === first.name));
}));

test("an oversized user file is not used and does not disable doors", () => withDirs(({ root, home }) => {
  const big = JSON.stringify({ disable: defaults.map((d) => d.name), pad: "x".repeat(MAX_DOOR_FILE_BYTES) });
  writeDoors(home, "proof-first-doors.json", big);
  const res = loadDoors({ pluginRoot, cwd: root, home });
  assert.strictEqual(res.doors.length, defaults.length);
  assert.strictEqual(res.projectSkipped, false);
  assert.strictEqual(res.warnings.length, 1);
}));

test("the tool-name checks for an over-length command share one time budget", () => withDirs(({ root, home }) => {
  const doors = [];
  for (let i = 0; i < 60; i++) doors.push({ name: `slowtool${i}`, group: "deleting", tool: "^(a+)+$", pattern: "x", action: "ask" });
  writeDoors(root, "one-way-doors.json", JSON.stringify({ doors }));
  const input = { tool_name: "a".repeat(40) + "!", tool_input: { command: "b".repeat(MAX_COMMAND_LENGTH + 1) } };
  const t0 = Date.now();
  const out = decide(input, { pluginRoot, cwd: root, home });
  const took = Date.now() - t0;
  assert.ok(took < 6000, `took ${took} ms`);
  assert.strictEqual(out.hookSpecificOutput.permissionDecision, "ask");
}));
