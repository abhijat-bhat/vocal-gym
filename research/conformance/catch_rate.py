"""How many planted wrong swaras the coach catches in one singer's takes, and at what cost in false flags.

plant_mistakes.py plants single-swara mistakes (and, with --sham, stretches processed with no shift) in the singer's
correct takes. This reads those takes and the correct takes themselves with the coach's three parts (the held-note
rule, the turning-point rule, the model's combined flag) and reports:

- catch rate: the share of planted mistakes that a flag overlaps (within COLLAR, as evaluate_singer.py), for each
  part and together, split into held and moving mistakes and by the swara planted, with Wilson 95% intervals, and
  whether a flag names the planted swara;
- false flags a minute, on the correct takes themselves and on the planted takes away from every label;
- the sham control: the share of sham stretches flagged, against the same stretches in the original take, so a
  flag caused by the processing shows as a difference;
- the model at several thresholds, each set leave-one-take-out: for a planted take, the thresholds come only from
  the correct takes other than the one it was planted in, so no take is scored with thresholds set on it. The app's
  thresholds (set on all the correct takes, so in sample) and CompMusic's are reported beside them.

The intervals treat mistakes as independent; mistakes in one take share a voice and a recording, so they are
narrower than the truth, and the per-take rates are given to show the spread.

    python -I catch_rate.py --correct data/recordings --planted out/planted_day1/librosa_s11,... --out out/catch_rate_day1
        [--raga Mayamalavagowla] [--trackers yin,rmvpe] [--rates 0.005,0.01,0.02,0.05,0.1]
"""
import argparse, json, math, os, sys, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves this folder off the path
import contour as C
from verify_tonic import load, check
from combine import flags as score_flags, shared_thresholds
from evaluate_singer import (RAGA, GRID, WIN, HOP, MIN_VOICED, TURN, tracked, grid_contour, octave_shift, held_flags,
                             turn_flags, read_labels, overlaps)

SOURCES = ("rule", "turn", "model")
GROUPS = {"rule": ("rule",), "turn": ("turn",), "model": ("model",), "rules": ("rule", "turn"), "any": SOURCES}


def wilson(k, n, z=1.96):
    if n == 0:
        return [None, None]
    p = k / n
    d = 1 + z * z / n
    m = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return [round(max(0.0, m - h), 4), round(min(1.0, m + h), 4)]


def rate(k, n):
    return {"k": int(k), "n": int(n), "rate": round(k / n, 4) if n else None, "ci95": wilson(k, n)}


class Reader:
    """A take's contour, rule flags and model window scores, computed once."""

    def __init__(self, scorer, meta, trk, r, neighbours, max_s, cache, sustained=False):
        self.sustained = sustained
        from contrast import NEIGHBOURS
        self.scorer, self.meta, self.trk, self.r, self.max_s, self.cache = scorer, meta, trk, r, max_s, cache
        ragas = meta["ragas"]
        self.ri = ragas.index(r)
        self.nb_idx = [ragas.index(j) for j in (NEIGHBOURS[r] if neighbours is None else neighbours) if j in ragas]
        self.mcs = [(len(ragas) + k, m) for k, m in enumerate(meta["mistakeClasses"]) if m["raga"] == r]
        self.names = {k: v.get("name", k) for k, v in C.load_profiles().items()}
        self.positions = set(C.raga_pcs(C.load_profiles()[r]))

    def read(self, path, tonic, tracker):
        x = load(path, self.max_s)
        t, hz = tracked(self.trk, tracker, x, path, self.max_s, self.cache)
        grid, c = grid_contour(t, hz, tonic)
        c = c + 1200 * octave_shift(c)
        starts = [s for s in range(0, len(c) - WIN + 1, HOP) if np.mean(~np.isnan(c[s:s + WIN])) >= MIN_VOICED]
        lp = self.scorer(np.stack([c[s:s + WIN] for s in starts])) if starts else np.zeros((0, 1))
        nb, mc = score_flags(lp, self.ri, self.nb_idx, [k for k, _ in self.mcs]) if starts else (np.zeros(0), np.zeros(0))
        turns = turn_flags(grid, c, self.positions, TURN["dwell"], TURN["margin"], TURN["prominence"]) if self.r in TURN["ragas"] else []
        return {"grid": grid, "starts": starts, "lp": lp, "nb": nb, "mc": mc,
                "voicedMinutes": float(np.sum(~np.isnan(c)) * GRID / 60.0),
                "rule": held_flags(grid, c, self.positions, self.sustained), "turn": turns,
                "saCheck": check(t, np.where(hz > 0, hz, 0.0), tonic, sorted(self.positions))}

    def model_events(self, d, thr):
        """evaluate_singer.model_flags, from scores already computed."""
        hit = (d["nb"] > thr["neighbour"]) | (d["mc"] > thr["mistake"])
        events, ragas = [], self.meta["ragas"]
        for w in np.where(hit)[0]:
            s, e = d["grid"][d["starts"][w]], d["grid"][d["starts"][w]] + WIN * GRID
            m_nb, m_mc = d["nb"][w] - thr["neighbour"], d["mc"][w] - thr["mistake"]
            if m_mc >= m_nb:
                k = int(np.argmax(d["lp"][w, [k for k, _ in self.mcs]]))
                ev = {"kind": "mistake", "what": self.mcs[k][1]["swara"], "score": float(m_mc)}
            else:
                j = self.nb_idx[int(np.argmax(d["lp"][w, self.nb_idx]))]
                ev = {"kind": "neighbour", "what": self.names.get(ragas[j], ragas[j]), "score": float(m_nb)}
            if events and s < events[-1]["end"]:
                events[-1]["end"] = float(e)
                if ev["score"] > events[-1]["score"]:
                    events[-1].update(ev)
            else:
                events.append({"start": float(s), "end": float(e), "source": "model", **ev})
        return events


