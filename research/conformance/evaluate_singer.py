"""Score recordings with the raga conformance coach, end to end, as it would hear a singer.

audio -> pitch (RMVPE, the research tracker, and YIN, the app's) -> cents above the take's Sa -> two flags:
  rule   the held-note rule of the app (src/engine/pitch-track.js readHeld): a note held 0.15 s or more, within 35
         cents of a position the raga does not use
  model  the contrast model saved by contrast.py --final, read through combine.py's combined flag and its
         thresholds: 3 s windows every second; a window is flagged when drift into a neighbour raga or one of the
         raga's mistake classes passes its threshold (2% of correct CompMusic windows). Overlapping flagged windows
         are one flag, named by the strongest window: the neighbour raga, or the wrong swara.

Input: a folder with a manifest.json (ingest_recordings.py, fetch_saraga_audio.py or extract_hf_clips.py). A take
with a label file (Audacity labels: start, end, code) is scored against it: a label is caught when a flag overlaps
it within COLLAR seconds, and the flag names the swara when its swara is the label's. Flags that overlap no label
are false flags; in a take with no labels every flag is one, so correct takes measure false flags a minute.

Before scoring, each take's stated Sa is checked against its own singing (verify_tonic.check); with
--skip-suspect a take whose Sa looks wrong is left out. The Sa is also moved by whole octaves, if needed, so the
singing sits where the model's training data sits (a Sa stated an octave above the singer's is common).

    python -I evaluate_singer.py AUDIO_DIR OUT_DIR [--model M.pt] [--combine C.json] [--trackers rmvpe,yin]
                                 [--labels A,B] [--per-label N] [--max-s S] [--skip-suspect] [--calibrate PREFIX]

With --calibrate, the takes (correct singing only) also set new thresholds, saved as PREFIX_<tracker>.json in
combine.py's format: the CompMusic thresholds do not carry over to other singers and recordings (section 10.8 of the
research document), so a singer's correct takes set them, and are then left out of the tests.

Writes OUT_DIR/report.json (by raga and tracker) and OUT_DIR/flags.csv (every flag, for the singer to review,
with empty verdict and comment columns).
"""
import argparse, csv, json, os, sys, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves this folder off the path
import contour as C
from verify_tonic import load, check
from combine import flags as score_flags, shared_thresholds, RATE

SR = 16000
GRID = 0.01          # s, the model's frame hop
WIN = 300            # frames: 3 s windows, as trained
HOP = 100            # frames: a window every second
MIN_VOICED = 0.5     # as windows.py
COLLAR = 0.5         # s either side of a label
TYPICAL = 900.0      # cents: CompMusic's singing has its median 800-1200 cents above Sa
HELD = {"minHold": 0.15, "margin": 35.0, "sustainMargin": 50.0}   # src/engine/pitch-track.js HELD_DEFAULTS
# the turning-point rule (--turn): set by tune_turns.py on Mayamalavagowla clips kept apart from every test (section
# 10.9). Only for the ragas it was tuned on: in Mohanam and Kalyani the lower turn of a correct gamaka (G3 dipping
# towards G2, N3 towards N2) lands near a swara the raga does not use, and it fires 0.45-0.86 times a minute.
TURN = {"dwell": 0.10, "margin": 25.0, "prominence": 40.0, "tol": 20.0, "reach": 0.3, "ragas": ["mela15"]}
RAGA = {"Mayamalavagowla": "mela15", "Mohanam": "mohanam", "Kharaharapriya": "mela22", "Karaharapriya": "mela22",
        "Kalyani": "mela65"}
CODES = {"SW", "VJ", "IN", "GM", "DR", "ACC"}


# The name each tracker's contours are cached under: a new version of a tracker gets a new one, so stale contours are never
# read. The app's YIN gained 30 ms windows and the bridge (section 10.14); its old contours, cached as "yin", are now
# yin-strict's.
CACHE_NAME = {"yin": "yin-bridge", "yin-strict": "yin"}


