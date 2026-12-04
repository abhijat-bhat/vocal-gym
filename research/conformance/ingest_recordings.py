"""Check a singer's recordings against the protocol, and index them for evaluate_singer.py.

Run it after every session (recording-kit/README.md). It reads RECORDINGS_DIR/sheet.csv and, for each row, the WAV
and its Audacity label file (same name, .txt), and reports every problem, take by take:
  - the sheet row: a known raga and take type, a Sa as a note name and in Hz that agree, the drone (earphones or
    speaker), a session date, whether it may be shared; the file named raga_type_sa_take_date.wav, matching the row
  - the audio: WAV, mono, 44.1 kHz or more, never clipped, peaks between -12 and -3 dBFS, about 3 s of silence first
  - the labels: required for a mistakes take; each a valid code for the raga (recording-kit/label-codes-*.txt)
    with start before end, inside the take
  - with --pitch: the stated Sa against the singing itself (RMVPE and verify_tonic.check), and how much is sung
Then it writes RECORDINGS_DIR/manifest.json (the takes without errors, for evaluate_singer.py and plant_mistakes.py)
and problems.txt, and prints how far each raga is towards the targets of the protocol.

    python -I ingest_recordings.py RECORDINGS_DIR [--pitch]
"""
import argparse, csv, json, os, re, sys
from collections import defaultdict
import numpy as np
import soundfile as sf
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves this folder off the path
import contour as C

RAGAS = {"mayamalavagowla": ("Mayamalavagowla", "mela15"), "mohanam": ("Mohanam", "mohanam"),
         "kharaharapriya": ("Kharaharapriya", "mela22"), "kalyani": ("Kalyani", "mela65")}
TYPES = ["scale", "alapana", "composition", "mistakes", "hardcorrect", "othersa"]
COLUMNS = ["file", "raga", "type", "sa_name", "sa_hz", "drone", "mic", "session_date", "share", "notes"]
# per raga: minutes of alapana and of mistakes (first goal, full goal), and takes of the rest; protocol section 2
TARGETS = {"alapana": (30, 60), "mistakes": (5, 10), "hardcorrect": (5, 5), "scale": 2, "composition": 1, "othersa": 2}
NOTE = {"C": 0, "C#": 1, "DB": 1, "D": 2, "D#": 3, "EB": 3, "E": 4, "F": 5, "F#": 6, "GB": 6, "G": 7, "G#": 8,
        "AB": 8, "A": 9, "A#": 10, "BB": 10, "B": 11}
NAME_RE = re.compile(r"^(?P<raga>[a-z]+)_(?P<type>[a-z]+)_(?P<sa>[A-Ga-g][#b]?)_t(?P<take>\d+)_(?P<date>\d{4}-\d{2}-\d{2})\.wav$")
SWARA = set(C.PC_NAME)


def note_hz_agree(name, hz):
    """True when hz is within 50 cents of the named note in some octave."""
    k = NOTE.get(name.strip().upper().replace("♯", "#").replace("♭", "B"))
    if k is None:
        return None
    c = 1200 * np.log2(hz / 261.6256) - 100 * k   # cents from the note's C4-octave pitch
    return abs(c - 1200 * np.round(c / 1200)) <= 50


