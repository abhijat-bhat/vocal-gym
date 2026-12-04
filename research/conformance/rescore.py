"""Re-score saved cross-validated predictions two ways, without retraining.

  named  s = log p(n | window) - log p(r | window): the chosen raga r against one named neighbour n
  any    s = max over every other raga j of log p(j | window) - log p(r | window), naming the j that wins
  gated  "any", counted only where the window sings a position the chosen raga does not use (its swaras from
         data/raga-profiles.json); elsewhere never flagged

A mistake that sounds like none of the named neighbours moves only the second. For each pair's neighbour windows
(the neighbour raga singing the differing swara), the share flagged at the threshold that flags 2% of correct
windows of r, under each score, and under "any" how often the raga it names is the true neighbour.

    python -I rescore.py WINDOWS.npz OUT.json LOGP.npy [LOGP.npy ...]
"""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves this folder off the path
from contrast import PAIRS, sung_in, sung_positions, outside_score
import contour as C


def scores(logp, r, n=None):
    if n is not None:
        return logp[:, n] - logp[:, r], np.full(len(logp), n)
    other = logp.copy()
    other[:, r] = -np.inf
    j = other.argmax(1)
    return other[np.arange(len(logp)), j] - logp[:, r], j


def main():
    windows, out, files = sys.argv[1], sys.argv[2], sys.argv[3:]
    d = np.load(windows)
    cents, y, ragas = d["cents"], d["raga"].astype(int), list(d["ragas"])
    sung = {}
    for p in PAIRS:
        ni = ragas.index(p["n"])
        sel = np.where(y == ni)[0]
        s_ = np.zeros(len(y), bool)
        s_[sel] = sung_in(cents[sel], p["zone"])[0]
        sung[p["name"]] = s_
    prof = C.load_profiles()
    need = np.where(np.isin(y, [ragas.index(p[k]) for p in PAIRS for k in ("r", "n")]))[0]
    pos = np.zeros((len(y), 12), bool)
    pos[need] = sung_positions(cents[need])
    report = {}
    for f in files:
        logp = np.load(f)
        name = os.path.basename(f)[5:-4]
        rows = {}
        for p in PAIRS:
            ri, ni = ragas.index(p["r"]), ragas.index(p["n"])
            neg_sel, pos_sel = y == ri, (y == ni) & sung[p["name"]]
            row = {}
            for mode in ("named", "any", "gated"):
                if mode == "gated":
                    s, who = outside_score(logp, ri, pos, C.raga_pcs(prof[p["r"]]))
                else:
                    s, who = scores(logp, ri, ni if mode == "named" else None)
                thr = np.quantile(s[neg_sel], 0.98)
                hit = s[pos_sel] > thr
                row[mode] = {"caught2": float(hit.mean())}
                row[mode]["correctGated"] = float(np.mean(np.isfinite(s[neg_sel]))) if mode == "gated" else None
                if mode != "named":
                    row[mode]["namesNeighbour"] = float(np.mean(who[pos_sel][hit] == ni)) if hit.any() else None
                    named = np.bincount(who[pos_sel][hit], minlength=len(ragas))
                    row[mode]["namedMost"] = [ragas[k] for k in np.argsort(-named)[:3] if named[k]]
            rows[p["name"]] = row
        report[name] = rows
        print(name)
        for k, v in rows.items():
            g = v["gated"]
            print(f"   {k[:44]:44s} named {v['named']['caught2']:.2f}   any {v['any']['caught2']:.2f}   gated {g['caught2']:.2f}"
                  f"   (correct windows past the gate {g['correctGated']:.2f}; gated names the neighbour in {g['namesNeighbour'] if g['namesNeighbour'] is None else round(g['namesNeighbour'], 2)})")
    json.dump(report, open(out, "w"), indent=1)


if __name__ == "__main__":
    main()