def tracked(trk, name, x, path, max_s, cache):
    """The tracker's (times, Hz) for a take, from the cache when the file is unchanged."""
    if cache:
        import hashlib
        st = os.stat(path)
        key = hashlib.sha1(f"{os.path.abspath(path)}|{st.st_size}|{st.st_mtime_ns}|{CACHE_NAME.get(name, name)}|{max_s}".encode()).hexdigest()
        fn = os.path.join(cache, key + ".npz")
        if os.path.exists(fn):
            d = np.load(fn)
            return d["t"], d["hz"]
    t, hz = trk.run(name, x)
    if cache:
        os.makedirs(cache, exist_ok=True)
        np.savez_compressed(fn, t=np.asarray(t, np.float32), hz=np.asarray(hz, np.float32))
    return t, hz


def grid_contour(t, hz, sa):
    """Tracker output -> cents above Sa on a 10 ms grid, smoothed as for training; NaN where unvoiced."""
    grid = np.arange(0, t[-1], GRID)
    i = np.clip(np.searchsorted(t, grid), 0, len(t) - 1)
    i = np.where((i > 0) & (np.abs(t[i - 1] - grid) < np.abs(t[i] - grid)), i - 1, i)
    return grid, C.median_smooth(C.to_cents(np.where(hz[i] > 0, hz[i], 0.0), sa), 5).astype(np.float32)


def octave_shift(c):
    """Whole octaves to add to the cents so the median voiced pitch is nearest TYPICAL."""
    v = c[~np.isnan(c)]
    return 0 if not len(v) else int(-np.round((np.median(v) - TYPICAL) / 1200.0))


def held_flags(grid, c, positions, sustained=False):
    """The held-note rule. With `sustained`, on held and sustained notes together (contour.hold_segments), as the app
    reads since section 10.13; without, on held notes alone, as sections 9-10.12 measured."""
    out = []
    if sustained:
        rows = C.hold_segments(grid, c, HELD["margin"], HELD["sustainMargin"])
    else:
        h = C.held_segments(grid, c)
        rows = np.c_[h, np.zeros(len(h))]
    for s, e, m, sus in rows:
        oc, pc, dev = C.position(m)
        if e - s >= HELD["minHold"] and int(pc) not in positions and abs(dev) <= (HELD["sustainMargin"] if sus else HELD["margin"]):
            out.append({"start": float(s), "end": float(e), "source": "rule", "kind": "held",
                        "what": C.PC_NAME[int(pc)], "score": float(e - s)})
    return out


def turning_points(c, prominence, tol, reach, step=GRID):
    """Turns of the contour: local extremes from which the pitch moves away by at least `prominence` cents on both
    sides within `reach` seconds. Each: (first frame, last frame, mean cents) of the frames around it within `tol`
    cents of the extreme (how long the voice sits at the turn)."""
    out, n, R = [], len(c), int(round(reach / step))
    v = ~np.isnan(c)
    i = 1
    while i < n - 1:
        if not (v[i - 1] and v[i] and v[i + 1]):
            i += 1; continue
        # extend a flat top or bottom, then see which way it turns
        j = i
        while j + 1 < n and v[j + 1] and c[j + 1] == c[i]:
            j += 1
        if j + 1 >= n or not v[j + 1]:
            i = j + 1; continue
        hi = c[i - 1] < c[i] and c[j + 1] < c[i]
        lo = c[i - 1] > c[i] and c[j + 1] > c[i]
        if hi or lo:
            sign = 1 if hi else -1
            left, right = c[max(0, i - R):i], c[j + 1:j + 1 + R]
            if (np.nanmax(sign * (c[i] - left)) >= prominence if np.any(~np.isnan(left)) else False) and                (np.nanmax(sign * (c[i] - right)) >= prominence if np.any(~np.isnan(right)) else False):
                a, b = i, j
                while a > 0 and v[a - 1] and abs(c[a - 1] - c[i]) <= tol:
                    a -= 1
                while b + 1 < n and v[b + 1] and abs(c[b + 1] - c[i]) <= tol:
                    b += 1
                out.append((a, b, float(np.mean(c[a:b + 1]))))
        i = j + 1
    return out


