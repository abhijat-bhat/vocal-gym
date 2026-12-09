"""Benchmark pitch trackers on Carnatic singing with exactly known pitch.

Data: the Saraga-Carnatic-Melody-Synth subset fetched by fetch_scms.py (test-split artists only).
Two conditions:
  mixture  the excerpt as published: resynthesised voice with its concert accompaniment (hard)
  clean    a synthetic solo voice on the same ground-truth pitch, over a synthetic tanpura (the app's
           case; the timbre is synthetic, so this measures pitch following, not robustness to timbre)
Trackers: RMVPE (ONNX), PESTO, CREPE tiny (torchcrepe; "crepe-full" too, on a GPU), SwiftF0, and YIN (numpy; what a
dependency-free browser tracker would run).

Metrics, on a 10 ms grid, over frames the ground truth marks voiced:
  rpa50, rpa25   share of frames within 50 / 25 cents (the usual raw pitch accuracy, and a stricter one)
  octave         share of frames off by an octave (1200 +- 50 cents)
  heldErr        |error| of held notes (ground-truth held segments, as contour.held_segments finds them):
                 median, 95th percentile, and share over 35 cents (the margin the rules use)
  gamakaErr      median |error| on frames outside held notes (the movement between them)
  rtf            processing time per second of audio on this CPU

    python -I pitch_bench.py DATA_DIR OUT.json [--trackers rmvpe,pesto,crepe-tiny,swift,yin] [--limit N]
"""
import argparse, json, os, sys, time
import numpy as np
import soundfile as sf
from scipy.signal import resample_poly
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves this folder off the path
import contour as C

SR = 16000
GRID = 0.01


