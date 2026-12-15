"""Import campaigns (pilot format) into the library: POST /api/campaigns/import, one per request.

Input folder layout (from the campaigns pilot):
  raw/<slug>.json    (or raw2/) scraped fields (link-only: text, image/video URLs)
  cards/<slug>.json  AI idea card (idea, insight, abstract_idea, mechanics, strategic_role, tone, themes, results)
  emb_cache.json     optional: {"card:<slug>": [...], "abstract:<slug>": [...]} vectors; else the server embeds

Usage:
  BASE=https://inspiration-library-woad.vercel.app IMPORT_TOKEN=... python3 scripts/import_campaigns.py DIR
Resumable: skips sourceKeys that already have vectors.
"""
import json, os, re, sys, urllib.request, concurrent.futures as cf

D = sys.argv[1]
BASE = os.environ.get("BASE", "http://localhost:3000").rstrip("/")
H = {"Content-Type": "application/json", "x-import-token": os.environ.get("IMPORT_TOKEN", "")}
if os.environ.get("COOKIE"):
    H["Cookie"] = os.environ["COOKIE"]


def call(path, body=None):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode() if body is not None else None,
                                 headers=H, method="POST" if body is not None else "GET")
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read())


def as_list(v):
    if not v:
        return []
    if isinstance(v, list):
        return [str(x).strip() for x in v if str(x).strip()]
    return [x.strip() for x in str(v).split(",") if x.strip()]


def award_from_collection(col):
    col = col or ""
    y = re.search(r"(20\d\d)", col)
    year = y.group(1) if y else ""
    if "cannes" in col:
        return f"Cannes Lions Grand Prix {year}".strip()
    if "clio-health" in col:
        return f"Clio Health {year}".strip()
    if "clio-music" in col:
        return f"Clio Music {year}".strip()
    if "clio" in col:
        return f"Clio Awards {year}".strip()
    return None


def to_campaign(raw, card):
    slug = raw["slug"]
    source = raw.get("source") if raw.get("source") in ("100wattaren", "guldagget", "contentawards") else (
        "100wattaren" if slug.startswith("100w-") else "adsoftheworld")
    year = raw.get("year")
    if not year:
        m = re.search(r"published in .*?(\d{4})", raw.get("summary_line") or "")
        year = int(m.group(1)) if m else None
    if not year and isinstance(card.get("year"), int):
        year = card["year"]
    awards = [raw["award"]] if raw.get("award") else []
    a = award_from_collection(raw.get("source_collection"))
    if a:
        awards.append(a)
    images = as_list(raw.get("images")) or as_list(raw.get("og_image"))
    return {
        "sourceKey": f"{source}:{slug}",
        "source": source,
        "title": raw.get("title") or slug,
        "brand": raw.get("brand") or "",
        "agency": raw.get("agency") or "",
        "year": year,
        "country": ", ".join(as_list(raw.get("country"))),
        "region": ", ".join(as_list(raw.get("region"))),
        "industries": as_list(raw.get("industries")) or as_list(card.get("industry")),
        "channels": as_list(raw.get("medium_types")),
        "awards": awards,
        "category": raw.get("category") or "",
        "description": raw.get("description") or raw.get("summary_line") or "",
        "idea": {
            "idea": card.get("idea", ""),
            "insight": card.get("insight", ""),
            "abstractIdea": card.get("abstract_idea", ""),
            "mechanics": as_list(card.get("mechanics")),
            "strategicRole": card.get("strategic_role", ""),
            "tone": ", ".join(as_list(card.get("tone"))),
            "themes": as_list(card.get("themes")),
            "results": card.get("results", ""),
        },
        "images": images,
        "videos": as_list(raw.get("videos")),
        "credits": raw.get("credits_text") or "",
        "sourceUrl": raw.get("url"),
    }


cache_path = os.path.join(D, "emb_cache.json")
cache = json.load(open(cache_path)) if os.path.exists(cache_path) else {}
done = set()
for src in ("adsoftheworld", "100wattaren", "guldagget", "contentawards"):
    try:
        done |= set(call(f"/api/campaigns/keys?source={src}")["keys"])
    except Exception as e:
        print("keys failed", src, e)

jobs = []
RAW = os.environ.get("RAW") or os.path.join(D, "raw2") if os.path.isdir(os.path.join(D, "raw2")) else os.path.join(D, "raw")
for fn in sorted(os.listdir(RAW)):
    cp = os.path.join(D, "cards", fn)
    if not fn.endswith(".json") or not os.path.exists(cp):
        continue
    raw = json.load(open(os.path.join(RAW, fn)))
    c = to_campaign(raw, json.load(open(cp)))
    if c["sourceKey"] in done:
        continue
    body = {"campaign": c}
    v1, v2 = cache.get(f"card:{raw['slug']}"), cache.get(f"abstract:{raw['slug']}")
    if v1 and v2:
        body["vectors"] = {"card": v1[:1536], "abstract": v2[:1536]}
    jobs.append(body)


def run(b):
    try:
        return call("/api/campaigns/import", b), None
    except Exception as e:
        return None, f"{b['campaign']['sourceKey']}: {e}"


ok = 0
with cf.ThreadPoolExecutor(4) as ex:
    for res, err in ex.map(run, jobs):
        if err:
            print(err)
        else:
            ok += 1
print(f"imported {ok}/{len(jobs)} (skipped {len(done)} already there)")
