"""Cache public catalog photographs as WebP files. Requires Pillow."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
from urllib.error import URLError
from urllib.request import urlopen

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
SNAPSHOT = json.loads((ROOT / "data/catalog.json").read_text(encoding="utf-8"))
DEST = ROOT / "public/media/catalog"
DEST.mkdir(parents=True, exist_ok=True)
URLS = {
    SNAPSHOT["shop"]["logo"],
    *[url for item in SNAPSHOT["products"] for url in item["images"]],
    *[variant["image"] for item in SNAPSHOT["products"] for variant in item["variants"]],
    *[item["image"] for group in ("categories", "stories", "brands") for item in SNAPSHOT[group]],
}
PRIMARY = {item["images"][0] for item in SNAPSHOT["products"] if item["images"]}
PRIMARY.add(SNAPSHOT["shop"]["logo"])
PRIMARY.update(item["image"] for group in ("categories", "stories", "brands") for item in SNAPSHOT[group])


def canonical(url):
    return re.sub(r"_t\d+(?=\.[a-zA-Z]+$)", "", url)


groups = {}
for url in sorted(url for url in URLS if url):
    groups.setdefault(canonical(url), []).append(url)


def optimize(entry):
    url, sources = entry
    digest = sha256(url.encode()).hexdigest()[:16]
    primary = any(source in PRIMARY for source in sources)
    widths = {"large": 1110 if primary else 820}
    if primary:
        widths["small"] = 480
    files = {size: f"{digest}-{size}.webp" for size in widths}
    if not all((DEST / name).is_file() for name in files.values()):
        image = None
        for candidate in dict.fromkeys([url, *sources]):
            try:
                with urlopen(candidate, timeout=14) as response:
                    image = ImageOps.exif_transpose(Image.open(BytesIO(response.read())))
                    image.load()
                break
            except (URLError, OSError, ValueError):
                image = None
        if image is None:
            return [(source, None) for source in sources]
        image = image.convert("RGBA" if "A" in image.getbands() or "transparency" in image.info else "RGB")
        for size, limit in widths.items():
            derivative = image.copy()
            derivative.thumbnail((limit, limit), Image.Resampling.LANCZOS)
            derivative.save(DEST / files[size], "WEBP", quality=78 if size == "large" else 74, method=3)
    small = files.get("small", files["large"])
    return [(source, {"small": f"/media/catalog/{small}", "large": f"/media/catalog/{files['large']}"}) for source in sources]


with ThreadPoolExecutor(max_workers=22) as pool:
    entries = dict(pair for result in pool.map(optimize, groups.items()) for pair in result)
manifest = {url: entry for url, entry in entries.items() if entry}
(ROOT / "data/media.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
print(f"Cached {len(manifest)} of {len(entries)} photography URLs across {len(groups)} originals.")
if len(manifest) != len(entries):
    print(f"{len(entries) - len(manifest)} entries will use the merchant URL.")