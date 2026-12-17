/**
 * Parse the choir notation (songs.ts) into timed notes with syllables, and check an arrangement:
 * bar lengths, syllable counts, voice order (S ≥ A ≥ T ≥ B), and parallel fifths and octaves
 * between any two voices from one chord to the next.
 *
 *   bun choir/score.ts [song-id]   prints each chord and every problem found
 */
import { SONGS, type Part, type Song } from "./songs.ts";

export interface Note {
  /** start, in beats from the song's beat 0 */
  at: number;
  beats: number;
  /** MIDI number; 0 for a rest */
  midi: number;
  /** the syllable token for a sounding note ("zing", "~"), joined to the next by "-" when `joined` */
  syl?: string;
  joined?: boolean;
}

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function midiOf(name: string): number {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!m) throw new Error(`bad pitch ${name}`);
  return 12 * (Number(m[3]) + 1) + STEP[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
}

export function nameOf(midi: number): string {
  const names = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
  return names[midi % 12] + (Math.floor(midi / 12) - 1);
}

/** lyrics → syllable tokens, each with whether a hyphen joins it to the next */
export function tokens(lyrics: string): { syl: string; joined: boolean }[] {
  const out: { syl: string; joined: boolean }[] = [];
  for (const word of lyrics.trim().split(/\s+/)) {
    const parts = word.split("-").filter((p) => p !== "");
    parts.forEach((p, i) => out.push({ syl: p, joined: i < parts.length - 1 }));
  }
  return out;
}

/** a token list back into lyrics text the CLI reads */
export function lyricsOf(syls: { syl: string; joined: boolean }[]): string {
  return syls.map((s, i) => s.syl + (i === syls.length - 1 ? "" : s.joined ? "-" : " ")).join("");
}

export function parsePart(song: Song, part: Part): Note[] {
  const { notes: src, lyrics } = song.parts[part];
  const bars = src.split("|").map((b) => b.trim());
  const notes: Note[] = [];
  let at = 0;
  bars.forEach((bar, i) => {
    let len = 0;
    for (const tok of bar.split(/\s+/).filter(Boolean)) {
      const [p, d] = tok.split(":");
      const beats = Number(d);
      if (!(beats > 0)) throw new Error(`${song.id} ${part}: bad length in ${tok}`);
      if (p === "_") {
        const last = notes[notes.length - 1];
        if (!last || !last.midi) throw new Error(`${song.id} ${part}: tie with nothing to hold`);
        last.beats += beats;
      } else {
        notes.push({ at, beats, midi: p === "r" ? 0 : midiOf(p) });
      }
      at += beats;
      len += beats;
    }
    const want = i === 0 && song.pickup ? song.pickup : song.meter;
    const last = i === bars.length - 1;
    if (Math.abs(len - want) > 1e-9 && !(last && len < want))
      throw new Error(`${song.id} ${part}: bar ${i} has ${len} beats, wants ${want}: ${bar}`);
  });
  const syls = tokens(lyrics);
  const sounding = notes.filter((n) => n.midi);
  if (syls.length !== sounding.length)
    throw new Error(`${song.id} ${part}: ${syls.length} syllables for ${sounding.length} notes`);
  sounding.forEach((n, i) => Object.assign(n, syls[i]));
  return notes;
}

export const PARTS: Part[] = ["S", "A", "T", "B"];

export function totalBeats(song: Song): number {
  const n = parsePart(song, "S");
  const last = n[n.length - 1];
  return last.at + last.beats;
}

/** the pitch each part sounds at beat t (0 if none) */
function at(notes: Note[], t: number): number {
  const n = notes.find((n) => n.at <= t + 1e-9 && t < n.at + n.beats - 1e-9);
  return n?.midi ?? 0;
}

export function check(song: Song): string[] {
  const parts = Object.fromEntries(PARTS.map((p) => [p, parsePart(song, p)])) as Record<Part, Note[]>;
  const lens = PARTS.map((p) => { const n = parts[p]; return n[n.length - 1].at + n[n.length - 1].beats; });
  const problems: string[] = [];
  if (new Set(lens).size !== 1) problems.push(`parts differ in length: ${lens.join(", ")}`);
  // every onset in any part is a chord
  const onsets = [...new Set(PARTS.flatMap((p) => parts[p].map((n) => n.at)))].sort((a, b) => a - b);
  const chords = onsets.map((t) => ({ t, v: PARTS.map((p) => at(parts[p], t)) }));
  const label = (t: number) => {
    const bar = song.pickup ? (t < song.pickup ? 0 : Math.floor((t - song.pickup) / song.meter) + 1) : Math.floor(t / song.meter) + 1;
    const beat = song.pickup && t < song.pickup ? t + 1 : ((t - (song.pickup || 0)) % song.meter) + 1;
    return `m${bar}.${beat}`;
  };
  for (const c of chords) {
    for (let i = 0; i < 3; i++) {
      if (c.v[i] && c.v[i + 1] && c.v[i + 1] > c.v[i]) problems.push(`${label(c.t)} ${PARTS[i + 1]} above ${PARTS[i]}`);
    }
    if (c.v[0] && c.v[1] && c.v[0] - c.v[1] > 12) problems.push(`${label(c.t)} S–A wider than an octave`);
    if (c.v[1] && c.v[2] && c.v[1] - c.v[2] > 12) problems.push(`${label(c.t)} A–T wider than an octave`);
  }
  for (let k = 1; k < chords.length; k++) {
    const a = chords[k - 1].v, b = chords[k].v;
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
      if (!a[i] || !a[j] || !b[i] || !b[j]) continue;
      if (a[i] === b[i] && a[j] === b[j]) continue; // nothing moved
      const i1 = (a[i] - a[j]) % 12, i2 = (b[i] - b[j]) % 12;
      const moved = a[i] !== b[i] && a[j] !== b[j] && Math.sign(b[i] - a[i]) === Math.sign(b[j] - a[j]);
      if (moved && i1 === i2 && (i1 === 0 || i1 === 7))
        problems.push(`${label(chords[k].t)} parallel ${i1 ? "fifths" : "octaves"} ${PARTS[i]}–${PARTS[j]}`);
    }
  }
  return problems;
}

if (import.meta.main) {
  const ids = process.argv[2] ? [process.argv[2]] : Object.keys(SONGS);
  for (const id of ids) {
    const song = SONGS[id];
    const parts = Object.fromEntries(PARTS.map((p) => [p, parsePart(song, p)])) as Record<Part, Note[]>;
    console.log(`\n== ${song.title}: ${totalBeats(song)} beats, ${(totalBeats(song) * 60 / song.bpm).toFixed(1)} s at ${song.bpm} bpm`);
    const onsets = [...new Set(PARTS.flatMap((p) => parts[p].map((n) => n.at)))].sort((a, b) => a - b);
    for (const t of onsets) {
      const row = PARTS.map((p) => { const n = parts[p].find((n) => n.at <= t + 1e-9 && t < n.at + n.beats - 1e-9); return n?.midi ? nameOf(n.midi).padEnd(4) : "-   "; });
      const syl = parts.S.find((n) => n.at === t)?.syl ?? "";
      console.log(`${t.toFixed(1).padStart(5)}  ${row.join(" ")}  ${syl}`);
    }
    const problems = check(song);
    console.log(problems.length ? problems.map((p) => "  ! " + p).join("\n") : "  no problems");
  }
}
