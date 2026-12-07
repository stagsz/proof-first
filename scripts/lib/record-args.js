"use strict";

/** Argument building and validation for the optional ffmpeg window recording. */

// Exit code for any ffmpeg failure, so it cannot collide with this script's own codes.
const FFMPEG_FAILED = 4;

function ffmpegExitCode(status) {
  return status === 0 ? 0 : FFMPEG_FAILED;
}

const FLAGS = ["--title", "--out", "--seconds"];

/** Reads --title, --out and --seconds. A value that starts with "--" counts as missing. */
function parseArgs(argv) {
  const result = { title: undefined, out: undefined, rawSeconds: undefined, error: null };
  const keys = { "--title": "title", "--out": "out", "--seconds": "rawSeconds" };
  for (const flag of FLAGS) {
    const i = argv.indexOf(flag);
    if (i < 0) continue;
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) {
      result.error = `${flag} needs a value, got ${value === undefined ? "nothing" : JSON.stringify(value)}`;
      return result;
    }
    result[keys[flag]] = value;
  }
  return result;
}

function validate({ title, out, seconds, rawSeconds }) {
  if (typeof title !== "string" || title.trim() === "") {
    return `title must be a non-empty string, got ${JSON.stringify(title)}`;
  }
  if (title.trim().toLowerCase() === "desktop") {
    return `title must name one window, got "desktop" (the whole screen is not allowed)`;
  }
  if (typeof out !== "string" || !out.toLowerCase().endsWith(".mp4")) {
    return `out must end with .mp4, got ${JSON.stringify(out)}`;
  }
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > 300) {
    const shown = rawSeconds !== undefined ? rawSeconds : seconds;
    return `seconds must be an integer from 1 to 300, got ${JSON.stringify(shown)}`;
  }
  return null;
}

function validateRect(rect) {
  if (rect === null || typeof rect !== "object") {
    return `rect must be an object with x, y, width and height, got ${JSON.stringify(rect)}`;
  }
  for (const f of ["x", "y", "width", "height"]) {
    if (!Number.isInteger(rect[f])) {
      return `rect.${f} must be an integer, got ${JSON.stringify(rect[f])}`;
    }
  }
  if (rect.x <= -30000 || rect.y <= -30000) {
    return `window is minimised (x=${rect.x}, y=${rect.y}); restore it before recording`;
  }
  if (rect.width < 2) return `rect.width must be at least 2, got ${rect.width}`;
  if (rect.height < 2) return `rect.height must be at least 2, got ${rect.height}`;
  return null;
}

// Captures a screen area of the composited desktop, so GPU-drawn windows are not black.
function buildArgs({ rect, out, seconds }) {
  return [
    "-nostdin", "-y", "-f", "gdigrab", "-framerate", "15",
    "-offset_x", String(rect.x), "-offset_y", String(rect.y),
    "-video_size", rect.width + "x" + rect.height, "-i", "desktop",
    "-t", String(seconds), "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", out,
  ];
}

function available({ platform, hasFfmpeg }) {
  if (platform !== "win32") {
    return { ok: false, reason: `video proof needs Windows (gdigrab), platform is ${platform}` };
  }
  if (!hasFfmpeg) {
    return { ok: false, reason: "video proof needs ffmpeg on PATH, ffmpeg was not found" };
  }
  return { ok: true, reason: "video proof available (win32, ffmpeg found)" };
}

/** Parses the stderr of ffmpeg's blackdetect filter into [{ start, end, duration }]. */
function parseBlackdetect(stderr) {
  const found = [];
  const re = /black_start:(\S+)\s+black_end:(\S+)\s+black_duration:(\S+)/g;
  let m;
  while ((m = re.exec(String(stderr))) !== null) {
    found.push({ start: Number(m[1]), end: Number(m[2]), duration: Number(m[3]) });
  }
  return found;
}

/** Reads "Duration: HH:MM:SS.xx" from ffmpeg's stderr, in seconds, or null. */
function parseDuration(stderr) {
  const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(String(stderr));
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

/** True when the black intervals cover the whole measured duration (0.2 s tolerance). */
function isAllBlack(intervals, duration) {
  const covered = intervals.reduce((sum, i) => sum + i.duration, 0);
  return intervals.length > 0 && covered >= duration - 0.2;
}

module.exports = {
  validate, validateRect, buildArgs, available, parseBlackdetect, isAllBlack,
  parseArgs, parseDuration, ffmpegExitCode, FFMPEG_FAILED,
};
