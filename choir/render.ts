/**
 * Render a choir song with the chimera CLI: one soloist singing the melody from the start, and
 * SINGERS voices per part (S A T B) coming in at `choirIn`, each a little different (tuning,
 * timing, vibrato) so they sound like a crowd rather than one voice copied. Each voice writes a
 * WAV and its telemetry (.tele) for the 3D heads; then everything is mixed (panned by where the
 * section stands, with a hall reverb) into public/shows/choir-<id>/mix.wav, and choir.json says
 * which tele belongs to which section.
 *
 *   bun choir/render.ts amazing-grace [--singers 4] [--solo-gain 1] [--hall 30] [--mix-only]
 * (a song's own `mix` settings in songs.ts replace those defaults; a flag beats both)
 */
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { SONGS } from "./songs.ts";
import { parsePart, lyricsOf, PARTS, totalBeats } from "./score.ts";

const ROOT = new URL("..", import.meta.url).pathname;
const CLI = join(ROOT, "target/release/chimera");
const id = process.argv[2] ?? "amazing-grace";
const song = SONGS[id];
if (!song) throw new Error(`unknown song ${id}; have ${Object.keys(SONGS).join(", ")}`);
/** a flag's number, else the song's own setting (songs.ts `mix`), else the default */
const flag = (name: string, fallback: number) => process.argv.includes(name) ? Number(process.argv[process.argv.indexOf(name) + 1]) : fallback;
const SINGERS = flag("--singers", song.mix?.singers ?? 4);
/** the hall's level (dB of gain on ffmpeg's afir output, which comes out ~40 dB under the dry voices) */
const HALL_DB = flag("--hall", song.mix?.hall ?? 30);
/** the soloist's level against the choir; a big choir smears the consonants, a stronger lead carries the words */
const SOLO_GAIN = flag("--solo-gain", song.mix?.soloGain ?? 1);
console.log(`${id}: ${SINGERS} singers per part, lead x${SOLO_GAIN}, hall ${HALL_DB} dB`);
const OUT = join(ROOT, "public/shows", `choir-${id}`);
const VOICES = join(OUT, "voices");
mkdirSync(VOICES, { recursive: true });
if (!existsSync(CLI)) throw new Error(`build the CLI first: cargo build --release -p chimera-cli`);