def load_audio(path):
    x, sr = sf.read(path, dtype="float32", always_2d=True)
    x = x.mean(1)
    g = np.gcd(int(sr), SR)
    return resample_poly(x, SR // g, int(sr) // g).astype(np.float32)


def load_truth(path):
    a = np.loadtxt(path, delimiter=",")
    return a[:, 0], a[:, 1]


def synth_clean(t, f0, tonic, n, seed, drone_db=-10.0):
    """A sung "aa" on the ground-truth pitch, plus a tanpura on Sa, Pa, Sa' and mandra Sa."""
    rng = np.random.default_rng(seed)
    ts = np.arange(n) / SR
    f = np.interp(ts, t, f0)
    voiced = np.interp(ts, t, (f0 > 0).astype(float))
    gate = np.convolve(voiced, np.ones(160) / 160, mode="same")  # 10 ms fades
    f_filled = f.copy()
    if np.any(f > 0):
        idx = np.where(f > 0)[0]
        f_filled = np.interp(np.arange(n), idx, f[idx])
    phase = 2 * np.pi * np.cumsum(f_filled) / SR
    voice = np.zeros(n, np.float64)
    for h in range(1, 31):
        fh = h * f_filled
        env = (np.exp(-((fh - 750) / 320) ** 2) + 0.7 * np.exp(-((fh - 1200) / 380) ** 2)
               + 0.25 * np.exp(-((fh - 2600) / 500) ** 2) + 0.35 / (1 + fh / 400)) / h ** 0.6
        env[fh > SR / 2 - 200] = 0
        voice += env * np.sin(h * phase + rng.uniform(0, 2 * np.pi))
    voice = voice * gate + 0.003 * rng.standard_normal(n) * gate
    voice /= np.sqrt(np.mean(voice[gate > 0.5] ** 2)) + 1e-9
    drone = np.zeros(n)
    for k, (ratio, start) in enumerate([(1.5, 0.0), (2.0, 0.35), (2.0, 0.7), (1.0, 1.05)]):
        for t0 in np.arange(start, n / SR, 1.4):
            s = int(t0 * SR); e = min(n, s + int(1.4 * SR))
            tt = np.arange(e - s) / SR
            tone = sum(np.sin(2 * np.pi * h * ratio * tonic * tt) / h for h in range(1, 12))
            drone[s:e] += tone * np.exp(-tt / 1.2)
    drone /= np.sqrt(np.mean(drone ** 2)) + 1e-9
    x = voice + (10 ** (drone_db / 20) * drone if drone_db is not None else 0)  # by default the drone is 10 dB under the voice
    return (0.3 * x / np.max(np.abs(x))).astype(np.float32)


YIN_CHUNK = 4000   # frames computed at once (about 0.3 GB at 24 kHz)


# The app's tracker (src/engine/pitch-track.js PITCH_DEFAULTS): YIN at 24 kHz in 30 ms windows every 10 ms, with the
# bridge (section 10.14 of the research document). YIN_STRICT is the tracker before it (50 ms, no bridge).
YIN_APP = dict(sr=24000, hop=240, win=720, threshold=0.12, lenient=0.30, bridge_tol=60.0, bridge_jump=200.0, bridge_reach=0.15)
YIN_STRICT = dict(sr=24000, hop=240, win=1200, threshold=0.12, lenient=0.0)


def yin(x, sr=SR, hop=160, win=800, fmin=65.0, fmax=1100.0, threshold=0.12, lenient=0.0, bridge_tol=60.0,
        bridge_jump=200.0, bridge_reach=0.15):
    """YIN as the app runs it: yin_frames, then the bridge when `lenient` is above `threshold`. Returns (times, f0),
    f0 negative where unvoiced."""
    t, f0, loose = yin_frames(x, sr, hop, win, fmin, fmax, threshold, lenient)
    if lenient > threshold:
        f0 = bridge(f0, loose, bridge_tol, bridge_jump, max(1, int(round(bridge_reach / (hop / sr)))))
    return t, f0


def bridge(f0, loose, tol=60.0, jump=200.0, size=15):
    """src/engine/pitch-track.js Bridge: a frame left unvoiced by the strict threshold takes its lenient reading when it
    continues the line: within `tol` cents of the frame before (or, if that was unvoiced, of the median), or within
    `jump` cents of the median of the strictly voiced frames among the last `size` (three or more). Backwards only."""
    out = np.array(f0, dtype=np.float64)
    past, prev = [], 0.0
    for i in range(len(f0)):
        strict = f0[i] if f0[i] > 0 else 0.0
        o = strict
        if not strict and loose[i] > 0:
            v = sorted(h for h in past if h > 0)
            if len(v) >= 3:
                med = v[len(v) >> 1]
                ref = prev if prev > 0 else med
                if abs(1200 * np.log2(loose[i] / ref)) <= tol or abs(1200 * np.log2(loose[i] / med)) <= jump:
                    o = loose[i]
        if o > 0:
            out[i] = o
        past.append(strict)
        if len(past) > size:
            past.pop(0)
        prev = o
    return out


def yin_frames(x, sr=SR, hop=160, win=800, fmin=65.0, fmax=1100.0, threshold=0.12, lenient=0.0):
    """YIN (de Cheveigne and Kawahara 2002): cumulative mean normalised difference, absolute threshold,
    parabolic interpolation. The algorithm a dependency-free browser tracker would use, at a 10 ms hop.
    Returns (times, f0 negative where unvoiced, loose: the lenient threshold's frequency, 0 where none)."""
    max_lag, min_lag = int(sr / fmin), max(2, int(sr / fmax))
    n = 1 + (len(x) - win - max_lag) // hop
    if n <= 0:
        return np.zeros(0), np.zeros(0), np.zeros(0)
    if n > YIN_CHUNK:   # each frame stands alone, so long recordings go in blocks of frames: same output, bounded memory
        parts = [yin_frames(x[k * hop:(k + min(YIN_CHUNK, n - k) - 1) * hop + win + max_lag], sr, hop, win, fmin, fmax, threshold, lenient)
                 for k in range(0, n, YIN_CHUNK)]
        return (np.arange(n) * hop + win / 2) / sr, np.concatenate([q[1] for q in parts]), np.concatenate([q[2] for q in parts])
    idx =np.arange(win + max_lag)[None, :] + hop * np.arange(n)[:, None]
    fr = x[idx].astype(np.float64)
    fr -= fr[:, :win].mean(1, keepdims=True)
    L = 1 << int(np.ceil(np.log2(2 * (win + max_lag))))
    A = np.fft.rfft(fr[:, :win], L); B = np.fft.rfft(fr, L)
    r = np.fft.irfft(np.conj(A) * B, L)[:, :max_lag + 1]  # r(tau) = sum_j x[j] x[j + tau], j < win
    sq = np.concatenate([np.zeros((n, 1)), np.cumsum(fr ** 2, 1)], 1)
    e0 = sq[:, win][:, None]
    taus = np.arange(max_lag + 1)
    et = sq[:, taus + win] - sq[:, taus]
    d = e0 + et - 2 * r
    d[:, 0] = 0
    cm = d[:, 1:] * np.arange(1, max_lag + 1) / (np.cumsum(d[:, 1:], 1) + 1e-12)
    cm = np.concatenate([np.ones((n, 1)), cm], 1)
    f0 = np.zeros(n); per = np.zeros(n); loose = np.zeros(n)

    def first(c, th):   # the first dip below th, followed down to its minimum; -1 when none
        below = np.where(c[min_lag:max_lag] < th)[0]
        if not len(below):
            return -1
        t = below[0] + min_lag
        while t + 1 < max_lag and c[t + 1] < c[t]:
            t += 1
        return t

    def refine(c, t):
        if 1 <= t < max_lag:
            a, b, cc = c[t - 1], c[t], c[t + 1]
            den = a - 2 * b + cc
            return sr / (t + (0.5 * (a - cc) / den if abs(den) > 1e-12 else 0))
        return sr / t

    for i in range(n):
        c = cm[i]
        t = first(c, threshold)
        voiced = t >= 0
        if voiced:
            loose[i] = refine(c, t)
        else:
            if lenient > threshold:
                u = first(c, lenient)
                if u >= 0:
                    loose[i] = refine(c, u)
            t = int(np.argmin(c[min_lag:max_lag])) + min_lag
        f0[i] = refine(c, t)
        per[i] = 1 - c[t]
        if not voiced:
            f0[i] = -f0[i]
    return (np.arange(n) * hop + win / 2) / sr, f0, loose


RMVPE_CHUNK, RMVPE_PAD = 240.0, 2.0   # s: long takes in blocks with context either side (12 min at once needs >1 GB)


def rmvpe_long(rm, x, sr=SR):
    """rm.predict for a take of any length: blocks of RMVPE_CHUNK s, each read with RMVPE_PAD s of context either side,
    keeping only its own frames. Takes up to RMVPE_CHUNK + RMVPE_PAD s are read at once, as before."""
    n, c, p = len(x), int(RMVPE_CHUNK * sr), int(RMVPE_PAD * sr)
    if n <= c + p:
        return rm.predict(x, sr)
    ts, fs, cs = [], [], []
    for s in range(0, n, c):
        a, e = max(0, s - p), min(n, s + c + p)
        t, f, conf, _ = rm.predict(x[a:e], sr)
        t = np.asarray(t) + a / sr
        keep = (t >= s / sr) & (t < min(n, s + c) / sr)
        ts.append(t[keep]); fs.append(np.asarray(f)[keep]); cs.append(np.asarray(conf)[keep])
    return np.concatenate(ts), np.concatenate(fs), np.concatenate(cs), None


class Trackers:
    def __init__(self, names):
        self.names = names
        if "rmvpe" in names:
            from rmvpe_onnx import RMVPE
            self.rmvpe = RMVPE(device="cpu")
        if "swift" in names:
            from swift_f0 import SwiftF0
            self.swift = SwiftF0()

    def run(self, name, x):
        """-> (times, Hz with negative values for frames the tracker calls unvoiced)"""
        if name == "rmvpe":
            t, f, conf, _ = rmvpe_long(self.rmvpe, x, SR)
            return t, np.where(conf >= 0.03, f, -np.abs(f))  # 0.03: RVC's own voicing threshold
        if name == "pesto":
            import torch, pesto
            ts, f, conf, _ = pesto.predict(torch.from_numpy(x), SR, step_size=10.0)
            ts, f, conf = ts.numpy(), f.numpy(), conf.numpy()
            ts = ts / 1000.0 if ts.max() > len(x) / SR * 2 else ts  # milliseconds in some versions
            return ts, np.where(conf >= 0.5, f, -np.abs(f))
        if name.startswith("crepe"):
            import torch, torchcrepe
            p, per = torchcrepe.predict(torch.from_numpy(x)[None], SR, 160, 50.0, 1100.0, name.split("-")[1],
                                        batch_size=128, device="cuda" if torch.cuda.is_available() else "cpu", return_periodicity=True)
            f, per = p[0].numpy(), per[0].numpy()
            return np.arange(len(f)) * 0.01, np.where(per >= 0.5, f, -np.abs(f))
        if name == "swift":
            r = self.swift.detect(x, SR, fmin=50.0, fmax=1100.0)
            return r.timestamps, np.where(r.confidence >= 0.5, r.pitch_hz, -np.abs(r.pitch_hz))
        if name == "yin":
            # the app's tracker (src/engine/pitch-track.js PITCH_DEFAULTS): 30 ms windows and the bridge
            return yin(resample_poly(x, 3, 2).astype(np.float32), **YIN_APP)
        if name == "yin-strict":
            # the app's tracker before the bridge: 50 ms windows, the strict threshold alone (PITCH_STRICT)
            return yin(resample_poly(x, 3, 2).astype(np.float32), **YIN_STRICT)
        raise ValueError(name)


def evaluate(t_ref, f_ref, t_est, f_est, tonic):
    grid = np.arange(0, t_ref[-1], GRID)
    ref = np.interp(grid, t_ref, f_ref)
    ref_v = np.interp(grid, t_ref, (f_ref > 0).astype(float)) > 0.99
    est_abs = np.interp(grid, t_est, np.abs(f_est))
    est_v = np.interp(grid, t_est, (f_est > 0).astype(float)) > 0.5
    rc = C.to_cents(np.where(ref_v, ref, 0), tonic)
    ec = C.to_cents(est_abs, tonic)
    err = ec - rc
    ok = ref_v & ~np.isnan(err)
    e = np.abs(err[ok])
    held = C.held_segments(grid, np.where(ref_v, rc, np.nan))
    in_held = np.zeros(len(grid), bool)
    held_err = []
    for s, en, m in held:
        sel = (grid >= s) & (grid <= en) & ok
        in_held |= (grid >= s) & (grid <= en)
        if sel.any():
            held_err.append(abs(np.median(ec[sel]) - m))
    held_err = np.array(held_err)
    gam = ok & ~in_held
    return {"frames": int(ok.sum()),
            "rpa50": float(np.mean(e <= 50)), "rpa25": float(np.mean(e <= 25)),
            "octave": float(np.mean(np.abs(e - 1200) <= 50)),
            "voicingRecall": float(np.mean(est_v[ref_v])), "voicingFalseAlarm": float(np.mean(est_v[~ref_v])) if (~ref_v).any() else None,
            "heldN": int(len(held_err)), "heldErrMedian": float(np.median(held_err)) if len(held_err) else None,
            "heldErrP95": float(np.percentile(held_err, 95)) if len(held_err) else None,
            "heldOver35": float(np.mean(held_err > 35)) if len(held_err) else None,
            "gamakaErrMedian": float(np.median(np.abs(err[gam]))) if gam.any() else None}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("data"); ap.add_argument("out")
    ap.add_argument("--trackers", default="rmvpe,pesto,crepe-tiny,swift,yin")  # crepe-full: add on a GPU; far too slow on a laptop CPU
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--conditions", default="mixture,clean,solo", help="solo: the synthetic voice with no drone (singing with earphones)")
    a = ap.parse_args()
    names = a.trackers.split(",")
    sub = json.load(open(os.path.join(a.data, "subset.json"), encoding="utf-8"))["tracks"]
    if a.limit:
        sub = sub[:a.limit]
    tr = Trackers(names)
    # rows are saved as each excerpt finishes, so an interrupted run resumes where it stopped
    part = a.out + ".rows.jsonl"
    rows = [json.loads(l) for l in open(part, encoding="utf-8")] if os.path.exists(part) else []
    conds = a.conditions.split(",")
    done = {(r["track"], r["tracker"], r["condition"]) for r in rows}
    for i, s in enumerate(sub):
        if all((s["track"], n, c) in done for n in names for c in conds):
            continue
        todo = [(c, n) for c in conds for n in names if (s["track"], n, c) not in done]
        t_ref, f_ref = load_truth(os.path.join(a.data, "melody", s["track"] + ".csv"))
        mix = load_audio(os.path.join(a.data, "audio", s["track"] + ".wav"))
        audio = {"mixture": mix, "clean": synth_clean(t_ref, f_ref, s["tonic"], len(mix), seed=i),
                 "solo": synth_clean(t_ref, f_ref, s["tonic"], len(mix), seed=i, drone_db=None)}
        for cond, n in todo:
                x = audio[cond]
                t0 = time.time()
                te, fe = tr.run(n, x)
                dt = time.time() - t0
                r = evaluate(t_ref, f_ref, te, fe, s["tonic"])
                r.update({"track": s["track"], "artist": s["artist"], "condition": cond, "tracker": n, "rtf": dt / (len(x) / SR)})
                rows.append(r)
        with open(part, "w", encoding="utf-8") as f:
            f.writelines(json.dumps(r) + "\n" for r in rows)
        print(f"[{i + 1}/{len(sub)}] {s['track']}", flush=True)

    summary = {}
    for cond in [c for c in ("solo", "clean", "mixture") if any(r["condition"] == c for r in rows)]:
        for n in names:
            rr = [r for r in rows if r["condition"] == cond and r["tracker"] == n]
            w = np.array([r["frames"] for r in rr], float)
            agg = lambda k: float(np.nansum([((r[k] if r[k] is not None else np.nan)) * wi for r, wi in zip(rr, w)]) / w.sum())
            held = [r for r in rr if r["heldN"]]
            hw = np.array([r["heldN"] for r in held], float)
            hagg = lambda k: float(np.sum([r[k] * wi for r, wi in zip(held, hw)]) / hw.sum())
            summary[f"{cond}|{n}"] = {"rpa50": agg("rpa50"), "rpa25": agg("rpa25"), "octave": agg("octave"),
                                      "voicingRecall": agg("voicingRecall"), "voicingFalseAlarm": agg("voicingFalseAlarm"),
                                      "heldErrMedian": hagg("heldErrMedian"),
                                      "heldErrP95": hagg("heldErrP95"), "heldOver35": hagg("heldOver35"),
                                      "gamakaErrMedian": agg("gamakaErrMedian"),
                                      "rtf": float(np.mean([r["rtf"] for r in rr]))}
    json.dump({"tracks": len(sub), "summary": summary, "rows": rows}, open(a.out, "w"), indent=1)
    print(f"\n{'condition':9s} {'tracker':11s} {'rpa50':>6s} {'rpa25':>6s} {'octave':>7s} {'held med':>9s} {'held p95':>9s} {'held>35':>8s} {'gamaka med':>11s} {'voiced':>7s} {'false v':>8s} {'rtf':>6s}")
    for k, v in summary.items():
        cond, n = k.split("|")
        print(f"{cond:9s} {n:11s} {v['rpa50']:6.3f} {v['rpa25']:6.3f} {v['octave']:7.3f} {v['heldErrMedian']:9.1f} {v['heldErrP95']:9.1f} "
              f"{v['heldOver35']:8.3f} {v['gamakaErrMedian']:11.1f} {v['voicingRecall']:7.3f} {v['voicingFalseAlarm']:8.3f} {v['rtf']:6.3f}")


if __name__ == "__main__":
    main()
