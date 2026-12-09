"""Pitch contours in cents above Sa, and their held segments.

Everything after this module sees only cents relative to the singer's Sa, so it works
for any tonic. Shared by the baseline, the training data and (later) the singer's
own recordings.
"""
import json, os, warnings
import numpy as np

# swara name -> semitones above Sa (the 16 names of the 12 positions)
SEMI = {"S": 0, "R1": 1, "R2": 2, "R3": 3, "G1": 2, "G2": 3, "G3": 4, "M1": 5, "M2": 6,
        "P": 7, "D1": 8, "D2": 9, "D3": 10, "N1": 9, "N2": 10, "N3": 11}
# a readable name for each position (the commoner name where two share it)
PC_NAME = ["S", "R1", "R2", "G2", "G3", "M1", "M2", "P", "D1", "D2", "N2", "N3"]

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))


def load_profiles():
    with open(os.path.join(REPO, "data", "raga-profiles.json"), encoding="utf-8") as f:
        return json.load(f)["ragas"]


def raga_pcs(profile):
    """The positions (0–11) a raga's arohana and avarohana use."""
    s = profile["scale"]
    toks = (s["arohana"] + " " + s["avarohana"]).replace("'", "").replace(".", "").split()
    return sorted({SEMI[t] for t in toks if t in SEMI})


def load_pitch(path):
    """Two columns, time (s) and frequency (Hz, 0 when unvoiced). Cached as .npy beside it."""
    npy = path + ".npy"
    if os.path.exists(npy) and os.path.getmtime(npy) >= os.path.getmtime(path):
        a = np.load(npy)
    else:
        a = np.loadtxt(path, dtype=np.float64, usecols=(0, 1))
        np.save(npy, a)
    return a[:, 0], a[:, 1]


def load_number(path):
    with open(path) as f:
        return float(f.read().split()[0])


def load_spans(path):
    """Start and end times (s), one pair per line; an empty or missing file gives none."""
    if not os.path.exists(path):
        return np.zeros((0, 2))
    rows = []
    with open(path) as f:
        for line in f:
            p = line.split()
            if len(p) >= 2:
                rows.append((float(p[0]), float(p[1])))
    return np.array(rows).reshape(-1, 2)


def to_cents(hz, sa):
    """Cents above Sa; NaN where unvoiced."""
    c = np.full(hz.shape, np.nan)
    v = hz > 0
    c[v] = 1200.0 * np.log2(hz[v] / sa)
    return c


def median_smooth(c, k=5):
    """Median over k frames inside voiced runs only (gaps stay gaps)."""
    if k <= 1:
        return c
    out = c.copy()
    h = k // 2
    pad = np.pad(c, h, constant_values=np.nan)
    win = np.lib.stride_tricks.sliding_window_view(pad, k)
    with np.errstate(all="ignore"), warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)  # windows wholly in a gap: their median is NaN, as wanted
        med = np.nanmedian(win, axis=1) if np.isnan(win).any() else np.median(win, axis=1)
    v = ~np.isnan(c)
    out[v] = med[v]
    return out


def held_segments(t, c, tol=30.0, min_dur=0.08):
    """Constant-pitch segments: runs staying within `tol` cents of their running mean for at least `min_dur` s.

    Returns an array of rows (start s, end s, mean cents). Greedy and causal, so the same code
    can run on a live contour.
    """
    segs = []
    n = len(c)
    i = 0
    while i < n:
        if np.isnan(c[i]):
            i += 1
            continue
        s, total, j = i, c[i], i + 1
        while j < n and not np.isnan(c[j]) and abs(c[j] - total / (j - s)) <= tol:
            total += c[j]
            j += 1
        if t[j - 1] - t[s] >= min_dur:
            segs.append((t[s], t[j - 1], total / (j - s)))
        i = j if j > s + 1 else s + 1
    return np.array(segs).reshape(-1, 3)


SUSTAIN = {"avg": 0.2, "minVoiced": 0.7, "tol": 25.0, "minDur": 0.4, "spread": 70.0, "skew": 15.0}   # src/engine/pitch-track.js SUSTAIN_DEFAULTS


