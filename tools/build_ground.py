"""Turn Geoscience Australia's bare-ground survey into data/ground.json: the hills the game's city stands on.

Usage: python tools/build_ground.py <cache_dir> <ga5m.npz> data/ground.json   (needs: numpy scipy pyproj shapely pyarrow)
<ga5m.npz> comes from tools/fetch_ground.py.
Heights are int16 centimetres above the game's zero, which is SEA metres above mean sea level.
"""
import base64
import json
import sys

import numpy as np
from pyproj import Transformer
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates

import build_city as city

SEA = 1.6  # the game's water sits this far below zero


def main(cache, dem, out):
    d = np.load(dem)
    h, e0, n0 = d["h"].astype(np.float32), float(d["e0"]), float(d["n0"])
    hole = np.isnan(h)
    h = h[tuple(distance_transform_edt(hole, return_distances=False, return_indices=True))]  # carry the shore under the water
    to_grid = Transformer.from_crs("EPSG:4326", "EPSG:28356", always_xy=True)

    def grid(x0, z0, x1, z1, step, blur):
        w, n = int((x1 - x0) / step) + 1, int((z1 - z0) / step) + 1
        X, Z = np.meshgrid(x0 + np.arange(w) * step, z0 + np.arange(n) * step)
        lon, lat = city.ORIGIN[0] + X / city.KX, city.ORIGIN[1] - Z / city.KZ
        E, N = to_grid.transform(lon, lat)
        v = map_coordinates(gaussian_filter(h, blur / 5), [(n0 - N) / 5 - 0.5, (E - e0) / 5 - 0.5], order=1, mode="nearest")
        v = np.maximum(v - SEA, 0)
        return {"x": x0, "z": z0, "step": step, "w": w, "h": n}, X, Z, v

    pack = lambda g, v: {**g, "d": base64.b64encode(np.round(v * 100).astype("<i2").tobytes()).decode()}
    m = 120
    core, X, Z, v = grid(city.x0 - m, city.z0 - m, city.x1 + m, city.z1 + m, 8, 16)
    # the Opera House is modelled with its own podium, so keep the ground under it level
    opera = next(b["g"] for b in city.load(cache, "building") if b["name"] == "Sydney Opera House").buffer(12)
    import shapely
    inside = shapely.contains_xy(opera, X, Z)
    v[inside] = np.minimum(v[inside], 1.5)
    far, _, _, f = grid(-2700, -3500, 2850, 2750, 40, 25)
    json.dump({"core": pack(core, v), "far": pack(far, f)}, open(out, "w"), separators=(",", ":"))
    print("core", v.shape, "highest", v.max(), "far", f.shape, f.max())


if __name__ == "__main__":
    main(*sys.argv[1:4])