def turn_flags(grid, c, positions, dwell, margin, prominence, tol=TURN["tol"], reach=TURN["reach"]):
    """The turning-point rule: a turn that stays at least `dwell` s (and less than a held note's 0.15 s) within
    `margin` cents of a position the raga does not use. For wrong swaras touched in passing, which the held-note
    rule cannot see."""
    out = []
    for a, b, m in turning_points(c, prominence, tol, reach):
        d = (b - a + 1) * GRID
        oc, pc, dev = C.position(m)
        if dwell <= d < HELD["minHold"] and int(pc) not in positions and abs(dev) <= margin:
            out.append({"start": float(grid[a]), "end": float(grid[b]) + GRID, "source": "turn", "kind": "turn",
                        "what": C.PC_NAME[int(pc)], "score": float(d)})
    return out


def model_flags(scorer, meta, thr, r, grid, c, names, collect=None, neighbours=None):
    ragas, n_base = meta["ragas"], len(meta["ragas"])
    ri = ragas.index(r)
    from contrast import NEIGHBOURS
    nb_idx = [ragas.index(j) for j in (NEIGHBOURS[r] if neighbours is None else neighbours) if j in ragas]
    mcs = [(n_base + k, m) for k, m in enumerate(meta["mistakeClasses"]) if m["raga"] == r]
    starts = [s for s in range(0, len(c) - WIN + 1, HOP) if np.mean(~np.isnan(c[s:s + WIN])) >= MIN_VOICED]
    if not starts:
        return [], 0, 0
    lp = scorer(np.stack([c[s:s + WIN] for s in starts]))
    nb, mc = score_flags(lp, ri, nb_idx, [k for k, _ in mcs])
    if collect is not None:   # the window scores, for --calibrate
        collect.append((nb, mc))
    hit = (nb > thr["neighbour"]) | (mc > thr["mistake"])
    events = []
    for w in np.where(hit)[0]:
        s, e = grid[starts[w]], grid[starts[w]] + WIN * GRID
        m_nb, m_mc = nb[w] - thr["neighbour"], mc[w] - thr["mistake"]
        if m_mc >= m_nb:
            k = int(np.argmax(lp[w, [k for k, _ in mcs]]))
            ev = {"kind": "mistake", "what": mcs[k][1]["swara"], "score": float(m_mc)}
        else:
            j = nb_idx[int(np.argmax(lp[w, nb_idx]))]
            ev = {"kind": "neighbour", "what": names.get(ragas[j], ragas[j]), "score": float(m_nb)}
        if events and s < events[-1]["end"]:   # overlapping windows: one flag, named by its strongest window
            events[-1]["end"] = float(e)
            if ev["score"] > events[-1]["score"]:
                events[-1].update(ev)
        else:
            events.append({"start": float(s), "end": float(e), "source": "model", **ev})
    return events, len(starts), int(hit.sum())


def read_labels(path):
    """Audacity labels -> [{start, end, code, swara, text}]; the swara is the one sung (SW M2 for M1 -> M2)."""
    out = []
    for line in open(path, encoding="utf-8-sig"):
        f = line.rstrip("\n").split("\t")
        if len(f) < 3 or line.startswith("\\"):
            continue
        toks = f[2].split()
        code = toks[0].upper() if toks else ""
        sw = toks[1] if len(toks) > 1 and toks[1] in C.PC_NAME else None
        out.append({"start": float(f[0]), "end": float(f[1]), "code": code, "swara": sw, "text": f[2].strip()})
    return out


