#!/usr/bin/env python3
"""Run before every push: python3 stamp.py
Adds ?v=... to style and script links, so browsers and Cloudflare load the new file when it changes."""
import hashlib
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def stamp(file, pattern):
    def add(match):
        target = (file.parent / match[2]).resolve()
        version = hashlib.sha256(target.read_bytes()).hexdigest()[:8]
        return f'{match[1]}{match[2]}?v={version}"'

    old = file.read_text(encoding="utf-8")
    new = re.sub(pattern, add, old)
    if new != old:
        file.write_text(new, encoding="utf-8")
        print("updated", file.relative_to(ROOT))


# Scripts that load other scripts come first, because that changes their own version.
stamp(ROOT / "fundraise/fundraise.js", r'(from ")(\./[\w./-]+\.js)(?:\?v=\w+)?"')
for page in [ROOT / "index.html", ROOT / "fundraise/index.html", *sorted((ROOT / "blogs").rglob("*.html"))]:
    stamp(page, r'((?:href|src)=")((?!https?:)[\w./-]+\.(?:css|js))(?:\?v=\w+)?"')
