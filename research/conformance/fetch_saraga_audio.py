"""Fetch the opening minutes of Saraga Carnatic recordings in chosen ragas: the mix and, where there is one, the
isolated vocal track, with each recording's tonic (Saraga's .ctonic.txt) and MusicBrainz id. For testing audio models
(raga150_check.py); the pitch work uses CompMusic.

Saraga 1.5 (Zenodo 4301737, CC BY-NC-SA 4.0: research only) is one 14 GB zip. This reads each recording's metadata
with range requests, picks the recordings whose raga is wanted, and fetches only the first MAX_MB of each MP3,
decompressing it as a stream; an MP3 cut short still decodes up to the cut.

    python -I fetch_saraga_audio.py OUT_DIR [--max-mb 8]
"""
import argparse, io, json, os, sys, unicodedata, zipfile, zlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves this folder off the path
from fetch_compmusic import RangeFile, get

URL = "https://zenodo.org/api/records/4301737/files/saraga1.5_carnatic.zip/content"

# Saraga's raga names (folded) -> the label used here
RAGAS = {"kalyani": "Kalyani", "sankarabharanam": "Sankarabharanam", "mohanam": "Mohanam",
         "karaharapriya": "Karaharapriya", "kamavardani": "Panthuvarali", "harikambhoji": "Harikambhoji",
         "madyamavati": "Madhyamavathi", "madhyamavati": "Madhyamavathi", "sri": "Sri", "kapi": "Kapi",
         "shriranjani": "Sriranjani", "sriranjani": "Sriranjani", "ritigaula": "Reethigowla", "saveri": "Saveri",
         "gaula": "Gowla", "mayamalavagaula": "Mayamalavagowla", "mayamalavagowla": "Mayamalavagowla"}


def fold(s):
    s = unicodedata.normalize("NFKD", s)
    return "".join(c for c in s if c.isalnum() and ord(c) < 128).lower()


def head_of_member(info, max_bytes):
    """The first decompressed bytes of a zip member, from at most `max_bytes` of its compressed data."""
    hdr = get(URL, info.header_offset, info.header_offset + 29 + 1024)
    nlen, xlen = int.from_bytes(hdr[26:28], "little"), int.from_bytes(hdr[28:30], "little")
    start = info.header_offset + 30 + nlen + xlen
    n = min(info.compress_size, max_bytes)
    raw = get(URL, start, start + n - 1)
    if info.compress_type == zipfile.ZIP_STORED:
        return raw
    return zlib.decompressobj(-15).decompress(raw)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out"); ap.add_argument("--max-mb", type=float, default=8.0)
    a = ap.parse_args()
    z = zipfile.ZipFile(io.BufferedReader(RangeFile(URL), buffer_size=1 << 16))
    infos = {i.filename: i for i in z.infolist() if "__MACOSX" not in i.filename}
    chosen = []
    for name in sorted(n for n in infos if n.endswith(".json") and n.count("/") == 3):
        try:
            meta = json.loads(z.read(name))
        except Exception:
            continue
        rag = meta.get("raaga") or []
        labels = {RAGAS.get(fold(r.get("common_name") or r.get("name") or "")) for r in rag} - {None}
        if len(labels) != 1:   # unlabelled or a ragamalika
            continue
        stem = name[:-5]
        mix = next((m for m in (stem + ".mp3.mp3", stem + ".mp3") if m in infos), stem + ".mp3.mp3")   # both namings occur
        tracks = {"mix": mix, "vocal": stem + ".multitrack-vocal.mp3"}
        tonic = None
        if stem + ".ctonic.txt" in infos:   # the recording's Sa, in Hz, as Saraga gives it
            try:
                tonic = float(z.read(stem + ".ctonic.txt").decode().split()[0])
            except (ValueError, IndexError):
                tonic = None
        chosen.append({"label": labels.pop(), "recording": stem.split("/")[-1], "concert": stem.split("/")[-2],
                       "mbid": meta.get("mbid"), "tonic": tonic,
                       "tracks": {k: v for k, v in tracks.items() if v in infos}})
    os.makedirs(a.out, exist_ok=True)
    for i, c in enumerate(chosen):
        d = os.path.join(a.out, c["label"])
        os.makedirs(d, exist_ok=True)
        files = {}
        for kind, member in c["tracks"].items():
            dst = os.path.join(d, f"{fold(c['recording'])}.{kind}.mp3")
            if not os.path.exists(dst):
                with open(dst, "wb") as f:
                    f.write(head_of_member(infos[member], int(a.max_mb * 1e6)))
            files[kind] = os.path.relpath(dst, a.out)
        c["files"] = files
        print(f"[{i + 1}/{len(chosen)}] {c['label']:16s} {c['recording'][:40]:40s} {' '.join(files)}", flush=True)
    json.dump({"source": "Saraga 1.5 Carnatic, Zenodo 4301737, CC BY-NC-SA 4.0 (research only); the first "
                         f"{a.max_mb} MB of each MP3", "recordings": chosen},
              open(os.path.join(a.out, "manifest.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
