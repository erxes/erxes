"""Cache catalog thumbnails and original merchant editorial photography."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
from urllib.request import urlopen
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
SNAPSHOT = json.loads((ROOT / "data/catalog.json").read_text(encoding="utf-8"))
DETAILS = json.loads((ROOT / "data/details.json").read_text(encoding="utf-8"))
EDIT = json.loads((ROOT / "data/editorial.json").read_text(encoding="utf-8"))
DEST = ROOT / "public/media"
DEST.mkdir(parents=True, exist_ok=True)
EDITORIAL = [record for role, record in EDIT.items() if role != "brands"] + EDIT["brands"]
LARGE = {DETAILS[str(record["id"])]["images"][record["image"]] for record in EDITORIAL}

def image_for(record):
    return {**record, "url": DETAILS[str(record["id"])]["images"][record["image"]]}

art = {
    key: [image_for(record) for record in value] if key == "brands" else image_for(value)
    for key, value in EDIT.items()
}
(ROOT / "data/art.json").write_text(json.dumps(art, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
BRANDS = {row["image"] for row in SNAPSHOT["brands"] if row["image"]}
SOURCES = LARGE | BRANDS | {row["image"] for row in SNAPSHOT["products"] if row["image"]}
SOURCES |= {url for url in SNAPSHOT["photography"].values() if url}


def optimize(url):
    digest = sha256(url.encode()).hexdigest()[:14]
    sizes = {"small": 480}
    if url in LARGE:
        sizes["large"] = 1400
    files = {key: f"{digest}-{key}.webp" for key in sizes}
    if any(not (DEST / file).is_file() for file in files.values()):
        try:
            with urlopen(url, timeout=16) as response:
                original = ImageOps.exif_transpose(Image.open(BytesIO(response.read())))
                original = original.convert("RGBA" if "A" in original.getbands() else "RGB")
            for key, width in sizes.items():
                image = original.copy()
                image.thumbnail((width, width))
                image.save(DEST / files[key], "WEBP", quality=86 if key == "large" else 78, method=4)
        except (OSError, ValueError):
            return url, None
    return url, {key: "/media/" + file for key, file in files.items()}


with ThreadPoolExecutor(max_workers=12) as executor:
    media = {url: paths for url, paths in executor.map(optimize, sorted(SOURCES)) if paths}
missing = LARGE.difference(media)
if missing:
    raise RuntimeError(f"Unable to cache {len(missing)} editorial images")
(ROOT / "data/media.json").write_text(json.dumps(media, indent=2) + "\n", encoding="utf-8")
logo = media.get(SNAPSHOT["photography"]["logo"])
if logo:
    (DEST / "s-cosmetics.webp").write_bytes((ROOT / ("public" + logo["small"])).read_bytes())
print(f"Cached {len(media)} of {len(SOURCES)} photos. The remaining products retain the original merchant URLs.")
