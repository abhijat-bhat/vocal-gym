"""The RISE encoder (Raga Independent Svara Encoder), and its input format.

The two classes below are copied from https://github.com/MTG/RISE (src/simclr/model/inception.py,
commit 44516170), so the pretrained `checkpoints/encoder.pth` loads without importing that repo.

    MIT License, Copyright (c) 2025 Vivek Vijayan. Permission is hereby granted, free of charge,
    to any person obtaining a copy of this software and associated documentation files, to deal
    in the Software without restriction, subject to including this notice. THE SOFTWARE IS
    PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.

V. Vijayan, T. Nuttall, X. Serra, "A Raga Independent Encoder for Svara Representation in
Carnatic Music", DLfM 2026.

Input: (batch, 2, frames) at a 10 ms hop. Channel 0 is cents above the tonic mapped from
[-4200, 4200] to [0, 1], with 0 where unvoiced; channel 1 is 1 where unvoiced, else 0.
Output: (batch, 48, frames // 16).
"""
import torch
import torch.nn as nn


class InceptionModule(nn.Module):
    def __init__(self, in_channels, out_channels):
        super().__init__()
        self.branch1 = nn.Conv1d(in_channels, out_channels // 3, kernel_size=9, padding=4)
        self.branch2 = nn.Conv1d(in_channels, out_channels // 3, kernel_size=19, padding=9)
        self.branch3 = nn.Conv1d(in_channels, out_channels // 3, kernel_size=39, padding=19)
        self.residual = nn.Conv1d(in_channels, out_channels, kernel_size=1)

    def forward(self, x):
        return torch.cat([self.branch1(x), self.branch2(x), self.branch3(x)], dim=1) + self.residual(x)


class Encoder(nn.Module):
    def __init__(self, embed_dim=48, depth=5, num_features=2):
        super().__init__()
        self.blocks = nn.ModuleList()
        self.blocks.append(nn.Sequential(
            InceptionModule(num_features, embed_dim * 2 ** (depth - 1)), nn.ReLU(),
            nn.BatchNorm1d(embed_dim * 2 ** (depth - 1)), nn.AvgPool1d(kernel_size=2, stride=2)))
        for i in range(depth - 1, 1, -1):
            self.blocks.append(nn.Sequential(
                InceptionModule(embed_dim * 2 ** i, embed_dim * 2 ** (i - 1)), nn.ReLU(),
                nn.BatchNorm1d(embed_dim * 2 ** (i - 1)), nn.AvgPool1d(kernel_size=2, stride=2)))
        self.blocks.append(InceptionModule(embed_dim * 2, embed_dim))

    def forward(self, x):
        for block in self.blocks:
            x = block(x)
        return x


def load_encoder(path):
    enc = Encoder()
    enc.load_state_dict(torch.load(path, map_location="cpu", weights_only=True))  # weights only: no pickled code runs
    return enc.eval()


def to_input(cents):
    """cents: float array (batch, frames), NaN where unvoiced -> tensor (batch, 2, frames)."""
    c = torch.as_tensor(cents, dtype=torch.float32)
    mask = torch.isnan(c).float()
    x = torch.nan_to_num((c + 4200.0) / 8400.0, nan=0.0).clamp(0, 1)
    return torch.stack([x, mask], dim=1)
