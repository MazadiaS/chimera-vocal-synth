/**
 * Render a choir video: drive choir/index.html in a headless Chromium frame by frame (each frame
 * drawn at its own time, so the video never drops a frame however slow the drawing), pipe the
 * frames to ffmpeg, and add the song's mix.
 *
 * Needs the dev server: `bunx vite --host 127.0.0.1` in the repo root (port 5317).
 *
 *   bun choir/capture.ts amazing-grace [--vertical] [--seconds 5]
 *   → choir/out/amazing-grace-16x9.mp4 (or -9x16)
 */
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const id = process.argv[2] ?? "amazing-grace";
const vertical = process.argv.includes("--vertical");
const limit = process.argv.includes("--seconds") ? Number(process.argv[process.argv.indexOf("--seconds") + 1]) : Infinity;
const [W, H] = vertical ? [1080, 1920] : [1920, 1080];
const URL_BASE = "http://127.0.0.1:5317";
const OUT_DIR = join(ROOT, "choir/out");
mkdirSync(OUT_DIR, { recursive: true });
const out = join(OUT_DIR, `${id}-${vertical ? "9x16" : "16x9"}${Number.isFinite(limit) ? "-test" : ""}.mp4`);
const mix = join(ROOT, "public/shows", `choir-${id}`, "mix.wav");

await fetch(`${URL_BASE}/choir/index.html`).catch(() => {
  throw new Error(`start the dev server first: (cd ${ROOT} && bunx vite --host 127.0.0.1)`);
});

const browser = await chromium.launch({ channel: "chrome", headless: true, args: [...(process.platform === "darwin" ? ["--use-angle=metal"] : []), "--ignore-gpu-blocklist", "--enable-gpu"] });
// half the pixels at twice the density: the heads' lines are in CSS px, drawn as on a retina screen
const page = await browser.newPage({ viewport: { width: W / 2, height: H / 2 }, deviceScaleFactor: 2 });
page.on("pageerror", (e) => console.error("page error:", e.message));
await page.goto(`${URL_BASE}/choir/?song=${id}&capture${vertical ? "&vertical" : ""}`);
await page.waitForFunction(() => "choir" in window, null, { timeout: 180_000 });
type Choir = { gl: string; frames: number; fps: number; singers: number; frame(i: number, q?: number): string };
const info = await page.evaluate(() => { const c = (window as unknown as { choir: Choir }).choir; return { gl: c.gl, frames: c.frames, fps: c.fps, singers: c.singers }; });
const frames = Math.min(info.frames, Math.ceil(limit * info.fps));
console.log(`${id}: ${info.singers} singers, ${frames} frames at ${info.fps} fps, ${W}x${H}, GPU: ${info.gl}`);

const ff = Bun.spawn([
  "ffmpeg", "-y", "-v", "error",
  "-f", "image2pipe", "-framerate", String(info.fps), "-c:v", "mjpeg", "-i", "-",
  "-i", mix,
  "-map", "0:v", "-map", "1:a",
  "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-maxrate", "12M", "-bufsize", "24M", "-pix_fmt", "yuv420p", "-r", String(info.fps),
  "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart",
  out,
], { stdin: "pipe", stderr: "inherit" });

const t0 = performance.now();
for (let i = 0; i < frames; i++) {
  const url = await page.evaluate(([k]) => (window as unknown as { choir: Choir }).choir.frame(k, 0.94), [i]);
  ff.stdin.write(Buffer.from(url.slice(url.indexOf(",") + 1), "base64"));
  if (i % 150 === 0 || i === frames - 1) {
    const s = (performance.now() - t0) / 1000;
    console.log(`  frame ${i + 1}/${frames}  ${s.toFixed(0)} s  (${((i + 1) / s).toFixed(1)} fps)`);
  }
}
ff.stdin.end();
const code = await ff.exited;
await browser.close();
if (code !== 0) throw new Error(`ffmpeg exited ${code}`);
console.log(out);
