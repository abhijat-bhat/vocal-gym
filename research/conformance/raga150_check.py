"""Is a pretrained 150-raga Carnatic classifier useful to the coach? A check on Saraga audio.

The model: jeevster/carnatic-raga-classifier on Hugging Face (a ResNet on raw 8 kHz audio in 30 s clips, trained by
its author on a reported 10,000+ hours of YouTube concerts; 150 ragas; no licence stated, so research use only, and
its code is not copied here). Its Space is downloaded to SPACE_DIR; this script imports the model class from there and
loads the checkpoint as weights only. The checkpoint's one non-tensor type (a YAML float) is replaced by a stand-in.

Questions, on clips of 30, 10 and 5 s, from the mix and from the isolated vocal track:
  - does it name the right raga (top 1, top 5)?
  - does it tell each of our ragas from its neighbours? For a chosen raga r and neighbour n, the score
    log p(n) - log p(r) on clips of r (correct) and of n (drift): AUC, and the share of n clips caught at the
    threshold that flags 2% of r clips.
Caveat: Saraga concerts may be in the author's YouTube training data, which would flatter the numbers.

    python -I raga150_check.py SPACE_DIR OUT.json AUDIO_DIR [AUDIO_DIR ...] [--per-label N] [--labels A,B]

Each raga is also reported alone: how often it is named, and what it is taken for.

Each AUDIO_DIR has a manifest (fetch_saraga_audio.py, extract_hf_clips.py); each is reported separately. Audio
shorter than a clip length is scored once, whole (padded, as the author's app pads short audio).
"""
import importlib.util, json, os, sys, types
import numpy as np
import soundfile as sf
import torch
from scipy.signal import resample_poly
from sklearn.metrics import roc_auc_score

SR = 8000
CLIP = 30
PAIRS = [("Kalyani", ["Sankarabharanam"]), ("Mohanam", ["Kalyani", "Harikambhoji"]),
         ("Karaharapriya", ["Harikambhoji", "Sri", "Sriranjani", "Madhyamavathi", "Kapi", "Reethigowla"]),
         ("Mayamalavagowla", ["Panthuvarali", "Saveri", "Gowla"])]


def load_classifier(space):
    # the model file imports torchaudio only for its wav2vec variant, which is not used
    if "torchaudio" not in sys.modules:
        ta, tam = types.ModuleType("torchaudio"), types.ModuleType("torchaudio.models")
        tam.wav2vec2_model = None; ta.models = tam
        sys.modules.update({"torchaudio": ta, "torchaudio.models": tam})
    spec = importlib.util.spec_from_file_location("ragranet_space", os.path.join(space, "models", "RagaNet.py"))
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    params = types.SimpleNamespace(n_input=2, n_channel=300, stride=16, n_blocks=10, max_pool_every=1, num_classes=150)
    model = mod.ResNetRagaClassifier(params)
    # a stand-in for ruamel.yaml's ScalarFloat, the checkpoint's only non-tensor type; still weights_only
    names = ["ruamel", "ruamel.yaml", "ruamel.yaml.scalarfloat"]
    for n in names:
        sys.modules.setdefault(n, types.ModuleType(n))

    class ScalarFloat(float):
        def __new__(cls, *a, **k):
            return float.__new__(cls, a[0] if a else 0.0)

        def __setstate__(self, state):
            pass
    ScalarFloat.__module__, ScalarFloat.__qualname__ = "ruamel.yaml.scalarfloat", "ScalarFloat"
    sys.modules["ruamel.yaml.scalarfloat"].ScalarFloat = ScalarFloat
    torch.serialization.add_safe_globals([ScalarFloat])
    ck = torch.load(os.path.join(space, "ckpts/resnet_0.7/150classes_alldata_cliplength30/training_checkpoints/best_ckpt.tar"),
                    map_location="cpu", weights_only=True)
    sd = {k[7:] if k.startswith("module.") else k: v for k, v in ck["model_state"].items()}
    model.load_state_dict(sd); model.eval()
    labels = list(json.load(open(os.path.join(space, "metadata_0.7.json"))))[:150]
    return model, labels


