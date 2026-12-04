"""The raga contrast model: train, cross-validate, and test it on the mistakes it is meant to catch.

Five models score 3 s windows of contour (cents above Sa) for the 17 CompMusic ragas:
  hist  pitch-class histogram (20-cent bins) + logistic regression: the simple baseline
  tcn   a small dilated CNN trained from scratch on the contour, with the swara position made explicit
        (pos_input: cents in octaves, unvoiced mask, sine and cosine of the position in the octave and semitone)
  pos   a small head on pos_input averaged over 160 ms frames (the control for rise)
  rise  the frozen RISE encoder (pretrained on Carnatic contours; it encodes svara shape, not position)
        with pos as above, into the same head: what RISE's shape adds to position
  riseft  rise with the encoder fine-tuned too (needs a GPU: many hours on a laptop CPU)

Four-fold cross-validation by whole recording (3 of each raga's 12 recordings per fold), so
every window is scored by a model that never heard that performance.

Tests, for a chosen raga r and its single-swara neighbour n, with the flag score
s = log p(n | window) - log p(r | window). A window "sings" the differing swara when it has a held note of 80 ms
or more, or a turning point of the contour, inside that swara's region (a glide that only passes through does not count).
  pair   windows of correct r against windows of n (a professional singing "r with the wrong swara"),
         separately for windows that sing the differing swara and windows that do not.
  edit   held-out windows of correct r that sing the swara, and the same windows with the swara's region warped
         to the neighbour's position (gamaka shape kept): "r sung with the wrong swara". Reported also for the
         windows where the swara is only in movement, never held 0.15 s: the ones the held-note rule cannot judge.
Thresholds are set on correct r windows (the flag rate on correct singing), then detection is read off.
--oe adds outlier exposure: warped training windows of r, labelled n (training recordings only).

    python -I contrast.py WINDOWS.npz RISE_EMB.npy ENCODER.pth OUT_DIR [--models hist,tcn,pos,rise,riseft]

Results accumulate in OUT_DIR/contrast.json, one entry per model, so models can be run separately. --final also trains on
every window and saves OUT_DIR/model_<name>.pt with the flag thresholds cross-validation set; --final-only skips the
cross-validation (and takes the thresholds from an earlier run in OUT_DIR). load_scorer() reads a saved model back.
"""
import argparse, json, os, sys, time
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves this folder off the path
from rise_encoder import load_encoder, to_input
import contour as C

SEED = 7
# chosen raga, neighbour, the region where they differ (cents within the octave), and the warp that makes
# the chosen raga's swara the neighbour's: anchors (fixed, moved -> new, fixed)
PAIRS = [
    {"r": "mela65", "n": "mela29", "name": "Kalyani vs Sankarabharanam (M2 / M1)", "zone": [(450, 650)], "warp": (400, 600, 500, 700)},
    {"r": "mela15", "n": "mela51", "name": "Mayamalavagowla vs Kamavardhini (M1 / M2)", "zone": [(450, 650)], "warp": (400, 500, 600, 700)},
    {"r": "mela22", "n": "mela28", "name": "Kharaharapriya vs Harikambhoji (G2 / G3)", "zone": [(250, 450)], "warp": (200, 300, 400, 500)},
    {"r": "mohanam", "n": "mela65", "name": "Mohanam vs Kalyani (no M, N / M2, N3)", "zone": [(450, 650), (950, 1150)], "warp": None},
]
FLAG_RATES = [0.01, 0.02, 0.05]  # share of correct windows flagged; 3 s windows, so 0.02 is about 0.4 flags a minute
EPOCHS = {"tcn": 12, "rise": 25, "riseft": 8}  # "rise" also sets the "pos" head


def seed_all(s=SEED):
    np.random.seed(s); torch.manual_seed(s)


def folds_by_recording(raga, rec, k=4):
    rng = np.random.default_rng(SEED)
    fold_of_rec = {}
    for g in np.unique(raga):
        recs = np.unique(rec[raga == g]); rng.shuffle(recs)
        for i, r in enumerate(recs):
            fold_of_rec[int(r)] = i % k
    return np.array([fold_of_rec[int(r)] for r in rec])


def in_zones(c, zones):
    pc = np.mod(c, 1200)
    m = np.zeros(np.shape(c), bool)
    for a, b in zones:
        m |= (pc >= a) & (pc <= b)
    return m


def sung_in(cents, zones, held_min=0.15):
    """Per window: is the swara of `zones` sung (a held note of 80 ms or more, or a turning point of the contour,
    inside the region), and is it held long enough (`held_min`) for the held-note rule to judge it?"""
    n = len(cents)
    sung, held = np.zeros(n, bool), np.zeros(n, bool)
    t = np.arange(cents.shape[1]) * 0.01
    for i in range(n):
        c = cents[i].astype(np.float64)
        for s0, e0, m in C.held_segments(t, c):
            if in_zones(m, zones):
                sung[i] = True
                held[i] |= (e0 - s0) >= held_min
        if not sung[i]:
            sm = np.convolve(np.nan_to_num(c), np.ones(5) / 5, mode="same")
            v = ~np.isnan(c)
            d = np.diff(sm)
            turn = np.where((d[:-1] * d[1:] < 0) & v[1:-1] & v[:-2] & v[2:])[0] + 1
            sung[i] = bool(np.any(in_zones(sm[turn], zones)))
    return sung, held


