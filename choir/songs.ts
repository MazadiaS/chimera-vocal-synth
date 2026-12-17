/**
 * Choir arrangements for CHIMERA (our own SATB harmonisations of public-domain tunes and texts).
 *
 * Notation: "G4:2" = G4 for 2 beats, "r:1" = rest, "_:2" = hold the previous note 2 more beats
 * (a tie across a bar line), "|" = bar line (checked against the meter; the first bar may be a
 * pickup, the last may be short). Lyrics: one syllable per sounding note, syllables joined by
 * "-", "~" holds the previous vowel onto the next note (a melisma).
 */
export type Part = "S" | "A" | "T" | "B";

export interface Song {
  id: string;
  title: string;
  bpm: number;
  meter: number;
  pickup: number;
  /** the soloist sings the melody from the start; the choir comes in at this beat */
  choirIn: number;
  /** soloist's body, and semitones to shift the melody for it (−12: a man sings it an octave down) */
  solo: { body: "female" | "male"; shift: number };
  parts: Record<Part, { notes: string; lyrics: string }>;
  /** "winter": sung on the snowy hill by the Christmas tree, in hats, words in the air */
  set?: "winter";
  /** render.ts's defaults for this song (its flags override them): voices per part, the lead's
   *  level against the choir, and the hall's level in dB (see render.ts) */
  mix?: { singers?: number; soloGain?: number; hall?: number };
}

const JINGLE_VERSE = "Dash-ing through the snow, in a one horse o-pen sleigh, o-ver the fields we go, laugh-ing all the way; bells on bob-tail ring, mak-ing spi-rits bright, what fun it is to ride and sing a sleigh-ing song to-night!";
const JINGLE_CHORUS = "Jin-gle bells, jin-gle bells, jin-gle all the way; oh, what fun it is to ride in a one horse o-pen sleigh, hey! Jin-gle bells, jin-gle bells, jin-gle all the way; oh, what fun it is to ride in a one horse o-pen sleigh!";
const JINGLE = `${JINGLE_VERSE} ${JINGLE_CHORUS} ${JINGLE_CHORUS}`;

const CAROL = "Soft and slow, the snow-flakes fall, sil-ver light on roof and wall; gath-er round the shin-ing tree, sing a win-ter song with me.";

