/**
 * Frames of a choir video at chosen times, small, in one browser session, tiled into one image:
 * for checking the camera moves without capturing the whole video.
 *
 *   bun choir/sheet.ts <song> <out.jpg> <t1,t2,...> [columns] [--vertical]
 * Needs the dev server (vite) on :5317, as capture.ts does.
 */
import { chromium } from "playwright-core";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const [id, out, list, colsArg] = process.argv.slice(2);
if (!id || !out || !list) throw new Error("usage: bun choir/sheet.ts <song> <out.jpg> <t1,t2,...> [columns]");
const times = list.split(",").map(Number);
const cols = Number(colsArg) || 4;
const FPS = 30;
const browser = await chromium.launch({ channel: "chrome", headless: true, args: [...(process.platform === "darwin" ? ["--use-angle=metal"] : []), "--ignore-gpu-blocklist", "--enable-gpu"] });
const vertical = process.argv.includes("--vertical");
const page = await browser.newPage({ viewport: vertical ? { width: 270, height: 480 } : { width: 640, height: 360 }, deviceScaleFactor: 1 });
page.on("pageerror", (e) => console.error("page:", e.message));
await page.goto(`http://127.0.0.1:5317/choir/?song=${id}&capture`);
await page.waitForFunction(() => "choir" in window, null, { timeout: 180_000 });
const dir = mkdtempSync(join(tmpdir(), "sheet-"));
for (const [k, t] of times.entries()) {
  const jpg = await page.evaluate(([t, fps]) => {
    const c = (window as unknown as { choir: { frame(i: number, q?: number): string } }).choir;
    const i = Math.round(t * fps);
    for (let j = 12; j > 0; j--) c.frame(Math.max(0, i - j)); // let the faces settle
    return c.frame(i, 0.85);
  }, [t, FPS] as const);
  writeFileSync(join(dir, `f${String(k).padStart(3, "0")}.jpg`), Buffer.from(jpg.split(",")[1], "base64"));
}
await browser.close();
const rows = Math.ceil(times.length / cols);
const ff = Bun.spawnSync(["ffmpeg", "-y", "-v", "error", "-framerate", "1", "-i", join(dir, "f%03d.jpg"), "-vf", `tile=${cols}x${rows}:padding=4`, "-frames:v", "1", "-q:v", "3", out]);
if (ff.exitCode !== 0) throw new Error(ff.stderr.toString());
rmSync(dir, { recursive: true });
console.log(out);
