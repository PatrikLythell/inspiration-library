"""100-wattaren winners + nominees 2018-2025, link-only. Year pages + the site's own entry endpoint, 1 req/s.
Usage: python3 scrape_100w_all.py OUT_RAW_DIR"""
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
    s = re.sub(r"<(br|/p|/li|/h\d)[^>]*>", "\n", s)
    s = H.unescape(re.sub(r"<[^>]+>", " ", s)).replace("**", "")
    return re.sub(r"[ \t]+", " ", re.sub(r"\n\s*\n+", "\n", s)).strip()

def slugify(s):
    s = s.lower()
    for a, b in (("å", "a"), ("ä", "a"), ("ö", "o"), ("é", "e")):
        s = s.replace(a, b)
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")[:70]

def field(h, label):
    m = re.search(label + r":\s*</span>\s*([^<]*)", h)
    return H.unescape(m.group(1).strip()) if m else ""

VID = r'https://www\.youtube(?:-nocookie)?\.com/embed/[\w-]+|https://player\.vimeo\.com/video/\d+'
total = 0
for year in range(2018, 2026):
    page = get(f"https://100wattaren.se/historik/100wattaren/{year}/")
    yid = re.search(r"popupEntry\('[^']*', ?(\d+)\)", page).group(1)
    winners = {}
    for b in re.split(r'(?=<div class="w-full entry-item-winner)', page)[1:]:
        m = re.search(r"selectedEntryId = (\d+)", b)
        if not m:
            continue
        w = re.search(r"(\d+)\s*<img[^>]+100w-symbol", b)
        title = re.search(r"<h4[^>]*>(.*?)</h4>", b, re.S)
        winners[m.group(1)] = (w.group(1) if w else None, H.unescape(title.group(1).strip()) if title else None,
                               sorted(set(re.findall(VID, b))))
    ids = list(dict.fromkeys(re.findall(r"selectedEntryId = (\d+)", page)))
    n = 0
    for eid in ids:
        time.sleep(1)
        try:
            dh = json.loads(get(f"https://100wattaren.se/wp-json/100w/v1/entry/{eid}?year={yid}"))["html"]
        except Exception as e:
            print("detail fail", year, eid, e); continue
        win = winners.get(eid)
        h5 = re.search(r"<h5[^>]*>(.*?)</h5>", dh, re.S)
        title = (win and win[1]) or (H.unescape(text(h5.group(1))) if h5 else "") or field(dh, "Bidrag")
        slug = f"100w-{year}-{slugify(title)}"
        fn = os.path.join(OUT, slug + ".json")
        if os.path.exists(fn):
            continue
        tabs = {}
        for tm in re.finditer(r"x-show=\"selectedTab === '(\w+)'\"[^>]*>(.*?)(?=x-show=\"selectedTab ===|$)", dh, re.S):
            k, v = tm.group(1), text(tm.group(2))
            if v and k not in tabs:
                tabs[k] = v
        desc = "\n\n".join(f"{k}: {v}" for k, v in tabs.items() if k != "team")
        img = re.search(r'<img src="([^"]+)"[^>]*class="h-full w-full', dh) or re.search(r'<img[^>]+src="([^"]+)"', dh)
        vids = sorted(set(re.findall(VID, dh)) | set(win[2] if win else []))
        award = (f"100-wattaren {year}: {win[0]} W" if win and win[0] else f"100-wattaren {year}") if win else f"100-wattaren {year}: nominerad"
        rec = {
            "url": f"https://100wattaren.se/historik/100wattaren/{year}/", "slug": slug, "source": "100wattaren",
            "entry_id": eid, "year": year, "title": title, "brand": field(dh, "Varumärke"), "agency": field(dh, "Byrå"),
            "award": award, "category": field(dh, "Kategori"), "description": desc[:7000], "summary_line": "",
            "country": "Sweden", "region": "Europe", "medium_types": [], "industries": [],
            "images": [img.group(1)] if img else [], "og_image": img.group(1) if img else None,
            "videos": vids, "credits_text": tabs.get("team", "")[:1500], "source_collection": f"100wattaren-{year}",
        }
        json.dump(rec, open(fn, "w"), ensure_ascii=False, indent=1)
        n += 1
    total += n
    print(year, "entries", len(ids), "written", n, flush=True)
print("total written", total)
