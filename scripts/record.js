"use strict";

// Records the screen area of one named window to an mp4 with ffmpeg (gdigrab). No shell is used.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const {
  validate, validateRect, buildArgs, available, parseBlackdetect, isAllBlack,
} = require("./lib/record-args.js");

// Fixed script text. The window title arrives only through the environment variable PF_TITLE.
const FIND_WINDOW = [
  "$ErrorActionPreference = 'Stop'",
  "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public struct PfRect { public int L, T, R, B; } public static class PfWin { [DllImport(\"user32.dll\")] public static extern bool SetProcessDPIAware(); [DllImport(\"user32.dll\")] public static extern bool GetWindowRect(IntPtr h, out PfRect r); [DllImport(\"user32.dll\")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport(\"user32.dll\")] public static extern bool ShowWindow(IntPtr h, int c); [DllImport(\"user32.dll\")] public static extern bool IsIconic(IntPtr h); }'",
  "[void][PfWin]::SetProcessDPIAware()",
  "$p = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -ceq $env:PF_TITLE } | Select-Object -First 1",
  "if (-not $p) { exit 3 }",
  "$h = $p.MainWindowHandle",
  "if ([PfWin]::IsIconic($h)) { [void][PfWin]::ShowWindow($h, 9) }",
  "try { [void][PfWin]::SetForegroundWindow($h) } catch {}",
  "Start-Sleep -Milliseconds 700",
  "$r = New-Object PfRect",
  "[void][PfWin]::GetWindowRect($h, [ref]$r)",
  "@{ x = $r.L; y = $r.T; width = $r.R - $r.L; height = $r.B - $r.T } | ConvertTo-Json -Compress",
].join("; ");

function arg(argv, name) {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

// Returns { rect } or { error, code }. A rectangle partly off screen is not clamped: ffmpeg
// rejects it and its exit status is returned.
function findWindow(title) {
  const r = spawnSync(
    "powershell",
    ["-NoProfile", "-NonInteractive", "-Command", FIND_WINDOW],
    { encoding: "utf8", env: { ...process.env, PF_TITLE: title } },
  );
  if (r.error) return { error: `powershell could not be started: ${r.error.message}`, code: 1 };
  if (r.status === 3) return { error: `no window with the exact title ${JSON.stringify(title)} was found`, code: 2 };
  if (r.status !== 0) return { error: `window lookup failed (exit ${r.status}): ${String(r.stderr).trim()}`, code: 1 };
  try {
    return { rect: JSON.parse(r.stdout.trim()) };
  } catch (e) {
    return { error: `window lookup returned unreadable output ${JSON.stringify(r.stdout)}`, code: 1 };
  }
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
  if (process.platform !== "win32") {
    console.error(`video proof needs Windows (gdigrab), platform is ${process.platform}`);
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
  const r = spawnSync("ffmpeg", buildArgs({ rect, out, seconds }), { stdio: "inherit" });
  if (r.error) {
    console.error(`ffmpeg could not be started: ${r.error.message}`);
    return 1;
  }
  if (r.status !== 0) return r.status === null ? 1 : r.status;

  const probe = spawnSync(
    "ffmpeg",
    ["-hide_banner", "-i", out, "-vf", "blackdetect=d=0.1:pix_th=0.10", "-an", "-f", "null", "-"],
    { encoding: "utf8" },
  );
  if (!probe.error && isAllBlack(parseBlackdetect(probe.stderr), seconds)) {
    console.error(`the recording ${JSON.stringify(out)} is entirely black; it shows nothing of the window ${JSON.stringify(title)}`);
    return 3;
  }
  return 0;
}

process.exitCode = main(process.argv.slice(2));
