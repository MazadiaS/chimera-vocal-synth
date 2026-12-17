# CHIMERA Choir

A choir of 49 singers, each with its own CHIMERA voice, singing four-part arrangements of
public-domain songs on wireframe bodies. One command renders it to a checked video, 16:9 or 9:16
for Reels.

![The choir singing Jingle Bells in the snow](media/jingle-bells.gif)

This folder is an add-on in a fork of [CHIMERA](https://github.com/jamesondh/chimera-vocal-synth),
jamesondh's physical-modelling voice synthesizer. It isn't part of the official project. Choir
pipeline by [MazadiaS](https://github.com/MazadiaS), built with
[Claude Code](https://claude.com/claude-code).

## What it does

- **Real synthesized voices, no samples:** CHIMERA simulates lungs, vocal folds, throat and lips,
  and every sound comes out of that simulation. It uses no recordings and no neural network.
  Each of the 48 choir voices is slightly detuned, early or late, with its own vibrato, so the
  choir sounds like a crowd, not one voice copied.
- **Mouths that move with the sound:** each head's jaw and lips follow its own voice's
  telemetry. In the winter scene the words float out of the singers' mouths as they're sung.
- **One command, checked:** `bun choir/make.ts <song>` renders, mixes, films both formats, then
  checks pitch, words, length, sync, black or frozen frames and loudness. It writes a pass/fail
  report and a contact sheet to look over.

How each stage works, what still needs a person, and how to add a song:
[PIPELINE.md](PIPELINE.md).

## Quick start

Tested on macOS (Apple Silicon) only. You need [Bun](https://bun.sh),
[Rust](https://rustup.rs), ffmpeg and Google Chrome.

```sh
git clone https://github.com/MazadiaS/chimera-vocal-synth.git
cd chimera-vocal-synth
rustup target add wasm32-unknown-unknown
bun install
bun run wasm                              # the voice engine for the browser (the 3D scene uses it)
cargo build --release -p chimera-cli      # the voice engine for the command line
bun choir/make.ts amazing-grace --seconds 5   # a 5-second test, ~1 min
bun choir/make.ts jingle-bells                # the full Jingle Bells, both formats, ~11 min
```

The videos, contact sheets and report land in `choir/out/`. For the optional words check, install
`whisper-cpp` (`brew install whisper-cpp`) and put the
[`ggml-base.en.bin`](https://huggingface.co/ggerganov/whisper.cpp/tree/main) model in
`~/.cache/whisper/` (or point `WHISPER_MODEL` at it).

To watch a song live with sound, run `./node_modules/.bin/vite --host 127.0.0.1` and open
http://127.0.0.1:5317/choir/?song=jingle-bells, then click to start. Render the song first. Add
`&still=12` for one frame at 12 s, or `&cam=x,y,z,aimX,aimY,aimZ` for a fixed camera (cm;
singers face +x).

## Songs

| id | song | length | notes |
|---|---|---|---|
| `jingle-bells` | Jingle Bells (J. L. Pierpont, 1857) | 88 s | verse + chorus twice, in the snow; a voice for each of the 49 figures; its own 9:16 camera moves |
| `amazing-grace` | Amazing Grace (John Newton, 1779; tune 1829) | 39 s | the lead alone, then the choir joins |
| `ode-to-joy` | "Joyful, Joyful, We Adore Thee" (Henry van Dyke, 1907) to Beethoven's Ode to Joy (1824) | 38 s | |
| `winter-carol` | "Soft and Slow", an original carol written for this project | 23 s | in the snow |

All four arrangements are original to this project. The words and tunes are public domain, or
original in the case of `winter-carol`. Keep it that way: no copyrighted songs, lyrics or recordings
go in this repo.

## Files

| file | what |
|---|---|
| `make.ts` | everything below in order, then the checks → `out/<song>-report.md`; exits 1 on a failed check |
| `songs.ts` | the arrangements (the notation is explained at the top), with each song's mix settings |
| `score.ts` | parser and checker: `bun choir/score.ts [song]` (bar lengths, syllables, voice order, parallel fifths/octaves) |
| `render.ts` | a lead plus N singers per part through the `chimera` CLI, then the mix: `bun choir/render.ts <song> [--mix-only]` |
| `scene.ts`, `index.html` | the 3D choir and its camera moves (`SHOTS`) |
| `winter.ts` | the snow scene: hill, tree, falling snow, moon, Santa hats, words out of the mouths |
| `capture.ts` | headless Chrome, frame by frame, to MP4: `bun choir/capture.ts <song> [--vertical] [--seconds N]` |
| `sheet.ts` | frames at chosen times tiled into one JPEG, for checking camera moves: `bun choir/sheet.ts <song> <out.jpg> <t1,t2,…> [cols] [--vertical]` |
| `still.ts` | one 1920x1080 PNG from a fixed camera: `bun choir/still.ts <song> <t> <x,y,z,ax,ay,az> <fov>` |
| `lipsync/` | the choir mouthing a recording instead of singing (below) |

Rendered voices go to `public/shows/choir-<song>/`, and videos to `choir/out/`. Both are
ignored by git.

## Lip-sync to your own recording

The choir can also mouth an existing recording, with the recording as the sound. Use one you
have the rights to, such as your own song or performance. The lyrics never appear: musical
notes (♪ ♫ ♬) float out of the mouths instead.

1. Split the voice from the music with [Demucs](https://github.com/adefossez/demucs):
   `python -m demucs --two-stems=vocals -n htdemucs song.wav`. It's a separation model, about 1.5 GB
   with PyTorch, and runs on a CPU in a few minutes.
2. `python choir/lipsync/analyse.py vocals.wav choir/lipsync/data/syllables.json` (needs librosa).
   This finds each syllable's timing from loudness peaks, its pitch, and its vowel (from the voice's
   formants, the nearest of a e i o u).
3. `bun choir/lipsync/lipsync.ts my-song choir/lipsync/data/syllables.json song.wav`. This makes a
   stand-in melody per singer ("ma", "lo", "se"…), rendered only for its mouth movements.
4. `bun choir/capture.ts my-song`.

`choir/lipsync/data/` is git-ignored, so a recording and anything made from it stay out of the repo.
In one test, the stand-in voices sounded in the same 10 ms frames as the original singer's voice
81% of the time, with no drift over the song.

## Notes and traps

- With 49 voices, the old hall reverb and ±18 ms onset spread turned the words to mush (Whisper
  heard "singing in a foreign language"). 10 dB less hall, a louder lead and an onset spread of
  ±18·√(4/singers) ms brought them back. Jingle Bells' `mix` in `songs.ts` holds those settings.
- Whisper often hears a full choir as music only ("♪♪") even when each voice is clear, so the
  words check is a warning, never a failure. It also scores the lead alone.
- A hyphen in the lyrics splits syllables and is dropped from the floating words, so write "one
  horse", not "one-horse".
- ffmpeg's `afir` reverb comes out about 40 dB under the dry voices, so the hall needs
  `volume=30dB` (the `--hall` setting) or it's inaudible.
- A head's lines ignore depth (to show the vocal tract through the skin), so the scene paints
  figures far to near. Otherwise back-row faces glow through front-row bodies.
- Silent singers get a closed-mouth rest pose; the engine's own rest is half open.
- The default camera moves are framed for 16:9. In 9:16 they crop the lead at the opening, so
  give a Reel its own `SHOTS["<song>:9x16"]` (as `jingle-bells` has). Keep faces and words between
  15% and 70% of the height, clear of Instagram's buttons and caption.
- The per-voice WAVs (~8 MB each) are deleted after mixing; `--mix-only` needs them, so render
  again to re-mix. Renders are seeded, so a re-render gives the same mix.

## Credits and licence

- [CHIMERA](https://github.com/jamesondh/chimera-vocal-synth) by jamesondh: the voice engine, the
  3D head and body rig, and the fonts. MIT; bundled third-party files keep their own licences (see
  the top-level README).
- The choir pipeline (this folder): MazadiaS, built with Claude Code. MIT, like the rest of the
  repo.
- Songs: public-domain words and tunes, with arrangements original to this project.
