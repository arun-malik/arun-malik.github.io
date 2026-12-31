"""Give every page in sitemap.xml a short address, such as /s/cpjg, for places where links cannot be clicked.

Runs in the Pages deploy workflow after tools/embargo.py, so pages still under embargo get no short address:

    python tools/short_links.py --apply

The code is a hash of the page's path, so it never changes unless the page moves. Publisher works out the same
code in server/shortlink.py; change both together, and never once codes have been shared. If two pages ever get
the same code, that address lists both of them.

Without --apply it only lists the short addresses (safe to run locally).
"""
import argparse
import hashlib
import html
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
LETTERS = "23456789abcdefghjkmnpqrstuvwxyz"  # without 0, 1, i, l and o, which are easy to misread
LENGTH = 4
CARD = re.compile(r'<meta (?:property="og:|name="twitter:)[^>]*>')
TITLE = re.compile(r"<title>(.*?)</title>", re.S)


def code(path):
    n, out = int.from_bytes(hashlib.sha256(path.encode()).digest(), "big"), ""
    for _ in range(LENGTH):
        n, i = divmod(n, len(LETTERS))
        out += LETTERS[i]
    return out


def links(root):
    found = {}
    for url in re.findall(r"<loc>\s*(.*?)\s*</loc>", (root / "sitemap.xml").read_text(encoding="utf-8")):
        url = html.unescape(url)
        pages = found.setdefault(code(urlsplit(url).path), [])
        if url not in pages:
            pages.append(url)
    return found


def source(root, url):
    path = root / urlsplit(url).path.lstrip("/")
    path = path / "index.html" if path.is_dir() else path
    return path.read_text(encoding="utf-8") if path.is_file() else ""


def page(root, urls):
    texts = [source(root, u) for u in urls]
    titles = [m[1].strip() if (m := TITLE.search(t)) else html.escape(u) for t, u in zip(texts, urls)]
    items = "\n".join(f'<p><a href="{html.escape(u)}">{t}</a></p>' for u, t in zip(urls, titles))
    if len(urls) > 1:
        head = '<title>Which page did you want? - Arun Malik</title>\n<meta name="robots" content="noindex">'
        items = "<h1>Which page did you want?</h1>\n" + items
    else:
        to = html.escape(urls[0])
        head = "\n".join([f"<title>{titles[0]}</title>", f'<meta http-equiv="refresh" content="0; url={to}">',
                          f'<link rel="canonical" href="{to}">', *CARD.findall(texts[0])])
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
{head}
</head>
<body>
{items}
</body>
</html>
"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="write the pages (CI only)")
    a = ap.parse_args()
    found = links(ROOT)
    for c, urls in found.items():
        print(f"/s/{c}  {'  '.join(urls)}")
        if len(urls) > 1:
            print(f"::warning::/s/{c} is shared by {len(urls)} pages")
        if a.apply:
            folder = ROOT / "s" / c
            folder.mkdir(parents=True, exist_ok=True)
            (folder / "index.html").write_text(page(ROOT, urls), encoding="utf-8")
    print(f"short links: {'wrote' if a.apply else 'would write'} {len(found)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
