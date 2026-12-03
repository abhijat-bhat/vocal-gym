"""Fetch a test subset of Saraga-Carnatic-Melody-Synth for the pitch-tracker benchmark.

Saraga-Carnatic-Melody-Synth (Plaja-Roglans et al., TISMIR 2023; Zenodo 5553925, CC BY 4.0) is one
24 GB zip of 30 s mixtures (resynthesised vocals with their accompaniment) and exact vocal pitch.
This reads only the chosen excerpts out of it with range requests: N per test-split artist,
spread across that artist's compositions.

    python -I fetch_scms.py OUT_DIR [--per-artist 12]
"""
import argparse, io, json, os, random, re, sys, zipfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves this folder off the path
from fetch_compmusic import RangeFile, get, member_bytes

URL = "https://zenodo.org/api/records/5553925/files/Saraga-Carnatic-Melody-Synth.zip/content"
ROOT = "Saraga-Carnatic-Melody-Synth/"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out"); ap.add_argument("--per-artist", type=int, default=12)
    a = ap.parse_args()
    os.makedirs(os.path.join(a.out, "audio"), exist_ok=True)
    os.makedirs(os.path.join(a.out, "melody"), exist_ok=True)
    z = zipfile.ZipFile(io.BufferedReader(RangeFile(URL), buffer_size=1 << 16))
    infos = {i.filename: i for i in z.infolist()}
    meta = json.loads(z.read(ROOT + "metadata.json"))
    tracks = json.loads(z.read(ROOT + "artists_to_track_mapping.json"))
    rng = random.Random(7)
    chosen = []
    for artist, info in sorted(meta["test"].items()):
        by_piece = {}
        for t in sorted(tracks[artist]):
            by_piece.setdefault(re.sub(r"_\d+$", "", t), []).append(t)
        pieces = sorted(by_piece)
        rng.shuffle(pieces)
        picked, k = [], 0
        while len(picked) < a.per_artist and any(by_piece[p] for p in pieces):
            p = pieces[k % len(pieces)]
            if by_piece[p]:
                picked.append(by_piece[p].pop(rng.randrange(len(by_piece[p]))))
            k += 1
        chosen += [{"track": t, "artist": artist, "tonic": info["tonic"], "gender": info["gender"]} for t in picked]
    for i, c in enumerate(chosen):
        for sub, ext in (("audio", ".wav"), ("annotations/melody", ".csv")):
            m = infos[ROOT + sub + "/" + c["track"] + ext]
            dst = os.path.join(a.out, "audio" if sub == "audio" else "melody", c["track"] + ext)
            if os.path.exists(dst):
                continue
            blob = get(URL, m.header_offset, m.header_offset + 30 + len(m.filename.encode()) + 1024 + m.compress_size - 1)
            with open(dst, "wb") as f:
                f.write(member_bytes(blob, m.header_offset, m))
        print(f"[{i + 1}/{len(chosen)}] {c['artist']:28s} {c['track']}", flush=True)
    with open(os.path.join(a.out, "subset.json"), "w", encoding="utf-8") as f:
        json.dump({"source": "Saraga-Carnatic-Melody-Synth, Zenodo 5553925, CC BY 4.0", "tracks": chosen}, f, indent=1)


if __name__ == "__main__":
    main()
