"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const script = path.join(__dirname, "..", "scripts", "record.js");
function run(args) {
  return spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
}

test("empty title exits 2 and writes no file", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rec-"));
  const out = path.join(dir, "sub", "a.mp4");
  try {
    const r = run(["--title", "", "--out", out, "--seconds", "5"]);
    assert.strictEqual(r.status, 2);
    assert.ok(r.stderr.includes("title"));
    assert.strictEqual(fs.existsSync(out), false);
    assert.strictEqual(fs.existsSync(path.dirname(out)), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("seconds 999 exits 2", () => {
  const r = run(["--title", "X", "--out", "a.mp4", "--seconds", "999"]);
  assert.strictEqual(r.status, 2);
  assert.ok(r.stderr.includes("999"));
  assert.strictEqual(fs.existsSync("a.mp4"), false);
});

test("--check exits 0 or 1 and prints one non-empty line", () => {
  const r = run(["--check"]);
  assert.ok(r.status === 0 || r.status === 1);
  const lines = r.stdout.split("\n").filter((l) => l.trim() !== "");
  assert.strictEqual(lines.length, 1);
});

test("title matching no window exits 2 and writes no file", { skip: process.platform !== "win32" }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rec-"));
  const out = path.join(dir, "sub", "a.mp4");
  try {
    const r = run(["--title", "No such window 7f3a9", "--out", out, "--seconds", "3"]);
    assert.strictEqual(r.status, 2);
    assert.ok(r.stderr.includes("No such window 7f3a9"));
    assert.strictEqual(fs.existsSync(path.dirname(out)), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a flag without a value exits 2 and names the flag", () => {
  const r = run(["--title", "--out", "a.mp4", "--seconds", "5"]);
  assert.strictEqual(r.status, 2);
  assert.ok(r.stderr.includes("--title"));
});

test("non-numeric seconds is reported with its raw text", () => {
  const r = run(["--title", "X", "--out", "a.mp4", "--seconds", "abc"]);
  assert.strictEqual(r.status, 2);
  assert.ok(r.stderr.includes('"abc"'));
});
