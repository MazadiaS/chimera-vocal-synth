/**
 * One command from a song in songs.ts to finished, checked videos, with nobody at the keyboard:
 *
 *   bun choir/make.ts <song> [--formats 16x9,9x16] [--only check] [--seconds N] [--keep-voices]
 *
 *  1. the arrangement (score.ts): bar lengths, syllables, voice order, parallels; stops on a problem
 *  2. every voice and the mix (render.ts, with the song's own `mix` settings from songs.ts)
 *  3. pitch: each voice's sung pitch, read from its telemetry, against the note it was given
 *  4. words: local Whisper (whisper.cpp, if installed) transcribes the mix; how much of the lyric it hears
 *  5. starts the dev server if it isn't running, films each format (capture.ts), stops it again
 *  6. each video: size, length, sound against picture, black or frozen stretches, loudness, and a
 *     contact sheet (a frame a second) for a person to look over
 *  7. deletes the per-voice WAVs (~8 MB a voice): the mix is made, and the faces need only the .tele files
 *
 * → choir/out/<song>-report.md (and <song>-<format>-sheet.jpg); exits 1 if any check failed.
 * `--only check` re-checks what is already there; `--seconds N` films only N s, into *-test files.
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { SONGS } from "./songs.ts";
import { check, totalBeats } from "./score.ts";
import { TeleTrack } from "../src/show/tele.ts";

const ROOT = new URL("..", import.meta.url).pathname;
const args = process.argv.slice(2);
const id = args[0];
const song = SONGS[id];
if (!song) throw new Error(`usage: bun choir/make.ts <song>; songs: ${Object.keys(SONGS).join(", ")}`);
const opt = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const formats = (opt("--formats") ?? "16x9,9x16").split(",");
const checkOnly = opt("--only") === "check";
const seconds = opt("--seconds");
const tag = seconds ? "-test" : "";
const SHOW = join(ROOT, "public/shows", `choir-${id}`);
const VOICES = join(SHOW, "voices");
const OUT = join(ROOT, "choir/out");
const SERVER = "http://127.0.0.1:5317";

type Status = "PASS" | "WARN" | "FAIL";
const rows: { name: string; status: Status; detail: string }[] = [];
function note(name: string, status: Status, detail: string) {
  rows.push({ name, status, detail });
  console.log(`${status}  ${name}: ${detail}`);
}
const took: string[] = [];
let server: ReturnType<typeof Bun.spawn> | undefined;

function sh(cmd: string[]): { code: number; out: string; err: string } {
  const p = Bun.spawnSync(cmd, { cwd: ROOT, stdout: "pipe", stderr: "pipe" });
  return { code: p.exitCode ?? 1, out: p.stdout.toString(), err: p.stderr.toString() };
}
/** a stage that prints as it goes (render, capture); stops everything if it fails */
function stage(label: string, cmd: string[]) {
  console.log(`\n== ${label}: ${cmd.join(" ")}`);
  const t = performance.now();
  const p = Bun.spawnSync(cmd, { cwd: ROOT, stdout: "inherit", stderr: "inherit" });
  took.push(`${label} ${((performance.now() - t) / 1000).toFixed(0)} s`);
  if (p.exitCode !== 0) { note(label, "FAIL", `exited ${p.exitCode}`); finish(); }
}

// 1. the arrangement
const problems = check(song);
note("arrangement", problems.length ? "FAIL" : "PASS", problems.length
  ? problems.slice(0, 6).join("; ") + (problems.length > 6 ? ` (+${problems.length - 6} more; run bun choir/score.ts ${id})` : "")
  : `${totalBeats(song)} beats, ${((totalBeats(song) * 60) / song.bpm).toFixed(1)} s at ${song.bpm} bpm, no problems`);
if (problems.length) finish();

// 2. voices and mix
if (!checkOnly) stage("render", ["bun", "choir/render.ts", id]);

