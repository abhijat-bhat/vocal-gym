"""Bundle what colab_finetune_rise.ipynb needs into out/vocal-gym-conformance-colab.zip.

    python -I make_colab_zip.py
"""
import os, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out", "vocal-gym-conformance-colab.zip")
FILES = {"contrast.py": "contrast.py", "rise_encoder.py": "rise_encoder.py", "contour.py": "contour.py",
         "out/windows3s.npz": "windows3s.npz", "out/contrast2/contrast.json": "contrast/contrast.json"}

with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
    for src, dst in FILES.items():
        p = os.path.join(HERE, src)
        if os.path.exists(p):
            z.write(p, dst)
            print("added", dst)
print("wrote", OUT, f"{os.path.getsize(OUT) / 1e6:.1f} MB")
