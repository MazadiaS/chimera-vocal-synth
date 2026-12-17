/**
 * One frame of a choir scene as a PNG, from a fixed camera, at full size.
 *
 *   bun choir/still.ts winter-carol 16.8 590,165,-500,-40,252,-255 46 [out.png]
 *   (song, time in s, camera x,y,z,aimX,aimY,aimZ in cm, field of view in degrees)
 * Needs the dev server (vite) on :5317, as capture.ts does.
 */
import { chromium } from "playwright-core";
import { writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";

const [id, tArg, cam, fov, outArg] = process.argv.slice(2);
if (!id || !tArg || !cam || !fov) throw new Error("usage: bun choir/still.ts <song> <t> <x,y,z,ax,ay,az> <fov> [out.png]");
const W = 1920, H = 1080, FPS = 30;
const out = outArg ?? join(import.meta.dir, "out", `${id}-still-${tArg}.png`);
mkdirSync(dirname(out), { recursive: true });

const browser = await chromium.launch({ channel: "chrome", headless: true, args: [...(process.platform === "darwin" ? ["--use-angle=metal"] : []), "--ignore-gpu-blocklist", "--enable-gpu"] });
const page = await browser.newPage({ viewport: { width: W / 2, height: H / 2 }, deviceScaleFactor: 2 });
page.on("pageerror", (e) => console.error("page:", e.message));
await page.goto(`http://127.0.0.1:5317/choir/?song=${id}&capture&cam=${cam}&fov=${fov}`);
await page.waitForFunction(() => "choir" in window, null, { timeout: 180_000 });
const png = await page.evaluate(([t, fps]) => {
  const c = (window as unknown as { choir: { frame(i: number): string } }).choir;
  const i = Math.round(t * fps);
  // run up to the moment so the faces have settled
  for (let k = 30; k > 0; k--) c.frame(Math.max(0, i - k));
  c.frame(i);
  return document.querySelector("canvas")!.toDataURL("image/png");
}, [Number(tArg), FPS] as const);
writeFileSync(out, Buffer.from(png.split(",")[1], "base64"));
await browser.close();
console.log(out);
