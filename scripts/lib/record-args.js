"use strict";

/** Argument building and validation for the optional ffmpeg window recording. */

function validate({ title, out, seconds }) {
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
    return `seconds must be an integer from 1 to 300, got ${JSON.stringify(seconds)}`;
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
    "-y", "-f", "gdigrab", "-framerate", "15",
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

/** True when the black intervals cover the whole recording (0.2 s tolerance). */
function isAllBlack(intervals, seconds) {
  const covered = intervals.reduce((sum, i) => sum + i.duration, 0);
  return intervals.length > 0 && covered >= seconds - 0.2;
}

module.exports = { validate, validateRect, buildArgs, available, parseBlackdetect, isAllBlack };
