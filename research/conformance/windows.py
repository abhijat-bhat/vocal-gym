"""Cut every CompMusic contour into fixed windows for the raga contrast model.

Each recording: cents above its fine tonic, a 5-frame median, the tani removed, then
resampled to a 10 ms grid (the hop RISE was trained on) and cut into windows. A window is
kept when at least half of it is voiced.

    python -I windows.py DATA_DIR OUT.npz [--seconds 3] [--hop 3]

OUT.npz holds:
  cents   (N, L) float16, cents above Sa, NaN where unvoiced
  raga    (N,)   index into `ragas`
  rec     (N,)   index into `mbids`
  start   (N,)   window start time in the recording (s)
  ragas, mbids, artists, titles
Contours are also saved whole (contours_<OUT name>.npz beside OUT) for the splice and edit tests.
"""
import argparse, json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves this folder off the path
import contour as C

GRID = 0.01  # s


def contour_on_grid(data, raga, mbid):
    base = os.path.join(data, raga, mbid)
    t, hz = C.load_pitch(base + ".pitch")
    sa = C.load_number(base + ".tonicFine") if os.path.exists(base + ".tonicFine") else C.load_number(base + ".tonic")
    c = C.median_smooth(C.to_cents(hz, sa), 5)
    for a, b in C.load_spans(base + ".taniSegKNN"):
        c[(t >= a) & (t <= b)] = np.nan
    grid = np.arange(0, t[-1], GRID)
    idx = np.clip(np.round(grid / np.median(np.diff(t[:1000]))).astype(int), 0, len(c) - 1)
    return grid, c[idx].astype(np.float32)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("data"); ap.add_argument("out")
    ap.add_argument("--seconds", type=float, default=3.0)
    ap.add_argument("--hop", type=float, default=3.0)
    ap.add_argument("--min-voiced", type=float, default=0.5)
    a = ap.parse_args()
    man = json.load(open(os.path.join(a.data, "manifest.json"), encoding="utf-8"))["recordings"]
    ragas = sorted({r["raga"] for r in man})
    L, H = int(round(a.seconds / GRID)), int(round(a.hop / GRID))
    X, R, REC, S = [], [], [], []
    whole = {}
    for i, r in enumerate(man):
        grid, c = contour_on_grid(a.data, r["raga"], r["mbid"])
        whole[r["mbid"]] = c.astype(np.float16)
        for s in range(0, len(c) - L, H):
            w = c[s:s + L]
            if np.mean(~np.isnan(w)) >= a.min_voiced:
                X.append(w.astype(np.float16)); R.append(ragas.index(r["raga"])); REC.append(i); S.append(s * GRID)
        print(f"[{i + 1}/{len(man)}] {r['raga']:13s} {len(c) * GRID / 60:5.1f} min  windows so far {len(X)}", flush=True)
    np.savez_compressed(a.out, cents=np.stack(X), raga=np.array(R, np.int16), rec=np.array(REC, np.int16),
                        start=np.array(S, np.float32), ragas=np.array(ragas), mbids=np.array([r["mbid"] for r in man]),
                        artists=np.array([r["artist"] for r in man]), titles=np.array([r["title"] for r in man]),
                        seconds=a.seconds, hop=a.hop)
    stem = os.path.splitext(os.path.basename(a.out))[0]
    np.savez_compressed(os.path.join(os.path.dirname(a.out), f"contours_{stem}.npz"), **whole)
    print(f"{len(X)} windows of {a.seconds} s from {len(man)} recordings, {len(ragas)} ragas")


if __name__ == "__main__":
    main()
