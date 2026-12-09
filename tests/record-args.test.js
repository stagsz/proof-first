"use strict";
const test = require("node:test");
const assert = require("node:assert");
const {
  validate, validateRect, buildArgs, available, parseBlackdetect, isAllBlack, parseArgs, parseDuration, ffmpegExitCode, FFMPEG_FAILED,
} = require("../scripts/lib/record-args.js");

const ok = { title: "Checkout", out: "a.mp4", seconds: 20 };

test("buildArgs returns the exact ffmpeg argument list", () => {
  assert.deepStrictEqual(buildArgs({ rect: { x: 10, y: 20, width: 640, height: 480 }, out: "a.mp4", seconds: 20 }), [
    "-nostdin", "-y", "-f", "gdigrab", "-framerate", "15", "-offset_x", "10", "-offset_y", "20",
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

test("parseArgs reads flag values", () => {
  assert.deepStrictEqual(parseArgs(["--title", "T", "--out", "a.mp4", "--seconds", "5"]),
    { title: "T", out: "a.mp4", rawSeconds: "5", error: null });
});

test("parseArgs does not let a flag swallow the next flag", () => {
  const r = parseArgs(["--title", "--out", "a.mp4", "--seconds", "5"]);
  assert.match(r.error, /--title/);
  assert.match(r.error, /value/);
});

test("validate prints the raw text of a non-numeric seconds value", () => {
  const msg = validate({ ...ok, seconds: Number("abc"), rawSeconds: "abc" });
  assert.match(msg, /"abc"/);
  assert.doesNotMatch(msg, /null/);
});

test("parseDuration reads the duration ffmpeg reports", () => {
  assert.strictEqual(parseDuration("  Duration: 00:01:02.50, start: 0.000000, bitrate: 5 kb/s"), 62.5);
  assert.strictEqual(parseDuration("no duration here"), null);
});

test("isAllBlack compares with the measured duration", () => {
  const black = [{ start: 0, end: 2.0, duration: 2.0 }];
  assert.strictEqual(isAllBlack(black, 2.0), true);
  assert.strictEqual(isAllBlack(black, 5), false);
});

test("any ffmpeg failure maps to one documented exit code", () => {
  assert.strictEqual(FFMPEG_FAILED, 4);
  for (const s of [1, 2, 3, 255, null]) assert.strictEqual(ffmpegExitCode(s), 4);
  assert.strictEqual(ffmpegExitCode(0), 0);
});

const { findOnPath, powershellPath } = require("../scripts/lib/record-args.js");
// Windows paths are written with "/" here and converted, so the test text has no escapes.
const w = (s) => s.split("/").join(String.fromCharCode(92));
const winFiles = (list) => (f) => list.map((x) => w(x).toLowerCase()).includes(f.toLowerCase());

test("findOnPath skips the working directory and relative PATH entries on Windows", () => {
  const exists = winFiles(["C:/proj/ffmpeg.exe", "C:/proj/tools/ffmpeg.exe", "C:/bin/ffmpeg.exe"]);
  const found = findOnPath("ffmpeg", {
    pathVar: w('.;;tools;C:/PROJ/;C:tools;/proj;"C:/bin"'), cwd: w("c:/proj"), platform: "win32", exists,
  });
  assert.strictEqual(found, w("C:/bin/ffmpeg.exe"));
});

test("findOnPath returns null when only the working directory holds the program", () => {
  const exists = winFiles(["C:/proj/ffmpeg.exe"]);
  const cwd = w("C:/proj");
  assert.strictEqual(findOnPath("ffmpeg", { pathVar: w("C:/proj;."), cwd, platform: "win32", exists }), null);
  assert.strictEqual(findOnPath("ffmpeg", { pathVar: "C:/proj", cwd, platform: "win32", exists }), null);
  assert.strictEqual(findOnPath("ffmpeg", { pathVar: "", cwd, platform: "win32", exists }), null);
  assert.strictEqual(findOnPath("ffmpeg", { pathVar: undefined, cwd, platform: "win32", exists }), null);
});

test("findOnPath takes the first absolute PATH folder that has the program", () => {
  const exists = winFiles(["D:/b/ffmpeg.exe", "//srv/share/ffmpeg.exe"]);
  const pathVar = w("C:/a;D:/b;//srv/share");
  assert.strictEqual(findOnPath("ffmpeg", { pathVar, cwd: w("C:/proj"), platform: "win32", exists }), w("D:/b/ffmpeg.exe"));
});

test("findOnPath on other platforms uses ':' and skips the working directory", () => {
  const exists = (f) => ["/proj/ffmpeg", "/usr/bin/ffmpeg"].includes(f);
  assert.strictEqual(findOnPath("ffmpeg", { pathVar: ".:/proj:bin:/usr/bin", cwd: "/proj", platform: "linux", exists }), "/usr/bin/ffmpeg");
});

test("powershellPath is absolute and under the Windows folder", () => {
  assert.strictEqual(powershellPath({ SystemRoot: w("D:/Win") }), w("D:/Win/System32/WindowsPowerShell/v1.0/powershell.exe"));
  assert.strictEqual(powershellPath({}), w("C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe"));
});
