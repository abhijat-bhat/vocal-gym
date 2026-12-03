"""Fetch the CompMusic raga features for chosen ragas, without downloading the whole archive.

The Indian Art Music Raga Recognition Dataset (features) is one 3.6 GB zip on Zenodo
(record 7278506, CC BY 4.0). This reads its central directory with HTTP range requests,
then fetches each wanted recording's files in one request and inflates them locally.

    python -I fetch_compmusic.py OUT_DIR [--ragas all|four|every] [--files pitch,tonicFine,...]

OUT_DIR receives <raga>/<mbid>.<ext> files and manifest.json.
"""
import argparse, io, json, os, struct, sys, time, unicodedata, urllib.request, zipfile, zlib

URL = ("https://zenodo.org/api/records/7278506/files/"
       "Indian%20Art%20Music%20Raga%20Recognition%20Dataset%20(features).zip/content")
UA = {"User-Agent": "research-client"}

# dataset raga name (ASCII-folded) -> our id (profile id where one exists)
# the coach's four ragas (changed on 3 December 2026 from Sankarabharanam and Kamavardhini to Kalyani and Kharaharapriya)
FOUR = {"mayamalavagaula": "mela15", "mohanam": "mohanam", "karaharapriya": "mela22", "kalyani": "mela65"}
# contrast data: each four-raga's neighbours and janyas that CompMusic has
ALLIED = {"sankarabharanam": "mela29",  # Kalyani with M1
          "kamavardani": "mela51",      # Mayamalavagowla with M2
          "harikambhoji": "mela28",     # Kharaharapriya with G3
          "bilahari": "bilahari", "purvikalyani": "purvikalyani", "saveri": "saveri", "gaula": "gaula",
          # janyas of Kharaharapriya its profile names (S47, S154)
          "sriranjani": "sriranjani", "kapi": "kapi", "madhyamavati": "madhyamavati", "sri": "sri",
          "mukhari": "mukhari", "ritigaula": "ritigaula"}
DEFAULT_FILES = ["pitch", "tonic", "tonicFine", "flatSegNyas", "taniSegKNN"]


def fold(s):
    s = unicodedata.normalize("NFKD", s)
    return "".join(c for c in s if c.isalnum() and ord(c) < 128).lower()


def get(url, start=None, end=None, tries=4):
    h = dict(UA)
    if start is not None:
        h["Range"] = f"bytes={start}-{end}"
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=120) as r:
                return r.read()
        except Exception as e:  # network hiccups: back off and retry
            if k == tries - 1:
                raise
            time.sleep(2 ** k)


class RangeFile(io.RawIOBase):
    """A seekable file over HTTP range requests, enough for zipfile to read the directory."""
    def __init__(self, url):
        self.url, self.pos = url, 0
        req = urllib.request.Request(url, method="HEAD", headers=UA)
        with urllib.request.urlopen(req, timeout=60) as r:
            self.size = int(r.headers["Content-Length"])
    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.pos
    def seek(self, off, whence=0):
        self.pos = off if whence == 0 else (self.pos + off if whence == 1 else self.size + off)
        return self.pos
    def readinto(self, b):
        if self.pos >= self.size:
            return 0
        end = min(self.pos + len(b), self.size) - 1
        d = get(self.url, self.pos, end)
        b[:len(d)] = d
        self.pos += len(d)
        return len(d)


def member_bytes(blob, base, info):
    """Extract one member from a blob fetched starting at byte `base` of the archive."""
    o = info.header_offset - base
    sig, = struct.unpack("<I", blob[o:o + 4])
    if sig != 0x04034B50:
        raise ValueError("bad local header for " + info.filename)
    nlen, xlen = struct.unpack("<HH", blob[o + 26:o + 30])
    start = o + 30 + nlen + xlen
    raw = blob[start:start + info.compress_size]
    if info.compress_type == zipfile.ZIP_STORED:
        return raw
    if info.compress_type == zipfile.ZIP_DEFLATED:
        return zlib.decompressobj(-15).decompress(raw)
    raise ValueError("unsupported compression for " + info.filename)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--ragas", default="all", help="four | all (the four and their contrast and allied ragas) | every (all 40 Carnatic ragas)")
    ap.add_argument("--files", default=",".join(DEFAULT_FILES))
    a = ap.parse_args()
    want_ragas = dict(FOUR) if a.ragas == "four" else {**FOUR, **ALLIED}
    every = a.ragas == "every"  # the other ragas are named by their folded dataset name, e.g. "todi"
    exts = a.files.split(",")
    os.makedirs(a.out, exist_ok=True)

    z = zipfile.ZipFile(io.BufferedReader(RangeFile(URL), buffer_size=1 << 16))
    infos = {i.filename: i for i in z.infolist() if "__MACOSX" not in i.filename}
    names = json.loads(z.read("RagaDataset/Carnatic/_info_/ragaId_to_ragaName_mapping.json"))
    paths = json.loads(z.read("RagaDataset/Carnatic/_info_/path_mbid_ragaid.json"))

    manifest, total = [], 0
    for mbid, rec in sorted(paths.items(), key=lambda kv: kv[1]["path"]):
        key = fold(names.get(rec["ragaid"], ""))
        if key not in want_ragas and not every:
            continue
        raga = want_ragas.get(key, key)
        # archive paths: RagaDataset/Carnatic/features/<ragaid>/<artist>/<album>/<song>/<song>.<ext>
        stem = rec["path"].replace("/audio/", "/features/", 1)
        members = [infos.get(f"{stem}.{e}") for e in exts]
        members = [m for m in members if m is not None]
        if not members:
            print("no features for", rec["path"], file=sys.stderr)
            continue
        d = os.path.join(a.out, raga)
        parts = rec["path"].split("/")
        entry = {"mbid": mbid, "raga": raga, "ragaName": names[rec["ragaid"]],
                 "artist": parts[-4], "release": parts[-3], "title": parts[-2]}
        have = [m.filename.rsplit(".", 1)[1] for m in members
                if os.path.exists(os.path.join(d, f"{mbid}.{m.filename.rsplit('.', 1)[1]}"))]
        if len(have) == len(members):  # already fetched
            manifest.append({**entry, "files": have})
            continue
        # one request per run of neighbouring members, so unwanted large files between them are skipped
        members.sort(key=lambda m: m.header_offset)
        end = lambda m: m.header_offset + 30 + len(m.filename.encode()) + 1024 + m.compress_size
        runs = [[members[0]]]
        for m in members[1:]:
            if m.header_offset - end(runs[-1][-1]) < (1 << 20):
                runs[-1].append(m)
            else:
                runs.append([m])
        os.makedirs(d, exist_ok=True)
        got, size = [], 0
        for run in runs:
            lo, hi = run[0].header_offset, max(end(m) for m in run)
            blob = get(URL, lo, hi - 1)
            size += len(blob)
            for m in run:
                ext = m.filename.rsplit(".", 1)[1]
                with open(os.path.join(d, f"{mbid}.{ext}"), "wb") as f:
                    f.write(member_bytes(blob, lo, m))
                got.append(ext)
        total += size
        manifest.append({**entry, "files": got})
        print(f"{raga:13s} {parts[-4][:28]:28s} {parts[-2][:34]:34s} {size / 1e6:6.1f} MB", flush=True)

    with open(os.path.join(a.out, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump({"source": "CompMusic Indian Art Music Raga Recognition Dataset (features), "
                             "Zenodo 7278506, CC BY 4.0", "recordings": manifest}, f, ensure_ascii=False, indent=1)
    print(f"{len(manifest)} recordings, {total / 1e6:.0f} MB fetched")


if __name__ == "__main__":
    main()
