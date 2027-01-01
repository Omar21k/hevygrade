"""python3 tools/plate/despeckle.py <frames dir> <out dir>
Takes out lone bright specks a short render leaves behind. Only a dot clearly brighter than its
neighbours is touched, so lettering and highlights stay sharp. Needs numpy, scipy and Pillow."""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import rank_filter

source, out = map(Path, sys.argv[1:3])
out.mkdir(parents=True, exist_ok=True)


def clean(file: Path):
    a = np.asarray(Image.open(file).convert("RGB")).copy()
    bright = a.max(2).astype(np.int16)
    speck = bright > rank_filter(bright, rank=-4, size=3) + 14
    for c in range(3):
        a[..., c][speck] = rank_filter(a[..., c], rank=4, size=3)[speck]
    Image.fromarray(a).save(out / file.name, compress_level=1)


with ThreadPoolExecutor(3) as pool:
    list(pool.map(clean, sorted(source.glob("*.png"))))