// 3. pitch: the middle of each note (35-85%), its median, against the note
{
  const files = existsSync(VOICES) ? readdirSync(VOICES).filter((f) => f.endsWith(".json")) : [];
  if (!files.length) { note("pitch", "FAIL", `no voices in ${VOICES}`); finish(); }
  const errs: number[] = [];
  let silent = 0, notes = 0;
  for (const f of files) {
    const m = JSON.parse(readFileSync(join(VOICES, f), "utf8")) as { bpm: number; t0: number; notes: [number, number][] };
    const b = readFileSync(join(VOICES, f.replace(/\.json$/, ".tele")));
    const tr = new TeleTrack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    let t = m.t0;
    for (const [midi, beats] of m.notes) {
      const d = (beats * 60) / m.bpm;
      if (midi > 0) {
        notes++;
        const cents: number[] = [];
        for (let x = t + 0.35 * d; x < t + 0.85 * d; x += 0.01) {
          const q = tr.message(tr.indexAt(x)).t;
          if (q.voicing > 0.5 && q.f0 > 0) cents.push(1200 * Math.log2(q.f0 / (440 * 2 ** ((midi - 69) / 12))));
        }
        if (cents.length) errs.push(cents.sort((a, b) => a - b)[cents.length >> 1]);
        else silent++;
      }
      t += d;
    }
  }
  const abs = errs.map(Math.abs).sort((a, b) => a - b);
  const median = abs[abs.length >> 1], p90 = abs[Math.floor(0.9 * abs.length)], worst = abs[abs.length - 1];
  const over50 = abs.filter((x) => x > 50).length;
  // render.ts detunes each choir voice by up to ±9 cents on purpose, so a crowd isn't one voice copied
  const status: Status = silent > 0 || over50 > 0.01 * notes ? "FAIL" : median > 15 ? "WARN" : "PASS";
  note("pitch", status, `${files.length} voices, ${notes} notes: median ${median.toFixed(1)} cents off (includes the deliberate ±9 c spread), 90% within ${p90.toFixed(0)} c, worst ${worst.toFixed(0)} c; ${over50} over 50 c, ${silent} silent`);
}