def sustained_segments(t, c, avg=SUSTAIN["avg"], min_voiced=SUSTAIN["minVoiced"], tol=SUSTAIN["tol"], min_dur=SUSTAIN["minDur"],
                       spread=SUSTAIN["spread"], skew=SUSTAIN["skew"]):
    """Sustained notes, for a swara held with vibrato: src/engine/pitch-track.js sustainedNotes, line for line.
    The contour averaged over `avg` s (where at least `min_voiced` of the window is voiced), its constant-pitch runs of
    `min_dur` s or more, kept when the raw voice stays within `spread` cents of their mean for 90% of frames and its
    median is within `skew` of the mean. Rows (start s, end s, mean cents)."""
    n = len(c)
    if n < 3:
        return np.zeros((0, 3))
    hop = (t[-1] - t[0]) / (n - 1) or 0.01
    h = max(1, int(np.floor(avg / hop / 2 + 0.5)))   # Math.round, for positive values
    v = ~np.isnan(c)
    s = np.concatenate([[0.0], np.cumsum(np.where(v, c, 0.0))]); k = np.concatenate([[0.0], np.cumsum(v)])
    i = np.arange(n); a = np.maximum(0, i - h); b = np.minimum(n, i + h + 1)
    kk = k[b] - k[a]
    with np.errstate(invalid="ignore", divide="ignore"):
        av = np.where((kk > 0) & (kk >= min_voiced * (b - a)), (s[b] - s[a]) / np.maximum(kk, 1), np.nan)
    out = []
    for st, en, _ in held_segments(t, av, tol=tol, min_dur=min_dur):
        lo, hi = np.searchsorted(t, st, "left"), np.searchsorted(t, en, "right")
        x = c[lo:hi][v[lo:hi]]
        if len(x) < 3:
            continue
        mean = float(np.mean(x))
        dev = np.sort(np.abs(x - mean)); srt = np.sort(x)
        p90, med = dev[min(len(dev) - 1, int(np.floor(0.9 * len(dev))))], srt[len(srt) >> 1]
        if p90 <= spread and abs(med - mean) <= skew:
            out.append((st, en, mean))
    return np.array(out).reshape(-1, 3)


def hold_segments(t, c, margin=35.0, sus_margin=50.0):
    """Held and sustained notes together (src/engine/pitch-track.js holdNotes): a held segment overlapping a sustained
    one on the same position, and read alike by the rule (each against its own margin), is absorbed, the sustained one spanning both;
    any other is kept, so merging never takes a flag away. Rows (start, end, mean cents, sustained 0/1)."""
    held, sus = held_segments(t, c), [list(s) for s in sustained_segments(t, c)]
    keep = []
    for r in held:
        k = np.floor(r[2] / 100 + 0.5)
        near = lambda v, m: abs(v - 100 * np.floor(v / 100 + 0.5)) <= m   # Math.round: halves go up
        s = next((x for x in sus if r[0] < x[1] and r[1] > x[0] and np.floor(x[2] / 100 + 0.5) == k and near(x[2], sus_margin) == near(r[2], margin)), None)
        if s is None:
            keep.append(r)
        else:
            s[0], s[1] = min(s[0], r[0]), max(s[1], r[1])
    rows = [(*r, 0.0) for r in keep] + [(*s, 1.0) for s in sus]
    return np.array(sorted(rows, key=lambda r: r[0])).reshape(-1, 4)


def outside(spans, starts, ends):
    """True for segments that do not overlap any span (e.g. the tani)."""
    keep = np.ones(len(starts), bool)
    for a, b in spans:
        keep &= (ends <= a) | (starts >= b)
    return keep


def position(cents):
    """(octave, position 0–11, deviation in cents from the 12-tone reference)."""
    k = np.round(np.asarray(cents) / 100.0).astype(int)
    return np.floor_divide(k, 12), np.mod(k, 12), np.asarray(cents) - 100.0 * k
