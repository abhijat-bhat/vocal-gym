"""Choose the turning-point rule's settings (evaluate_singer.TURN) on tuning clips, never on the test clips.

For every combination of dwell, margin and prominence, on CORRECT_DIR (correct singing) and PLANTED_DIR (mistakes
planted in other clips of the same kind, plant_mistakes.py): the rule's false flags a minute of singing, and the
share of planted mistakes it catches, held and moving, alone and together with the held-note rule. Pitch comes
from evaluate_singer.py's cache (RMVPE), so run that on both folders first.

    python -I tune_turns.py CORRECT_DIR PLANTED_DIR OUT.json [--max-false 0.3]

It prints, for each false-flag level, the setting that catches the most mistakes in movement, and suggests the
one that does best within --max-false flags a minute.
"""
import argparse, itertools, json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves this folder off the path
import contour as C
from verify_tonic import load
from evaluate_singer import (RAGA, TURN, tracked, grid_contour, octave_shift, held_flags, turn_flags, read_labels,
                             overlaps, GRID)

DWELL = [0.02, 0.03, 0.04, 0.06, 0.08, 0.10]
MARGIN = [15.0, 20.0, 25.0, 30.0, 35.0]
PROM = [25.0, 40.0, 60.0, 80.0]


class LazyTrackers:
    """Builds the tracker only on a cache miss."""
    def __init__(self):
        self.t = None

    def run(self, name, x):
        if self.t is None:
            from pitch_bench import Trackers
            self.t = Trackers([name])
        return self.t.run(name, x)


def contours(folder, cache, max_s=600.0):
    man = json.load(open(os.path.join(folder, "manifest.json"), encoding="utf-8"))["recordings"]
    prof = C.load_profiles()
    trk = LazyTrackers()
    out = []
    for rec in man:
        if rec["label"] not in RAGA or not rec.get("tonic"):
            continue
        f = rec["files"].get("vocal") or rec["files"].get("clip") or rec["files"].get("mix")
        path = os.path.join(folder, f)
        x = load(path, max_s)
        t, hz = tracked(trk, "rmvpe", x, path, max_s, cache)
        grid, c = grid_contour(t, hz, rec["tonic"])
        c = c + 1200 * octave_shift(c)
        labels = read_labels(os.path.join(folder, rec["labels"])) if rec.get("labels") else None
        out.append((grid, c, set(C.raga_pcs(prof[RAGA[rec["label"]]])), labels))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("correct"); ap.add_argument("planted"); ap.add_argument("out")
    ap.add_argument("--cache", default="out/pitch_cache")
    ap.add_argument("--max-false", type=float, default=0.3)
    a = ap.parse_args()
    corr, plan = contours(a.correct, a.cache), contours(a.planted, a.cache)
    minutes = sum(np.mean(~np.isnan(c)) * len(c) * GRID / 60 for _, c, _, _ in corr)
    held = [(g, c, pos, labs, held_flags(g, c, pos)) for g, c, pos, labs in plan]
    rows = []
    for dwell, margin, prom in itertools.product(DWELL, MARGIN, PROM):
        false = sum(len(turn_flags(g, c, pos, dwell, margin, prom)) for g, c, pos, _ in corr)
        caught = {"held": [], "moving": []}
        for g, c, pos, labs, ev_rule in held:
            ev = turn_flags(g, c, pos, dwell, margin, prom)
            for lab in labs:
                kind = "held" if "held" in lab["text"].split() else "moving"
                t = any(overlaps(e, lab) for e in ev)
                r = any(overlaps(e, lab) for e in ev_rule)
                caught[kind].append((t, t or r, r))
        row = {"dwell": dwell, "margin": margin, "prominence": prom, "falsePerMin": false / minutes}
        for k, v in caught.items():
            v = np.array(v, bool).reshape(-1, 3)
            row[f"{k}Turn"], row[f"{k}Rules"], row[f"{k}RuleOnly"] = (float(v[:, i].mean()) if len(v) else 0.0 for i in range(3))
            row[f"{k}Labels"] = int(len(v))
        rows.append(row)
    json.dump({"correctMinutes": minutes, "rows": rows}, open(a.out, "w"), indent=1)
    print(f"{minutes:.1f} min of correct singing; {rows[0]['heldLabels']} held and {rows[0]['movingLabels']} moving planted mistakes")
    print(f"held-note rule alone: held {rows[0]['heldRuleOnly']:.2f}, moving {rows[0]['movingRuleOnly']:.2f}")
    for cap in (0.1, 0.2, 0.3, 0.5, 1.0):
        ok = [r for r in rows if r["falsePerMin"] <= cap]
        if ok:
            b = max(ok, key=lambda r: (r["movingRules"], -r["falsePerMin"]))
            print(f"false <= {cap:.1f}/min: dwell {b['dwell']:.2f} margin {b['margin']:.0f} prominence {b['prominence']:.0f}: "
                  f"false {b['falsePerMin']:.2f}/min; moving: turn {b['movingTurn']:.2f}, with held rule {b['movingRules']:.2f}; "
                  f"held: with held rule {b['heldRules']:.2f}")
    ok = [r for r in rows if r["falsePerMin"] <= a.max_false]
    if ok:
        b = max(ok, key=lambda r: (r["movingRules"], -r["falsePerMin"]))
        print(f"suggested TURN: dwell {b['dwell']}, margin {b['margin']}, prominence {b['prominence']} "
              f"(current: {TURN})")


if __name__ == "__main__":
    main()
