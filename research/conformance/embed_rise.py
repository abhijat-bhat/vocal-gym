"""Embed every window with the frozen RISE encoder (time-resolved, 48 x frames/16).

    python -I embed_rise.py WINDOWS.npz ENCODER.pth OUT.npy
"""
import os, sys, time
import numpy as np
import torch
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I leaves this folder off the path
from rise_encoder import load_encoder, to_input


def embed(enc, cents, batch=512):
    out = []
    with torch.inference_mode():
        for i in range(0, len(cents), batch):
            out.append(enc(to_input(cents[i:i + batch].astype(np.float32))).numpy().astype(np.float16))
    return np.concatenate(out)


def main():
    win, ckpt, out = sys.argv[1:4]
    torch.set_num_threads(os.cpu_count())
    X = np.load(win)["cents"]
    enc = load_encoder(ckpt)
    t0, parts = time.time(), []
    for i in range(0, len(X), 4096):
        parts.append(embed(enc, X[i:i + 4096]))
        print(f"{min(i + 4096, len(X))}/{len(X)}  {time.time() - t0:.0f} s", flush=True)
    np.save(out, np.concatenate(parts))


if __name__ == "__main__":
    main()
