"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { decide } = require("./lib/doors.js");

// Never crash a tool call: every failure path prints nothing to stdout and exits 0.
try {
  const input = JSON.parse(fs.readFileSync(0, "utf8"));
  const cwd = input && typeof input.cwd === "string" && input.cwd !== "" ? input.cwd : process.cwd();
  const result = decide(input, { pluginRoot: path.resolve(__dirname, ".."), cwd, home: os.homedir() });
  if (result !== null) process.stdout.write(JSON.stringify(result));
} catch (err) {
  process.stderr.write(`proof-first one-way-door: ${err.message}\n`);
}
process.exit(0);