def sung_positions(cents, margin=35.0):
    """(N, 12) bool: the positions each window sings, as a held note of 80 ms or more or a turning point of the
    contour, within `margin` cents of the position. What the gate of the "outside" score reads."""
    n = len(cents)
    out = np.zeros((n, 12), bool)
    t = np.arange(cents.shape[1]) * 0.01
    for i in range(n):
        c = cents[i].astype(np.float64)
        pts = [m for _, _, m in C.held_segments(t, c)]
        sm = np.convolve(np.nan_to_num(c), np.ones(5) / 5, mode="same")
        v = ~np.isnan(c)
        d = np.diff(sm)
        turn = np.where((d[:-1] * d[1:] < 0) & v[1:-1] & v[:-2] & v[2:])[0] + 1
        pts += list(sm[turn])
        if pts:
            k = np.round(np.asarray(pts) / 100.0)
            ok = np.abs(np.asarray(pts) - 100.0 * k) <= margin
            out[i, np.mod(k[ok].astype(int), 12)] = True
    return out


def outside_score(logp, r, positions_sung, raga_positions):
    """The general flag: max over every other raga of log p(j) - log p(r), counted only where the window sings a
    position the chosen raga does not use (elsewhere -inf). Returns the score and the raga that wins."""
    other = logp.copy()
    other[:, r] = -np.inf
    j = other.argmax(1)
    s = other[np.arange(len(logp)), j] - logp[:, r]
    foreign = np.ones(12, bool); foreign[list(raga_positions)] = False
    gate = (positions_sung & foreign).any(1)
    return np.where(gate, s, -np.inf), j


FOUR = ["mela15", "mohanam", "mela22", "mela65"]   # Mayamalavagowla, Mohanam, Kharaharapriya, Kalyani
# the ragas a singer of each of the four may drift into, among those in the data: the allied ragas its profile in
# data/raga-profiles.json names ("profile"), and the ragas one swara away or its parent ("structural")
NEIGHBOURS = {
    "mela15": {"saveri": "profile", "mela51": "profile"},
    "mohanam": {"bilahari": "profile", "madhyamavati": "profile", "mela28": "structural", "mela65": "structural"},
    "mela22": {"sriranjani": "profile", "kapi": "profile", "madhyamavati": "profile", "sri": "profile",
               "mukhari": "profile", "ritigaula": "profile", "mela28": "structural"},
    "mela65": {"mela29": "profile"},
}
SUB_CAP = 1500   # warped training windows per mistake class and fold