def load_audio(path):
    x, sr = sf.read(path, dtype="float32", always_2d=True)
    x = x.T  # channels first
    if x.shape[0] == 1:
        x = np.repeat(x, 2, axis=0)   # mono to "stereo", as the author's app does
    g = np.gcd(SR, sr)
    return resample_poly(x, SR // g, sr // g, axis=1).astype(np.float32)


def clips(x, seconds):
    n = seconds * SR
    out = []
    starts = range(0, x.shape[1] - n + 1, n) if x.shape[1] >= n else [0]
    for s in starts:
        c = x[:, s:s + n]
        if np.sqrt(np.mean(c ** 2)) < 1e-3:   # silence
            continue
        c = (c - c.mean(1, keepdims=True)) / (c.std(1, keepdims=True) + 1e-5)
        if seconds < CLIP:
            c = np.pad(c, ((0, 0), (0, CLIP * SR - n)))
        out.append(c)
    return np.stack(out) if out else np.zeros((0, 2, CLIP * SR), np.float32)


def predict(model, X, batch=4):
    out = []
    with torch.inference_mode():
        for i in range(0, len(X), batch):
            out.append(model(torch.from_numpy(X[i:i + batch])).reshape(-1, 150).numpy())
    return np.concatenate(out) if out else np.zeros((0, 150))


def main():
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("space"); ap.add_argument("out"); ap.add_argument("audio", nargs="+")
    ap.add_argument("--per-label", type=int, default=0, help="score at most N recordings of each raga per source")
    ap.add_argument("--labels", default="", help="score only these ragas (comma-separated labels)")
    a = ap.parse_args()
    only = set(filter(None, a.labels.split(",")))
    space, outp = a.space, a.out
    torch.set_num_threads(os.cpu_count())
    model, labels = load_classifier(space)
    report = {}
    for audio in a.audio:
        man = json.load(open(os.path.join(audio, "manifest.json"), encoding="utf-8"))["recordings"]
        if only:
            man = [r for r in man if r["label"] in only]
        if a.per_label:
            rng, by = np.random.default_rng(7), {}
            for r in man:
                by.setdefault(r["label"], []).append(r)
            man = [r for v in by.values() for r in rng.permutation(v)[:a.per_label]]
        source = os.path.basename(os.path.normpath(audio))
        report.update(evaluate(model, labels, audio, man, source))
    json.dump(report, open(outp, "w"), indent=1)


def evaluate(model, labels, audio, man, source):
    report = {}
    for kind in ("vocal", "mix", "clip"):
        for seconds in (30, 10, 5):
            rows = []   # (label, recording, logp)
            for rec in man:
                if kind not in rec.get("files", {}) or rec["label"] not in labels:
                    continue
                lp = predict(model, clips(load_audio(os.path.join(audio, rec["files"][kind])), seconds))
                rows += [(rec["label"], rec["recording"], p) for p in lp]
            if not rows:
                continue
            y = np.array([labels.index(r[0]) for r in rows]); L = np.stack([r[2] for r in rows])
            top5 = np.argsort(-L, 1)[:, :5]
            res = {"clips": int(len(rows)), "top1": float(np.mean(top5[:, 0] == y)), "top5": float(np.mean((top5 == y[:, None]).any(1)))}
            recs = {}
            for lab, rid, p in rows:
                recs.setdefault((lab, rid), []).append(p)
            res["recordingTop1"] = float(np.mean([np.argmax(np.mean(v, 0)) == labels.index(k[0]) for k, v in recs.items()]))
            res["recordings"] = len(recs)
            res["perLabel"] = {}
            for lab in sorted(set(r[0] for r in rows)):
                m = y == labels.index(lab)
                taken = np.bincount(top5[m, 0], minlength=len(labels))
                res["perLabel"][lab] = {
                    "clips": int(m.sum()), "top1": float(np.mean(top5[m, 0] == y[m])),
                    "top5": float(np.mean((top5[m] == y[m, None]).any(1))),
                    "takenFor": {labels[i]: int(taken[i]) for i in np.argsort(-taken)[:5] if taken[i]}}
                p = res["perLabel"][lab]
                print(f"      {lab:16s} {p['clips']:4d} clips: top1 {p['top1']:.2f}, top5 {p['top5']:.2f}; named as "
                      + ", ".join(f"{k} {v}" for k, v in p["takenFor"].items()), flush=True)
            res["pairs"] = {}
            for r, ns in PAIRS:
                if r not in labels or not np.any(y == labels.index(r)):
                    continue
                ri = labels.index(r)
                for n in ns:
                    if n not in labels or not np.any(y == labels.index(n)):
                        continue
                    ni = labels.index(n)
                    s_r, s_n = L[y == ri, ni] - L[y == ri, ri], L[y == ni, ni] - L[y == ni, ri]
                    thr = np.quantile(s_r, 0.98)
                    res["pairs"][f"{r} vs {n}"] = {
                        "auc": float(roc_auc_score(np.r_[np.zeros(len(s_r)), np.ones(len(s_n))], np.r_[s_r, s_n])),
                        "caughtAt2pct": float(np.mean(s_n > thr)), "clipsR": int(len(s_r)), "clipsN": int(len(s_n))}
            report[f"{source}|{kind}|{seconds}s"] = res
            print(f"{source} {kind:5s} {seconds:2d} s: {res['clips']:4d} clips, top1 {res['top1']:.2f}, top5 {res['top5']:.2f}, "
                  f"recordings top1 {res['recordingTop1']:.2f} of {res['recordings']}", flush=True)
            for k, v in res["pairs"].items():
                print(f"      {k:34s} AUC {v['auc']:.2f}  caught at 2% {v['caughtAt2pct']:.2f}  ({v['clipsR']} / {v['clipsN']} clips)", flush=True)
    return report


if __name__ == "__main__":
    main()
