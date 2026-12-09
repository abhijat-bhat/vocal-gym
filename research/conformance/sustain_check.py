"""Sustained notes (contour.sustained_segments, the engine's sustainedNotes) on professional singing: what they add to the
held-note rule, and at what cost.

For each CompMusic recording (tani left out), the held-note rule is read twice, on held segments alone (as section 9
measured it) and on held and sustained segments together (hold_segments, as the app now reads), against each of the four
ragas. On a recording in that raga a flag is a false alarm (or a real anya swara, or an error in the data); on one in
another raga it is what the rule should catch. Sustained segments that flag a position no held segment flagged at that
moment are listed, so they can be heard.

    python -I sustain_check.py data/compmusic out/sustain_check
"""
import json, os, sys
from collections import defaultdict
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves this folder off the path
import contour as C
from baseline import FOUR, MARGIN, SMOOTH

MIN_HOLD = 0.15


def flags(rows, allowed):
    """Rows flagged by the held-note rule: held >= MIN_HOLD, within MARGIN cents of a position not in `allowed`."""
    if not len(rows):
        return rows[:0]
    _, pc, dev = C.position(rows[:, 2])
    keep = (rows[:, 1] - rows[:, 0] >= MIN_HOLD) & ~np.isin(pc, list(allowed)) & (np.abs(dev) <= MARGIN)
    return rows[keep]


def seconds(rows):
    """Flagged time, overlaps counted once."""
    if not len(rows):
        return 0.0
    iv = sorted((float(a), float(b)) for a, b in rows[:, :2])
    tot, (s, e) = 0.0, iv[0]
    for a, b in iv[1:]:
        if a > e:
            tot += e - s; s, e = a, b
        else:
            e = max(e, b)
    return tot + e - s


def main():
    data, out = sys.argv[1], sys.argv[2]
    os.makedirs(out, exist_ok=True)
    prof = C.load_profiles()
    allowed = {r: set(C.raga_pcs(prof[r])) for r in FOUR}
    names = {r: prof[r]["name"] for r in FOUR}
    man = json.load(open(os.path.join(data, "manifest.json"), encoding="utf-8"))["recordings"]
    tot = defaultdict(lambda: [0, 0, 0.0, 0, 0.0, 0.0, 0])   # (sung, rules) -> [old, new flags, voiced min, sustained, old s, new s, lost]
    added = []
    for i, rec in enumerate(man):
        base = os.path.join(data, rec["raga"], rec["mbid"])
        t, hz = C.load_pitch(base + ".pitch")
        sa = C.load_number(base + ".tonicFine") if os.path.exists(base + ".tonicFine") else C.load_number(base + ".tonic")
        c = C.median_smooth(C.to_cents(hz, sa), SMOOTH)
        tani = C.load_spans(base + ".taniSegKNN")
        for a, b in tani:   # the tani is percussion: its pitch is not singing
            c[(t >= a) & (t <= b)] = np.nan
        old = C.held_segments(t, c)
        new = C.hold_segments(t, c, MARGIN)
        vm = float(np.sum(~np.isnan(c)) * np.median(np.diff(t[:1000])) / 60.0)
        for rules in FOUR:
            fo, fn = flags(old, allowed[rules]), flags(new[:, :3] if len(new) else new.reshape(0, 3), allowed[rules])
            k = tot[(rec["raga"], rules)]
            k[0] += len(fo); k[1] += len(fn); k[2] += vm; k[3] += int(np.sum(new[:, 3])) if len(new) else 0
            k[4] += seconds(fo); k[5] += seconds(fn)
            k[6] += sum(1 for x in fo if not any(y[0] < x[1] and y[1] > x[0] for y in fn))   # an old flag no new flag covers
            if rules == rec["raga"]:
                sus = new[new[:, 3] == 1][:, :3] if len(new) else new
                for s, e, m in flags(sus, allowed[rules]):
                    if not any(o[0] < e and o[1] > s and abs(o[2] - m) <= MARGIN for o in fo):
                        added.append({"raga": rec["raga"], "mbid": rec["mbid"], "artist": rec["artist"], "title": rec["title"],
                                      "start": round(float(s), 2), "end": round(float(e), 2), "swara": C.PC_NAME[C.position(np.array([m]))[1][0]],
                                      "cents": round(float(m), 1)})
        print(f"[{i + 1}/{len(man)}] {rec['raga']:12s} voiced {vm:5.1f} min, held {len(old)}, held+sustained {len(new)}", flush=True)
    res = {"minHold": MIN_HOLD, "margin": MARGIN, "sustain": C.SUSTAIN,
           "cells": {f"{a}|{b}": {"oldPerMin": round(v[0] / v[2], 3), "newPerMin": round(v[1] / v[2], 3), "old": v[0], "new": v[1], "oldSec": round(v[4], 1), "newSec": round(v[5], 1), "lost": v[6],
                                  "voicedMin": round(v[2], 1)} for (a, b), v in tot.items() if v[2]},
           "addedOnOwnRaga": added}
    json.dump(res, open(os.path.join(out, "sustain_check.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("\nFalse flags a minute on each raga's own recordings: held alone -> held and sustained")
    for r in FOUR:
        v = tot[(r, r)]
        if v[2]:
            print(f"  {names[r]:22s} {v[0] / v[2]:.3f} -> {v[1] / v[2]:.3f}  ({v[0]} -> {v[1]} in {v[2]:.0f} min)")
    print(f"  sustained flags no held note flagged: {len(added)}")
    print("\nFlags a minute on other ragas' recordings, mean over the recordings' ragas (what the rule should catch)")
    for r in FOUR:
        cells = [v for (a, b), v in tot.items() if b == r and a != r and v[2]]
        o = sum(v[0] for v in cells) / sum(v[2] for v in cells); n = sum(v[1] for v in cells) / sum(v[2] for v in cells)
        so, sn, lost = sum(v[4] for v in cells), sum(v[5] for v in cells), sum(v[6] for v in cells)
        print(f"  {names[r]:22s} rules: {o:.2f} -> {n:.2f} a minute; flagged time {so:.0f} -> {sn:.0f} s; old flags lost: {lost} of {sum(v[0] for v in cells)}")


if __name__ == "__main__":
    main()
