"""Guldägget archive (guldagget.se/bidrag/*), link-only. Sitemap -> entry pages, 1 req/s.
Usage: python3 scrape_guldagget.py OUT_RAW_DIR"""
import json, os, re, sys, time, html as H, urllib.request

OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
UA = {"User-Agent": "inspiration-library/0.1 (research; link-only)"}

def get(url):
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as e:
            err = e; time.sleep(3 * (i + 1))
    raise err

def text(s):
    s = re.sub(r"<(br|/p|/li|/h\d|/div)[^>]*>", "\n", s)
    s = H.unescape(re.sub(r"<[^>]+>", " ", s)).replace("\xad", "")
    return re.sub(r"[ \t]+", " ", re.sub(r"\n\s*\n+", "\n", s)).strip()

urls = []
for n in ("entry-1", "entry-2"):
    urls += re.findall(r"<loc>(https://guldagget\.se/bidrag/[^<]+)</loc>", get(f"https://guldagget.se/wp-sitemap-posts-{n}.xml"))
print("entries in sitemap", len(urls), flush=True)
done = fail = 0
for u in urls:
    slug = "ga-" + u.rstrip("/").rsplit("/", 1)[1]
    fn = os.path.join(OUT, slug + ".json")
    if os.path.exists(fn):
        continue
    time.sleep(1)
    try:
        s = get(u)
    except Exception as e:
        print("fail", u, e); fail += 1; continue
    i = s.find('<section class="Text">')
    j = s.find("Kategorisponsorer", i)
    body = s[i:j if j > 0 else None]
    meta = {}
    for m in re.finditer(r"<li><span>([^<:]+):</span>\s*(.*?)</li>", body, re.S):
        meta[m.group(1).strip()] = text(m.group(2))
    title = re.search(r"<h1>(.*?)</h1>", body, re.S)
    title = text(title.group(1)) if title else slug
    # Paragraph text after the meta list, before the team list
    blocks = re.findall(r'<div class="Text-text[^"]*">(.*?)</div>', body, re.S)
    desc, team = [], ""
    for b in blocks:
        t = text(b)
        if not t or t.startswith(title) and "Kategori:" in t:
            continue
        if t.startswith("Arbetsgrupp"):
            team = t[len("Arbetsgrupp"):].strip(); continue
        desc.append(t)
    gallery = s[s.find('<section class="Gallery">'):i] if '<section class="Gallery">' in s else ""
    imgs = list(dict.fromkeys(re.findall(r'<img[^>]+src="([^"]+)"', gallery)))
    og = re.search(r'property="og:image" content="([^"]+)"', s)
    vids = list(dict.fromkeys(re.findall(r'https://(?:www\.youtube(?:-nocookie)?\.com/embed/[\w-]+|player\.vimeo\.com/video/\d+)|https://guldagget\.se/wordpress/wp-content/uploads/[^"\' ]+\.mp4', s)))
    year = meta.get("År", "")
    valor = meta.get("Valör", "")
    rec = {
        "url": u, "slug": slug, "source": "guldagget", "year": int(year) if year.isdigit() else None,
        "title": title, "brand": meta.get("Uppdragsgivare", ""), "agency": meta.get("Byrå", ""),
        "award": f"Guldägget {year}: {valor}".strip(": ") if valor else f"Guldägget {year}".strip(),
        "category": meta.get("Kategori", ""), "description": "\n\n".join(desc)[:7000], "summary_line": "",
        "country": "Sweden", "region": "Europe", "medium_types": [meta["Kategori"]] if meta.get("Kategori") else [], "industries": [],
        "images": imgs[:12] or ([og.group(1)] if og else []), "og_image": og.group(1) if og else None,
        "videos": vids[:6], "credits_text": team[:1500], "source_collection": f"guldagget-{year}",
    }
    json.dump(rec, open(fn, "w"), ensure_ascii=False, indent=1)
    done += 1
    if done % 100 == 0:
        print("written", done, flush=True)
print("done written", done, "failed", fail)
