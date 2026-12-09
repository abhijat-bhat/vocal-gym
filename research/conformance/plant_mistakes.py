"""Plant single-swara mistakes in real audio, as a test set for the whole chain (evaluate_singer.py).

For each take of a chosen raga, the pitch is tracked (RMVPE) and the raga's single-swara mistakes are taken from
contrast.substitutions (a swara moved a semitone to a position the raga does not use, from its profile). For each
mistake, a stretch of 0.3 to 1.5 s is found where the singing stays in that swara's region (between the midpoints to
its neighbouring swaras), and the audio of that stretch alone is pitch-shifted by the semitone (librosa's phase
vocoder, 20 ms crossfades). Its gamaka keeps its shape; only its place moves, as in the warped windows of
contrast.py, but here in sound, so the pitch tracker is tested too. The shifted stretch is tracked again to confirm
it moved. Stretches are at least GAP seconds apart; each is labelled "SW <new> for <old>", plus "held" when it
contains a note held 0.15 s or more and "moving" when it does not.

Caveats: anything else in the recording at that moment (a drone, a violin) is shifted too, and a real singer's
wrong swara is not a shifted right one [P22]. This tests the pipeline; the singer's own mistakes are the real test.

Controls (catch_rate.py reads them). `--sham F` puts a share F of the chosen stretches through the same processing
with no shift, labelled "SHAM <swara>": a flag there comes from the processing, not from a wrong swara. `--method
world` shifts with the WORLD vocoder (pyworld: Harvest, CheapTrick, D4C), which moves the pitch and keeps the
spectral envelope, so the formants stay where the singer's were; the phase vocoder (`librosa`, the default) moves
them with the pitch, about 6% for a semitone. `--seed` and `--gap` choose and space the stretches.

    python -I plant_mistakes.py AUDIO_DIR OUT_DIR --labels Mayamalavagowla,Mohanam [--per-label N] [--max-s 600]
        [--seed 11] [--gap 4] [--sham 0] [--method librosa|world] [--min-len 0.3] [--max-len 1.5]

AUDIO_DIR has a manifest.json (fetch_saraga_audio.py, extract_hf_clips.py, ingest_recordings.py); a vocal track is
used where there is one, and mixes with accompaniment are skipped. OUT_DIR gets WAVs, Audacity label files and a
manifest for evaluate_singer.py.
"""
import argparse, json, os, sys
import numpy as np
import soundfile as sf
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves this folder off the path
import contour as C
from verify_tonic import load, check
from evaluate_singer import RAGA, SR, grid_contour

MIN_S, MAX_S = 0.3, 1.5   # length of a planted stretch
GAP = 4.0                 # s between planted stretches (more than a 3 s window)
FADE = 0.02               # s


def regions(c, lo, src, hi):
    """Runs (start, end frame) where the pitch, folded into one octave, stays between the midpoints around src."""
    a, b = (lo + src) / 2, (src + hi) / 2
    f = np.mod(c - a, 1200) + a   # into [a, a + 1200)
    inside = ~np.isnan(c) & (f < b)
    runs, i, n = [], 0, len(c)
    while i < n:
        if not inside[i]:
            i += 1; continue
        j = i
        while j < n and inside[j]:
            j += 1
        runs.append((i, j)); i = j
    return runs


def world_shift(x, semitones):
    """The pitch of x moved by `semitones` with the WORLD vocoder, the spectral envelope (formants) kept."""
    import pyworld as pw
    xd = x.astype(np.float64)
    f0, t = pw.harvest(xd, SR, f0_floor=60.0, f0_ceil=1100.0, frame_period=5.0)
    sp, ap = pw.cheaptrick(xd, f0, t, SR), pw.d4c(xd, f0, t, SR)
    y = pw.synthesize(f0 * 2.0 ** (semitones / 12.0), sp, ap, SR, frame_period=5.0)
    return np.pad(y, (0, max(0, len(x) - len(y))))[:len(x)].astype(np.float32)