export const SONGS: Record<string, Song> = {
  // "Amazing Grace": John Newton (1779), tune NEW BRITAIN (1829/1835). Verse 1. Key G, 3/4.
  "amazing-grace": {
    id: "amazing-grace",
    title: "Amazing Grace",
    bpm: 74,
    meter: 3,
    pickup: 1,
    choirIn: 12, // "that saved a wretch like me"
    solo: { body: "female", shift: 0 },
    parts: {
      S: {
        notes: "D4:1 | G4:2 B4:.5 G4:.5 | B4:2 A4:1 | G4:2 E4:1 | D4:2 D4:1 | G4:2 B4:.5 G4:.5 | B4:2 A4:1 | D5:3 | _:2 B4:1 | D5:2 B4:.5 G4:.5 | B4:2 A4:1 | G4:2 E4:1 | D4:2 D4:1 | G4:2 B4:.5 G4:.5 | B4:2 A4:1 | G4:3 | _:2",
        lyrics: "A-ma-zing ~ grace, how sweet the sound, that saved a ~ wretch like me! I once was ~ lost, but now am found, was blind, but ~ now I see.",
      },
      A: {
        notes: "B3:1 | D4:2 D4:1 | G4:2 E4:1 | E4:2 C4:1 | B3:2 B3:1 | D4:2 E4:1 | G4:2 F#4:1 | F#4:3 | _:2 G4:1 | G4:2 D4:1 | D4:2 D4:1 | B3:2 C4:1 | B3:2 B3:1 | E4:2 D4:1 | D4:2 C4:1 | B3:3 | _:2",
        lyrics: "A-ma-zing grace, how sweet the sound, that saved a wretch like me! I once was lost, but now am found, was blind, but now I see.",
      },
      T: {
        notes: "G3:1 | B3:2 B3:1 | D4:2 C4:1 | C4:2 G3:1 | G3:2 G3:1 | B3:2 B3:1 | D4:2 D4:1 | A3:3 | _:2 B3:1 | B3:2 G3:1 | G3:2 F#3:1 | G3:2 G3:1 | G3:2 G3:1 | G3:2 G3:1 | G3:2 F#3:1 | G3:3 | _:2",
        lyrics: "A-ma-zing grace, how sweet the sound, that saved a wretch like me! I once was lost, but now am found, was blind, but now I see.",
      },
      B: {
        notes: "G2:1 | G2:2 G2:1 | G2:2 A2:1 | C3:2 C3:1 | G2:2 B2:1 | G2:2 E3:1 | D3:2 D3:1 | D3:3 | _:2 G2:1 | G2:2 B2:1 | D3:2 D3:1 | E3:2 C3:1 | G2:2 B2:1 | C3:2 B2:1 | D3:2 D3:1 | G2:3 | _:2",
        lyrics: "A-ma-zing grace, how sweet the sound, that saved a wretch like me! I once was lost, but now am found, was blind, but now I see.",
      },
    },
  },

  // "Joyful, Joyful, We Adore Thee": Henry van Dyke (1907) to Beethoven's "Ode to Joy" (1824).
  // Verse 1. Key G, 4/4. ("flowers" and "opening" sung in full, on split notes.)
  "ode-to-joy": {
    id: "ode-to-joy",
    title: "Ode to Joy",
    bpm: 100,
    meter: 4,
    pickup: 0,
    choirIn: 16, // line 2
    solo: { body: "male", shift: -12 },
    parts: {
      S: {
        notes: [
          "B4:1 B4:1 C5:1 D5:1 | D5:1 C5:1 B4:1 A4:1 | G4:1 G4:1 A4:1 B4:1 | B4:1.5 A4:.5 A4:2",
          "B4:1 B4:1 C5:1 D5:1 | D5:.5 D5:.5 C5:1 B4:1 A4:1 | G4:.5 G4:.5 G4:1 A4:1 B4:1 | A4:1.5 G4:.5 G4:2",
          "A4:1 A4:1 B4:1 G4:1 | A4:1 B4:.5 C5:.5 B4:1 G4:1 | A4:1 B4:.5 C5:.5 B4:1 A4:1 | G4:1 A4:1 D4:2",
          "B4:1 B4:1 C5:1 D5:1 | D5:1 C5:1 B4:1 A4:1 | G4:1 G4:1 A4:1 B4:1 | A4:1.5 G4:.5 G4:2",
        ].join(" | "),
        lyrics: "Joy-ful, joy-ful, we a-dore Thee, God of glo-ry, Lord of love; Hearts un-fold like flow-ers be-fore Thee, o-pen-ing to the sun a-bove. Melt the clouds of sin and ~ sad-ness; drive the ~ dark of doubt a-way; Giv-er of im-mor-tal glad-ness, fill us with the light of day!",
      },
      A: {
        notes: [
          "G4:1 G4:1 G4:1 G4:1 | G4:1 E4:1 D4:1 D4:1 | B3:1 E4:1 F#4:1 G4:1 | G4:1.5 F#4:.5 F#4:2",
          "G4:1 G4:1 G4:1 G4:1 | G4:.5 G4:.5 E4:1 D4:1 D4:1 | B3:.5 B3:.5 E4:1 F#4:1 G4:1 | F#4:1.5 D4:.5 D4:2",
          "F#4:1 D4:1 G4:1 E4:1 | F#4:1 G4:1 G4:1 E4:1 | F#4:1 G4:1 G4:1 E4:1 | E4:1 D4:1 A3:2",
          "G4:1 G4:1 G4:1 G4:1 | G4:1 E4:1 D4:1 D4:1 | B3:1 E4:1 F#4:1 G4:1 | F#4:1.5 D4:.5 D4:2",
        ].join(" | "),
        lyrics: "Joy-ful, joy-ful, we a-dore Thee, God of glo-ry, Lord of love; Hearts un-fold like flow-ers be-fore Thee, o-pen-ing to the sun a-bove. Melt the clouds of sin and sad-ness; drive the dark of doubt a-way; Giv-er of im-mor-tal glad-ness, fill us with the light of day!",
      },
      T: {
        notes: [
          "D4:1 D4:1 E4:1 D4:1 | B3:1 C4:1 G3:1 F#3:1 | G3:1 B3:1 D4:1 D4:1 | D4:1.5 D4:.5 D4:2",
          "D4:1 D4:1 E4:1 D4:1 | B3:.5 B3:.5 C4:1 G3:1 F#3:1 | G3:.5 G3:.5 B3:1 D4:1 D4:1 | C4:1.5 B3:.5 B3:2",
          "D4:1 A3:1 D4:1 B3:1 | D4:1 D4:1 D4:1 B3:1 | D4:1 D4:1 E4:1 C4:1 | B3:1 A3:1 F#3:2",
          "D4:1 D4:1 E4:1 D4:1 | B3:1 C4:1 G3:1 F#3:1 | G3:1 B3:1 D4:1 D4:1 | C4:1.5 B3:.5 B3:2",
        ].join(" | "),
        lyrics: "Joy-ful, joy-ful, we a-dore Thee, God of glo-ry, Lord of love; Hearts un-fold like flow-ers be-fore Thee, o-pen-ing to the sun a-bove. Melt the clouds of sin and sad-ness; drive the dark of doubt a-way; Giv-er of im-mor-tal glad-ness, fill us with the light of day!",
      },
      B: {
        notes: [
          "G2:1 G2:1 C3:1 B2:1 | G2:1 A2:1 B2:1 D3:1 | G2:1 E3:1 D3:1 G2:1 | D3:1.5 D3:.5 D3:2",
          "G2:1 G2:1 C3:1 B2:1 | G2:.5 G2:.5 A2:1 B2:1 D3:1 | G2:.5 G2:.5 E3:1 D3:1 G2:1 | D3:1.5 G2:.5 G2:2",
          "D3:1 F#3:1 D3:1 E3:1 | D3:1 G3:1 B2:1 E3:1 | D3:1 G2:1 E3:1 A2:1 | E3:1 F#3:1 D3:2",
          "G2:1 G2:1 C3:1 B2:1 | G2:1 A2:1 B2:1 D3:1 | G2:1 E3:1 D3:1 G2:1 | D3:1.5 G2:.5 G2:2",
        ].join(" | "),
        lyrics: "Joy-ful, joy-ful, we a-dore Thee, God of glo-ry, Lord of love; Hearts un-fold like flow-ers be-fore Thee, o-pen-ing to the sun a-bove. Melt the clouds of sin and sad-ness; drive the dark of doubt a-way; Giv-er of im-mor-tal glad-ness, fill us with the light of day!",
      },
    },
  },
  // "Soft and Slow" — an original winter carol (our words, our melody), made for the snow scene.
  // Key F, 3/4. Verse 1.
  "winter-carol": {
    id: "winter-carol",
    title: "Soft and Slow",
    bpm: 126,
    meter: 3,
    pickup: 0,
    choirIn: 0,
    solo: { body: "female", shift: 0 },
    parts: {
      S: {
        notes: "C5:2 A4:1 | F4:2 A4:1 | C5:2 Bb4:1 | A4:3 | D5:2 C5:1 | Bb4:2 A4:1 | G4:2 A4:1 | G4:3 | C5:2 D5:1 | C5:2 Bb4:1 | A4:2 Bb4:1 | C5:3 | D5:2 C5:1 | Bb4:2 G4:1 | A4:2 G4:1 | F4:3",
        lyrics: CAROL,
      },
      A: {
        notes: "F4:2 F4:1 | C4:2 F4:1 | E4:2 E4:1 | F4:3 | F4:2 F4:1 | F4:2 F4:1 | E4:2 F4:1 | E4:3 | F4:2 F4:1 | F4:2 G4:1 | F4:2 E4:1 | E4:3 | F4:2 F4:1 | G4:2 E4:1 | F4:2 E4:1 | C4:3",
        lyrics: CAROL,
      },
      T: {
        notes: "A3:2 C4:1 | A3:2 D4:1 | G3:2 G3:1 | A3:3 | Bb3:2 A3:1 | D4:2 C4:1 | C4:2 C4:1 | C4:3 | A3:2 Bb3:1 | A3:2 D4:1 | C4:2 C4:1 | G3:3 | Bb3:2 A3:1 | D4:2 Bb3:1 | A3:2 Bb3:1 | A3:3",
        lyrics: CAROL,
      },
      B: {
        notes: "F2:2 C3:1 | F2:2 D3:1 | C3:2 C3:1 | F2:3 | Bb2:2 F2:1 | Bb2:2 F2:1 | C3:2 F2:1 | C3:3 | F2:2 Bb2:1 | F2:2 Bb2:1 | F2:2 C3:1 | C3:3 | Bb2:2 F2:1 | Bb2:2 C3:1 | F2:2 C3:1 | F2:3",
        lyrics: CAROL,
      },
    },
  },

  // "Jingle Bells": James Lord Pierpont (1857), words and tune public domain. Verse 1 and the
  // chorus twice, key G, 4/4. Every part in the melody's rhythm, so the 49 voices say the words
  // together; everyone sings from the first note.
  "jingle-bells": {
    id: "jingle-bells",
    title: "Jingle Bells",
    bpm: 132,
    meter: 4,
    pickup: 0,
    choirIn: 0,
    solo: { body: "male", shift: -12 },
    set: "winter",
    // a voice for each of the 48 figures; with that many, the default hall (30) and an equal lead
    // turn the words to mush (Whisper heard "a foreign language"), so less hall and a louder lead
    mix: { singers: 12, soloGain: 1.6, hall: 20 },
    parts: {
      S: {
        notes: "D4:1 B4:1 A4:1 G4:1 | D4:3 D4:.5 D4:.5 | D4:1 B4:1 A4:1 G4:1 | E4:4 | E4:.5 E4:.5 C5:1 B4:1 A4:1 | F#4:4 | D5:1 D5:1 C5:1 A4:1 | B4:4 | D4:1 B4:1 A4:1 G4:1 | D4:4 | D4:1 B4:1 A4:1 G4:1 | E4:3 E4:1 | E4:1 C5:1 B4:1 A4:1 | D5:1 D5:1 D5:1 D5:1 | E5:1 D5:1 C5:1 A4:1 | G4:3 r:1 | B4:1 B4:1 B4:2 | B4:1 B4:1 B4:2 | B4:1 D5:1 G4:1.5 A4:.5 | B4:4 | C5:1 C5:1 C5:1.5 C5:.5 | C5:1 B4:1 B4:1 B4:.5 B4:.5 | B4:1 A4:1 A4:1 B4:1 | A4:2 D5:2 | B4:1 B4:1 B4:2 | B4:1 B4:1 B4:2 | B4:1 D5:1 G4:1.5 A4:.5 | B4:4 | C5:1 C5:1 C5:1.5 C5:.5 | C5:1 B4:1 B4:1 B4:.5 B4:.5 | D5:1 D5:1 C5:1 A4:1 | G4:4 | B4:1 B4:1 B4:2 | B4:1 B4:1 B4:2 | B4:1 D5:1 G4:1.5 A4:.5 | B4:4 | C5:1 C5:1 C5:1.5 C5:.5 | C5:1 B4:1 B4:1 B4:.5 B4:.5 | B4:1 A4:1 A4:1 B4:1 | A4:2 D5:2 | B4:1 B4:1 B4:2 | B4:1 B4:1 B4:2 | B4:1 D5:1 G4:1.5 A4:.5 | B4:4 | C5:1 C5:1 C5:1.5 C5:.5 | C5:1 B4:1 B4:1 B4:.5 B4:.5 | D5:1 D5:1 C5:1 A4:1 | G4:4 | _:2",
        lyrics: JINGLE,
      },
      A: {
        notes: "B3:1 D4:1 D4:1 D4:1 | B3:3 B3:.5 B3:.5 | B3:1 D4:1 D4:1 D4:1 | C4:4 | C4:.5 C4:.5 E4:1 E4:1 E4:1 | D4:4 | F#4:1 F#4:1 F#4:1 F#4:1 | G4:4 | B3:1 D4:1 D4:1 D4:1 | B3:4 | B3:1 D4:1 D4:1 D4:1 | C4:3 C4:1 | C4:1 E4:1 E4:1 E4:1 | F#4:1 F#4:1 F#4:1 F#4:1 | G4:1 G4:1 F#4:1 F#4:1 | D4:3 r:1 | G4:1 G4:1 G4:2 | G4:1 G4:1 G4:2 | G4:1 G4:1 E4:1.5 F#4:.5 | G4:4 | G4:1 G4:1 G4:1.5 G4:.5 | G4:1 G4:1 G4:1 G4:.5 G4:.5 | G4:1 G4:1 G4:1 G4:1 | F#4:2 F#4:2 | G4:1 G4:1 G4:2 | G4:1 G4:1 G4:2 | G4:1 G4:1 E4:1.5 F#4:.5 | G4:4 | G4:1 G4:1 G4:1.5 G4:.5 | G4:1 G4:1 G4:1 G4:.5 G4:.5 | F#4:1 F#4:1 F#4:1 F#4:1 | D4:4 | G4:1 G4:1 G4:2 | G4:1 G4:1 G4:2 | G4:1 G4:1 E4:1.5 F#4:.5 | G4:4 | G4:1 G4:1 G4:1.5 G4:.5 | G4:1 G4:1 G4:1 G4:.5 G4:.5 | G4:1 G4:1 G4:1 G4:1 | F#4:2 F#4:2 | G4:1 G4:1 G4:2 | G4:1 G4:1 G4:2 | G4:1 G4:1 E4:1.5 F#4:.5 | G4:4 | G4:1 G4:1 G4:1.5 G4:.5 | G4:1 G4:1 G4:1 G4:.5 G4:.5 | F#4:1 F#4:1 F#4:1 F#4:1 | D4:4 | _:2",
        lyrics: JINGLE,
      },
      T: {
        notes: "G3:1 G3:1 F#3:1 G3:1 | G3:3 G3:.5 G3:.5 | G3:1 G3:1 F#3:1 G3:1 | G3:4 | G3:.5 G3:.5 G3:1 G3:1 A3:1 | A3:4 | A3:1 A3:1 A3:1 C4:1 | B3:4 | G3:1 G3:1 F#3:1 G3:1 | G3:4 | G3:1 G3:1 F#3:1 G3:1 | G3:3 G3:1 | G3:1 G3:1 G3:1 A3:1 | A3:1 A3:1 A3:1 A3:1 | E4:1 E4:1 D4:1 D4:1 | B3:3 r:1 | D4:1 D4:1 D4:2 | D4:1 D4:1 D4:2 | D4:1 D4:1 C4:1.5 C4:.5 | B3:4 | E4:1 E4:1 E4:1.5 E4:.5 | E4:1 D4:1 D4:1 D4:.5 D4:.5 | C#4:1 C#4:1 C#4:1 C#4:1 | C4:2 C4:2 | D4:1 D4:1 D4:2 | D4:1 D4:1 D4:2 | D4:1 D4:1 C4:1.5 C4:.5 | B3:4 | E4:1 E4:1 E4:1.5 E4:.5 | E4:1 D4:1 D4:1 D4:.5 D4:.5 | D4:1 D4:1 D4:1 C4:1 | B3:4 | D4:1 D4:1 D4:2 | D4:1 D4:1 D4:2 | D4:1 D4:1 C4:1.5 C4:.5 | B3:4 | E4:1 E4:1 E4:1.5 E4:.5 | E4:1 D4:1 D4:1 D4:.5 D4:.5 | C#4:1 C#4:1 C#4:1 C#4:1 | C4:2 C4:2 | D4:1 D4:1 D4:2 | D4:1 D4:1 D4:2 | D4:1 D4:1 C4:1.5 C4:.5 | B3:4 | E4:1 E4:1 E4:1.5 E4:.5 | E4:1 D4:1 D4:1 D4:.5 D4:.5 | D4:1 D4:1 D4:1 C4:1 | B3:4 | _:2",
        lyrics: JINGLE,
      },
      B: {
        notes: "G2:1 G2:1 D3:1 G2:1 | G2:3 G2:.5 G2:.5 | G2:1 G2:1 D3:1 G2:1 | C3:4 | C3:.5 C3:.5 C3:1 E3:1 C3:1 | D3:4 | D3:1 D3:1 D3:1 D3:1 | G2:4 | G2:1 G2:1 D3:1 G2:1 | G2:4 | G2:1 G2:1 D3:1 G2:1 | C3:3 C3:1 | C3:1 C3:1 E3:1 C3:1 | D3:1 D3:1 D3:1 D3:1 | C3:1 C3:1 D3:1 D3:1 | G2:3 r:1 | G2:1 G2:1 G2:2 | G2:1 G2:1 G2:2 | G2:1 G2:1 G2:1.5 D3:.5 | G2:4 | C3:1 C3:1 C3:1.5 C3:.5 | C3:1 G2:1 G2:1 G2:.5 G2:.5 | A2:1 A2:1 A2:1 A2:1 | D3:2 D3:2 | G2:1 G2:1 G2:2 | G2:1 G2:1 G2:2 | G2:1 G2:1 G2:1.5 D3:.5 | G2:4 | C3:1 C3:1 C3:1.5 C3:.5 | C3:1 G2:1 G2:1 G2:.5 G2:.5 | D3:1 D3:1 D3:1 D3:1 | G2:4 | G2:1 G2:1 G2:2 | G2:1 G2:1 G2:2 | G2:1 G2:1 G2:1.5 D3:.5 | G2:4 | C3:1 C3:1 C3:1.5 C3:.5 | C3:1 G2:1 G2:1 G2:.5 G2:.5 | A2:1 A2:1 A2:1 A2:1 | D3:2 D3:2 | G2:1 G2:1 G2:2 | G2:1 G2:1 G2:2 | G2:1 G2:1 G2:1.5 D3:.5 | G2:4 | C3:1 C3:1 C3:1.5 C3:.5 | C3:1 G2:1 G2:1 G2:.5 G2:.5 | D3:1 D3:1 D3:1 D3:1 | G2:4 | _:2",
        lyrics: JINGLE,
      },
    },
  },
};
