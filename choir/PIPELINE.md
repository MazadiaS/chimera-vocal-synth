# How the choir videos are made

How a written-down song becomes a checked video, which steps are plain code, and what a person
still has to do. For the first songs, those steps were done with Claude Code; the table below
says which ones and how to do each without AI. Written 2026-12-18, after the Jingle Bells video.

## The short answer

- **The pipeline itself needs no AI.** Once a song is written into `songs.ts`, one command
  makes both videos and checks them: `bun choir/make.ts <song>`. It renders the voices,
  mixes them, films the 3D choir, runs the checks, and writes a pass/fail report. Every step is
  ordinary code (Rust, TypeScript, ffmpeg, Chrome).
- **The voice is not AI either.** CHIMERA simulates the body (lungs, vocal folds, throat,
  tongue, lips) and the sound comes out of that simulation. It uses no recordings and no neural network.
- **The only AI in the chain is an optional check.** Whisper, a speech-recognition model,
  runs locally and reports how much of the lyric it can hear. Without it the
  report marks that check "skipped" and everything else still runs.
- **What Claude Code did by hand:** wrote the four-part arrangement, designed the camera moves, and
  tuned the mix when the words came out as mush. It also looked at contact sheets. A person can do each of these without AI;
  see "What still needs a person" below.

## The pipeline

```
songs.ts            the song as text: notes + lyrics for S, A, T, B
   │  score.ts      check it: bar lengths, one syllable per note, voice order, parallel 5ths/8ves
   ▼
render.ts           49 voices through the chimera CLI (physical model), each a little different
   │                  → voices/<name>.wav (sound) + voices/<name>.tele (pitch, jaw, lips, breath: 62.5 times a second)
   │  ffmpeg        pan each voice to where it stands, sum, hall reverb, level to -14 LUFS
   ▼
mix.wav + choir.json
   │
scene.ts, winter.ts the 3D choir in three.js: 49 wireframe bodies; each head's jaw and lips move
   │                 from its own .tele; words float out of the mouths; the camera follows SHOTS
   │  capture.ts    headless Chrome draws frame 0, 1, 2… each at its own time (never drops a
   │                 frame), pipes them to ffmpeg with mix.wav → H.264 MP4
   ▼
out/<song>-16x9.mp4, out/<song>-9x16.mp4
   │  make.ts       pitch · words (Whisper) · size/length/sync · black or frozen frames · loudness
   ▼                 · contact sheet (one frame a second)
out/<song>-report.md + out/<song>-<format>-sheet.jpg  →  a person looks once, then posts
```

## Each stage

Times are for Jingle Bells (49 voices, 1:31 of video) on an Apple Silicon Mac.

