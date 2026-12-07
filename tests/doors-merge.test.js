"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { mergeDoors } = require("../hooks/lib/doors.js");
const defaults = require("../hooks/default-doors.json");

const find = (res, name) => res.doors.find((d) => d.name === name);
const gitPush = defaults.find((d) => d.name === "git-push");

test("project adds a door", () => {
  const door = { name: "deploy-prod", group: "publishing", tool: "^Bash$", pattern: "deploy --prod", action: "ask" };
  const res = mergeDoors(defaults, { doors: [door] }, undefined);
  assert.deepStrictEqual(find(res, "deploy-prod"), door);
  assert.deepStrictEqual(res.warnings, []);
  assert.strictEqual(res.doors.length, defaults.length + 1);
});

test("project raises a default to deny", () => {
  const res = mergeDoors(defaults, { doors: [{ ...gitPush, action: "deny" }] }, undefined);
  assert.strictEqual(find(res, "git-push").action, "deny");
  assert.strictEqual(find(res, "git-push").pattern, gitPush.pattern);
  assert.deepStrictEqual(res.warnings, []);
});

test("project cannot lower or change a default", () => {
  const res = mergeDoors(defaults, { doors: [{ ...gitPush, action: "ask", pattern: "never-matches" }] }, undefined);
  assert.deepStrictEqual(find(res, "git-push"), gitPush);
  assert.strictEqual(res.warnings.length, 1);
  assert.match(res.warnings[0], /git-push/);
});

test("project cannot allow", () => {
  const door = { name: "loose", group: "deleting", tool: "^Bash$", pattern: "x", action: "allow" };
  const res = mergeDoors(defaults, { doors: [door] }, undefined);
  assert.strictEqual(find(res, "loose"), undefined);
  assert.strictEqual(res.warnings.length, 1);
  assert.match(res.warnings[0], /loose/);
  assert.match(res.warnings[0], /allow/);
});

test("project invalid regex", () => {
  const door = { name: "bad", group: "deleting", tool: "^Bash$", pattern: "(", action: "ask" };
  const res = mergeDoors(defaults, { doors: [door] }, undefined);
  assert.strictEqual(find(res, "bad"), undefined);
  assert.strictEqual(res.warnings.length, 1);
  assert.deepStrictEqual(res.doors, defaults);
  assert.strictEqual(res.doors.length, defaults.length);
});

test("project wrong shape", () => {
  const res = mergeDoors(defaults, [1, 2], undefined);
  assert.strictEqual(res.warnings.length, 1);
  assert.deepStrictEqual(res.doors, defaults);
});

test("user disables a default", () => {
  const res = mergeDoors(defaults, undefined, { disable: ["git-push"] });
  assert.strictEqual(find(res, "git-push"), undefined);
  assert.strictEqual(res.doors.length, defaults.length - 1);
  assert.deepStrictEqual(res.warnings, []);
});

test("user replaces a default", () => {
  const res = mergeDoors(defaults, undefined, { doors: [{ ...gitPush, action: "deny" }] });
  assert.strictEqual(find(res, "git-push").action, "deny");
  assert.strictEqual(res.doors.length, defaults.length);
});

test("user can disable a project door", () => {
  const door = { name: "deploy-prod", group: "publishing", tool: "^Bash$", pattern: "deploy", action: "ask" };
  const res = mergeDoors(defaults, { doors: [door] }, { disable: ["deploy-prod"] });
  assert.strictEqual(find(res, "deploy-prod"), undefined);
});

test("user door with invalid regex is skipped with a warning", () => {
  const door = { name: "bad", group: "deleting", tool: "(", action: "ask" };
  const res = mergeDoors(defaults, undefined, { doors: [door] });
  assert.deepStrictEqual(res.doors, defaults);
  assert.strictEqual(res.warnings.length, 1);
});

test("project disable is ignored", () => {
  const res = mergeDoors(defaults, { disable: ["git-push"], doors: [] }, undefined);
  assert.ok(find(res, "git-push"));
});