// deterministic "random" per singer, so a re-render sounds the same
let seed = [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const between = (a: number, b: number) => a + (b - a) * rnd();

const T0 = 0.5;
const BODY = { S: "female", A: "female", T: "male", B: "male" } as const;
// where the sections stand (and so pan): women in front, men behind; high voices to the left
const PAN = { S: -0.45, A: 0.45, T: -0.3, B: 0.3 } as const;

interface Voice { name: string; part: "solo" | "S" | "A" | "T" | "B"; body: string; pan: number; gain: number; melody: object }
const voices: Voice[] = [];

{
  const notes = parsePart(song, "S");
  voices.push({
    name: "solo", part: "solo", body: song.solo.body, pan: 0, gain: SOLO_GAIN,
    melody: {
      bpm: song.bpm, t0: T0, vibrato: 38,
      notes: notes.map((n) => [n.midi ? n.midi + song.solo.shift : 0, n.beats]),
      lyrics: lyricsOf(notes.filter((n) => n.midi).map((n) => ({ syl: n.syl!, joined: !!n.joined }))),
    },
  });
}
for (const part of PARTS) {
  const notes = parsePart(song, part).filter((n) => n.at >= song.choirIn - 1e-9);
  if (Math.abs(notes[0].at - song.choirIn) > 1e-9) throw new Error(`${part}: no note starts at beat ${song.choirIn}`);
  for (let k = 0; k < SINGERS; k++) {
    const cents = between(-9, 9);
    voices.push({
      name: `${part}${k + 1}`, part, body: BODY[part], pan: PAN[part] + between(-0.12, 0.12), gain: 0.34 * Math.sqrt(4 / SINGERS), // a bigger section, each voice quieter
      melody: {
        // onsets spread less in a bigger section, or 48 voices' consonants smear into mush
        bpm: song.bpm, t0: T0 + between(-0.018, 0.018) * Math.sqrt(4 / SINGERS), vibrato: between(24, 44),
        notes: [...(song.choirIn > 0 ? [[0, song.choirIn]] : []), ...notes.map((n) => [n.midi ? n.midi + cents / 100 : 0, n.beats])],
        lyrics: lyricsOf(notes.filter((n) => n.midi).map((n) => ({ syl: n.syl!, joined: !!n.joined }))),
      },
    });
  }
}

// render, a few at a time
const jobs = voices.map((v) => async () => {
  const json = join(VOICES, `${v.name}.json`);
  writeFileSync(json, JSON.stringify(v.melody));
  const p = Bun.spawn([CLI, "render", "notes", json, join(VOICES, v.name), v.body, "--tele", join(VOICES, `${v.name}.tele`)], { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  if (code !== 0) throw new Error(`${v.name}: ${err || out}`);
  process.stdout.write(`  ${out.split("\n")[0]}\n`);
});
const width = Math.max(2, navigator.hardwareConcurrency - 2);
let next = 0;
const t = performance.now();
if (!process.argv.includes("--mix-only")) await Promise.all(Array.from({ length: width }, async () => { while (next < jobs.length) await jobs[next++](); }));
console.log(`${voices.length} voices in ${((performance.now() - t) / 1000).toFixed(1)} s`);

// a hall: stereo decaying noise, darker as it decays (its own seeded noise, so a re-render is identical)
const IR = join(OUT, "hall-ir.wav");
{
  let s = 12345;
  const noise = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
  const sr = 48000, rt60 = 2.6, n = Math.round(sr * rt60);
  const data = new Float32Array(2 * n);
  for (let ch = 0; ch < 2; ch++) {
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const env = Math.exp((-6.9 * t) / rt60) * Math.min(1, t / 0.012);
      const a = 0.55 + 0.4 * Math.min(1, t / 1.5); // the one-pole's pole rises: high end dies first
      lp = a * lp + (1 - a) * noise();
      data[2 * i + ch] = lp * env * 2.2;
    }
  }
  const buf = Buffer.alloc(44 + data.length * 4);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + data.length * 4, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(3, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 8, 28); buf.writeUInt16LE(8, 32); buf.writeUInt16LE(32, 34);
  buf.write("data", 36); buf.writeUInt32LE(data.length * 4, 40);
  Buffer.from(data.buffer).copy(buf, 44);
  writeFileSync(IR, buf);
}

// mix: pan each voice, sum, add the hall, level for phones (−14 LUFS)
const inputs = voices.flatMap((v) => ["-i", join(VOICES, `${v.name}.wav`)]);
const chains = voices.map((v, i) => {
  const l = v.gain * Math.cos(((v.pan + 1) * Math.PI) / 4), r = v.gain * Math.sin(((v.pan + 1) * Math.PI) / 4);
  return `[${i}:a]pan=stereo|c0=${l.toFixed(4)}*c0|c1=${r.toFixed(4)}*c0[v${i}]`;
});
const ir = voices.length;
const filter = [
  ...chains,
  `${voices.map((_, i) => `[v${i}]`).join("")}amix=inputs=${voices.length}:normalize=0:duration=longest[dry0]`,
  `[dry0]apad=pad_dur=3,asplit=2[dry][send]`,
  `[send][${ir}:a]afir=gtype=none,volume=${HALL_DB}dB[wet]`, // afir comes out ~40 dB under the dry voices (measured): bring the hall to ~10 dB under
  `[dry][wet]amix=inputs=2:weights=1 1:normalize=0:duration=first,afade=t=out:st=${(totalBeats(song) * 60 / song.bpm + T0 + 2.2).toFixed(2)}:d=1.6,loudnorm=I=-14:TP=-1.5:LRA=11[out]`,
].join(";");
const mix = join(OUT, "mix.wav");
const ff = Bun.spawnSync(["ffmpeg", "-y", "-v", "error", ...inputs, "-i", IR, "-filter_complex", filter, "-map", "[out]", "-ar", "48000", "-c:a", "pcm_s16le", mix]);
if (ff.exitCode !== 0) throw new Error(ff.stderr.toString());

const seconds = Number(Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mix]).stdout.toString());
writeFileSync(join(OUT, "choir.json"), JSON.stringify({
  title: song.title, bpm: song.bpm, meter: song.meter, pickup: song.pickup, t0: T0, set: song.set,
  choirIn: T0 + (song.choirIn * 60) / song.bpm,
  songEnd: T0 + (totalBeats(song) * 60) / song.bpm,
  duration: seconds, audio: "mix.wav",
  voices: voices.map((v) => ({ name: v.name, part: v.part, body: v.body, tele: `voices/${v.name}.tele` })),
}, null, 2));
console.log(`${mix}: ${seconds.toFixed(2)} s`);
