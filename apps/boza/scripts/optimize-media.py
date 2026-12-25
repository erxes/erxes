"""Cache the verified BOZA photography as responsive WebP files."""
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
from urllib.request import urlopen
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
SNAPSHOT = json.loads((ROOT / "data/catalog.json").read_text(encoding="utf-8"))
DEST = ROOT / "public/media"
DEST.mkdir(parents=True, exist_ok=True)
URLS = {
    *(url for item in SNAPSHOT["products"] for url in item["images"]),
    *(url for url in SNAPSHOT["photography"].values() if url),
}
media = {}
for url in sorted(URLS):
    digest = sha256(url.encode()).hexdigest()[:14]
    with urlopen(url, timeout=20) as response:
        original = ImageOps.exif_transpose(Image.open(BytesIO(response.read()))).convert("RGB")
    files = {}
    for key, width in (("small", 480), ("large", 1400)):
        image = original.copy()
        image.thumbnail((width, width))
        filename = f"{digest}-{key}.webp"
        image.save(DEST / filename, "WEBP", quality=86 if key == "large" else 78, method=5)
        files[key] = "/media/" + filename
    media[url] = files
    if url == SNAPSHOT["photography"]["logo"]:
        icon = original.crop((160, 180, 1530, 770))
        icon.thumbnail((320, 138))
        icon.save(DEST / "boza-mark.webp", "WEBP", quality=89, method=5)
(ROOT / "data/media.json").write_text(json.dumps(media, indent=2) + "\n", encoding="utf-8")
print(f"Cached {len(media)} authentic photos.")