| # | stage | file | what it does | runs on | time | AI? |
|---|---|---|---|---|---|---|
| 1 | arrangement | `songs.ts` | the song as text: `"D4:1 B4:1 A4:1 G4:1 \| …"` per part, plus lyrics split into syllables (`Dash-ing through the snow`) | written by hand | (once per song) | no |
| 2 | check | `score.ts` | bars add up, one syllable per note, sopranos above altos above tenors above basses, no parallel fifths/octaves | bun | < 1 s | no |
| 3 | voices | `render.ts` → `target/release/chimera` | 1 lead + 12 per part. Each choir voice is detuned up to ±9 cents, starts up to ±10 ms early or late, and has its own vibrato, so it sounds like a crowd and not one voice copied. Seeded, so a re-render is identical | Rust (CHIMERA's engine) | ~2.5 min | no |
| 4 | mix | `render.ts` → ffmpeg | pan each voice by where its section stands, sum, add a hall reverb, level to −14 LUFS (phone loudness) | ffmpeg | seconds | no |
| 5 | scene | `scene.ts`, `winter.ts` | the snowy hill, tree, hats, falling snow, floating words, and the camera paths (`SHOTS`) | three.js in Chrome | — | no |
| 6 | film | `capture.ts` | Chrome draws each frame at its exact time, ffmpeg encodes it with the mix | Chrome (GPU) + ffmpeg | ~4 min per format | no |
| 7 | checks | `make.ts` | see below | ffmpeg, whisper.cpp | ~20 s | Whisper only |
| 8 | post | you | upload the 9:16 file to Instagram as a Reel | Instagram app | — | — |

### What the checks catch

| check | pass when | catches |
|---|---|---|
| arrangement | `score.ts` finds no problems | a typo in the notes or lyrics before 10 minutes of rendering |
| pitch | no silent notes, under 1% of notes more than 50 cents off | a voice that cracked, went silent or sang the wrong note |
| words | Whisper hears ≥ 40% of the lyric words, in order, in the mix. It also scores the lead alone, which separates a muddy mix from an unclear voice. A warning, never a failure | a mix where the reverb or the crowd drowns the words (a rough signal: see below) |
| video | right size; picture as long as the song + 2 s; sound and picture within 0.1 s | a cut-off or out-of-sync video |
| picture | no black stretch ≥ 0.3 s, no frozen stretch ≥ 1.5 s | a broken frame, the camera stuck or pointing at nothing |
| sound | −14 ± 1.5 LUFS, peak under −1 dBFS | too quiet or too loud for Instagram, clipping after upload |

Jingle Bells' results: everything passes except words, a warning. Whisper catches about a third
of the words in the mix ("spirit's bright"): 39% in the posted video, and 32% in a fresh render,
whose reverb noise differs. The lead alone scores 69%, so the words are only partly clear in the
full choir. They're printed in the air, which helps.

The words check is a rough signal, not a verdict. On the winter carol (below), Whisper understood the
lead alone (57%) and a single soprano almost line for line. For the full 17-voice choir it wrote
only "♪♪" at three different mix settings: it heard music, not speech. So a low mix score means
"listen to it", not "it's broken".

### Tested end to end (2026-12-18)

`bun choir/make.ts winter-carol` (our own "Soft and Slow"; no hand-made camera moves, default
mix) ran with nobody touching it. It took 3 minutes (render 18 s, filming 81 s per format, checks
about 20 s) and exited with code 0:
- **Passed:** arrangement, pitch (476 notes, median 3.4 cents), both videos' length, sync,
  picture and loudness.
- **Warning:** words, as above.
- **Housekeeping:** it deleted the voice WAVs and stopped the dev server it had started.

The contact sheets showed the one real gap, covered under camera moves below. The test videos were deleted afterwards.

## Run it yourself

Setup once (macOS; Linux and Windows are untested):

```sh
git clone https://github.com/MazadiaS/chimera-vocal-synth.git && cd chimera-vocal-synth
rustup target add wasm32-unknown-unknown   # Rust from rustup.rs
bun install                                # vite, three, playwright-core
bun run wasm                               # the voice engine for the browser (the 3D scene uses it)
cargo build --release -p chimera-cli       # the voice engine's command-line tool
brew install ffmpeg whisper-cpp            # whisper only for the words check
# Whisper model: ~/.cache/whisper/ggml-base.en.bin (148 MB); Google Chrome must be installed
```

Then:

```sh
bun choir/make.ts jingle-bells                  # everything, both formats (~11 min)
bun choir/make.ts jingle-bells --formats 9x16   # only the Reel
bun choir/make.ts jingle-bells --seconds 6      # a quick test: 6 s of video, into *-test files
bun choir/make.ts jingle-bells --only check     # re-check the videos already made (~20 s)
```

The command starts the dev server if it needs it and stops it afterwards. It deletes the
per-voice WAVs once the mix is made (about 400 MB for 49 voices) and exits with code 1 if any check
fails, so a script or a scheduled job can tell success from failure.

## What still needs a person

| step | what Claude Code did for the first songs | how to do it without AI |
|---|---|---|
| **choose the song** | checked that the words and tune are out of copyright: Jingle Bells (1857) is; a 1945 song like "Let It Snow" is not | only use songs whose words and tune are both out of copyright, or your own. In the US that means published before 1931; elsewhere it usually means the writers died more than 70 years ago. Make the arrangement yourself: a modern arrangement or recording of an old song can still be copyrighted |
| **write the arrangement** | wrote the four parts: the 1857 melody, with a harmony of its own. Split the lyrics into syllables, ran `score.ts` until clean | copy a public-domain four-part score (old hymnals, CPDL/ChoralWiki, IMSLP) into the notation at the top of `songs.ts`. `score.ts` points at the exact bar when something doesn't add up. Typing in a 1½-minute song takes about an hour |
| **camera moves** | wrote `SHOTS["jingle-bells"]` and the Reel's own `SHOTS["jingle-bells:9x16"]`, then fixed the framing from contact sheets | **16:9:** skip it. A song without its own shots gets default moves timed to the song: close on the lead, then a pull back past the tree to the whole choir. That worked in the test. **9:16:** the defaults are framed for a wide screen, so the opening close-up cuts the lead's face and words off at the sides for ~3 s (seen in the test). For a Reel, copy `SHOTS["jingle-bells:9x16"]` in `scene.ts` under the new song's id, change the beat numbers to the new song's sections, and check with `bun choir/sheet.ts <id> sheet.jpg <times> 10 --vertical`. That takes about half an hour of trial and error |
| **mix settings** | found that 49 voices plus the old reverb turned the words to mush, then lowered the hall 10 dB and raised the lead (now `mix` in `songs.ts`) | for a 49-voice choir start from Jingle Bells' `mix: { singers: 12, soloGain: 1.6, hall: 20 }`, and listen. Trust your ears over the words score |
| **look at it** | read contact sheets at 1 frame a second | open `out/<song>-<format>-sheet.jpg` (one image) and watch the video once with sound: about 2 minutes |

### A new song, start to finish, without Claude

1. Pick a public-domain tune with a four-part harmony (or write one).
2. Add it to `songs.ts`, copying the `jingle-bells` entry as a template. Fill in `id`, `title`, `bpm`, `meter`
   (beats per bar), `pickup` (beats before the first full bar), `choirIn` (the beat the choir
   joins the lead), `solo` (the lead's body and octave), `set: "winter"` for the snow scene, the four
   `parts` and, for a big choir, `mix`.
3. Run `bun choir/score.ts <id>` until it says `no problems`.
4. Run `bun choir/make.ts <id>`.
5. Open `out/<id>-report.md` and the contact sheets, and watch the video once.
6. Post `out/<id>-9x16.mp4`.

## Possible next automation (not built)

- **Import instead of typing:** a script that reads a MusicXML file (the format MuseScore and most
  score sites export, lyrics included) and writes the `songs.ts` entry. That removes the
  slowest manual step. Estimate: half a day; scores with repeats and verses need care.
- **Run it on a schedule:** `make.ts` already reports through its exit code and report file, so a
  launchd or cron job can run it. Filming needs Chrome and a GPU.
- **Post automatically:** Instagram allows this only through its Graph API with a business or
  creator account linked to a Facebook Page. Not set up.

## The other path: lip-syncing to a recording

The choir can also mouth an existing recording, and the sound is that recording. Its steps are in
the README ("Lip-sync to your own recording"):
1. Demucs, a separation model, splits the voice from the music.
2. `analyse.py` (librosa) finds each syllable's timing, pitch and vowel.
3. `lipsync.ts` turns that into mouth movements.

No Claude is needed, but Demucs is an AI model (about 1.5 GB to install). Use a recording you have
the rights to: a copyrighted one can get the video muted or taken down when posted.

## Where things are

| what | where |
|---|---|
| code | `choir/` |
| rendered voices and mixes | `public/shows/choir-<song>/` (gitignored) |
| videos, contact sheets, reports | `choir/out/` (gitignored) |
| traps found along the way | `README.md` in this folder |
