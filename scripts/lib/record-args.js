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

function buildArgs({ title, out, seconds }) {
  return [
    "-y", "-f", "gdigrab", "-framerate", "15", "-i", "title=" + title,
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

module.exports = { validate, buildArgs, available };