// 4. words: does a speech recogniser hear the lyric in the mix, and in the lead alone?
{
  const whisper = Bun.which("whisper-cli") ?? "/opt/homebrew/bin/whisper-cli";
  const model = process.env.WHISPER_MODEL ?? join(homedir(), ".cache/whisper/ggml-base.en.bin");
  if (!existsSync(whisper) || !existsSync(model)) {
    note("words", "WARN", `skipped: needs whisper-cli (brew install whisper-cpp) and the model at ${model}`);
  } else {
    // the lyric as words: "Dash-ing" is one word, "~" holds a vowel, punctuation goes
    const words = (s: string) => s.toLowerCase().replace(/-/g, "").replace(/[^a-z' ]+/g, " ").split(/\s+/).filter(Boolean);
    const want = words(song.parts.S.lyrics);
    const hear = (wav: string) => {
      const dir = mkdtempSync(join(tmpdir(), "make-"));
      sh(["ffmpeg", "-y", "-v", "error", "-i", wav, "-ar", "16000", "-ac", "1", join(dir, "16k.wav")]);
      const text = sh([whisper, "-m", model, "-f", join(dir, "16k.wav"), "-nt", "-np"]).out.replace(/\s+/g, " ").trim();
      rmSync(dir, { recursive: true });
      // longest common subsequence: lyric words heard, in order
      const heard = words(text);
      let prev = new Array(heard.length + 1).fill(0);
      for (const w of want) {
        const row = [0];
        for (let j = 0; j < heard.length; j++) row.push(w === heard[j] ? prev[j] + 1 : Math.max(prev[j + 1], row[j]));
        prev = row;
      }
      return { pct: Math.round((100 * prev[heard.length]) / want.length), text };
    };
    const mix = hear(join(SHOW, "mix.wav"));
    // the lead alone tells a muddy mix from an unclear voice (its WAV is gone after a full run, so not with --only check)
    const lead = existsSync(join(VOICES, "solo.wav")) ? hear(join(VOICES, "solo.wav")) : undefined;
    const hint = mix.pct >= 40 ? ""
      : lead && lead.pct < 40 ? " Even the lead alone is unclear: check the lyric's syllables in songs.ts."
      : " Whisper often hears a full choir as music only (♪), even when each voice is clear: listen to judge, and if the words really are lost, lower the hall or raise the lead in the song's `mix` (songs.ts).";
    note("words", mix.pct >= 40 ? "PASS" : "WARN",
      `Whisper heard ${mix.pct}% of the ${want.length} lyric words in the mix` + (lead ? `, ${lead.pct}% in the lead alone` : "") + `.${hint}` +
      ` Mix heard as: "${mix.text.slice(0, 140)}${mix.text.length > 140 ? "…" : ""}"`);
  }
}

// 5. film
if (!checkOnly) {
  const up = async () => { try { return (await fetch(`${SERVER}/choir/index.html`)).ok; } catch { return false; } };
  if (!(await up())) {
    server = Bun.spawn([join(ROOT, "node_modules/.bin/vite"), "--host", "127.0.0.1", "--port", "5317", "--strictPort"], { cwd: ROOT, stdout: "ignore", stderr: "ignore" });
    for (let i = 0; i < 60 && !(await up()); i++) await Bun.sleep(500);
    if (!(await up())) { note("dev server", "FAIL", "vite did not come up on :5317"); finish(); }
  }
  for (const f of formats) stage(`film ${f}`, ["bun", "choir/capture.ts", id, ...(f === "9x16" ? ["--vertical"] : []), ...(seconds ? ["--seconds", seconds] : [])]);
  server?.kill();
  server = undefined;
}

// 6. the videos
const show = JSON.parse(readFileSync(join(SHOW, "choir.json"), "utf8")) as { duration: number; songEnd: number };
const expect = seconds ? Number(seconds) : Math.ceil(Math.min(show.duration, show.songEnd + 2) * 30) / 30; // scene.ts films to the song's end + 2 s
const sheets: string[] = [];
for (const f of formats) {
  const mp4 = join(OUT, `${id}-${f}${tag}.mp4`);
  const name = `video ${f}`;
  if (!existsSync(mp4)) { note(name, "FAIL", `missing: ${mp4}`); continue; }
  const streams = (JSON.parse(sh(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height,duration", "-of", "json", mp4]).out).streams ?? []) as
    { codec_type: string; width?: number; height?: number; duration?: string }[];
  const v = streams.find((s) => s.codec_type === "video"), a = streams.find((s) => s.codec_type === "audio");
  const [w, h] = f === "9x16" ? [1080, 1920] : [1920, 1080];
  const vd = Number(v?.duration), ad = Number(a?.duration);
  const shapeOk = v?.width === w && v?.height === h && !!a && Math.abs(vd - expect) < 0.05 && Math.abs(vd - ad) < 0.1;
  note(name, shapeOk ? "PASS" : "FAIL", `${v?.width}x${v?.height}, picture ${vd.toFixed(2)} s (expected ${expect.toFixed(2)}), sound ${ad.toFixed(2)} s, ${(statSync(mp4).size / 2 ** 20).toFixed(0)} MB`);

  const scan = sh(["ffmpeg", "-v", "info", "-i", mp4, "-vf", "blackdetect=d=0.3:pix_th=0.05,freezedetect=n=0.002:d=1.5", "-an", "-f", "null", "-"]).err;
  const black = [...scan.matchAll(/black_start:(\S+)/g)].map((m) => Number(m[1]).toFixed(1));
  const frozen = [...scan.matchAll(/freeze_start: (\S+)/g)].map((m) => Number(m[1]).toFixed(1));
  note(`${name} picture`, black.length || frozen.length ? "FAIL" : "PASS", black.length || frozen.length
    ? `black from ${black.join(", ") || "-"} s; frozen from ${frozen.join(", ") || "-"} s`
    : "no black (≥0.3 s) or frozen (≥1.5 s) stretches");

  const loud = sh(["ffmpeg", "-v", "info", "-i", mp4, "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"]).err;
  const lufs = Number([...loud.matchAll(/^\s+I:\s+(-?[\d.]+) LUFS/gm)].at(-1)?.[1]);
  const peak = Number([...loud.matchAll(/^\s+Peak:\s+(-?[\d.]+) dBFS/gm)].at(-1)?.[1]);
  note(`${name} sound`, Math.abs(lufs + 14) > 1.5 ? "FAIL" : peak > -1 ? "WARN" : "PASS",
    `${lufs.toFixed(1)} LUFS (phones and Instagram: about -14), peak ${peak.toFixed(1)} dBFS (under -1 keeps it from clipping after upload)`);

  const sheet = join(OUT, `${id}-${f}${tag}-sheet.jpg`);
  const cols = f === "9x16" ? 16 : 10;
  const tiles = Math.ceil(vd);
  sh(["ffmpeg", "-y", "-v", "error", "-i", mp4, "-vf", `fps=1,scale=${f === "9x16" ? 150 : 240}:-1,tile=${cols}x${Math.ceil(tiles / cols)}:padding=2`, "-frames:v", "1", "-q:v", "4", sheet]);
  if (existsSync(sheet)) sheets.push(sheet);
}

// 7. the per-voice WAVs: only the mix needed them
if (!checkOnly && !args.includes("--keep-voices") && existsSync(VOICES)) {
  const wavs = readdirSync(VOICES).filter((f) => f.endsWith(".wav"));
  const mb = wavs.reduce((s, f) => s + statSync(join(VOICES, f)).size, 0) / 2 ** 20;
  for (const f of wavs) rmSync(join(VOICES, f));
  console.log(`deleted ${wavs.length} voice WAVs (${mb.toFixed(0)} MB); render again to re-mix`);
}
finish();

function finish(): never {
  server?.kill();
  const failed = rows.some((r) => r.status === "FAIL");
  const warned = rows.filter((r) => r.status === "WARN").length;
  const report = join(OUT, `${id}${tag}-report.md`);
  const settings = `${song.mix?.singers ?? 4} singers per part + a lead, lead x${song.mix?.soloGain ?? 1}, hall ${song.mix?.hall ?? 30} dB`;
  writeFileSync(report, [
    `# ${song.title}: ${failed ? "FAILED" : warned ? `passed, ${warned} warning${warned > 1 ? "s" : ""} to look at` : "all automatic checks passed"}`,
    "",
    `${new Date().toLocaleString("sv-SE").slice(0, 16)} · \`bun choir/make.ts ${args.join(" ")}\` · ${settings}`,
    took.length ? `\nTime: ${took.join(", ")}.` : "",
    "",
    "| check | result | detail |",
    "|---|---|---|",
    ...rows.map((r) => `| ${r.name} | ${r.status} | ${r.detail.replace(/\|/g, "/")} |`),
    "",
    "Files:",
    ...formats.map((f) => `- ${join(OUT, `${id}-${f}${tag}.mp4`)}`),
    ...sheets.map((s) => `- ${s}`),
    "",
    "No script judges these; a person does, once: watch it with sound, and look over the contact",
    "sheets for framing, words in the right place, and faces clear of Instagram's buttons and caption",
    "(the top 15% and bottom 30% of a Reel).",
    "",
  ].join("\n"));
  console.log(`\n${failed ? "FAILED" : "done"}: ${report}`);
  process.exit(failed ? 1 : 0);
}
