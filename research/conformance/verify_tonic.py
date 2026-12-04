"""Check each recording's stated Sa against its own audio.

For each recording in a manifest (fetch_saraga_audio.py or extract_hf_clips.py), the pitch of up to MAX_S seconds is
extracted with RMVPE (the vocal track when there is one), turned into cents above the stated Sa, and cut into held
notes (contour.held_segments). The test is the raga's own swaras (from data/raga-profiles.json): under the right Sa
nearly all held time sits on them, and a wrong Sa moves held notes onto positions the raga does not use.
  ragaFit   the share of held time within 35 cents of the raga's positions, under the stated Sa
  bestShift the Sa, in semitones from the stated one, under which ragaFit is highest
  suspect   when another Sa fits the raga's swaras better than the stated one by more than 0.05
  saOffset  the median of held notes near S, in cents: how far the stated Sa is from the sung one
Ragas without a profile are reported unchecked. (Held time on S and P alone is not a test: ragas that hold M or R,
such as Harikambhoji or Kharaharapriya, prefer a Sa a fourth away.)

    python -I verify_tonic.py AUDIO_DIR OUT.json [--max-s 180] [--per-label N]
"""
import argparse, json, os, sys
import numpy as np
import soundfile as sf
from scipy.signal import resample_poly
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves this folder off the path
import contour as C

SR = 16000
# the labels used for audio -> the profile that gives the raga's swaras
PROFILE = {"Kalyani": "mela65", "Sankarabharanam": "mela29", "Mohanam": "mohanam", "Karaharapriya": "mela22",
           "Harikambhoji": "mela28", "Panthuvarali": "mela51", "Saveri": "saveri", "Madhyamavathi": "madhyamavati",
           "Sri": "sri", "Sriranjani": "sriranjani", "Kapi": "kapi", "Mayamalavagowla": "mela15", "Thodi": "mela8"}


def load(path, max_s):
    x, sr = sf.read(path, dtype="float32", always_2d=True, frames=int(max_s * sf.info(path).samplerate))
    x = x.mean(1)
    g = np.gcd(SR, sr)
    return resample_poly(x, SR // g, sr // g).astype(np.float32)


def check(times, hz, sa, positions):
    c = C.median_smooth(C.to_cents(hz, sa), 5)
    segs = C.held_segments(times, c)
    if not len(segs):
        return None
    dur, m = segs[:, 1] - segs[:, 0], segs[:, 2]
    fit = {}
    for k in range(12):   # Sa moved by k semitones
        pc = np.mod(m - 100 * k, 1200)
        on = np.zeros(len(m), bool)
        for p in positions:
            d = np.abs(pc - 100 * p)
            on |= np.minimum(d, 1200 - d) <= 35
        fit[k] = float(dur[on].sum() / dur.sum())
    best = max(fit, key=fit.get)
    pc0 = np.mod(m, 1200)
    off = np.where(pc0 > 600, pc0 - 1200, pc0)[np.minimum(pc0, 1200 - pc0) <= 50]
    return {"heldSeconds": float(dur.sum()), "ragaFit": fit[0], "bestShift": best if best <= 6 else best - 12,
            "bestFit": fit[best], "suspect": bool(best != 0 and fit[best] - fit[0] > 0.05),
            "saOffset": float(np.median(off)) if len(off) else None}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("audio"); ap.add_argument("out")
    ap.add_argument("--max-s", type=float, default=180.0)
    ap.add_argument("--per-label", type=int, default=0, help="check only this many recordings of each raga (a sample)")
    a = ap.parse_args()
    from rmvpe_onnx import RMVPE
    prof = C.load_profiles()
    rm = RMVPE(device="cpu")
    man = json.load(open(os.path.join(a.audio, "manifest.json"), encoding="utf-8"))["recordings"]
    rng = np.random.default_rng(7)
    if a.per_label:
        by = {}
        for r in man:
            by.setdefault(r["label"], []).append(r)
        man = [r for v in by.values() for r in (list(rng.choice(v, min(a.per_label, len(v)), replace=False)))]
    out = []
    for i, r in enumerate(man):
        f = r["files"].get("vocal") or r["files"].get("clip") or r["files"].get("mix")
        if not r.get("tonic") or not f or r["label"] not in PROFILE:
            note = "no stated Sa" if not r.get("tonic") else "no audio" if not f else "no profile for this raga: unchecked"
            out.append({**r, "check": None, "note": note}); continue
        x = load(os.path.join(a.audio, f), a.max_s)
        t, hz, conf, _ = rm.predict(x, SR)
        res = check(t, np.where(conf >= 0.03, hz, 0.0), r["tonic"], C.raga_pcs(prof[PROFILE[r["label"]]]))
        out.append({**r, "check": res, "track": f})
        if res:
            flag = "SUSPECT" if res["suspect"] else "OK     "
            print(f"[{i + 1}/{len(man)}] {flag} {r['label']:16s} {r['recording'][:34]:34s} Sa {r['tonic']:6.1f} Hz  "
                  f"raga fit {res['ragaFit']:.2f} (best {res['bestFit']:.2f} at {res['bestShift']:+d})  "
                  f"Sa offset {res['saOffset'] if res['saOffset'] is None else round(res['saOffset'])} c", flush=True)
    json.dump(out, open(a.out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    ok = [o for o in out if o.get("check")]
    print(f"{sum(not o['check']['suspect'] for o in ok)} of {len(ok)} stated Sa confirmed by the audio; "
          f"{sum(1 for o in out if not o.get('check'))} unchecked")


if __name__ == "__main__":
    main()
