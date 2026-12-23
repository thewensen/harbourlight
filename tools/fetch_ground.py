"""Pull the Sydney corner out of Geoscience Australia's national 5 m bare-ground elevation model (CC BY 4.0).

Usage: python tools/fetch_ground.py <out.npz>     (needs: numpy)
The model is one 115 GB image inside a 10 GB zip, so this streams about 8 GB and keeps only the tiles it needs.
Nothing large touches the disk. It takes roughly 15 minutes.
"""
import struct
import sys
import time
import urllib.request
import zlib

import numpy as np

URL = "https://elevation-direct-downloads.s3-ap-southeast-2.amazonaws.com/5m-dem/national_utm_mosaics/nationalz56_ag.zip"
WEST, NORTH, EAST, SOUTH = 331000, 6254800, 337800, 6247200  # MGA zone 56
LEFT, TOP, STEP, WIDE, TILE, TILES, TABLE = 140270, 7567775, 5, 84747, 128, 1758939, 14071924  # from the image's header


def part(a, b=""):
    return urllib.request.urlopen(urllib.request.Request(URL, headers={"Range": f"bytes={a}-{b}"}), timeout=60)


def main(out):
    head = part(0, 6000000).read()
    n, e = struct.unpack("<HH", head[26:30])
    start = 30 + n + e
    offsets = np.frombuffer(zlib.decompressobj(-15).decompress(head[start:]), "<u8", TILES, TABLE)
    cols = range((WEST - LEFT) // STEP // TILE, (EAST - LEFT) // STEP // TILE + 1)
    rows = range((TOP - NORTH) // STEP // TILE, (TOP - SOUTH) // STEP // TILE + 1)
    across, size = -(-WIDE // TILE), TILE * TILE * 4
    want = sorted((int(offsets[y * across + x]), x, y) for y in rows for x in cols if offsets[y * across + x])
    grid, parts = np.full((len(rows) * TILE, len(cols) * TILE), np.nan, np.float32), {}
    inflate, pos, seen, done, stream = zlib.decompressobj(-15), start, 0, 0, None
    while done < len(want):
        try:
            stream = stream or part(pos)
            chunk = stream.read(1 << 20)
            if not chunk:
                raise OSError("connection closed")
        except OSError:
            stream = None
            time.sleep(1)
            continue
        pos += len(chunk)
        while chunk:
            block = inflate.decompress(chunk, 1 << 26)
            chunk, a, seen = inflate.unconsumed_tail, seen, seen + len(block)
            for k in range(done, len(want)):
                if want[k][0] >= seen:
                    break
                lo, hi = max(a, want[k][0]), min(seen, want[k][0] + size)
                if hi > lo:
                    parts.setdefault(k, bytearray()).extend(block[lo - a:hi - a])
            while done < len(want) and len(parts.get(done, b"")) == size:
                _, x, y = want[done]
                r, c = (y - rows[0]) * TILE, (x - cols[0]) * TILE
                grid[r:r + TILE, c:c + TILE] = np.frombuffer(bytes(parts.pop(done)), "<f4").reshape(TILE, TILE)
                done += 1
    grid[grid < -1e30] = np.nan
    np.savez(out, h=grid, e0=LEFT + cols[0] * TILE * STEP, n0=TOP - rows[0] * TILE * STEP)


if __name__ == "__main__":
    main(sys.argv[1])
