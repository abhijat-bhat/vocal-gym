"""Draw a stretch of a contour on its raga's swara grid, with held segments and any flags.

    python -I plot_contour.py DATA_DIR RAGA MBID START_S LENGTH_S OUT.png [--rules RAGA]

Lines: the raga's swaras (solid) and the other positions (dotted), across three octaves.
Grey: the contour. Blue bars: held segments (>= 80 ms). Red: held >= 0.15 s within 35 cents
of a position the rules' raga does not have. Orange: held as long, but between positions.
"""
import argparse, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves this folder off the path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import contour as C


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("data"); ap.add_argument("raga"); ap.add_argument("mbid")
    ap.add_argument("start", type=float); ap.add_argument("length", type=float); ap.add_argument("out")
    ap.add_argument("--rules", default=None)
    a = ap.parse_args()
    base = os.path.join(a.data, a.raga, a.mbid)
    t, hz = C.load_pitch(base + ".pitch")
    sa = C.load_number(base + ".tonicFine")
    c = C.median_smooth(C.to_cents(hz, sa), 5)
    w = (t >= a.start) & (t <= a.start + a.length)
    tw, cw = t[w], c[w]
    segs = C.held_segments(tw, cw)
    prof = C.load_profiles()
    rules = a.rules or a.raga
    allowed = set(C.raga_pcs(prof[rules]))
    own = set(C.raga_pcs(prof[a.raga])) if a.raga in prof else allowed

    lo = np.nanpercentile(cw, 1) - 150 if np.any(~np.isnan(cw)) else -600
    hi = np.nanpercentile(cw, 99) + 150 if np.any(~np.isnan(cw)) else 1800
    fig, ax = plt.subplots(figsize=(14, 6), dpi=110)
    for k in range(int(np.floor(lo / 100)), int(np.ceil(hi / 100)) + 1):
        p = k % 12
        name = C.PC_NAME[p] + ("'" if k >= 12 else ("." if k < 0 else ""))
        inr = p in own
        ax.axhline(k * 100, color="#2b6" if inr else "#bbb", lw=0.9 if inr else 0.6, ls="-" if inr else ":")
        ax.text(a.start + 0.003 * a.length, k * 100 + 8, name, fontsize=8, color="#185" if inr else "#999")
    ax.plot(tw, cw, color="#555", lw=0.8)
    for s, e, m in segs:
        _, p, dev = C.position(m)
        foreign = int(p) not in allowed and e - s >= 0.15
        colour = ("#d22" if abs(dev) <= 35 else "#e90") if foreign else "#26c"
        ax.plot([s, e], [m, m], color=colour, lw=3.5 if foreign else 2.5, solid_capstyle="butt")
    title = prof[a.raga]["name"] if a.raga in prof else a.raga
    ax.set_title(f"{title}  ·  Sa {sa:.1f} Hz  ·  {a.start:.0f}–{a.start + a.length:.0f} s"
                 + (f"  ·  checked against {prof[rules]['name']}" if rules != a.raga else ""))
    ax.set_xlabel("time (s)"); ax.set_ylabel("cents above Sa")
    ax.set_ylim(lo, hi)
    ax.set_xlim(a.start, a.start + a.length)
    fig.tight_layout()
    fig.savefig(a.out)
    print("wrote", a.out, "segments", len(segs))


if __name__ == "__main__":
    main()