def overlaps(ev, lab):
    return ev["start"] < lab["end"] + COLLAR and ev["end"] > lab["start"] - COLLAR


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("audio"); ap.add_argument("out")
    ap.add_argument("--model", default="out/contrast2/model_tcn+sub[40].pt")
    ap.add_argument("--combine", default="out/combine40_4fold.json")
    ap.add_argument("--trackers", default="rmvpe,yin")
    ap.add_argument("--labels", default="", help="only these ragas")
    ap.add_argument("--per-label", type=int, default=0, help="at most N takes of each raga (a sample)")
    ap.add_argument("--max-s", type=float, default=600.0, help="score at most this much of each take")
    ap.add_argument("--skip-suspect", action="store_true", help="leave out takes whose stated Sa looks wrong")
    ap.add_argument("--turn", action="store_true", help="also run the turning-point rule (TURN), for wrong swaras in passing, "
                    "in the ragas it was tuned on")
    ap.add_argument("--turn-all", action="store_true", help="run it in every raga (for testing)")
    ap.add_argument("--cache", default="out/pitch_cache", help="keep each take's pitch here, so a re-run skips tracking ('' for none)")
    ap.add_argument("--calibrate", default="", help="set the flag thresholds on these takes (correct singing) and save them as "
                    "PREFIX_<tracker>.json, for --combine")
    a = ap.parse_args()
    import torch
    torch.set_num_threads(max(1, (os.cpu_count() or 2) // 2))
    from contrast import load_scorer
    from pitch_bench import Trackers
    scorer, meta = load_scorer(a.model)
    comb = json.load(open(a.combine))
    thresholds = {r: v["thresholds"] for r, v in comb.items()}
    flag_nb = {r: v.get("flagNeighbours") for r, v in comb.items()}   # None: all of NEIGHBOURS
    prof = C.load_profiles()
    names = {k: v.get("name", k) for k, v in prof.items()}
    tracker_names = a.trackers.split(",")
    trk = Trackers(tracker_names)

    man = json.load(open(os.path.join(a.audio, "manifest.json"), encoding="utf-8"))["recordings"]
    only = set(filter(None, a.labels.split(",")))
    man = [r for r in man if r["label"] in RAGA and (not only or r["label"] in only)]
    if a.per_label:
        rng, by = np.random.default_rng(7), {}
        for r in man:
            by.setdefault(r["label"], []).append(r)
        man = [r for v in by.values() for r in rng.permutation(np.array(v, dtype=object))[:a.per_label]]
    os.makedirs(a.out, exist_ok=True)
    takes, rows = [], []
    scores = {}   # (raga, tracker) -> [(nb, mc)], for --calibrate
    t0 = time.time()
    for i, rec in enumerate(man):
        f = rec["files"].get("vocal") or rec["files"].get("clip") or rec["files"].get("mix")
        r = RAGA[rec["label"]]
        positions = set(C.raga_pcs(prof[r]))
        take = {"label": rec["label"], "recording": rec["recording"], "file": f, "type": rec.get("type"),
                "track": "vocal" if "vocal" in rec["files"] else "clip" if "clip" in rec["files"] else "mix", "byTracker": {}}
        if not rec.get("tonic") or not f:
            take["skipped"] = "no stated Sa" if not rec.get("tonic") else "no audio"
            takes.append(take); continue
        x = load(os.path.join(a.audio, f), a.max_s)
        take["seconds"] = len(x) / SR
        labels = read_labels(os.path.join(a.audio, rec["labels"])) if rec.get("labels") else None
        take["labelled"] = labels is not None
        for tn in tracker_names:
            t, hz = tracked(trk, tn, x, os.path.join(a.audio, f), a.max_s, a.cache)
            if tn == tracker_names[0]:
                take["saCheck"] = check(t, np.where(hz > 0, hz, 0.0), rec["tonic"], sorted(positions))
                if a.skip_suspect and take["saCheck"] and take["saCheck"]["suspect"]:
                    take["skipped"] = "stated Sa looks wrong"
                    break
            grid, c = grid_contour(t, hz, rec["tonic"])
            k = octave_shift(c)
            c = c + 1200 * k
            ev_rule = held_flags(grid, c, positions)
            ev_turn = turn_flags(grid, c, positions, TURN["dwell"], TURN["margin"], TURN["prominence"]) if a.turn and (a.turn_all or r in TURN["ragas"]) else []
            ev_model, n_win, n_hit = model_flags(scorer, meta, thresholds[r], r, grid, c, names,
                                                 scores.setdefault((r, tn), []) if a.calibrate else None, flag_nb.get(r))
            voiced_min = float(np.mean(~np.isnan(c)) * len(c) * GRID / 60.0)
            res = {"octaveShift": k, "voicedMinutes": voiced_min, "windows": n_win, "windowsFlagged": n_hit,
                   "ruleFlags": len(ev_rule), "turnFlags": len(ev_turn), "modelFlags": len(ev_model)}
            events = ev_rule + ev_turn + ev_model
            if labels is not None:
                res["labels"] = []
                for lab in labels:
                    hit = [e for e in events if overlaps(e, lab)]
                    res["labels"].append({**lab, "rule": any(e["source"] == "rule" for e in hit),
                                          "turn": any(e["source"] == "turn" for e in hit),
                                          "model": any(e["source"] == "model" for e in hit),
                                          "named": bool(lab["swara"]) and any(e["what"] == lab["swara"] for e in hit)})
                for e in events:
                    e["label"] = next((l["text"] for l in labels if overlaps(e, l)), "")
                res["falseRule"] = sum(1 for e in ev_rule if not e["label"])
                res["falseTurn"] = sum(1 for e in ev_turn if not e["label"])
                res["falseModel"] = sum(1 for e in ev_model if not e["label"])
            else:
                res["falseRule"], res["falseTurn"], res["falseModel"] = len(ev_rule), len(ev_turn), len(ev_model)
            take["byTracker"][tn] = res
            for e in sorted(events, key=lambda e: e["start"]):
                rows.append({"take": rec["recording"], "file": f, "raga": rec["label"], "tracker": tn,
                             "start": round(e["start"], 2), "end": round(e["end"], 2), "source": e["source"],
                             "kind": e["kind"], "what": e["what"], "score": round(e["score"], 2),
                             "label": e.get("label", ""), "verdict": "", "comment": ""})
        takes.append(take)
        msg = "  ".join(f"{tn}: rule {v['ruleFlags']}, model {v['modelFlags']}" for tn, v in take["byTracker"].items())
        print(f"[{i + 1}/{len(man)}] {rec['label']:16s} {rec['recording'][:30]:30s} {take.get('skipped', msg)}", flush=True)

    if a.calibrate:
        calibrate(scores, a.calibrate, flag_nb)
    report = {"model": a.model, "combine": a.combine, "trackers": tracker_names, "seconds": round(time.time() - t0),
              "summary": summarise(takes, tracker_names), "takes": takes}
    json.dump(report, open(os.path.join(a.out, "report.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    with open(os.path.join(a.out, "flags.csv"), "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=list(rows[0]) if rows else ["take"])
        w.writeheader(); w.writerows(rows)
    print_summary(report["summary"])


def calibrate(scores, prefix, flag_nb):
    """Thresholds that make the combined flag fire on RATE of these (correct) windows, as combine.py sets them on
    CompMusic: one file per tracker, in combine.py's format."""
    for tn in sorted({t for _, t in scores}):
        out = {}
        for (r, t), parts in scores.items():
            if t != tn or not parts:
                continue
            nb, mc = np.concatenate([p[0] for p in parts]), np.concatenate([p[1] for p in parts])
            t_nb, t_mc, fa = shared_thresholds(nb, mc, RATE)
            out[r] = {"thresholds": {"neighbour": float(t_nb), "mistake": float(t_mc), "rate": RATE},
                      "windows": int(len(nb)), "combinedFalseFlags": fa, "calibratedOn": "correct takes (evaluate_singer.py --calibrate)",
                      "flagNeighbours": flag_nb.get(r)}
            print(f"calibrated {r} for {tn} on {len(nb)} windows: neighbour {t_nb:.2f}, mistake {t_mc:.2f}")
        json.dump(out, open(f"{prefix}_{tn}.json", "w"), indent=1)


def summarise(takes, tracker_names):
    out = {}
    for lab in sorted({t["label"] for t in takes}):
        mine = [t for t in takes if t["label"] == lab]
        row = {"takes": len(mine), "skipped": sum(1 for t in mine if "skipped" in t),
               "saSuspect": sum(1 for t in mine if (t.get("saCheck") or {}).get("suspect"))}
        for tn in tracker_names:
            res = [t["byTracker"][tn] for t in mine if tn in t["byTracker"]]
            if not res:
                continue
            vm = sum(v["voicedMinutes"] for v in res) or 1e-9
            s = {"voicedMinutes": round(vm, 1), "windows": sum(v["windows"] for v in res),
                 "windowsFlaggedShare": sum(v["windowsFlagged"] for v in res) / max(1, sum(v["windows"] for v in res)),
                 "falseRulePerMin": sum(v["falseRule"] for v in res) / vm,
                 "falseModelPerMin": sum(v["falseModel"] for v in res) / vm,
                 "falseTurnPerMin": sum(v.get("falseTurn", 0) for v in res) / vm,
                 "octaveShifts": {str(k): sum(1 for v in res if v["octaveShift"] == k) for k in sorted({v["octaveShift"] for v in res})}}
            labs = [l for v in res for l in v.get("labels", [])]
            if labs:
                s["byCode"] = {}

                def key(l):   # the code and the swara sung, and "held" or "moving" when the label says so
                    words = l["text"].split()
                    return " ".join([l["code"]] + ([l["swara"]] if l["swara"] else []) + [w for w in ("held", "moving") if w in words])
                for code in sorted({key(l) for l in labs}):
                    ls = [l for l in labs if key(l) == code]
                    s["byCode"][code] = {"labels": len(ls), "rule": np.mean([l["rule"] for l in ls]),
                                         "turn": np.mean([l.get("turn", False) for l in ls]),
                                         "rules": np.mean([l["rule"] or l.get("turn", False) for l in ls]),
                                         "model": np.mean([l["model"] for l in ls]),
                                         "either": np.mean([l["rule"] or l.get("turn", False) or l["model"] for l in ls]),
                                         "named": np.mean([l["named"] for l in ls])}
            row[tn] = s
        out[lab] = row
    return json.loads(json.dumps(out, default=float))


def print_summary(summary):
    for lab, row in summary.items():
        print(f"\n{lab}: {row['takes']} takes ({row['skipped']} skipped, {row['saSuspect']} with a suspect Sa)")
        for tn, s in row.items():
            if not isinstance(s, dict):
                continue
            print(f"  {tn:6s} {s['voicedMinutes']:6.1f} voiced min; false flags a minute: rule {s['falseRulePerMin']:.2f}, turn {s.get('falseTurnPerMin', 0):.2f}, "
                  f"model {s['falseModelPerMin']:.2f}; windows flagged {s['windowsFlaggedShare']:.3f}; octave shifts {s['octaveShifts']}")
            for code, v in (s.get("byCode") or {}).items():
                print(f"         {code:12s} {v['labels']:3d} labels: rule {v['rule']:.2f}, turn {v.get('turn', 0):.2f}, rules {v.get('rules', 0):.2f}, model {v['model']:.2f}, "
                      f"either {v['either']:.2f}, swara named {v['named']:.2f}")


if __name__ == "__main__":
    main()
