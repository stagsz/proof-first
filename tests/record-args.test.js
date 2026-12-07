"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { validate, validateRect, buildArgs, available, parseBlackdetect, isAllBlack } = require("../scripts/lib/record-args.js");

const ok = { title: "Checkout", out: "a.mp4", seconds: 20 };

test("buildArgs returns the exact ffmpeg argument list", () => {
  assert.deepStrictEqual(buildArgs({ rect: { x: 10, y: 20, width: 640, height: 480 }, out: "a.mp4", seconds: 20 }), [
    "-y", "-f", "gdigrab", "-framerate", "15", "-offset_x", "10", "-offset_y", "20",
    "-video_size", "640x480", "-i", "desktop", "-t", "20", "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "a.mp4",
  ]);
});

const good = { x: 0, y: 0, width: 100, height: 80 };
test("validateRect accepts a good rectangle", () => assert.strictEqual(validateRect(good), null));
for (const [name, r, parts] of [
  ["minimised window", { ...good, x: -32000, y: -32000 }, ["minimised"]],
  ["width 1", { ...good, width: 1 }, ["width", "1"]],
  ["height 0", { ...good, height: 0 }, ["height", "0"]],
  ["fractional x", { ...good, x: 1.5 }, ["x", "1.5"]],
  ["missing rect", undefined, ["rect"]],
]) {
  test("validateRect rejects " + name, () => {
    const m = validateRect(r);
    assert.strictEqual(typeof m, "string");
    for (const p of parts) assert.ok(m.includes(p), m);
  });
}

const allBlack = "[blackdetect @ 0x1] black_start:0 black_end:3 black_duration:3\n";
const partBlack = "[blackdetect @ 0x1] black_start:0 black_end:1 black_duration:1\n";
test("parseBlackdetect and isAllBlack", () => {
  assert.deepStrictEqual(parseBlackdetect(allBlack), [{ start: 0, end: 3, duration: 3 }]);
  assert.strictEqual(isAllBlack(parseBlackdetect(allBlack), 3), true);
  assert.strictEqual(isAllBlack(parseBlackdetect(partBlack), 3), false);
  assert.deepStrictEqual(parseBlackdetect("frame=1 fps=0\n"), []);
  assert.strictEqual(isAllBlack([], 3), false);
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
