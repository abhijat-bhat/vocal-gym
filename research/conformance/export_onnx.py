"""Export the contrast model for the browser, and the test that the engine reads it as the research code does.

    python -I export_onnx.py [--model out/contrast2/model_tcn+sub[40].pt] [--combine out/combine40_4fold.json]
                             [--raga-combine RAGA=FILE] [--out out/onnx]
                             [--fixture ../../test/fixtures/conformance-model.json]

Writes OUT/raga-coach.onnx and OUT/raga-coach.json:
  raga-coach.onnx  the TCN with its log-softmax: input "pos" (N, 6, 300) float32, made by posInput in
                   src/engine/conformance-model.js (pos_input here); output "logp" (N, classes), the 40 ragas then the
                   mistake classes
  raga-coach.json  what is needed to read it: the classes, the windowing, and for each of the four ragas the neighbours
                   its flag reads and its thresholds (from --combine; a raga named in --raga-combine takes that file's.
                   With the default --combine, Mayamalavagowla takes the same-swara-neighbours run, section 10.9 of
                   the research document; with a singer's calibrated file, nothing is overridden unless asked)

The thresholds are CompMusic's, which over-flag other singers (section 10.8): they are a starting point, to be replaced
by thresholds calibrated on the singer's correct takes (evaluate_singer.py --calibrate) before anything reaches the app.

The export is checked against PyTorch on held windows of the four ragas (largest difference in log-probability, and
whether the top class agrees). --fixture also writes the parity test of the engine's port (test/conformance-model.test.js):
a real Mayamalavagowla contour, an octave low, with a wrong swara warped in and a gap, and what this code makes of it.
"""
import argparse, json, os, sys
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves this folder off the path
from contrast import load_scorer, pos_input, warp, FOUR, NEIGHBOURS
import evaluate_singer as E

OPSET = 17
DEFAULT_COMBINE = "out/combine40_4fold.json"


class WithLogSoftmax(nn.Module):
    def __init__(self, m):
        super().__init__()
        self.m = m

    def forward(self, pos):
        return F.log_softmax(self.m(pos), -1)


def thresholds_by_raga(combine, overrides):
    comb = json.load(open(combine))
    out = {}
    for r in FOUR:
        src = combine
        row = comb.get(r)
        if r in overrides:
            src, row = overrides[r], json.load(open(overrides[r]))[r]
        if row is None:
            continue
        nb = row.get("flagNeighbours")
        out[r] = {"neighbour": row["thresholds"]["neighbour"], "mistake": row["thresholds"]["mistake"],
                  "rate": row["thresholds"]["rate"], "neighbours": list(NEIGHBOURS[r]) if nb is None else nb,
                  "from": os.path.basename(src)}
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default="out/contrast2/model_tcn+sub[40].pt")
    ap.add_argument("--combine", default=DEFAULT_COMBINE,
                    help="thresholds: combine.py's, or a singer's from evaluate_singer.py --calibrate")
    ap.add_argument("--raga-combine", action="append", default=None,
                    help="RAGA=FILE: this raga's thresholds and neighbours from FILE (with the default --combine: "
                         "mela15=out/combine40_swara.json)")
    ap.add_argument("--out", default="out/onnx")
    ap.add_argument("--fixture", default="")
    ap.add_argument("--js", default="", help="also write the weights for the engine's runModel (batch norm folded into "
                    "each convolution), with raga-coach.json's reading, to this JSON file (the app's: ../../app/models/raga-coach.json)")
    a = ap.parse_args()
    torch.manual_seed(7)
    scorer, meta = load_scorer(a.model)
    if scorer.kind != "tcn":
        raise SystemExit("only the tcn model is exported")
    net = WithLogSoftmax(scorer.model).eval()
    os.makedirs(a.out, exist_ok=True)
    onnx_path = os.path.join(a.out, "raga-coach.onnx")
    dummy = pos_input(np.zeros((2, E.WIN), np.float32))
    torch.onnx.export(net, (dummy,), onnx_path, input_names=["pos"], output_names=["logp"],
                      dynamic_axes={"pos": {0: "n"}, "logp": {0: "n"}}, opset_version=OPSET, dynamo=False)
    if a.raga_combine is None:
        a.raga_combine = ["mela15=out/combine40_swara.json"] if a.combine == DEFAULT_COMBINE else []
    overrides = dict(s.split("=", 1) for s in a.raga_combine)
    ragas = [str(r) for r in meta["ragas"]]
    info = {
        "model": os.path.basename(a.model), "onnx": "raga-coach.onnx", "opset": OPSET,
        "input": {"name": "pos", "channels": 6, "frames": E.WIN, "grid": E.GRID, "hop": E.HOP, "minVoiced": E.MIN_VOICED,
                  "typical": E.TYPICAL, "smooth": 5, "about": "posInput of 3 s windows of cents above Sa, every second"},
        "output": {"name": "logp", "classes": ragas + [m["name"] for m in meta["mistakeClasses"]]},
        "ragas": ragas,
        "mistakeClasses": [{"raga": m["raga"], "swara": m["swara"]} for m in meta["mistakeClasses"]],
        "thresholds": thresholds_by_raga(a.combine, overrides),
        "trainedOn": meta["trainedOn"],
        "note": "CompMusic thresholds: calibrate on the singer's correct takes before use (research document, 10.8).",
    }
    json.dump(info, open(os.path.join(a.out, "raga-coach.json"), "w"), indent=1)

    # the export against PyTorch, on windows of the four ragas
    import onnxruntime as ort
    sess = ort.InferenceSession(onnx_path, providers=["CPUExecutionProvider"])
    d = np.load("out/windows40.npz")
    y, rag = d["raga"], [str(r) for r in d["ragas"]]
    rng = np.random.default_rng(7)
    idx = np.concatenate([rng.choice(np.where(y == rag.index(r))[0], 64, replace=False) for r in FOUR])
    x = pos_input(d["cents"][idx].astype(np.float32))
    with torch.inference_mode():
        ref = net(x).numpy()
    got = sess.run(["logp"], {"pos": x.numpy()})[0]
    diff = float(np.abs(ref - got).max())
    agree = float(np.mean(ref.argmax(1) == got.argmax(1)))
    print(f"{onnx_path}: {os.path.getsize(onnx_path) / 1024:.0f} KB; on {len(idx)} windows, largest log-probability "
          f"difference {diff:.2e}, top class agrees on {agree:.0%}")
    if diff > 1e-3 or agree < 1:
        raise SystemExit("the export does not match PyTorch")
    if a.js:
        write_js(a.js, scorer.model, info, net, x)
    if a.fixture:
        write_fixture(a.fixture, d, rag, net, info)


