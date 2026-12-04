"""Combine the two flags of the raga contrast model, and measure them alone and together.

  neighbour  max over the chosen raga's neighbours j (NEIGHBOURS in contrast.py: its profile's allied ragas and the
             ragas one swara away) of log p(j | window) - log p(r | window): drift into a real neighbouring raga
  mistake    max over the chosen raga's mistake classes (a swara moved a semitone) of the same: a wrong swara,
             named
  combined   flagged when either passes its threshold. The two thresholds share one budget: both are set at the
             same quantile of correct singing, chosen so that together they flag 2% of correct windows (about 0.4
             flags a minute). Saved per raga as `thresholds`, for scoring new singing (evaluate_singer.py).

Each flag alone is also read at 2% of correct windows, for comparison. Tests: held-out windows of each neighbour
raga (real singing of the raga a singer might drift into), and the warped held-out windows of each mistake class
(all, and those where the swara is never held, which the held-note rule cannot judge).

    python -I combine.py WINDOWS.npz LOGP.npy EDITS.npz OUT.json [--swara-neighbours]

--swara-neighbours keeps only the neighbours that use a swara the chosen raga does not (drops Saveri for Mayamalavagowla,
whose swaras are all Mayamalavagowla's): a neighbour with the same swaras differs only in phrasing, and that flag
did not carry over to other singers (section 10.8 of the research document). The neighbours used are saved per raga
as `flagNeighbours`.
"""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves this folder off the path
from contrast import FOUR, NEIGHBOURS
import contour as C

RATE = 0.02


def flags(logp, ri, nb_idx, mc_idx):
    nb = (logp[:, nb_idx] - logp[:, [ri]]).max(1) if nb_idx else np.full(len(logp), -np.inf)
    mc = (logp[:, mc_idx] - logp[:, [ri]]).max(1) if mc_idx else np.full(len(logp), -np.inf)
    return nb, mc


def shared_thresholds(nb, mc, rate=RATE):
    """The quantile q, the same for both flags, at which either one fires on `rate` of correct windows."""
    lo, hi = 0.0, rate
    for _ in range(40):
        q = (lo + hi) / 2
        t_nb, t_mc = np.quantile(nb, 1 - q), np.quantile(mc, 1 - q)
        fa = np.mean((nb > t_nb) | (mc > t_mc))
        lo, hi = (q, hi) if fa < rate else (lo, q)
    q = lo
    return np.quantile(nb, 1 - q), np.quantile(mc, 1 - q), float(np.mean((nb > np.quantile(nb, 1 - q)) | (mc > np.quantile(mc, 1 - q))))


def flag_neighbours(r, swara_only=False):
    """The neighbours read by the flag: all of NEIGHBOURS[r], or only those using a swara r does not."""
    if not swara_only:
        return list(NEIGHBOURS[r])
    prof = C.load_profiles()
    own = set(C.raga_pcs(prof[r]))
    # a neighbour without a profile (Ritigaula) is kept: its swaras are not known here, and are not guessed
    return [j for j in NEIGHBOURS[r] if j not in prof or not set(C.raga_pcs(prof[j])) <= own]


def main():
    windows, logp_path, edits_path, out = sys.argv[1:5]
    swara_only = "--swara-neighbours" in sys.argv[5:]
    d = np.load(windows)
    y, ragas = d["raga"].astype(int), list(d["ragas"])
    logp = np.load(logp_path)
    e = np.load(edits_path)
    scored, classes, n_base = e["scored"], list(e["classes"]), int(e["n_base"])
    report = {}
    for r in FOUR:
        if r not in ragas:
            continue
        ri = ragas.index(r)
        used = [j for j in flag_neighbours(r, swara_only) if j in ragas]
        nb_idx = [ragas.index(j) for j in used]
        mc_idx = [n_base + k for k, c in enumerate(classes) if c.split("+")[0] == r]
        nb0, mc0 = flags(logp[scored & (y == ri)], ri, nb_idx, mc_idx)
        t_nb, t_mc, fa = shared_thresholds(nb0, mc0)
        alone_nb, alone_mc = np.quantile(nb0, 1 - RATE), np.quantile(mc0, 1 - RATE)

        def caught(rows):
            nb, mc = flags(rows, ri, nb_idx, mc_idx)
            return {"neighbourAlone": float(np.mean(nb > alone_nb)), "mistakeAlone": float(np.mean(mc > alone_mc)),
                    "combined": float(np.mean((nb > t_nb) | (mc > t_mc))), "windows": int(len(rows))}

        row = {"correctWindows": int(len(nb0)), "combinedFalseFlags": fa, "neighbours": {}, "mistakes": {},
               "thresholds": {"neighbour": float(t_nb), "mistake": float(t_mc), "rate": RATE},   # read by evaluate_singer.py
               "flagNeighbours": used}
        for j in NEIGHBOURS[r]:
            if j in ragas:
                row["neighbours"][j] = {**caught(logp[scored & (y == ragas.index(j))]), "basis": NEIGHBOURS[r][j]}
        for c in classes:
            if c.split("+")[0] != r or f"{c}|edit" not in e:
                continue
            ed, held = e[f"{c}|edit"], e[f"{c}|held"].astype(bool)
            row["mistakes"][c] = {"all": caught(ed), "movingOnly": caught(ed[~held])}
        report[r] = row
        print(f"{r}: {row['correctWindows']} correct windows, combined flags {fa:.3f} of them")
        print(f"   {'real neighbour':16s} {'neighbour':>9s} {'mistake':>8s} {'combined':>9s}")
        for j, v in row["neighbours"].items():
            print(f"   {j:16s} {v['neighbourAlone']:9.2f} {v['mistakeAlone']:8.2f} {v['combined']:9.2f}   ({v['windows']} windows, {v['basis']})")
        print(f"   {'mistake (moving)':16s}")
        for c, v in row["mistakes"].items():
            m = v["movingOnly"]
            print(f"   {c:16s} {m['neighbourAlone']:9.2f} {m['mistakeAlone']:8.2f} {m['combined']:9.2f}   ({m['windows']} windows)")
    json.dump(report, open(out, "w"), indent=1)


if __name__ == "__main__":
    main()
