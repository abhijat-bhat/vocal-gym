"""Rule baseline on professional singing: how often do the raga rules fire on correct performances?

For each CompMusic recording, held segments are checked against each of the four ragas'
swaras (from data/raga-profiles.json). On a recording in that raga, every flag is a false
alarm (or a real anya swara, octave error or tonic error in the data); on a recording in
another raga, flags are what the rules should catch. Also writes each raga's measured
intonation: where its swaras actually sit, in cents from the 12-tone reference.

    python -I baseline.py DATA_DIR OUT_DIR
"""
import json, os, sys
from collections import defaultdict
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves this folder off the path
import contour as C

FOUR = ["mela15", "mohanam", "mela22", "mela65"]  # Mayamalavagowla, Mohanam, Kharaharapriya, Kalyani
HOLDS = [0.08, 0.15, 0.25, 0.40]  # minimum duration of a held segment to judge, in seconds
MARGIN = 35.0  # a segment is "on" a position only within this many cents of it; between two, it is ambiguous
SMOOTH = 5


def analyse(data, mbid, raga):
    base = os.path.join(data, raga, mbid)
    t, hz = C.load_pitch(base + ".pitch")
    sa = C.load_number(base + ".tonicFine") if os.path.exists(base + ".tonicFine") else C.load_number(base + ".tonic")
    c = C.median_smooth(C.to_cents(hz, sa), SMOOTH)
    tani = C.load_spans(base + ".taniSegKNN")
    segs = C.held_segments(t, c)
    keep = C.outside(tani, segs[:, 0], segs[:, 1])
    segs = segs[keep]
    voiced = ~np.isnan(c)
    for a, b in tani:
        voiced &= (t < a) | (t > b)
    hop = float(np.median(np.diff(t[:1000])))
    return {"sa": sa, "hop": hop, "segs": segs, "voicedMin": voiced.sum() * hop / 60.0,
            "durMin": (t[-1] - t[0]) / 60.0, "taniMin": float(np.sum(tani[:, 1] - tani[:, 0])) / 60.0 if len(tani) else 0.0}


def main():
    data, out = sys.argv[1], sys.argv[2]
    os.makedirs(out, exist_ok=True)
    profiles = C.load_profiles()
    allowed = {r: set(C.raga_pcs(profiles[r])) for r in FOUR}
    names = {r: profiles[r]["name"] for r in FOUR}
    man = json.load(open(os.path.join(data, "manifest.json"), encoding="utf-8"))["recordings"]

    # flags[(true raga, rules raga, hold)] = [flag count, voiced minutes]; which positions fire on the diagonal
    flags = defaultdict(lambda: [0, 0.0])
    culprits = defaultdict(lambda: defaultdict(float))
    per_rec = []
    inton = defaultdict(lambda: defaultdict(list))  # raga -> position -> [(deviation, duration)]
    for i, rec in enumerate(man):
        a = analyse(data, rec["mbid"], rec["raga"])
        s = a["segs"]
        dur = s[:, 1] - s[:, 0]
        octv, pc, dev = C.position(s[:, 2])
        row = {"mbid": rec["mbid"], "raga": rec["raga"], "artist": rec["artist"], "title": rec["title"],
               "sa": round(a["sa"], 2), "voicedMin": round(a["voicedMin"], 2), "hop": a["hop"]}
        clear = np.abs(dev) <= MARGIN
        for rules in FOUR:
            foreign = ~np.isin(pc, list(allowed[rules]))
            bad = foreign & clear
            if rules == rec["raga"]:
                amb = foreign & ~clear & (dur >= 0.15)
                flags[(rec["raga"], rules, "ambiguous")][0] += int(amb.sum())
                flags[(rec["raga"], rules, "ambiguous")][1] += a["voicedMin"]
            for h in HOLDS:
                n = int(np.sum(bad & (dur >= h)))
                flags[(rec["raga"], rules, h)][0] += n
                flags[(rec["raga"], rules, h)][1] += a["voicedMin"]
                if rules == rec["raga"]:
                    row[f"fa@{h}"] = n
            if rules == rec["raga"]:
                for p, d in zip(pc[bad & (dur >= 0.15)], dur[bad & (dur >= 0.15)]):
                    culprits[rec["raga"]][C.PC_NAME[p]] += d
        if rec["raga"] in FOUR:
            for p, d, dd in zip(pc, dev, dur):
                if dd >= 0.15:
                    inton[rec["raga"]][int(p)].append((float(d), float(dd)))
        per_rec.append(row)
        print(f"[{i + 1}/{len(man)}] {rec['raga']:12s} Sa {a['sa']:6.1f} Hz  voiced {a['voicedMin']:5.1f} min  "
              f"segments {len(s)}", flush=True)

    # intonation: duration-weighted median deviation and spread of held segments, per raga and position
    intonation = {}
    for r in FOUR:
        intonation[r] = {}
        for p in range(12):
            rows = inton[r].get(p, [])
            if not rows:
                continue
            d = np.array(rows)
            order = np.argsort(d[:, 0])
            cw = np.cumsum(d[order, 1]) / d[:, 1].sum()
            q = lambda x: float(d[order, 0][np.searchsorted(cw, x)])
            intonation[r][C.PC_NAME[p]] = {"inRaga": p in allowed[r], "heldSec": round(float(d[:, 1].sum()), 1),
                                           "median": round(q(0.5), 1), "q25": round(q(0.25), 1), "q75": round(q(0.75), 1)}

    ragas_present = sorted({r["raga"] for r in man}, key=lambda r: (r not in FOUR, FOUR.index(r) if r in FOUR else r))
    matrix = {f"{tr}|{ru}|{h}": {"flags": v[0], "voicedMin": round(v[1], 1),
                                  "perMin": round(v[0] / v[1], 3) if v[1] else None}
              for (tr, ru, h), v in flags.items()}
    result = {"holds": HOLDS, "four": FOUR, "names": names, "ragas": ragas_present, "matrix": matrix,
              "falseAlarmCulpritsSec": {r: dict(sorted(v.items(), key=lambda kv: -kv[1])) for r, v in culprits.items()},
              "intonation": intonation, "recordings": per_rec}
    with open(os.path.join(out, "baseline.json"), "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=1)

    # a readable summary
    print("\nFlags per minute of voiced singing (rows: raga sung; columns: rules checked), held >= 0.15 s")
    print(f"{'':14s}" + "".join(f"{names[r][:13]:>15s}" for r in FOUR))
    for tr in ragas_present:
        cells = []
        for ru in FOUR:
            v = flags.get((tr, ru, 0.15))
            cells.append(f"{v[0] / v[1]:15.2f}" if v and v[1] else f"{'-':>15s}")
        print(f"{tr:14s}" + "".join(cells))
    print(f"\nFalse alarms per minute on each raga's own recordings, by minimum hold (within {MARGIN:.0f} cents of a foreign position)")
    for r in FOUR:
        amb = flags[(r, r, "ambiguous")]
        print(f"{names[r]:24s}" + "".join(f"  {h:.2f}s: {flags[(r, r, h)][0] / flags[(r, r, h)][1]:5.2f}" for h in HOLDS)
              + f"   between positions (>= 0.15 s, not flagged): {amb[0] / amb[1]:5.2f}")


if __name__ == "__main__":
    main()