def check_label(text, pcs):
    """None if the label is a valid code for a raga with positions `pcs`, else what is wrong."""
    t = text.split()
    if not t:
        return "empty label"
    code, rest = t[0].upper(), t[1:]
    name = lambda s: s in SWARA
    inr = lambda s: C.PC_NAME.index(s) in pcs

    def swap(rest):
        if len(rest) < 3 or rest[1].lower() != "for" or not (name(rest[0]) and name(rest[2])):
            return "write it as 'X for Y', both swaras as S R1 R2 G2 G3 M1 M2 P D1 D2 N2 N3"
        if inr(rest[0]):
            return f"{rest[0]} is in the raga: a wrong swara must be one the raga does not use"
        if not inr(rest[2]):
            return f"{rest[2]} is not in the raga: it should be the swara you meant to sing"
        return None
    if code == "SW":
        return swap(rest)
    if code == "VJ":
        if not rest or not name(rest[0]):
            return "write it as 'VJ X', X a swara"
        return f"{rest[0]} is in the raga, so it is not a varjya swara" if inr(rest[0]) else None
    if code == "IN":
        if len(rest) < 2 or not name(rest[0]) or not re.fullmatch(r"[+-]\d{1,3}", rest[1]):
            return "write it as 'IN X +25' or 'IN X -50' (cents sharp or flat)"
        return None if inr(rest[0]) else f"{rest[0]} is not in the raga"
    if code == "GM":
        return None if rest else "say which gamaka, e.g. 'GM plain G'"
    if code == "DR":
        return None if rest else "say which raga it drifted into, e.g. 'DR Kamavardhini'"
    if code == "ACC":
        if rest and len(rest) >= 3 and rest[1].lower() == "for":
            return swap(rest)
        if rest and name(rest[0]) and not inr(rest[0]):
            return None
        return "write it as 'ACC X for Y' (a slip) or 'ACC X' (a swara the raga does not use)"
    return f"unknown code {t[0]}: use SW, VJ, IN, GM, DR or ACC"


