/**
 * Lip-sync the choir to a recorded song. The heads need CHIMERA telemetry, so each voice renders
 * a stand-in melody built from the recording's syllables (analyse.py): one sung syllable for
 * each of the singer's, at its time and pitch, its vowel the nearest of a e i o u to what the
 * singer's formants show, read by the Spanish front end so every spelling sounds as written. No
 * words of the song are used. The video's sound is the recording itself; the stand-in voices'
 * audio is thrown away.
 *
 *   bun choir/lipsync/lipsync.ts <show id> <syllables.json> <song audio> [--lead 0.03]
 *
 * Writes public/shows/choir-<id>/ (gitignored): voices/*.tele, mix.wav (the recording, 48 kHz),
 * choir.json with `set: "winter"` and the times notes float out of the singers' mouths.
 */
import { mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("../..", import.meta.url).pathname;
const CLI = join(ROOT, "target/release/chimera");
const [id, sylPath, audio] = process.argv.slice(2);
if (!id || !sylPath || !audio) throw new Error("usage: bun choir/lipsync/lipsync.ts <id> <syllables.json> <song audio> [--lead s]");
const arg = (k: string, d: number) => (process.argv.includes(k) ? Number(process.argv[process.argv.indexOf(k) + 1]) : d);
/** how much earlier than the recording's syllable each stand-in note starts (s): the consonant
 *  leads the vowel, as a singer's does */
const LEAD = arg("--lead", 0.03);
const OUT = join(ROOT, "public/shows", `choir-${id}`);
const VOICES = join(OUT, "voices");
mkdirSync(VOICES, { recursive: true });
if (!existsSync(CLI)) throw new Error("build the CLI first: cargo build --release -p chimera-cli");

interface Syl { t0: number; t1: number; v0: number; v1: number; peak: number; midi: number | null; vowel: string; dip: number; hiss: boolean; phraseStart: boolean }
const A: { duration: number; phrases: [number, number][]; syllables: Syl[] } = JSON.parse(readFileSync(sylPath, "utf8"));
const syl = A.syllables;

let seed = 20261218;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];

// the consonant before each syllable, from how the voice got there: out of silence or through a
// deep dip the mouth closes (m b p) or the tongue stops it (d t n); a hiss is s or f; a shallow
// dip is a light l or n. Chosen once, so every singer mouths the same syllables.
const onset = syl.map((s) => {
  if (s.hiss) return pick(["s", "s", "f"]);
  if (s.phraseStart || s.dip > 9) return pick(["m", "b", "p", "d", "t", "n"]);
  if (s.dip > 4.5) return pick(["m", "d", "n", "l", "b"]);
  return pick(["l", "n", "d"]);
});
// a syllable with no pitch (whispered, or pyin unsure) takes its neighbours'
const midis: number[] = [];
syl.forEach((s, i) => (midis[i] = s.midi ?? midis[i - 1] ?? syl.find((x) => x.midi)!.midi!));

interface Voice { name: string; part: "solo" | "S" | "A" | "T" | "B"; body: "male" | "female"; shift: number; jitter: number; vibrato: number }
const voices: Voice[] = [{ name: "solo", part: "solo", body: "male", shift: 0, jitter: 0, vibrato: 30 }];
for (const [part, body, shift] of [["S", "female", 12], ["A", "female", 12], ["T", "male", 0], ["B", "male", 0]] as const)
  for (let k = 1; k <= 2; k++) voices.push({ name: `${part}${k}`, part, body, shift, jitter: (rnd() - 0.5) * 0.05, vibrato: 18 + 20 * rnd() });

function melody(v: Voice) {
  const notes: [number, number][] = [];
  let t = 0;
  syl.forEach((s, i) => {
    // sung from where the voice sounds (the consonant a little before) to where it stops; the
    // mouth rests closed in between
    const start = Math.max(t, s.v0 - LEAD + v.jitter);
    if (start - t > 1e-3) notes.push([0, start - t]);
    const end = Math.max(start + 0.08, s.v1 + v.jitter);
    notes.push([midis[i] + v.shift, end - start]);
    t = end;
  });
  notes.push([0, Math.max(0.5, A.duration - t)]);
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  return {
    bpm: 60, t0: 0, vibrato: Math.round(v.vibrato), lang: "es",
    notes: notes.map(([m, d]) => [Math.round(m * 100) / 100, r3(d)]),
    lyrics: syl.map((s, i) => onset[i] + s.vowel).join(" "),
  };
}

const t = performance.now();
const jobs = voices.map((v) => async () => {
  const json = join(VOICES, `${v.name}.json`);
  writeFileSync(json, JSON.stringify(melody(v)));
  const p = Bun.spawn([CLI, "render", "notes", json, join(VOICES, v.name), v.body, "--tele", join(VOICES, `${v.name}.tele`)], { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  if (code !== 0) throw new Error(`${v.name}: ${err || out}`);
  // the stand-in's sound isn't used, except the soloist's, kept for checking the timing
  if (v.name !== "solo") rmSync(join(VOICES, `${v.name}.wav`), { force: true });
});
const width = Math.max(2, navigator.hardwareConcurrency - 2);
let next = 0;
if (!process.argv.includes("--json-only")) await Promise.all(Array.from({ length: width }, async () => { while (next < jobs.length) await jobs[next++](); }));
console.log(`${voices.length} voices in ${((performance.now() - t) / 1000).toFixed(1)} s`);

// the video's sound: the recording, as it is
const mix = join(OUT, "mix.wav");
const ff = Bun.spawnSync(["ffmpeg", "-y", "-v", "error", "-i", audio, "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", mix]);
if (ff.exitCode !== 0) throw new Error(ff.stderr.toString());
const seconds = Number(Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mix]).stdout.toString());

// notes float from the mouths on held syllables and at the start of each phrase, at most one a
// second per singer (half the singers take the odd ones, half the even)
const glyphs: number[] = [];
syl.forEach((s) => {
  if ((s.phraseStart || s.t1 - s.t0 > 0.32) && (glyphs.length === 0 || s.t0 - glyphs[glyphs.length - 1] > 0.5)) glyphs.push(Math.round(s.t0 * 1000) / 1000);
});

writeFileSync(join(OUT, "choir.json"), JSON.stringify({
  title: id, bpm: 60, meter: 4, pickup: 0, t0: 0, set: "winter",
  choirIn: syl[0].t0, songEnd: seconds - 2, duration: seconds, audio: "mix.wav",
  phrases: A.phrases, glyphs,
  voices: voices.map((v) => ({ name: v.name, part: v.part, body: v.body, tele: `voices/${v.name}.tele` })),
}, null, 2));
console.log(`${OUT}: ${syl.length} syllables, ${glyphs.length} floating notes, ${seconds.toFixed(2)} s`);
