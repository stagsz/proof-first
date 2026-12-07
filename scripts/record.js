"use strict";

// Records one window to an mp4 with ffmpeg (gdigrab). No shell is used.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { validate, buildArgs, available } = require("./lib/record-args.js");

function arg(argv, name) {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

function main(argv) {
  if (argv.includes("--check")) {
    const probe = spawnSync("ffmpeg", ["-version"], { stdio: "ignore" });
    const a = available({ platform: process.platform, hasFfmpeg: !probe.error && probe.status === 0 });
    console.log(a.reason);
    return a.ok ? 0 : 1;
  }
  const title = arg(argv, "--title");
  const out = arg(argv, "--out");
  const rawSeconds = arg(argv, "--seconds");
  const seconds = rawSeconds === undefined ? undefined : Number(rawSeconds);
  const err = validate({ title, out, seconds });
  if (err) {
    console.error(err);
    return 2;
  }
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  const r = spawnSync("ffmpeg", buildArgs({ title, out, seconds }), { stdio: "inherit" });
  if (r.error) {
    console.error(`ffmpeg could not be started: ${r.error.message}`);
    return 1;
  }
  return r.status === null ? 1 : r.status;
}

process.exitCode = main(process.argv.slice(2));
