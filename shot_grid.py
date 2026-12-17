#!/usr/bin/env python3
"""Screenshot helper for Wayland (grim + slurp). No new packages needed.

Use when you just want a photo of the box for manual entry:
  1. python3 shot_grid.py
  2. drag a box around the 5x5 letters
  3. it saves full.png + 25 cell crops in cells/ for easy reading
  4. type the letters into the solver:
       python3 solver.py --grid "ERHRO,SRNDS,WLINI,JOERR,SACTL"

Uses only: grim, slurp, PIL (all already on this machine).
"""
import shutil
import subprocess
import sys
from pathlib import Path

OUT = Path("shots")
CELLS = OUT / "cells"


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    return r


def main():
    if not shutil.which("grim"):
        print("grim not found. Cannot screenshot on this machine.", file=sys.stderr)
        return 1
    OUT.mkdir(exist_ok=True)
    CELLS.mkdir(exist_ok=True)

    geom = None
    if shutil.which("slurp"):
        print("Drag a box around the 5x5 letters...")
        r = run(["slurp"])
        if r.returncode != 0 or not r.stdout.strip():
            print("Cancelled.", file=sys.stderr)
            return 1
        geom = r.stdout.strip()
        print(f"region: {geom}")
        r = run(["grim", "-g", geom, str(OUT / "full.png")])
    else:
        print("slurp not found, taking full screen to shots/full.png")
        r = run(["grim", str(OUT / "full.png")])

    if r.returncode != 0:
        print(r.stderr, file=sys.stderr)
        return 1
    print(f"saved {OUT / 'full.png'}")

    # Split into 5x5 crops so each letter is big and easy to read.
    try:
        from PIL import Image
    except ImportError:
        print("PIL not available, skipping cell split.", file=sys.stderr)
        return 0

    img = Image.open(OUT / "full.png").convert("RGB")
    W, H = img.size
    for r in range(5):
        for c in range(5):
            x0, y0 = int(W * c / 5), int(H * r / 5)
            x1, y1 = int(W * (c + 1) / 5), int(H * (r + 1) / 5)
            cell = img.crop((x0, y0, x1, y1))
            # 3x enlarge for reading
            cell = cell.resize((cell.width * 3, cell.height * 3), Image.NEAREST)
            cell.save(CELLS / f"r{r}c{c}.png")
    print(f"saved 25 crops in {CELLS}/ (r0c0.png = top-left)")
    print("Next: read rows left-to-right, top-to-bottom, then run:")
    print('  python3 solver.py --grid "ROW0,ROW1,ROW2,ROW3,ROW4"')
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
