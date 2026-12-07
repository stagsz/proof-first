"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const script = path.resolve(__dirname, "..", "hooks", "one-way-door.js");

function run(stdinFor, setup) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "pf-cwd-"));
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "pf-home-"));
  try {
    if (setup) setup({ cwd, home });
    const res = spawnSync(process.execPath, [script], {
      input: stdinFor(cwd),
      encoding: "utf8",
      env: { ...process.env, USERPROFILE: home, HOME: home },
    });
    return res;
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
    fs.rmSync(home, { recursive: true, force: true });
  }
}

const call = (command) => (cwd) => JSON.stringify({ tool_name: "Bash", tool_input: { command }, cwd });
const writeJson = (dir, file, text) => {
  fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(dir, ".claude", file), text);
};

test("door command asks", () => {
  const res = run(call("rm -rf x"));
  assert.strictEqual(res.status, 0);
  const out = JSON.parse(res.stdout).hookSpecificOutput;
  assert.strictEqual(out.hookEventName, "PreToolUse");
  assert.strictEqual(out.permissionDecision, "ask");
  assert.match(out.permissionDecisionReason, /delete-recursive-bash/);
});

test("safe command is silent", () => {
  const res = run(call("ls"));
  assert.strictEqual(res.status, 0);
  assert.strictEqual(res.stdout, "");
});

test("empty stdin", () => {
  const res = run(() => "");
  assert.strictEqual(res.status, 0);
  assert.strictEqual(res.stdout, "");
});

test("non-JSON stdin", () => {
  const res = run(() => "not json");
  assert.strictEqual(res.status, 0);
  assert.strictEqual(res.stdout, "");
});

test("no command field", () => {
  const res = run(() => JSON.stringify({ tool_name: "Bash", tool_input: {} }));
  assert.strictEqual(res.status, 0);
  assert.strictEqual(res.stdout, "");
});

test("broken project file keeps defaults", () => {
  const res = run(call("rm -rf x"), ({ cwd }) => writeJson(cwd, "one-way-doors.json", "{bad"));
  assert.strictEqual(res.status, 0);
  const out = JSON.parse(res.stdout).hookSpecificOutput;
  assert.strictEqual(out.permissionDecision, "ask");
  assert.match(out.permissionDecisionReason, /Door file problem/);
});

test("project deny blocks", () => {
  const defaults = require("../hooks/default-doors.json");
  const gitPush = defaults.find((d) => d.name === "git-push");
  const res = run(call("git push"), ({ cwd }) =>
    writeJson(cwd, "one-way-doors.json", JSON.stringify({ doors: [{ ...gitPush, action: "deny" }] })));
  assert.strictEqual(res.status, 0);
  assert.strictEqual(JSON.parse(res.stdout).hookSpecificOutput.permissionDecision, "deny");
});

test("user disable allows", () => {
  const res = run(call("git push"), ({ home }) =>
    writeJson(home, "proof-first-doors.json", JSON.stringify({ disable: ["git-push"] })));
  assert.strictEqual(res.status, 0);
  assert.strictEqual(res.stdout, "");
});
