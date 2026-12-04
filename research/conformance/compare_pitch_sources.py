"""The same performance through two pitch sources: CompMusic's contour (what the model was trained on) and RMVPE on
the Saraga audio (what the coach will hear). For each recording in both datasets, over the minutes Saraga's file
covers, with the same Sa (CompMusic's fine tonic):
  voiced     the share of frames each source calls voiced, and the share both do
  agree      where both are voiced: the share within 50 cents of each other, and within 50 cents of an octave apart
  flagged    the share of 3 s windows (one a second) that the combined flag of the saved model flags, from each source
It isolates the tracker: the singing, the Sa and the model are the same. (These recordings were in the model's
training, so their flags from CompMusic's contour are lower than on new singing would be.)

    python -I compare_pitch_sources.py COMPMUSIC_DIR SARAGA_AUDIO_DIR OUT.json [--track vocal|mix]
"""
import argparse, json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves this folder off the path
import contour as C
from windows import contour_on_grid
from verify_tonic import load
from evaluate_singer import grid_contour, model_flags, SR


def align(c1, c2, max_s=60.0):
    """The lag in frames (c2[i] ~ c1[i + lag]) at which the two contours agree best within 50 cents: coarse in
    steps of 0.1 s over +-max_s on the first 4 minutes, then to the frame. The two datasets' files of one
    performance need not start at the same moment."""
    m = min(len(c2), 24000)
    def score(lag):
        a = c1[max(0, lag):max(0, lag) + m] if lag >= 0 else c1[:m + lag]
        b = c2[:m] if lag >= 0 else c2[-lag:-lag + len(a)]
        k = min(len(a), len(b))
        a, b = a[:k], b[:k]
        both = ~np.isnan(a) & ~np.isnan(b)
        return np.mean(np.abs(a[both] - b[both]) <= 50) * both.mean() if both.any() else 0.0
    coarse = max(range(-int(max_s * 100), int(max_s * 100) + 1, 10), key=score)
    return max(range(coarse - 10, coarse + 11), key=score)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("compmusic"); ap.add_argument("saraga"); ap.add_argument("out")
    ap.add_argument("--track", default="vocal")
    ap.add_argument("--model", default="out/contrast2/model_tcn+sub[40].pt")
    ap.add_argument("--combine", default="out/combine40_4fold.json")
    a = ap.parse_args()
    import torch
    torch.set_num_threads(2)
    from contrast import load_scorer, FOUR
    from rmvpe_onnx import RMVPE
    scorer, meta = load_scorer(a.model)
    thr = {k: v["thresholds"] for k, v in json.load(open(a.combine)).items()}
    names = {k: v.get("name", k) for k, v in C.load_profiles().items()}
    rm = RMVPE(device="cpu")
    cm = {r["mbid"]: r for r in json.load(open(os.path.join(a.compmusic, "manifest.json"), encoding="utf-8"))["recordings"]}
    sar = json.load(open(os.path.join(a.saraga, "manifest.json"), encoding="utf-8"))["recordings"]
    out = []
    for s in sar:
        c_rec = cm.get(s.get("mbid"))
        if not c_rec or a.track not in s["files"]:
            continue
        r = c_rec["raga"]
        base = os.path.join(a.compmusic, r, c_rec["mbid"])
        sa = C.load_number(base + ".tonicFine") if os.path.exists(base + ".tonicFine") else C.load_number(base + ".tonic")
        g1, c1 = contour_on_grid(a.compmusic, r, c_rec["mbid"])
        x = load(os.path.join(a.saraga, s["files"][a.track]), 1e9)
        t, hz, conf, _ = rm.predict(x, SR)
        g2, c2 = grid_contour(t, np.where(conf >= 0.03, hz, 0.0), sa)
        lag = align(c1, c2)
        if lag > 0:     # Saraga's audio starts later in the performance than CompMusic's
            c1 = c1[lag:]
        elif lag < 0:
            c2, g2 = c2[-lag:], g2[:len(g2) + lag]
        n = min(len(c1), len(c2), len(g2))
        c1, c2, g = c1[:n].astype(np.float32), c2[:n], g2[:n]
        v1, v2 = ~np.isnan(c1), ~np.isnan(c2)
        both = v1 & v2
        d = c2[both] - c1[both]
        row = {"raga": r, "recording": s["recording"], "track": a.track, "minutes": n * 0.01 / 60, "lagSeconds": lag * 0.01,
               "voicedCompmusic": float(v1.mean()), "voicedRmvpe": float(v2.mean()), "voicedBoth": float(both.mean()),
               "within50": float(np.mean(np.abs(d) <= 50)) if len(d) else None,
               "octaveApart": float(np.mean(np.abs(np.abs(d) - 1200) <= 50)) if len(d) else None,
               "medianDiff": float(np.median(d)) if len(d) else None}
        if r in FOUR:
            for name, c in (("Compmusic", c1), ("Rmvpe", c2)):
                ev, nw, nh = model_flags(scorer, meta, thr[r], r, g, c, names)
                row[f"flagged{name}"] = nh / max(nw, 1)
                row[f"flagsPerMin{name}"] = len(ev) / max(1e-9, np.mean(~np.isnan(c)) * len(c) * 0.01 / 60)
        out.append(row)
        print(f"{r:13s} {s['recording'][:32]:32s} {row['minutes']:4.1f} min  lag {row['lagSeconds']:+6.2f} s  voiced CM {row['voicedCompmusic']:.2f} "
              f"RMVPE {row['voicedRmvpe']:.2f} both {row['voicedBoth']:.2f}  within 50 c {row['within50']:.2f}  "
              f"octave apart {row['octaveApart']:.2f}"
              + (f"  flagged CM {row['flaggedCompmusic']:.3f} RMVPE {row['flaggedRmvpe']:.3f}" if "flaggedRmvpe" in row else ""), flush=True)
    json.dump(out, open(a.out, "w"), indent=1)


if __name__ == "__main__":
    main()