def write_js(path, tcn, info, net, x):
    """The TCN for src/engine/conformance-model.js runModel: each convolution with its batch norm folded in
    (w * gamma / sqrt(var + eps), (b - mean) * gamma / sqrt(var + eps) + beta), then ReLU; the mean over time; the
    linear layer. Float32, little-endian, base64. Checked here by running the folded layers in numpy."""
    import base64
    b64 = lambda a: base64.b64encode(np.ascontiguousarray(a, dtype="<f4").tobytes()).decode("ascii")
    mods, layers = list(tcn.net), []
    for i in range(0, len(mods), 3):
        conv, bn = mods[i], mods[i + 1]
        s = (bn.weight / torch.sqrt(bn.running_var + bn.eps)).detach()
        w = (conv.weight.detach() * s[:, None, None]).numpy()
        b = ((conv.bias.detach() - bn.running_mean) * s + bn.bias.detach()).numpy()
        layers.append({"cin": int(w.shape[1]), "cout": int(w.shape[0]), "k": int(w.shape[2]), "dilation": int(conv.dilation[0]),
                       "w": w, "b": b})
    ow, ob = tcn.out.weight.detach().numpy(), tcn.out.bias.detach().numpy()
    # the folded network, in numpy, against PyTorch on the same windows
    h = x[:32].numpy().astype(np.float64)
    for L in layers:
        d, k, T = L["dilation"], L["k"], h.shape[2]
        pad = np.pad(h, ((0, 0), (0, 0), ((k // 2) * d, (k // 2) * d)))
        y = np.zeros((h.shape[0], L["cout"], T))
        for j in range(k):
            y += np.einsum("oi,nit->not", L["w"][:, :, j], pad[:, :, j * d:j * d + T])
        h = np.maximum(y + L["b"][None, :, None], 0)
    z = h.mean(2) @ ow.T + ob
    z = z - z.max(1, keepdims=True); lp = z - np.log(np.exp(z).sum(1, keepdims=True))
    with torch.inference_mode():
        ref = net(x[:32]).numpy()
    diff = float(np.abs(lp - ref).max())
    if diff > 1e-3:
        raise SystemExit(f"the folded network differs from PyTorch by {diff}")
    out = {"format": "vocal-gym-tcn-1", "about": "The raga contrast model (research/conformance/contrast.py, tcn+sub[40]) for "
           "the engine's runModel; written by export_onnx.py --js. Trained on " + info["trainedOn"] + ".",
           "input": info["input"], "ragas": info["ragas"], "mistakeClasses": info["mistakeClasses"],
           "thresholds": info["thresholds"], "note": info["note"],
           "layers": [{**{k: v for k, v in L.items() if k not in ("w", "b")}, "w": b64(L["w"]), "b": b64(L["b"])} for L in layers],
           "out": {"cin": int(ow.shape[1]), "cout": int(ow.shape[0]), "w": b64(ow), "b": b64(ob)}}
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    json.dump(out, open(path, "w"), separators=(",", ":"))
    print(f"{path}: {os.path.getsize(path) / 1024:.0f} KB; folded network within {diff:.1e} of PyTorch")


def write_fixture(path, d, rag, net, info):
    """A real Mayamalavagowla contour of five consecutive 3 s windows (one with M1 warped to M2), an octave low, and a
    2 s gap; then everything evaluate_singer.py makes of it, for test/conformance-model.test.js."""
    r = "mela15"
    rec, start, y = d["rec"], d["start"], d["raga"]
    mine = np.where(y == rag.index(r))[0]
    run = None
    for i in mine:   # the first five windows of one recording that follow each other without a break
        nxt = [j for j in range(i, i + 5) if j < len(rec) and rec[j] == rec[i] and abs(start[j] - start[i] - 3.0 * (j - i)) < 1e-3]
        if len(nxt) == 5 and all(np.mean(~np.isnan(d["cents"][j].astype(np.float32))) > 0.7 for j in nxt):
            run = nxt
            break
    parts = [d["cents"][j].astype(np.float32) for j in run]
    parts[3] = warp(parts[3], (400, 500, 600, 700)).astype(np.float32)   # M1 sung as M2
    raw = np.concatenate(parts + [np.full(200, np.nan, np.float32)]) - 1200.0
    raw = np.round(raw, 2).astype(np.float32)                           # what the test reads, exactly
    grid = np.arange(len(raw)) * E.GRID
    k = E.octave_shift(raw)
    c = raw + 1200 * k
    starts = [s for s in range(0, len(c) - E.WIN + 1, E.HOP) if np.mean(~np.isnan(c[s:s + E.WIN])) >= E.MIN_VOICED]
    with torch.inference_mode():
        lp = net(pos_input(np.stack([c[s:s + E.WIN] for s in starts]))).numpy()
    lp = np.round(lp, 5).astype(np.float64)                             # the readout below reads these, as the test does
    th = info["thresholds"][r]
    meta = {"ragas": rag, "mistakeClasses": info["mistakeClasses"]}
    events, n_win, n_hit = E.model_flags(lambda w: lp, meta, th, r, grid, c, {}, None, th["neighbours"])
    first = pos_input(c[None, starts[0]:starts[0] + E.WIN]).numpy()[0]
    import contour as Cn
    positions = set(Cn.raga_pcs(Cn.load_profiles()[r]))
    T = E.TURN
    turns = E.turning_points(c, T["prominence"], T["tol"], T["reach"])
    turn_events = E.turn_flags(grid, c, positions, T["dwell"], T["margin"], T["prominence"])

    # the grid: tracker frames (10 ms from 25 ms, a 0 for each unvoiced frame) to cents on the 10 ms grid
    # rounded first, so the test reads exactly what this code reads (frames 5 ms off the grid are ties)
    t = np.round(0.025 + 0.01 * np.arange(120), 6)
    hz = np.round(220.0 * 2 ** (np.sin(np.arange(120) / 9.0) * 0.3), 6)
    hz[[10, 40, 41, 42, 43, 44, 45, 90]] = 0.0
    g, gc = E.grid_contour(t, hz, 146.83)
    fx = {
        "about": "Written by research/conformance/export_onnx.py --fixture: the research code's reading of a contour, "
                 "for the engine's port to match. Contour: CompMusic Mayamalavagowla (CC BY 4.0), M1 warped to M2 in the "
                 "fourth window, an octave low, then a 2 s gap.",
        "raga": r,
        "gridCase": {"times": np.round(t, 6).tolist(), "hz": np.round(hz, 6).tolist(), "sa": 146.83, "grid": len(g),
                     "cents": [None if np.isnan(v) else round(float(v), 4) for v in gc]},
        "cents": [None if np.isnan(v) else float(v) for v in raw],
        "octaveShift": k,
        "starts": starts,
        "firstWindowInput": np.round(first, 6).tolist(),
        "ragas": rag,
        "mistakeClasses": info["mistakeClasses"],
        "thresholds": th,
        "logp": lp.tolist(),
        "windows": n_win, "windowsFlagged": n_hit,
        "events": [{**e, "score": round(e["score"], 6)} for e in events],
        "positions": sorted(int(p) for p in positions),
        "turn": {k: v for k, v in T.items() if k != "ragas"},
        "turningPoints": [[int(a_), int(b_), round(m, 4)] for a_, b_, m in turns],
        "turnEvents": [{**e, "score": round(e["score"], 6)} for e in turn_events],
    }
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    json.dump(fx, open(path, "w"), separators=(",", ":"))
    print(f"{path}: {len(starts)} windows, {n_hit} flagged, events: " +
          "; ".join(f"{e['start']:.0f}-{e['end']:.0f} s {e['kind']} {e['what']}" for e in events))


if __name__ == "__main__":
    main()