def substitutions(ragas):
    """Every single-swara mistake in the four ragas, one class each: a swara of the raga (not S or P) moved a semitone
    to a position the raga does not use, its neighbours in the raga held fixed so the gamaka keeps its shape. The
    swaras come from data/raga-profiles.json. Each: {r, dst, name, warps: [(lo, src, dst, hi) in cents]}."""
    prof = C.load_profiles()
    out = {}
    for r in FOUR:
        if r not in ragas:
            continue
        pcs = sorted(C.raga_pcs(prof[r]))
        cents = [100 * p for p in pcs] + [1200]
        for i, p in enumerate(pcs):
            if p in (0, 7):
                continue
            lo, src, hi = cents[i - 1], cents[i], cents[i + 1]
            for dst in (src - 100, src + 100):
                d = (dst // 100) % 12
                if d in pcs or d in (0, 7) or not lo < dst < hi:
                    continue
                key = (r, d)
                out.setdefault(key, {"r": r, "dst": d, "name": f"{r}+{C.PC_NAME[d]}", "warps": []})["warps"].append((lo, src, dst, hi))
    return list(out.values())


def sub_score(logp, r, classes, n_base):
    """The mistake score: max over the chosen raga's mistake classes of log p(class) - log p(r), and which class wins."""
    ks = [n_base + k for k, c in enumerate(classes) if c["r"] == r]
    if not ks:
        return np.full(len(logp), -np.inf), np.full(len(logp), -1)
    m = logp[:, ks]
    j = m.argmax(1)
    return m[np.arange(len(logp)), j] - logp[:, ragas_index_cache[r]], np.asarray(ks)[j] - n_base


ragas_index_cache = {}


def warp(cents, anchors):
    """Piecewise-linear warp of the region between two fixed swaras, in every octave: lo stays, src -> dst, hi stays."""
    lo, src, dst, hi = anchors
    c = cents.astype(np.float32).copy()
    octv = np.floor(c / 1200.0); pc = c - 1200.0 * octv
    m1 = (pc > lo) & (pc <= src); m2 = (pc > src) & (pc < hi)
    pc[m1] = lo + (pc[m1] - lo) * (dst - lo) / (src - lo)
    pc[m2] = dst + (pc[m2] - src) * (hi - dst) / (hi - src)
    return np.where(np.isnan(c), np.nan, pc + 1200.0 * octv)


# ---- models -----------------------------------------------------------------------------------

def hist_features(cents, bins=60):
    pc = np.mod(cents.astype(np.float32), 1200)
    out = np.zeros((len(cents), bins), np.float32)
    for i, row in enumerate(pc):
        v = row[~np.isnan(row)]
        h, _ = np.histogram(v, bins=bins, range=(0, 1200))
        out[i] = h / max(1, len(v))
    return np.sqrt(out)


POS_CH = 6
TCN_OPTS = {"channels": 64}   # set by --tcn-channels


def pos_input(cents):
    """(N, L) cents -> (N, 6, L): cents in octaves, unvoiced mask, and the position within the octave and
    within the semitone as sine and cosine (0 where unvoiced). A 100-cent swara difference is a large change
    here, unlike in RISE's input, where it is 1.2% of the range."""
    c = torch.as_tensor(np.asarray(cents, dtype=np.float32))
    mask = torch.isnan(c)
    c0 = torch.nan_to_num(c, nan=0.0)
    v = (~mask).float()
    a1, a2 = 2 * np.pi * c0 / 1200.0, 2 * np.pi * c0 / 100.0
    return torch.stack([c0 / 1200.0, mask.float(), torch.sin(a1) * v, torch.cos(a1) * v,
                        torch.sin(a2) * v, torch.cos(a2) * v], dim=1)


def pool16(x):
    """Average over blocks of 16 frames (160 ms), matching the RISE encoder's output frames."""
    n = x.shape[-1] // 16
    return x[..., :n * 16].reshape(*x.shape[:-1], n, 16).mean(-1)


class TCN(nn.Module):
    def __init__(self, n_classes, ch=64, c_in=POS_CH):
        super().__init__()
        layers = []
        for d in [1, 2, 4, 8, 16]:
            layers += [nn.Conv1d(c_in, ch, 5, padding=2 * d, dilation=d), nn.BatchNorm1d(ch), nn.ReLU()]
            c_in = ch
        self.net = nn.Sequential(*layers)
        self.out = nn.Linear(ch, n_classes)

    def forward(self, x):
        return self.out(self.net(x).mean(-1))


class Head(nn.Module):
    """Two convolutions over 160 ms frames, then the mean over the window."""
    def __init__(self, n_classes, c_in, ch=96):
        super().__init__()
        self.net = nn.Sequential(nn.Conv1d(c_in, ch, 3, padding=1), nn.BatchNorm1d(ch), nn.ReLU(), nn.Dropout(0.2),
                                 nn.Conv1d(ch, ch, 3, padding=1), nn.BatchNorm1d(ch), nn.ReLU())
        self.out = nn.Linear(ch, n_classes)

    def forward(self, x):
        return self.out(self.net(x).mean(-1))


DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")


RISE_OPTS = {"enc_lr": 0.1, "range": 4200.0}   # set by --rise-enc-lr and --rise-range


class RiseFinetune(nn.Module):
    """RISE (shape) and the pooled position channels, into one head. Input: (N, 2 + 6, L), RISE's two channels (as
    to_input makes them) then pos_input's six. The encoder learns at `enc_lr` times the head's rate. `rise_range` remaps
    RISE's pitch channel from +-4200 cents to +-rise_range, so that swara differences are larger in what it sees."""
    def __init__(self, encoder, n_classes, enc_lr=0.1, rise_range=4200.0):
        super().__init__()
        self.encoder = encoder
        self.enc_lr = enc_lr
        self.register_buffer("rise_range", torch.tensor(float(rise_range)))
        self.norm = nn.BatchNorm1d(48)  # the pretrained encoder's outputs are large (std ~380)
        self.head = Head(n_classes, 48 + POS_CH)

    def forward(self, x):
        r = x[:, :2]
        if float(self.rise_range) != 4200.0:
            voiced = r[:, 1:2] == 0
            cents = r[:, :1] * 8400.0 - 4200.0
            r = torch.cat([torch.where(voiced, ((cents + self.rise_range) / (2 * self.rise_range)).clamp(0, 1), r[:, :1]), r[:, 1:2]], 1)
        e = self.norm(self.encoder(r))
        p = pool16(x[:, 2:])[..., :e.shape[-1]]
        return self.head(torch.cat([e, p], dim=1))

    def param_groups(self, lr):
        return [{"params": self.encoder.parameters(), "lr": lr * self.enc_lr},
                {"params": list(self.norm.parameters()) + list(self.head.parameters()), "lr": lr}]


def aug_cents(c):
    """A small global offset (about +-15 cents) of each window: tolerance for a Sa slightly off. NaN stays NaN."""
    return c + np.random.uniform(-15.0, 15.0, size=(len(c), 1)).astype(np.float32)


def train_torch(model, X, y, n_classes, epochs, lr=1e-3, batch=256, augment=None, featurize=None):
    """X is the model's input, or (with `featurize`) cents windows turned into input one batch at a time, so the
    features of a large training set never sit in memory at once. `augment` acts on X before featurize."""
    seed_all()
    model.to(DEVICE)
    w = np.bincount(y, minlength=n_classes).astype(np.float32)
    w = torch.tensor(w.sum() / (n_classes * np.maximum(w, 1))).to(DEVICE)
    groups = model.param_groups(lr) if hasattr(model, "param_groups") else [{"params": model.parameters(), "lr": lr}]
    opt = torch.optim.AdamW(groups, lr=lr, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=[g["lr"] for g in groups],
                                                total_steps=epochs * ((len(X) + batch - 1) // batch))
    Xt = X if featurize is not None else torch.as_tensor(X)
    yt = torch.as_tensor(y, dtype=torch.long)
    model.train()
    for ep in range(epochs):
        perm = torch.randperm(len(X)).numpy()
        tot = 0.0
        for i in range(0, len(X), batch):
            idx = perm[i:i + batch]
            xb = Xt[idx]
            if featurize is not None:
                xb = xb.astype(np.float32)
            if augment is not None:
                xb = augment(xb)
            if featurize is not None:
                xb = featurize(xb)
            loss = F.cross_entropy(model(xb.to(DEVICE)), yt[idx].to(DEVICE), weight=w)
            opt.zero_grad(); loss.backward(); opt.step(); sched.step()
            tot += loss.item() * len(idx)
        print(f"    epoch {ep + 1}/{epochs} loss {tot / len(X):.3f}", flush=True)
    return model.eval()


def logp_torch(model, X, batch=256, featurize=None):
    out = []
    model.to(DEVICE).eval()
    with torch.inference_mode():
        for i in range(0, len(X), batch):
            xb = featurize(X[i:i + batch].astype(np.float32)) if featurize is not None else torch.as_tensor(X[i:i + batch])
            out.append(F.log_softmax(model(xb.to(DEVICE)), -1).cpu().numpy())
    return np.concatenate(out)


def rise_features(c):
    return torch.cat([to_input(c), pos_input(c)], 1)


def rise_embed(enc, cents, batch=256):  # ~0.25 GB of activations a batch on the CPU
    enc.to(DEVICE).eval()
    with torch.inference_mode():
        return np.concatenate([enc(to_input(cents[i:i + batch].astype(np.float32)).to(DEVICE)).cpu().numpy()
                               for i in range(0, len(cents), batch)])


def head_input(kind, cents, emb=None, mu=None, sd=None):
    p = pool16(pos_input(cents)).numpy()
    if kind == "pos":
        return p.astype(np.float32)
    e = (emb.astype(np.float32) - mu) / sd
    return np.concatenate([e, p[..., :e.shape[-1]]], axis=1).astype(np.float32)


class Scorer:
    """One fold's trained model, able to score new contour windows (for the edit test)."""
    def __init__(self, kind, model, extra=None):
        self.kind, self.model, self.extra = kind, model, extra

    def __call__(self, cents, emb=None):
        if self.kind == "hist":
            # logistic regression only has the classes it was trained on; the rest are given a very low score
            lp = self.model.predict_log_proba(hist_features(cents))
            out = np.full((len(cents), self.extra or lp.shape[1]), -30.0, np.float32)
            out[:, self.model.classes_] = lp
            return out
        if self.kind == "tcn":
            return logp_torch(self.model, cents, featurize=pos_input)
        if self.kind == "riseft":
            return logp_torch(self.model, cents, featurize=rise_features)
        if self.kind == "pos":
            return logp_torch(self.model, head_input("pos", cents))
        enc, mu, sd = self.extra
        if emb is None:
            emb = rise_embed(enc, cents)
        return logp_torch(self.model, head_input("rise", cents, emb, mu, sd))


def outlier_exposure(tr, cents, y, ragas, sung):
    """Training windows of each chosen raga that sing the differing swara, warped to the neighbour's position and
    labelled as the neighbour: the model is shown what "r with the wrong swara" looks like. Training recordings only."""
    xs, ys = [], []
    for p in PAIRS:
        if not p["warp"]:
            continue
        ri, ni = ragas.index(p["r"]), ragas.index(p["n"])
        sel = np.where(tr & (y == ri) & sung[p["name"]][0])[0]
        xs.append(warp(cents[sel].astype(np.float32), p["warp"]).astype(np.float16)); ys.append(np.full(len(sel), ni))
    return np.concatenate(xs), np.concatenate(ys)


def substitution_exposure(tr, cents, y, ragas, classes, sub_sung, n_base, seed=SEED):
    """For each mistake class: training windows of its raga that sing the source swara, warped, labelled as the class."""
    rng = np.random.default_rng(seed)
    xs, ys = [], []
    for k, c in enumerate(classes):
        ri = ragas.index(c["r"])
        for w in c["warps"]:
            sel = np.where(tr & (y == ri) & sub_sung[(c["r"], w[1])][0])[0]
            if len(sel) > SUB_CAP // len(c["warps"]):
                sel = rng.choice(sel, SUB_CAP // len(c["warps"]), replace=False)
            xs.append(warp(cents[sel].astype(np.float32), w).astype(np.float16)); ys.append(np.full(len(sel), n_base + k))
    return np.concatenate(xs), np.concatenate(ys)


def fit_fold(kind, tr, cents, y, n_classes, emb=None, enc=None, enc_path=None, extra=None):
    if extra is not None:  # outlier exposure: extra (cents, labels) appended to the training set
        xc, yc = extra
        if kind == "rise":
            raise SystemExit("--oe is not supported for the frozen-embedding model")
        idx = np.where(tr)[0]
        cents = np.concatenate([cents[idx], xc]); y = np.concatenate([y[idx], yc]); tr = np.ones(len(y), bool)
    if kind == "hist":
        m = LogisticRegression(max_iter=2000, C=1.0, class_weight="balanced")
        m.fit(hist_features(cents[tr]), y[tr])
        return Scorer("hist", m, n_classes)
    if kind == "tcn":
        m = train_torch(TCN(n_classes, ch=TCN_OPTS["channels"]), cents[tr], y[tr], n_classes, epochs=EPOCHS["tcn"],
                        augment=aug_cents, featurize=pos_input)
        return Scorer("tcn", m)
    if kind == "riseft":
        m = train_torch(RiseFinetune(load_encoder(enc_path), n_classes, RISE_OPTS["enc_lr"], RISE_OPTS["range"]), cents[tr], y[tr],
                        n_classes, epochs=EPOCHS["riseft"], augment=aug_cents, featurize=rise_features)
        return Scorer("riseft", m)
    if kind == "pos":
        m = train_torch(Head(n_classes, POS_CH), head_input("pos", cents[tr]), y[tr], n_classes, epochs=EPOCHS["rise"])
        return Scorer("pos", m)
    E = emb[tr].astype(np.float32)
    mu, sd = E.mean(axis=(0, 2), keepdims=True)[0], E.std(axis=(0, 2), keepdims=True)[0] + 1e-6
    m = train_torch(Head(n_classes, 48 + POS_CH), head_input("rise", cents[tr], E, mu, sd), y[tr], n_classes,
                    epochs=EPOCHS["rise"])
    return Scorer("rise", m, (enc, mu, sd))


# ---- saving a final model, and loading it to score new singing --------------------------------

def save_scorer(scorer, path, meta):
    """One file: the model's weights (or the fitted histogram model) and what is needed to use it."""
    import pickle
    blob = {"meta": meta, "kind": scorer.kind}
    if scorer.kind == "hist":
        blob["sklearn"] = pickle.dumps(scorer.model)
    else:
        blob["state_dict"] = {k: v.detach().cpu() for k, v in scorer.model.state_dict().items()}
    if scorer.kind == "rise":
        blob["mu"], blob["sd"] = scorer.extra[1], scorer.extra[2]
    torch.save(blob, path)


def load_scorer(path, encoder_path=None):
    """The Scorer saved by save_scorer. Loads with weights_only=False: only open files you made yourself."""
    import pickle
    blob = torch.load(path, map_location="cpu", weights_only=False)
    kind, n = blob["kind"], blob["meta"].get("nClasses", len(blob["meta"]["ragas"]))
    if kind == "hist":
        return Scorer("hist", pickle.loads(blob["sklearn"]), n), blob["meta"]
    ch = blob["state_dict"]["out.weight"].shape[1] if kind == "tcn" else None
    model = {"tcn": lambda: TCN(n, ch=ch), "pos": lambda: Head(n, POS_CH), "rise": lambda: Head(n, 48 + POS_CH),
             "riseft": lambda: RiseFinetune(load_encoder(encoder_path) if encoder_path else __import__("rise_encoder").Encoder(), n)}[kind]()
    model.load_state_dict(blob["state_dict"]); model.eval()
    extra = (load_encoder(encoder_path), blob["mu"], blob["sd"]) if kind == "rise" else None
    return Scorer(kind, model, extra), blob["meta"]


# ---- evaluation -------------------------------------------------------------------------------

def auc(neg, pos):
    if len(neg) < 5 or len(pos) < 5:
        return None
    return float(roc_auc_score(np.r_[np.zeros(len(neg)), np.ones(len(pos))], np.r_[neg, pos]))


def detection_at(neg, pos, rate):
    """Threshold so that `rate` of the correct windows are flagged; the share of mistake windows flagged."""
    if len(neg) < 5 or len(pos) < 5:
        return None
    thr = np.quantile(neg, 1 - rate)
    return float(np.mean(pos > thr))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("windows"); ap.add_argument("emb"); ap.add_argument("encoder"); ap.add_argument("out")
    ap.add_argument("--models", default="hist,tcn,rise")
    ap.add_argument("--quick", action="store_true", help="one epoch each: a smoke test, not a result")
    ap.add_argument("--oe", action="store_true", help="outlier exposure: train also on warped windows labelled as the neighbour")
    ap.add_argument("--final", action="store_true", help="after cross-validation, train on every window and save the model")
    ap.add_argument("--final-only", action="store_true", help="skip cross-validation; train on every window and save the model")
    ap.add_argument("--only-fold", type=int, default=None, help="cross-validate on one fold only (1-4): a quarter of the time, a rougher result")
    ap.add_argument("--subst", action="store_true", help="a class for every single-swara mistake in the four ragas, trained on warped windows")
    ap.add_argument("--folds-from", default=None, help="another windows file: recordings in both keep that file's folds (to compare like with like)")
    ap.add_argument("--exclude", default="", help="ragas left out of training entirely (comma-separated ids): the leave-one-raga-out test")
    ap.add_argument("--exclude-sub", default="", help="mistake classes left out (comma-separated names, e.g. mela65+M1)")
    ap.add_argument("--tcn-epochs", type=int, default=None, help="tcn: epochs (default 12)")
    ap.add_argument("--tcn-channels", type=int, default=None, help="tcn: channels in each layer (default 64)")
    ap.add_argument("--rise-epochs", type=int, default=None, help="riseft: epochs (default 8)")
    ap.add_argument("--rise-enc-lr", type=float, default=None, help="riseft: the encoder's learning rate as a share of the head's (default 0.1)")
    ap.add_argument("--rise-range", type=float, default=None, help="riseft: map +-this many cents onto RISE's pitch channel (default 4200, as pretrained)")
    a = ap.parse_args()
    tag = ""
    if a.tcn_epochs:
        EPOCHS["tcn"] = a.tcn_epochs
    if a.tcn_channels:
        TCN_OPTS["channels"] = a.tcn_channels
    tcn_tag = (f"-e{a.tcn_epochs}" if a.tcn_epochs else "") + (f"-c{a.tcn_channels}" if a.tcn_channels else "")
    if a.rise_epochs:
        EPOCHS["riseft"] = a.rise_epochs; tag += f"-e{a.rise_epochs}"
    if a.rise_enc_lr is not None:
        RISE_OPTS["enc_lr"] = a.rise_enc_lr; tag += f"-lr{a.rise_enc_lr:g}"
    if a.rise_range:
        RISE_OPTS["range"] = a.rise_range; tag += f"-r{a.rise_range:g}"
    if a.quick:
        EPOCHS.update({k: 1 for k in EPOCHS})
    torch.set_num_threads(os.cpu_count())
    os.makedirs(a.out, exist_ok=True)
    d = np.load(a.windows)
    cents, y, rec, ragas = d["cents"], d["raga"].astype(int), d["rec"].astype(int), list(d["ragas"])
    n_base = len(ragas)
    ragas_index_cache.update({r: i for i, r in enumerate(ragas)})
    excluded = [x for x in a.exclude.split(",") if x]
    classes = [c for c in (substitutions(ragas) if a.subst else []) if c["name"] not in a.exclude_sub.split(",")]
    n_classes = n_base + len(classes)
    if classes:
        print(f"  {len(classes)} mistake classes: " + ", ".join(c["name"] for c in classes), flush=True)
    fold = folds_by_recording(y, rec)
    if a.folds_from:
        rd = np.load(a.folds_from)
        rf = folds_by_recording(rd["raga"].astype(int), rd["rec"].astype(int))
        ref = {rd["mbids"][r_]: int(f_) for r_, f_ in zip(rd["rec"], rf)}
        mb = d["mbids"]
        fold = np.array([ref.get(mb[r_], f_) for r_, f_ in zip(rec, fold)])
    kinds = a.models.split(",")
    emb = np.load(a.emb, mmap_mode="r") if "rise" in kinds else None
    enc = load_encoder(a.encoder) if "rise" in kinds else None
    report_path = os.path.join(a.out, "contrast.json")
    report = json.load(open(report_path)) if os.path.exists(report_path) else {}
    report.update({"ragas": ragas, "windows": int(len(y)), "folds": 4})
    report.setdefault("models", {})
    # which windows of each pair's two ragas sing the differing swara, and hold it long enough for the rules
    sung = {}
    for p in PAIRS:
        both = np.where(np.isin(y, [ragas.index(p["r"]), ragas.index(p["n"])]))[0]
        s_, h_ = np.zeros(len(y), bool), np.zeros(len(y), bool)
        s_[both], h_[both] = sung_in(cents[both], p["zone"])
        sung[p["name"]] = (s_, h_)
        print(f"  {p['name']}: swara sung in {s_[both].sum()} of {len(both)} windows, held >= 0.15 s in {h_[both].sum()}", flush=True)
    # which windows of each of the four ragas sing each source swara of a mistake class
    sub_sung = {}
    for c in classes:
        ri = ragas.index(c["r"])
        own = np.where(y == ri)[0]
        for w in c["warps"]:
            if (c["r"], w[1]) in sub_sung:
                continue
            s_, h_ = np.zeros(len(y), bool), np.zeros(len(y), bool)
            s_[own], h_[own] = sung_in(cents[own], [(w[1] % 1200 - 50, w[1] % 1200 + 50)])
            sub_sung[(c["r"], w[1])] = (s_, h_)

    for kind in kinds:
        t0 = time.time()
        name_out = kind + (tag if kind == "riseft" else tcn_tag if kind == "tcn" else "") + ("+oe" if a.oe else "") + ("+sub" if a.subst else "") + \
            ("" if n_base == 17 else f"[{n_base}]") +             (f"-without[{a.exclude}" + (f";{a.exclude_sub}" if a.exclude_sub else "") + "]" if excluded else "") + (f"@fold{a.only_fold}" if a.only_fold else "")
        print(f"== {name_out}", flush=True)
        logp = np.zeros((len(y), n_classes), np.float32)
        edits = {p["name"]: {"orig": [], "edit": [], "held": []} for p in PAIRS if p["warp"]}
        sub_edits = {c["name"]: {"orig": [], "edit": [], "held": [], "named": []} for c in classes}
        edit_rows = {}   # every warped window's full scores, saved for combine.py
        unseen = {p["name"]: [] for p in PAIRS if p["n"] in excluded}
        if a.final_only:
            save_final(a, kind, name_out, cents, y, ragas, n_classes, sung, emb, enc, report.get("models", {}).get(name_out), classes, sub_sung, n_base)
            continue
        for k in ([a.only_fold - 1] if a.only_fold else range(4)):
            tr, te = (fold != k) & ~np.isin(y, [ragas.index(x) for x in excluded]), fold == k
            print(f"  fold {k + 1}/4: train {tr.sum()}, test {te.sum()}", flush=True)
            parts = []
            if a.oe:
                parts.append(outlier_exposure(tr, cents, y, ragas, sung))
            if classes:
                parts.append(substitution_exposure(tr, cents, y, ragas, classes, sub_sung, n_base))
            extra = (np.concatenate([p_[0] for p_ in parts]), np.concatenate([p_[1] for p_ in parts])) if parts else None
            scorer = fit_fold(kind, tr, cents, y, n_classes, emb, enc, a.encoder, extra)
            logp[te] = scorer(cents[te].astype(np.float32), emb[te] if kind == "rise" else None)
            # edit test on this fold's held-out windows of each chosen raga that sing the differing region
            for p in PAIRS:
                if not p["warp"]:
                    continue
                ri, ni = ragas.index(p["r"]), ragas.index(p["n"])
                sel = np.where(te & (y == ri) & sung[p["name"]][0])[0]
                edits[p["name"]]["held"] += list(sung[p["name"]][1][sel])
                orig = cents[sel].astype(np.float32)
                edit = warp(orig, p["warp"])
                lo, le = scorer(orig), scorer(edit)
                edits[p["name"]]["orig"] += list(lo[:, ni] - lo[:, ri])
                edits[p["name"]]["edit"] += list(le[:, ni] - le[:, ri])
            # leave-one-raga-out: the excluded neighbour's real phrases, as if sung by a singer of r
            for p in PAIRS:
                if p["n"] not in excluded or not classes:
                    continue
                ri, ni = ragas.index(p["r"]), ragas.index(p["n"])
                s_r, _ = sub_score(logp[te & (y == ri)], p["r"], classes, n_base)
                s_n, who = sub_score(scorer(cents[(y == ni) & sung[p["name"]][0]].astype(np.float32)), p["r"], classes, n_base)
                thr = np.quantile(s_r, 0.98)
                unseen[p["name"]].append({"caught2": float(np.mean(s_n > thr)), "windows": int(len(s_n)),
                                          "namedClasses": [classes[j]["name"] for j in np.unique(who[s_n > thr])]})
            # every mistake class: held-out windows of its raga that sing the source swara, warped
            for k, c in enumerate(classes):
                ri = ragas.index(c["r"])
                for w in c["warps"]:
                    sel = np.where(te & (y == ri) & sub_sung[(c["r"], w[1])][0])[0]
                    if not len(sel):
                        continue
                    orig = cents[sel].astype(np.float32)
                    lo_, le_ = scorer(orig), scorer(warp(orig, w))
                    for key_, val_ in (("orig", lo_), ("edit", le_), ("held", sub_sung[(c["r"], w[1])][1][sel])):
                        edit_rows.setdefault(f'{c["name"]}|{key_}', []).append(val_)
                    so, _ = sub_score(lo_, c["r"], classes, n_base)
                    se, who = sub_score(le_, c["r"], classes, n_base)
                    sub_edits[c["name"]]["orig"] += list(so); sub_edits[c["name"]]["edit"] += list(se)
                    sub_edits[c["name"]]["held"] += list(sub_sung[(c["r"], w[1])][1][sel])
                    sub_edits[c["name"]]["named"] += list(who == k)
        np.save(os.path.join(a.out, f"logp_{name_out}.npy"), logp)
        if classes:
            np.savez_compressed(os.path.join(a.out, f"edits_{name_out}.npz"),
                                scored=(fold == a.only_fold - 1) if a.only_fold else np.ones(len(y), bool),
                                classes=np.array([c["name"] for c in classes]), n_base=n_base,
                                **{k_: np.concatenate(v_) for k_, v_ in edit_rows.items()})

        res = {"seconds": round(time.time() - t0)}
        if a.only_fold:  # score only the windows that fold held out
            keep = fold == a.only_fold - 1
            res["folds"] = f"fold {a.only_fold} of 4 only"
        else:
            keep = np.ones(len(y), bool)
        y_all, rec_all, logp_all, sung_all = y, rec, logp, sung
        y, rec, logp = y_all[keep], rec_all[keep], logp_all[keep]
        sung = {k_: (v[0][keep], v[1][keep]) for k_, v in sung_all.items()}
        pred = logp[:, :n_base].argmax(1)
        res["windowAccuracy17"] = round(float(np.mean(pred == y)), 3)
        recacc = [np.argmax(logp[rec == r][:, :n_base].sum(0)) == y[rec == r][0] for r in np.unique(rec)]
        res["recordingAccuracy17"] = round(float(np.mean(recacc)), 3)
        res["pairs"] = {}
        for p in PAIRS:
            ri, ni = ragas.index(p["r"]), ragas.index(p["n"])
            s = logp[:, ni] - logp[:, ri]
            zr = sung[p["name"]][0]
            neg_all = s[y == ri]
            pos_z, pos_nz = s[(y == ni) & zr], s[(y == ni) & ~zr]
            neg_z, neg_nz = s[(y == ri) & zr], s[(y == ri) & ~zr]
            row = {"correctWindows": int((y == ri).sum()), "neighbourWindowsWithZone": int(len(pos_z)),
                   "neighbourWindowsWithoutZone": int(len(pos_nz)),
                   "zone": "the differing swara sung: a held note of 80 ms or more, or a turning point, in its region",
                   "aucWithZone": auc(neg_z, pos_z), "aucWithoutZone": auc(neg_nz, pos_nz),
                   "detectWithZone": {str(f): detection_at(neg_all, pos_z, f) for f in FLAG_RATES},
                   "detectWithoutZone": {str(f): detection_at(neg_all, pos_nz, f) for f in FLAG_RATES}}
            # the flag thresholds: the score above which this share of correct windows would be flagged
            row["thresholds"] = {str(f): float(np.quantile(neg_all, 1 - f)) for f in FLAG_RATES}
            if p["warp"]:
                o, e = np.array(edits[p["name"]]["orig"]), np.array(edits[p["name"]]["edit"])
                hd = np.array(edits[p["name"]]["held"], bool)
                row["edit"] = {"windows": int(len(o)), "auc": auc(o, e),
                               "detect": {str(f): detection_at(neg_all, e, f) for f in FLAG_RATES},
                               # the windows the held-note rule cannot judge: the swara is only in movement
                               "movingOnlyWindows": int((~hd).sum()), "aucMovingOnly": auc(o[~hd], e[~hd]),
                               "detectMovingOnly": {str(f): detection_at(neg_all, e[~hd], f) for f in FLAG_RATES}}
            if classes:
                # the same neighbour windows, under the general mistake score (no named neighbour)
                sm, _ = sub_score(logp, p["r"], classes, n_base)
                negm = sm[y == ri]
                row["mistakeScore"] = {"neighbourCaught": {str(f): detection_at(negm, sm[(y == ni) & zr], f) for f in FLAG_RATES},
                                       "thresholds": {str(f): float(np.quantile(negm, 1 - f)) for f in FLAG_RATES}}
            res["pairs"][p["name"]] = row
        if unseen:
            res["unseenNeighbour"] = {k_: {"caught2": float(np.mean([u["caught2"] for u in v])), "windows": v[0]["windows"],
                                           "namedClasses": sorted({n_ for u in v for n_ in u["namedClasses"]})}
                                      for k_, v in unseen.items() if v}
        if classes:
            res["substitutions"] = {}
            for c in classes:
                ri = ragas.index(c["r"])
                negm, _ = sub_score(logp, c["r"], classes, n_base)
                negm = negm[y == ri]
                se_ = sub_edits[c["name"]]
                o, e, hd, nm = (np.array(se_[k_]) for k_ in ("orig", "edit", "held", "named"))
                if not len(o):
                    continue
                hd = hd.astype(bool); nm = nm.astype(bool)
                thr2 = np.quantile(negm, 0.98)
                res["substitutions"][c["name"]] = {
                    "windows": int(len(o)), "auc": auc(o, e), "detect": {str(f): detection_at(negm, e, f) for f in FLAG_RATES},
                    "movingOnlyWindows": int((~hd).sum()), "aucMovingOnly": auc(o[~hd], e[~hd]),
                    "detectMovingOnly": {str(f): detection_at(negm, e[~hd], f) for f in FLAG_RATES},
                    "namesTheSwara": float(nm[e > thr2].mean()) if (e > thr2).any() else None}
        y, rec, logp, sung = y_all, rec_all, logp_all, sung_all
        report["models"][name_out] = res
        print(json.dumps(res, indent=1), flush=True)
        with open(report_path, "w") as f:
            json.dump(report, f, indent=1)
        if a.final:
            save_final(a, kind, name_out, cents, y, ragas, n_classes, sung, emb, enc, res, classes, sub_sung, n_base)


def save_final(a, kind, name_out, cents, y, ragas, n_classes, sung, emb, enc, res, classes=(), sub_sung=None, n_base=None):
    """Train on every window (with outlier exposure and mistake classes if asked) and save it, with the thresholds
    cross-validation set. It ignores --exclude: a final model learns every raga."""
    print(f"  final model on all {len(y)} windows", flush=True)
    every = np.ones(len(y), bool)
    parts = []
    if a.oe:
        parts.append(outlier_exposure(every, cents, y, ragas, sung))
    if classes:
        parts.append(substitution_exposure(every, cents, y, ragas, classes, sub_sung, n_base))
    extra = (np.concatenate([p_[0] for p_ in parts]), np.concatenate([p_[1] for p_ in parts])) if parts else None
    scorer = fit_fold(kind, every, cents, y, n_classes, emb, enc, a.encoder, extra)
    meta = {"ragas": ragas, "kind": kind, "oe": bool(a.oe), "windowSeconds": 3.0, "hop": 0.01, "nClasses": n_classes,
            "mistakeClasses": [{"name": c["name"], "raga": c["r"], "swara": C.PC_NAME[c["dst"]]} for c in classes],
            "mistakeThresholds": {k: v["mistakeScore"]["thresholds"] for k, v in (res or {}).get("pairs", {}).items() if "mistakeScore" in v},
            "input": "cents above the singer's Sa, NaN where unvoiced, 300 frames at a 10 ms hop",
            "pairs": PAIRS, "thresholds": {k: v.get("thresholds") for k, v in (res or {}).get("pairs", {}).items()},
            "trainedOn": "CompMusic Indian Art Music Raga Recognition Dataset (features), CC BY 4.0"}
    path = os.path.join(a.out, f"model_{name_out}.pt")
    save_scorer(scorer, path, meta)
    print(f"  saved {path}", flush=True)


if __name__ == "__main__":
    main()