def shift(x, s, e, semitones, method="librosa"):
    import librosa
    pad = int(0.1 * SR)
    a, b = max(0, s - pad), min(len(x), e + pad)
    if method == "world":
        y = world_shift(x[a:b], semitones)
    else:
        y = librosa.effects.pitch_shift(x[a:b].astype(np.float32), sr=SR, n_steps=semitones)
    out = x.copy()
    k = int(FADE * SR)
    w = np.ones(e - s); w[:k] = np.linspace(0, 1, k); w[-k:] = np.linspace(1, 0, k)
    out[s:e] = (1 - w) * x[s:e] + w * y[s - a:e - a]
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("audio"); ap.add_argument("out")
    ap.add_argument("--labels", default="Mayamalavagowla,Mohanam")
    ap.add_argument("--per-label", type=int, default=0)
    ap.add_argument("--max-s", type=float, default=600.0)
    ap.add_argument("--seed", type=int, default=11, help="chooses the stretches and the sham ones")
    ap.add_argument("--gap", type=float, default=GAP, help="s at least between planted stretches")
    ap.add_argument("--sham", type=float, default=0.0, help="share of stretches processed with no shift (a control)")
    ap.add_argument("--method", choices=["librosa", "world"], default="librosa")
    ap.add_argument("--min-len", type=float, default=MIN_S, help="s, the shortest stretch planted")
    ap.add_argument("--max-len", type=float, default=MAX_S, help="s, the longest stretch planted")
    a = ap.parse_args()
    from rmvpe_onnx import RMVPE
    from pitch_bench import rmvpe_long
    from contrast import substitutions
    rm = RMVPE(device="cpu")
    prof = C.load_profiles()
    only = set(a.labels.split(","))
    man = json.load(open(os.path.join(a.audio, "manifest.json"), encoding="utf-8"))["recordings"]
    man = [r for r in man if r["label"] in only and r["label"] in RAGA and r.get("tonic")
           and ("vocal" in r["files"] or "clip" in r["files"])]
    if a.per_label:
        rng, by = np.random.default_rng(11), {}
        for r in man:
            by.setdefault(r["label"], []).append(r)
        man = [r for v in by.values() for r in rng.permutation(np.array(v, dtype=object))[:a.per_label]]
    rng = np.random.default_rng(a.seed)
    out, n_planted, misses = [], 0, 0
    for i, rec in enumerate(man):
        r = RAGA[rec["label"]]
        f = rec["files"].get("vocal") or rec["files"].get("clip")
        x = load(os.path.join(a.audio, f), a.max_s)
        t, hz, conf, _ = rmvpe_long(rm, x, SR)
        hz = np.where(conf >= 0.03, hz, 0.0)
        positions = C.raga_pcs(prof[r])
        sa_check = check(t, hz, rec["tonic"], positions)
        if not sa_check or sa_check["suspect"]:
            print(f"[{i + 1}/{len(man)}] skipped {rec['recording']}: stated Sa looks wrong or nothing held", flush=True)
            continue
        grid, c = grid_contour(t, hz, rec["tonic"])
        held = C.held_segments(grid, c)
        held = held[held[:, 1] - held[:, 0] >= 0.15]
        by_class = []
        for cls in substitutions([r]):
            cand = [(s, e, cls, src, dst) for lo, src, dst, hi in cls["warps"]
                    for s, e in regions(c, lo, src, hi) if a.min_len <= (e - s) * 0.01 <= a.max_len]
            rng.shuffle(cand)
            by_class.append(cand)
        rng.shuffle(by_class)
        chosen = []

        def fits(s, e):
            return all(min(abs(s - e2), abs(e - s2)) * 0.01 >= a.gap and not (s < e2 and e > s2) for s2, e2, *_ in chosen)
        while any(by_class):   # round robin over the mistake classes, so each is planted as often as the audio allows
            for cand in by_class:
                while cand:
                    z = cand.pop()
                    if fits(z[0], z[1]):
                        chosen.append(z); break
        y, labels = x.copy(), []
        for s, e, cls, src, dst in sorted(chosen, key=lambda z: z[0]):
            s_t, e_t = grid[s], grid[e - 1] + 0.01
            sham = rng.random() < a.sham
            if sham:
                dst = src
            y = shift(y, int(s_t * SR), int(e_t * SR), (dst - src) / 100.0, a.method)
            is_held = bool(np.any((held[:, 0] < e_t) & (held[:, 1] > s_t)))
            old, new = C.PC_NAME[(src // 100) % 12], C.PC_NAME[(dst // 100) % 12]
            text = f"SHAM {old}" if sham else f"SW {new} for {old}"
            labels.append((s_t, e_t, f"{text} {'held' if is_held else 'moving'}", src, dst))
        # did the stretch move? median pitch of each stretch, tracked again
        t2, hz2, conf2, _ = rmvpe_long(rm, y, SR)
        _, c2 = grid_contour(t2, np.where(conf2 >= 0.03, hz2, 0.0), rec["tonic"])
        kept = []
        n = min(len(c), len(c2))
        for s_t, e_t, text, src, dst in labels:
            sl = slice(int(s_t / 0.01), min(n, int(e_t / 0.01)))
            diff = c2[sl] - c[sl]
            moved = np.nanmedian(diff) if np.any(~np.isnan(diff)) else np.nan
            if np.isfinite(moved) and abs(moved - (dst - src)) <= 35:
                kept.append((s_t, e_t, text))
            else:
                misses += 1
        if not kept:
            continue
        d = os.path.join(a.out, rec["label"]); os.makedirs(d, exist_ok=True)
        stem = f"{rec['recording']}.planted"
        sf.write(os.path.join(d, stem + ".wav"), y, SR, subtype="PCM_16")
        with open(os.path.join(d, stem + ".txt"), "w", encoding="utf-8") as fh:
            for s_t, e_t, text in kept:
                fh.write(f"{s_t:.3f}\t{e_t:.3f}\t{text}\n")
        n_planted += len(kept)
        out.append({"label": rec["label"], "recording": stem, "tonic": rec["tonic"], "type": "planted",
                    "seed": a.seed, "method": a.method, "source": rec["recording"],
                    "files": {"vocal": os.path.join(rec["label"], stem + ".wav")},
                    "labels": os.path.join(rec["label"], stem + ".txt"), "from": f})
        print(f"[{i + 1}/{len(man)}] {rec['label']:16s} {rec['recording'][:30]:30s} {len(kept)} planted: "
              + ", ".join(k[2] for k in kept), flush=True)
    os.makedirs(a.out, exist_ok=True)
    json.dump({"source": f"mistakes planted by plant_mistakes.py in {a.audio}; evaluation only", "recordings": out},
              open(os.path.join(a.out, "manifest.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"{n_planted} mistakes planted in {len(out)} takes; {misses} dropped because the shift did not show in the pitch")


if __name__ == "__main__":
    main()
