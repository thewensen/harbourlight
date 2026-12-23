"""Download the raw map extract for the Sydney CBD from Overture Maps' public S3 bucket.

Usage: python tools/fetch_map.py <cache_dir>     (needs: pip install pyarrow)
"""
import os
import sys

import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as fs
import pyarrow.parquet as pq

RELEASE = "overturemaps-us-west-2/release/2026-12-16.0/"
CORE = (151.1983, -33.8858, 151.2165, -33.8535)  # playable area: west, south, east, north
WIDE = (151.180, -33.892, 151.240, -33.836)      # skyline scenery around it
LAYERS = {
    "building": ("theme=buildings/type=building", CORE, None),
    "part": ("theme=buildings/type=building_part", CORE, None),
    "seg": ("theme=transportation/type=segment", CORE, None),
    "landuse": ("theme=base/type=land_use", CORE, None),
    "land": ("theme=base/type=land", CORE, None),
    "infra": ("theme=base/type=infrastructure", CORE, None),
    "far": ("theme=buildings/type=building", WIDE, ["geometry", "height", "num_floors"]),
    "farland": ("theme=base/type=land", WIDE, ["geometry", "subtype", "class"]),
    "farwater": ("theme=base/type=water", WIDE, ["geometry", "subtype", "class"]),
    "farpark": ("theme=base/type=land_use", WIDE, ["geometry", "subtype", "class"]),
}


def main(cache):
    os.makedirs(cache, exist_ok=True)
    opts = dict(anonymous=True, region="us-west-2")
    if os.environ.get("HTTPS_PROXY"):
        opts["proxy_options"] = os.environ["HTTPS_PROXY"]
    if os.environ.get("SSL_CERT_FILE"):
        opts["tls_ca_file_path"] = os.environ["SSL_CERT_FILE"]
    s3 = fs.S3FileSystem(**opts)
    for name, (path, (w, s, e, n), columns) in LAYERS.items():
        out = os.path.join(cache, name + ".pq")
        if os.path.exists(out):
            continue
        box = lambda key: pc.field("bbox", key)
        hit = (box("xmin") < e) & (box("xmax") > w) & (box("ymin") < n) & (box("ymax") > s)
        table = ds.dataset(RELEASE + path, filesystem=s3, format="parquet").to_table(filter=hit, columns=columns)
        pq.write_table(table, out)
        print(name, table.num_rows, flush=True)


if __name__ == "__main__":
    main(sys.argv[1])
