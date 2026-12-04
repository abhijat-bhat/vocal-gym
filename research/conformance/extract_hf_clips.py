"""Unpack the Hugging Face dataset sarayusapa/carnatic-ragas into audio files, with a manifest like fetch_saraga_audio's.

The dataset: 3,891 clips of 20 s in 8 ragas, with each clip's Sa (`shruti_hz`). Its card states no licence and no
source, so it is used here only to evaluate, privately; nothing trained for the app may use it.

    python -I extract_hf_clips.py HF_DIR OUT_DIR
"""
import glob, json, os, sys
import pyarrow.parquet as pq

# the dataset's raga names -> the names used here (the 150-raga classifier's spellings)
LABELS = {"Mayamalavagoulai": "Mayamalavagowla", "Kalyani": "Kalyani", "Kharaharapriya": "Karaharapriya",
          "Todi": "Thodi", "Varali": "Varali", "Hamsanaadam": "Hamsanadam", "Amritavarshini": "Amrithavarshini",
          "Sindhubhairavi": "Sindhubhairavi"}


def main():
    hf, out = sys.argv[1], sys.argv[2]
    recs, n = [], 0
    for shard in sorted(glob.glob(os.path.join(hf, "data", "*.parquet"))):
        t = pq.read_table(shard).to_pydict()
        for audio, raga, sa in zip(t["audio"], t["raga"], t["shruti_hz"]):
            label = LABELS.get(raga, raga)
            ext = os.path.splitext(audio.get("path") or "x.wav")[1] or ".wav"
            d = os.path.join(out, label)
            os.makedirs(d, exist_ok=True)
            name = f"{n:05d}{ext}"
            with open(os.path.join(d, name), "wb") as f:
                f.write(audio["bytes"])
            recs.append({"label": label, "recording": f"hf-{n:05d}", "tonic": float(sa) if sa is not None else None,
                         "files": {"clip": os.path.join(label, name)}})
            n += 1
        print(f"{shard}: {n} clips so far", flush=True)
    json.dump({"source": "Hugging Face sarayusapa/carnatic-ragas (no licence or source stated): private evaluation only",
               "recordings": recs}, open(os.path.join(out, "manifest.json"), "w", encoding="utf-8"), indent=1)
    print(f"{n} clips")


if __name__ == "__main__":
    main()
