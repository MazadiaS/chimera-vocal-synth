"""
Syllables of a sung vocal stem, for lip-sync: when each one starts and ends, its pitch, the vowel
its mouth takes (one of a e i o u) and the kind of consonant before it. Audio only: no words.

    python analyse.py vocals.wav out.json

Needs librosa, numpy and scipy (pip install librosa). The output feeds lipsync.ts.
"""
import json
import sys

import librosa
import numpy as np
import scipy.signal as sg

SR, HOP = 22050, 256                     # 11.6 ms frames
src, out = sys.argv[1], sys.argv[2]
y, _ = librosa.load(src, sr=SR, mono=True)
n_frames = 1 + len(y) // HOP
t = np.arange(n_frames) * HOP / SR

# ---- pitch, and how sure we are it's voiced
f0, _, vprob = librosa.pyin(y, fmin=70, fmax=700, sr=SR, frame_length=2048, hop_length=HOP)
f0, vprob = f0[:n_frames], vprob[:n_frames]

# ---- loudness of the voice band, and of hiss (s, sh, f, t)
S = np.abs(librosa.stft(y, n_fft=1024, hop_length=HOP))[:, :n_frames] ** 2
fr = librosa.fft_frequencies(sr=SR, n_fft=1024)
db = 10 * np.log10(S[(fr > 250) & (fr < 3500)].sum(0) + 1e-10)
hiss = 10 * np.log10(S[(fr > 4500) & (fr < 10000)].sum(0) + 1e-10)
smooth = lambda x, n: np.convolve(x, np.ones(n) / n, mode="same")
env = smooth(db, 3)
top = np.percentile(db, 97)

# ---- formants by LPC at 10 kHz (a man's F1/F2 sit well below 5 kHz)
y10 = librosa.resample(y, orig_sr=SR, target_sr=10000)
y10 = np.append(y10[0], y10[1:] - 0.94 * y10[:-1])
win = int(0.03 * 10000)
F1 = np.full(n_frames, np.nan)
F2 = np.full(n_frames, np.nan)
for i in range(n_frames):
    if vprob[i] < 0.3 or db[i] < top - 30:
        continue
    c = int(t[i] * 10000)
    seg = y10[max(0, c - win // 2): c + win // 2]
    if len(seg) < win or not np.any(seg):
        continue
    a = librosa.lpc(seg * np.hamming(len(seg)), order=12)
    r = np.roots(a)
    r = r[np.imag(r) > 0]
    f = np.angle(r) * 10000 / (2 * np.pi)
    bw = -np.log(np.abs(r)) * 10000 / np.pi
    f = np.sort(f[(bw < 450) & (f > 180)])
    if len(f) >= 2 and f[0] < 1000:
        F1[i] = f[0]
        F2[i] = f[1] if f[1] > f[0] + 250 else (f[2] if len(f) > 2 else np.nan)

# ---- where he sings: the stem is clean, so loud enough is enough; gaps shorter than a breath closed
active = db > top - 30
active = sg.medfilt(active.astype(float), 5) > 0.5
runs, i = [], 0
while i < n_frames:
    if active[i]:
        j = i
        while j < n_frames and active[j]:
            j += 1
        runs.append([i, j])
        i = j
    else:
        i += 1
phrases = []
for r in runs:
    if phrases and (r[0] - phrases[-1][1]) * HOP / SR < 0.2:
        phrases[-1][1] = r[1]
    else:
        phrases.append(r)
phrases = [p for p in phrases if (p[1] - p[0]) * HOP / SR >= 0.12]

# ---- syllables: loudness peaks (vowels) inside a phrase, split at the dips between them
VOWELS = {"a": (700, 1250), "e": (460, 1850), "i": (300, 2250), "o": (480, 950), "u": (330, 800)}
def vowel_of(f1, f2):
    if not np.isfinite(f1) or not np.isfinite(f2):
        return "a"
    return min(VOWELS, key=lambda v: np.hypot(np.log(f1 / VOWELS[v][0]) * 1.3, np.log(f2 / VOWELS[v][1])))

syl = []
min_gap = int(0.11 * SR / HOP)
for a, b in phrases:
    e = env[a:b]
    peaks, _ = sg.find_peaks(e, prominence=2.5, distance=min_gap)
    if len(peaks) == 0:
        peaks = np.array([int(np.argmax(e))])
    cuts = [0] + [p + int(np.argmin(e[p:q])) for p, q in zip(peaks[:-1], peaks[1:])] + [b - a]
    for k, p in enumerate(peaks):
        s0, s1 = a + cuts[k], a + cuts[k + 1]
        lo, hi = max(s0, a + p - 4), min(s1, a + p + 6)
        voiced = [j for j in range(s0, s1) if np.isfinite(f0[j]) and vprob[j] > 0.4]
        midi = float(np.median(librosa.hz_to_midi(f0[voiced]))) if voiced else None
        f1 = np.nanmedian(F1[lo:hi]) if np.any(np.isfinite(F1[lo:hi])) else np.nan
        f2 = np.nanmedian(F2[lo:hi]) if np.any(np.isfinite(F2[lo:hi])) else np.nan
        dip = float(e[p] - e[cuts[k]]) if k > 0 else 99.0
        lead = slice(max(a, s0 - 2), min(b, s0 + 4))
        hissy = bool(np.max(hiss[lead] - db[lead]) > 3)
        # where the voice actually sounds inside the syllable: within 14 dB of its peak
        loud = [j for j in range(s0, s1) if env[j] >= max(e[p] - 14, top - 30)]
        v0, v1 = (loud[0], loud[-1] + 1) if loud else (s0, s1)
        syl.append({
            "t0": round(float(t[s0]), 3), "t1": round(float(t[min(s1, n_frames - 1)]), 3),
            "peak": round(float(t[a + p]), 3),
            "v0": round(float(t[v0]), 3), "v1": round(float(t[min(v1, n_frames - 1)]), 3), "midi": None if midi is None else round(midi, 2),
            "vowel": vowel_of(f1, f2), "F1": None if not np.isfinite(f1) else round(float(f1)),
            "F2": None if not np.isfinite(f2) else round(float(f2)),
            "dip": round(dip, 1), "hiss": hissy, "phraseStart": k == 0,
        })

json.dump({
    "duration": round(len(y) / SR, 3),
    "phrases": [[round(float(t[a]), 3), round(float(t[min(b, n_frames - 1)]), 3)] for a, b in phrases],
    "syllables": syl,
    # the voice's loudness (dB re its loud end) every 4 frames, for checking the result
    "env": {"hop": round(4 * HOP / SR, 5), "db": [round(float(x - top), 1) for x in env[::4]]},
}, open(out, "w"))
print(f"{len(phrases)} phrases, {len(syl)} syllables, {sum(p[1] - p[0] for p in phrases) * HOP / SR:.1f} s sung")
