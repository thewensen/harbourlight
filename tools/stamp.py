"""Give every file the page loads an address that changes with its version: python3 tools/stamp.py, just before each commit.

Browsers keep files for ten minutes. Without this, a phone could mix old and new ones after an update, and the game would not start.
"""
import hashlib, json, re
from pathlib import Path

root = Path(__file__).parent.parent; page = root / "index.html"; html = page.read_text()
modules = sorted([*root.glob("src/*.js"), *root.glob("vendor/*.js")])
files = modules + sorted(p for d in ("data", "assets", "audio") for p in (root / d).rglob("*") if p.is_file())
build = hashlib.sha256(b"".join(p.relative_to(root).as_posix().encode() + p.read_bytes() for p in files)).hexdigest()[:10]
name = lambda p: "./" + p.relative_to(root).as_posix()
imports = {"three": f"./vendor/three.module.js?v={build}", **{name(p): f"{name(p)}?v={build}" for p in modules}}
block = f"""<!-- stamp: written by tools/stamp.py -->
<script>window.BUILD = '{build}'; window.stamped = (url) => (url.startsWith('./') ? `${{url}}?v=${{BUILD}}` : url);</script>
<script type="importmap">{json.dumps({"imports": imports})}</script>
<!-- /stamp -->"""
html, n = re.subn(r'<!-- stamp:.*?<!-- /stamp -->|<script type="importmap">.*?</script>', lambda m: block, html, count=1, flags=re.S); assert n
html, n = re.subn(r'src="\./src/main\.js[^"]*"', f'src="./src/main.js?v={build}"', html); assert n == 1
html, n = re.subn(r'(\./assets/(?:title/\w+\.webp|fonts/\w+\.woff2))[^" ]*', rf'\1?v={build}', html); assert n == 5
page.write_text(html); print("stamped", build)