def score(planted, correct, thr_for, reader):
    """Catch rates, sham control and false flags for one setting of the model's thresholds.
    thr_for(source recording) -> thresholds."""
    labs, sham, false_n, false_min, per_take = [], [], 0, 0.0, {}
    for p in planted:
        thr = thr_for(p["source"])
        events = p["d"]["rule"] + p["d"]["turn"] + reader.model_events(p["d"], thr)
        orig = correct[p["source"]]
        orig_events = orig["d"]["rule"] + orig["d"]["turn"] + reader.model_events(orig["d"], thr)
        for lab in p["labels"]:
            hit = [e for e in events if overlaps(e, lab)]
            row = {"take": p["source"], "text": lab["text"], "swara": lab["swara"],
                   "held": "held" in lab["text"].split(), **{s: any(e["source"] == s for e in hit) for s in SOURCES},
                   "named": bool(lab["swara"]) and any(e["what"] == lab["swara"] for e in hit)}
            if lab["code"] == "SHAM":
                o = [e for e in orig_events if overlaps(e, lab)]
                row.update({f"orig_{s}": any(e["source"] == s for e in o) for s in SOURCES})
                sham.append(row)
            else:
                labs.append(row)
        false_n += sum(1 for e in events if not any(overlaps(e, l) for l in p["labels"]))
        false_min += p["d"]["voicedMinutes"]

    def catch(rows):
        out = {g: rate(sum(any(r[s] for s in ss) for r in rows), len(rows)) for g, ss in GROUPS.items()}
        out["named"] = rate(sum(r["named"] for r in rows), len(rows))
        return out
    res = {"all": catch(labs), "held": catch([r for r in labs if r["held"]]), "moving": catch([r for r in labs if not r["held"]]),
           "bySwara": {sw: catch([r for r in labs if r["swara"] == sw]) for sw in sorted({r["swara"] for r in labs})},
           "byTake": {t: catch([r for r in labs if r["take"] == t]) for t in sorted({r["take"] for r in labs})},
           "plantedFalsePerMin": round(false_n / max(false_min, 1e-9), 3)}
    if sham:
        res["sham"] = {g: {"planted": rate(sum(any(r[s] for s in ss) for r in sham), len(sham)),
                           "original": rate(sum(any(r["orig_" + s] for s in ss) for r in sham), len(sham))}
                       for g, ss in GROUPS.items()}
    # false flags on the correct takes themselves (the model at each take's own thresholds)
    fl = {}
    for name, c in correct.items():
        thr = thr_for(name)
        fl[name] = {"voicedMinutes": round(c["d"]["voicedMinutes"], 2), "rule": len(c["d"]["rule"]), "turn": len(c["d"]["turn"]),
                    "model": len(reader.model_events(c["d"], thr)), "saSuspect": bool((c["d"]["saCheck"] or {}).get("suspect"))}

    def per_min(rows):
        vm = sum(v["voicedMinutes"] for v in rows) or 1e-9
        return {s: round(sum(v[s] for v in rows) / vm, 3) for s in SOURCES} | {"voicedMinutes": round(vm, 1)}
    res["correctFalsePerMin"] = {"all": per_min(list(fl.values())), "withoutSuspectSa": per_min([v for v in fl.values() if not v["saSuspect"]]),
                                 "byTake": fl}
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--correct", default="data/recordings")
    ap.add_argument("--planted", required=True, help="folders written by plant_mistakes.py, comma-separated")
    ap.add_argument("--out", default="out/catch_rate_day1")
    ap.add_argument("--raga", default="Mayamalavagowla")
    ap.add_argument("--model", default="out/contrast2/model_tcn+sub[40].pt")
    ap.add_argument("--trackers", default="yin,rmvpe")
    ap.add_argument("--rates", default="0.005,0.01,0.02,0.05,0.1")
    ap.add_argument("--app", default="out/calib_day1_{tracker}.json", help="the app's (in-sample) thresholds")
    ap.add_argument("--concert", default="out/combine40_swara.json", help="CompMusic's thresholds")
    ap.add_argument("--max-s", type=float, default=800.0)
    ap.add_argument("--cache", default="out/pitch_cache")
    ap.add_argument("--sustained", action="store_true", help="the held-note rule on held and sustained notes, as the app reads")
    a = ap.parse_args()
    import torch
    torch.set_num_threads(max(1, (os.cpu_count() or 2) // 2))
    from contrast import load_scorer
    from pitch_bench import Trackers
    t0 = time.time()
    r = RAGA[a.raga]
    scorer, meta = load_scorer(a.model)
    concert = json.load(open(a.concert))[r]
    trackers = a.trackers.split(",")
    trk = Trackers(trackers)
    rates = [float(v) for v in a.rates.split(",")]
    report = {"raga": a.raga, "sustained": a.sustained, "model": a.model, "planted": a.planted.split(","), "rates": rates, "byTracker": {}}
    for tn in trackers:
        print(f"{tn}: reading takes", flush=True)
        app = json.load(open(a.app.format(tracker=tn)))[r]
        neighbours = app.get("flagNeighbours")   # the app's flag neighbours (same-swara neighbours left out)
        reader = Reader(scorer, meta, trk, r, neighbours, a.max_s, a.cache, a.sustained)
        man = json.load(open(os.path.join(a.correct, "manifest.json"), encoding="utf-8"))["recordings"]
        correct = {}
        for rec in man:
            if rec["label"] != a.raga or rec.get("labels"):
                continue
            correct[rec["recording"]] = {"d": reader.read(os.path.join(a.correct, rec["files"]["vocal"]), rec["tonic"], tn)}
        planted, methods = [], set()
        for folder in a.planted.split(","):
            pm = json.load(open(os.path.join(folder, "manifest.json"), encoding="utf-8"))["recordings"]
            for rec in pm:
                if rec["label"] != a.raga or rec["source"] not in correct:
                    continue
                methods.add(os.path.basename(os.path.normpath(folder)))
                planted.append({"source": rec["source"], "folder": os.path.basename(os.path.normpath(folder)), "method": rec.get("method", "librosa"),
                                "labels": read_labels(os.path.join(folder, rec["labels"])),
                                "d": reader.read(os.path.join(folder, rec["files"]["vocal"]), rec["tonic"], tn)})
            print(f"{tn}: read {folder}", flush=True)
        # leave-one-take-out thresholds at each rate: set on the correct takes other than the held-out one
        def loto(rho):
            cache = {}
            def thr_for(name):
                if name not in cache:
                    others = [c["d"] for k, c in correct.items() if k != name and len(c["d"]["nb"])]
                    nb = np.concatenate([d["nb"] for d in others]); mc = np.concatenate([d["mc"] for d in others])
                    t_nb, t_mc, _ = shared_thresholds(nb, mc, rho)
                    cache[name] = {"neighbour": float(t_nb), "mistake": float(t_mc)}
                return cache[name]
            return thr_for, cache
        out = {"windows": {k: len(c["d"]["starts"]) for k, c in correct.items()}, "settings": {}}
        # each planting run on its own: runs with other seeds often choose the same stretches, so they are
        # replications, not more samples, and are never pooled
        for m in sorted(methods):
            pl = [p for p in planted if p["folder"] == m]
            if not pl:
                continue
            res = {}
            for rho in rates:
                thr_for, cache = loto(rho)
                res[f"loto_{rho:g}"] = score(pl, correct, thr_for, reader)
                res[f"loto_{rho:g}"]["thresholds"] = cache
            res["app_in_sample"] = score(pl, correct, lambda _: app["thresholds"], reader)
            res["concert"] = score(pl, correct, lambda _: concert["thresholds"], reader)
            out["settings"][m] = res
        report["byTracker"][tn] = out
    report["seconds"] = round(time.time() - t0)
    os.makedirs(a.out, exist_ok=True)
    json.dump(report, open(os.path.join(a.out, "report.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print_report(report)


def fmt(x):
    return f"{100 * x['rate']:.0f}% ({x['k']}/{x['n']}, {100 * x['ci95'][0]:.0f}-{100 * x['ci95'][1]:.0f})" if x["n"] else "-"


def print_report(report):
    for tn, out in report["byTracker"].items():
        for m, res in out["settings"].items():
            print(f"\n== {tn}, planted with {m} ==")
            for key, v in res.items():
                print(f"{key:14s} any {fmt(v['all']['any'])}  rules {fmt(v['all']['rules'])}  model {fmt(v['all']['model'])}  "
                      f"named {fmt(v['all']['named'])}")
                print(f"{'':14s} held: any {fmt(v['held']['any'])}, model {fmt(v['held']['model'])}; moving: any {fmt(v['moving']['any'])}, "
                      f"model {fmt(v['moving']['model'])}")
                cf = v["correctFalsePerMin"]["all"]
                print(f"{'':14s} false/min on correct takes: rule {cf['rule']}, turn {cf['turn']}, model {cf['model']}; "
                      f"off-label on planted: {v['plantedFalsePerMin']}")
                if "sham" in v:
                    s = v["sham"]["any"]
                    print(f"{'':14s} sham flagged: {fmt(s['planted'])} vs same stretches unprocessed {fmt(s['original'])}")


if __name__ == "__main__":
    main()
