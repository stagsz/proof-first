"use strict";

// Records the screen area of one named window to an mp4 with ffmpeg (gdigrab). No shell is used.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const {
  validate, validateRect, buildArgs, available, parseBlackdetect, isAllBlack,
  parseArgs, parseDuration, ffmpegExitCode, findOnPath, powershellPath,
} = require("./lib/record-args.js");

// Both programs are started by absolute path. A bare name would be looked up in the working
// directory first on Windows, and the working directory is the project being checked.
function ffmpegPath() {
  return findOnPath("ffmpeg", {
    pathVar: process.env.PATH || process.env.Path,
    cwd: process.cwd(),
    platform: process.platform,
    exists: (file) => {
      try {
        return fs.statSync(file).isFile();
      } catch (err) {
        return false;
      }
    },
  });
}

// Fixed script text. The window title arrives only through the environment variable PF_TITLE.
const FIND_WINDOW = [
  "$ErrorActionPreference = 'Stop'",
  "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public struct PfRect { public int L, T, R, B; } public static class PfWin { [DllImport(\"user32.dll\")] public static extern bool SetProcessDPIAware(); [DllImport(\"user32.dll\")] public static extern bool GetWindowRect(IntPtr h, out PfRect r); [DllImport(\"user32.dll\")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport(\"user32.dll\")] public static extern bool ShowWindow(IntPtr h, int c); [DllImport(\"user32.dll\")] public static extern bool IsIconic(IntPtr h); }'",
  "[void][PfWin]::SetProcessDPIAware()",
  "$all = @(Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -ceq $env:PF_TITLE })",
  "if ($all.Count -eq 0) { exit 3 }",
  "if ($all.Count -gt 1) { [Console]::Error.WriteLine(\"note: $($all.Count) windows have this title; recording the first (process id $($all[0].Id))\") }",
  "$p = $all[0]",
  "$h = $p.MainWindowHandle",
  "if ([PfWin]::IsIconic($h)) { [void][PfWin]::ShowWindow($h, 9) }",
  "try { [void][PfWin]::SetForegroundWindow($h) } catch {}",
  "Start-Sleep -Milliseconds 700",
  "$r = New-Object PfRect",
  "[void][PfWin]::GetWindowRect($h, [ref]$r)",
  "@{ x = $r.L; y = $r.T; width = $r.R - $r.L; height = $r.B - $r.T } | ConvertTo-Json -Compress",
].join("; ");

// Returns { rect } or { error, code }. A rectangle partly off screen is not clamped: ffmpeg
// rejects it and its exit status is returned.
function findWindow(title) {
  const r = spawnSync(
    powershellPath(process.env),
    ["-NoProfile", "-NonInteractive", "-Command", FIND_WINDOW],
    { encoding: "utf8", env: { ...process.env, PF_TITLE: title } },
  );
  if (r.error) return { error: `powershell could not be started: ${r.error.message}`, code: 1 };
  if (r.status === 3) return { error: `no window with the exact title ${JSON.stringify(title)} was found`, code: 2 };
  if (r.status !== 0) return { error: `window lookup failed (exit ${r.status}): ${String(r.stderr).trim()}`, code: 1 };
  if (String(r.stderr).trim() !== "") console.error(String(r.stderr).trim());
  try {
    return { rect: JSON.parse(r.stdout.trim()) };
  } catch (e) {
    return { error: `window lookup returned unreadable output ${JSON.stringify(r.stdout)}`, code: 1 };
  }
}

function main(argv) {
  if (argv.includes("--check")) {
    const ffmpeg = ffmpegPath();
    const probe = ffmpeg === null ? null : spawnSync(ffmpeg, ["-version"], { stdio: "ignore" });
    const a = available({ platform: process.platform, hasFfmpeg: probe !== null && !probe.error && probe.status === 0 });
    console.log(a.reason);
    return a.ok ? 0 : 1;
  }
  const parsed = parseArgs(argv);
  if (parsed.error) {
    console.error(parsed.error);
    return 2;
  }
  const { title, out, rawSeconds } = parsed;
  const seconds = rawSeconds === undefined ? undefined : Number(rawSeconds);
  const err = validate({ title, out, seconds, rawSeconds });
  if (err) {
    console.error(err);
    return 2;
  }
  if (process.platform !== "win32") {
    console.error(`video proof needs Windows (gdigrab), platform is ${process.platform}`);
    return 1;
  }
  const ffmpeg = ffmpegPath();
  if (ffmpeg === null) {
    console.error("video proof needs ffmpeg on PATH, ffmpeg was not found");
    return 1;
  }
  const found = findWindow(title);
  if (found.error) {
    console.error(found.error);
    return found.code;
  }
  const rect = found.rect;
  const rectErr = validateRect(rect);
  if (rectErr) {
    console.error(rectErr);
    return 2;
  }
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  // Time limit: the recording length plus 60 seconds for start-up and encoding.
  const r = spawnSync(ffmpeg, buildArgs({ rect, out, seconds }), { stdio: "inherit", timeout: (seconds + 60) * 1000 });
  if (r.error && r.error.code !== "ETIMEDOUT") {
    console.error(`ffmpeg could not be started: ${r.error.message}`);
    return 1;
  }
  if (r.error || r.status !== 0) {
    console.error(`ffmpeg failed (${r.error ? "timed out" : `exit ${r.status}`}); no usable recording`);
    return ffmpegExitCode(r.status === 0 ? 1 : r.status);
  }

  const probe = spawnSync(
    ffmpeg,
    ["-hide_banner", "-i", out, "-vf", "blackdetect=d=0.1:pix_th=0.10", "-an", "-f", "null", "-"],
    { encoding: "utf8" },
  );
  const duration = probe.error ? null : parseDuration(probe.stderr);
  if (probe.error || probe.status !== 0 || duration === null) {
    console.error(`black check not run (the probe of ${JSON.stringify(out)} failed); check the video by eye before listing it as evidence`);
    return 0;
  }
  if (isAllBlack(parseBlackdetect(probe.stderr), duration)) {
    console.error(`the recording ${JSON.stringify(out)} is entirely black; it shows nothing of the window ${JSON.stringify(title)}`);
    return 3;
  }
  return 0;
}

process.exitCode = main(process.argv.slice(2));
