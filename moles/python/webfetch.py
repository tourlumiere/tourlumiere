"""Collect images from the web for La machine de Moles.

Give it web addresses: a page (all the images on it are collected) or direct
links to image files. Uses only the Python standard library.

    python webfetch.py https://example.org/gallery --out web_images/ --max 40
"""
from __future__ import annotations

import argparse
import hashlib
import io
import re
import sys
import time
import urllib.parse
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

from PIL import Image

UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) LaMachineDeMoles/1.0 (research tool)"
MIN_SIDE = 120          # skip icons, logos, tracking pixels
TIMEOUT = 20


class _ImgParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.urls: list[str] = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "img":
            # prefer the largest candidate in srcset, then lazy-load attributes, then src
            best = _largest_from_srcset(a.get("srcset") or a.get("data-srcset") or "")
            for u in (best, a.get("data-src"), a.get("data-original"), a.get("data-lazy-src"), a.get("src")):
                if u:
                    self.urls.append(u)
                    break
        elif tag == "source" and (a.get("srcset") or a.get("data-srcset")):
            best = _largest_from_srcset(a.get("srcset") or a.get("data-srcset"))
            if best:
                self.urls.append(best)
        elif tag == "meta" and (a.get("property") in ("og:image", "og:image:url") or a.get("name") == "twitter:image"):
            if a.get("content"):
                self.urls.append(a["content"])
        elif tag == "a" and a.get("href") and re.search(r"\.(jpe?g|png|webp|gif|tiff?)(\?|$)", a["href"], re.I):
            self.urls.append(a["href"])        # links straight to full-size images


def _largest_from_srcset(srcset: str) -> str | None:
    best, best_w = None, -1.0
    for part in srcset.split(","):
        bits = part.strip().split()
        if not bits:
            continue
        w = 0.0
        if len(bits) > 1:
            m = re.match(r"([\d.]+)([wx])", bits[1])
            if m:
                w = float(m.group(1)) * (1000 if m.group(2) == "x" else 1)
        if w > best_w:
            best, best_w = bits[0], w
    return best


def _get(url: str) -> tuple[bytes, str]:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        return r.read(), (r.headers.get("Content-Type") or "").lower()


def image_urls_from_page(url: str) -> list[str]:
    body, ctype = _get(url)
    if ctype.startswith("image/"):
        return [url]
    p = _ImgParser()
    p.feed(body.decode("utf-8", errors="ignore"))
    seen, out = set(), []
    for u in p.urls:
        if u.startswith("data:"):
            continue
        full = urllib.parse.urljoin(url, u.strip())
        if full not in seen:
            seen.add(full)
            out.append(full)
    return out


def collect(addresses: list[str], out: Path, max_images: int = 60, log=print) -> list[Path]:
    """Download the images behind `addresses` into `out`. Returns saved paths."""
    out.mkdir(parents=True, exist_ok=True)
    saved, hashes = [], set()
    sources = out / "_sources.tsv"
    with open(sources, "a", encoding="utf-8") as src_log:
        for addr in addresses:
            addr = addr.strip()
            if not addr:
                continue
            if not re.match(r"https?://", addr):
                addr = "https://" + addr
            try:
                urls = image_urls_from_page(addr)
            except Exception as e:  # noqa
                log(f"  could not open {addr}: {e}")
                continue
            log(f"  {addr}: {len(urls)} candidate images")
            for u in urls:
                if len(saved) >= max_images:
                    break
                try:
                    data, ctype = _get(u)
                    im = Image.open(io.BytesIO(data))
                    im.load()
                except Exception:
                    continue                        # svg, broken file, not an image
                if min(im.size) < MIN_SIDE:
                    continue
                h = hashlib.md5(data).hexdigest()
                if h in hashes:
                    continue
                hashes.add(h)
                host = urllib.parse.urlparse(u).netloc.replace("www.", "")
                stem = re.sub(r"[^A-Za-z0-9_-]+", "_", Path(urllib.parse.urlparse(u).path).stem)[:40] or "image"
                fn = out / f"{len(saved)+1:03d}_{host}_{stem}.png"
                im.convert("RGB").save(fn)
                src_log.write(f"{fn.name}\t{u}\t{addr}\n")
                saved.append(fn)
                time.sleep(0.2)                     # be polite to the server
            if len(saved) >= max_images:
                log(f"  reached the limit of {max_images} images")
                break
    log(f"  saved {len(saved)} images to {out} (sources listed in _sources.tsv)")
    return saved


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Collect images from web pages for La machine de Moles")
    ap.add_argument("addresses", nargs="+", help="page addresses or direct image links")
    ap.add_argument("--out", type=Path, default=Path("web_images"))
    ap.add_argument("--max", type=int, default=60)
    a = ap.parse_args()
    if not collect(a.addresses, a.out, a.max):
        sys.exit(1)
