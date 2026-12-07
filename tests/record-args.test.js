"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { validate, buildArgs, available } = require("../scripts/lib/record-args.js");

const ok = { title: "Checkout", out: "a.mp4", seconds: 20 };

test("buildArgs returns the exact ffmpeg argument list", () => {
  assert.deepStrictEqual(buildArgs(ok), [
    "-y", "-f", "gdigrab", "-framerate", "15", "-i", "title=Checkout",
    "-t", "20", "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "a.mp4",
  ]);
});

const rows = [
  ["seconds 0", { ...ok, seconds: 0 }, ["seconds", "0"]],
  ["seconds 301", { ...ok, seconds: 301 }, ["seconds", "301"]],
  ["seconds fraction", { ...ok, seconds: 2.5 }, ["seconds", "2.5"]],
  ["empty title", { ...ok, title: "" }, ["title"]],
  ["desktop title", { ...ok, title: "desktop" }, ["title", "desktop"]],
  ["wrong extension", { ...ok, out: "a.avi" }, ["out", "a.avi"]],
];
for (const [name, input, parts] of rows) {
  test(`validate rejects ${name}`, () => {
    const msg = validate(input);
    assert.strictEqual(typeof msg, "string");
    for (const p of parts) assert.ok(msg.includes(p), `${msg} should include ${p}`);
  });
}

test("validate accepts valid input", () => {
  assert.strictEqual(validate(ok), null);
});

test("available only on win32 with ffmpeg", () => {
  assert.strictEqual(available({ platform: "linux", hasFfmpeg: true }).ok, false);
  assert.strictEqual(available({ platform: "win32", hasFfmpeg: false }).ok, false);
  const r = available({ platform: "win32", hasFfmpeg: true });
  assert.strictEqual(r.ok, true);
  assert.ok(r.reason.length > 0);
});