def check_audio(path):
    """(info, problems, warnings) for one WAV."""
    probs, warns = [], []
    try:
        info = sf.info(path)
    except Exception as e:
        return None, [f"cannot be read as audio ({e})"], []
    if info.format != "WAV":
        probs.append(f"is {info.format}, not WAV")
    if info.samplerate < 44100:
        probs.append(f"sample rate {info.samplerate} Hz; record at 48 or 44.1 kHz")
    x, sr = sf.read(path, dtype="float32", always_2d=True)
    if info.channels > 1:
        d = np.max(np.abs(x[:, 0] - x[:, 1:].mean(1)))
        (warns if d < 1e-3 else probs).append(
            "stereo with the same sound in both channels: record mono next time" if d < 1e-3 else
            "stereo with different channels: record mono, one microphone")
    x = x.mean(1)
    peak = float(np.max(np.abs(x))) if len(x) else 0.0
    run = np.convolve((np.abs(x) >= 0.999).astype(int), np.ones(3, int), "valid")
    if np.any(run >= 3):
        probs.append(f"clipped {int(np.sum(run >= 3))} times: lower the input level")
    pk = 20 * np.log10(peak + 1e-12)
    if pk > -3 and not np.any(run >= 3):
        warns.append(f"peaks at {pk:.1f} dBFS, close to clipping: aim for -12 to -6")
    if pk < -24:
        probs.append(f"very quiet (peaks at {pk:.1f} dBFS): move closer or raise the input level")
    elif pk < -12:
        warns.append(f"peaks at {pk:.1f} dBFS, a little quiet: aim for -12 to -6")
    head = x[: int(2.5 * sr)]
    rms = lambda v: 20 * np.log10(np.sqrt(np.mean(v ** 2)) + 1e-12)
    if len(x) > 5 * sr and rms(head) > rms(x) - 20:
        warns.append("does not start with about 3 s of silence")
    if len(x) < 20 * sr:
        warns.append(f"only {len(x) / sr:.0f} s long")
    return {"seconds": len(x) / sr, "samplerate": sr, "channels": info.channels, "peakDb": pk}, probs, warns


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("recordings")
    ap.add_argument("--pitch", action="store_true", help="also check the stated Sa against the singing (slower)")
    a = ap.parse_args()
    root = a.recordings
    sheet = os.path.join(root, "sheet.csv")
    if not os.path.exists(sheet):
        sys.exit(f"no sheet.csv in {root}: copy recording-kit/sheet-template.csv there and fill it in")
    rows = list(csv.DictReader(open(sheet, encoding="utf-8-sig")))
    missing = [c for c in COLUMNS if rows and c not in rows[0]]
    if missing:
        sys.exit(f"sheet.csv lacks the columns {', '.join(missing)} (recording-kit/sheet-template.csv)")
    prof = C.load_profiles()
    rm = None
    if a.pitch:
        from rmvpe_onnx import RMVPE
        from verify_tonic import load, check
        rm = RMVPE(device="cpu")
    report, recs, seen = [], [], set()
    for n, row in enumerate(rows, start=2):
        row = {k: (v or "").strip() for k, v in row.items() if k}
        fname = row["file"]
        probs, warns = [], []
        if not fname:
            continue
        seen.add(os.path.normcase(fname))
        raga = row["raga"].lower()
        if raga not in RAGAS:
            probs.append(f"raga '{row['raga']}' is not one of {', '.join(RAGAS)}")
        if row["type"] not in TYPES:
            probs.append(f"type '{row['type']}' is not one of {', '.join(TYPES)}")
        try:
            sa = float(row["sa_hz"])
            if not 70 <= sa <= 600:
                probs.append(f"Sa {sa} Hz is outside 70-600 Hz")
            agree = note_hz_agree(row["sa_name"], sa)
            if agree is None:
                probs.append(f"Sa name '{row['sa_name']}' is not a note name (C, C#, D, ... B)")
            elif not agree:
                probs.append(f"Sa name {row['sa_name']} and {sa} Hz disagree")
        except ValueError:
            sa = None
            probs.append(f"sa_hz '{row['sa_hz']}' is not a number")
        if row["drone"] not in ("earphones", "speaker"):
            probs.append("drone must be 'earphones' or 'speaker'")
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", row["session_date"]):
            probs.append("session_date must be YYYY-MM-DD")
        if row["share"] not in ("yes", "no"):
            warns.append("share is not 'yes' or 'no': nothing will be shared beyond the team until it is")
        m = NAME_RE.match(os.path.basename(fname))
        if not m:
            probs.append("name it raga_type_sa_take_date.wav, e.g. mayamalavagowla_alapana_D_t03_2026-12-06.wav")
        else:
            for k, v in (("raga", raga), ("type", row["type"]), ("date", row["session_date"])):
                if m.group(k).lower() != v.lower():
                    probs.append(f"the file name says {k} {m.group(k)}, the sheet {v}")
        path = os.path.join(root, fname)
        info = None
        if not os.path.exists(path):
            probs.append("file not found")
        else:
            info, p2, w2 = check_audio(path)
            probs += p2; warns += w2
        lab_path = os.path.splitext(path)[0] + ".txt"
        n_labels = 0
        if os.path.exists(lab_path) and raga in RAGAS:
            pcs = C.raga_pcs(prof[RAGAS[raga][1]])
            for ln, line in enumerate(open(lab_path, encoding="utf-8-sig"), start=1):
                if line.startswith("\\") or not line.strip():
                    continue
                f = line.rstrip("\n").split("\t")
                if len(f) < 3:
                    probs.append(f"labels line {ln}: not an Audacity label (start, end, text)"); continue
                try:
                    s, e = float(f[0]), float(f[1])
                except ValueError:
                    probs.append(f"labels line {ln}: times are not numbers"); continue
                if e <= s:
                    probs.append(f"labels line {ln} ({f[2]}): a point, not a span; drag across the mistake")
                if info and e > info["seconds"] + 0.5:
                    probs.append(f"labels line {ln} ({f[2]}): past the end of the take")
                bad = check_label(f[2], pcs)
                if bad:
                    probs.append(f"labels line {ln} ('{f[2]}'): {bad}")
                n_labels += 1
        elif row["type"] == "mistakes":
            probs.append("a mistakes take needs its label file (same name, .txt), exported from Audacity")
        if rm and info and sa and not probs:
            x = load(path, 600)
            t, hz, conf, _ = rm.predict(x, 16000)
            res = check(t, np.where(conf >= 0.03, hz, 0.0), sa, C.raga_pcs(prof[RAGAS[raga][1]]))
            if res is None:
                probs.append("no held notes found: is it singing?")
            else:
                info["saCheck"] = res
                if res["suspect"]:
                    probs.append(f"the singing fits the raga better with Sa {res['bestShift']:+d} semitones from {row['sa_name']}: "
                                 "check the Sa written in the sheet")
                elif res["saOffset"] is not None and abs(res["saOffset"]) > 30:
                    warns.append(f"your Sa sits {res['saOffset']:+.0f} cents from {sa} Hz: check the drone's pitch")
        report.append({"line": n, "file": fname, "problems": probs, "warnings": warns, "labels": n_labels, "info": info})
        if not probs and raga in RAGAS:
            recs.append({"label": RAGAS[raga][0], "recording": os.path.splitext(os.path.basename(fname))[0], "tonic": sa,
                         "type": row["type"], "drone": row["drone"], "session": row["session_date"],
                         "share": row["share"] == "yes", "files": {"vocal": fname},
                         "labels": os.path.relpath(lab_path, root) if os.path.exists(lab_path) else None,
                         "seconds": info["seconds"]})
    for dp, _, files in os.walk(root):
        for f in files:
            rel = os.path.relpath(os.path.join(dp, f), root)
            if f.lower().endswith(".wav") and os.path.normcase(rel) not in seen:
                report.append({"line": None, "file": rel, "problems": ["not in sheet.csv"], "warnings": [], "labels": 0, "info": None})

    json.dump({"source": "the singer's recordings (ingest_recordings.py); never in git", "recordings": recs},
              open(os.path.join(root, "manifest.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    with open(os.path.join(root, "problems.txt"), "w", encoding="utf-8") as fh:
        for r in report:
            for kind in ("problems", "warnings"):
                for p in r[kind]:
                    fh.write(f"{r['file']}\t{kind[:-1]}\t{p}\n")
    for r in report:
        mark = "FIX " if r["problems"] else "warn" if r["warnings"] else "ok  "
        print(f"{mark} {r['file']}" + (f"  ({r['labels']} labels)" if r["labels"] else ""))
        for p in r["problems"]:
            print(f"       problem: {p}")
        for w in r["warnings"]:
            print(f"       warning: {w}")
    print(f"\n{len(recs)} of {len(report)} takes ready; problems and warnings also in problems.txt\n")
    progress(recs, root)


def progress(recs, root):
    for raga in sorted({r["label"] for r in recs}):
        mine = [r for r in recs if r["label"] == raga]
        mins = defaultdict(float); takes = defaultdict(int)
        for r in mine:
            mins[r["type"]] += r["seconds"] / 60; takes[r["type"]] += 1
        days = len({r["session"] for r in mine})
        print(f"{raga}: {days} session day{'s' * (days != 1)} (aim for 3 or more)")
        for t in TYPES:
            goal = TARGETS[t]
            if isinstance(goal, tuple):
                print(f"  {t:12s} {mins[t]:5.1f} min  (first goal {goal[0]}, full {goal[1]})")
            else:
                print(f"  {t:12s} {takes[t]:5d} takes (goal {goal})")
        codes = defaultdict(int)
        # labelled mistakes by code, to see which are still missing
        for r in mine:
            if r["labels"]:
                for line in open(os.path.join(root, r["labels"]), encoding="utf-8-sig"):
                    f = line.rstrip("\n").split("\t")
                    if len(f) >= 3 and not line.startswith("\\"):
                        codes[" ".join(f[2].split()[:4])] += 1
        if codes:
            print("  labels: " + ", ".join(f"{k} x{v}" for k, v in sorted(codes.items())))


if __name__ == "__main__":
    main()
