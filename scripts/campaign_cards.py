"""Extract an idea card per campaign with Gemini Flash via OpenRouter.
Usage: python3 extract.py RAW_DIR OUT_DIR
"""
import json, os, sys, concurrent.futures as cf, urllib.request

RAW, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
MODEL = "google/gemini-3.8-flash"

MECHANICS = [
    "stunt", "product innovation", "packaging", "data-driven", "social experiment",
    "interactive tech", "gaming", "collaboration", "cause activism", "utility service",
    "newsjacking", "user-generated", "community", "film storytelling", "visual metaphor",
    "copy-led", "humour parody", "documentary", "music", "media placement hack",
    "sponsorship activation", "retail experience", "loyalty promo", "brand world",
]

PROMPT = f"""You are a senior strategist cataloguing advertising campaigns for an idea library.
Read the campaign below and return ONLY JSON with these keys:
- insight: the human or cultural truth the work starts from (1 sentence, no brand names)
- idea: the creative idea in one line (max 20 words)
- abstract_idea: 2 sentences describing the idea so it could apply to ANY brand, category or channel. No brand, product, country or medium names. Describe the mechanism and the emotional/strategic move.
- mechanics: 1-3 from this list: {MECHANICS}
- strategic_role: one of launch, repositioning, purpose, awareness, behaviour change, promo/sales, recruitment, fundraising, loyalty, reputation
- tone: 1-3 words (e.g. deadpan, warm, provocative, playful)
- themes: 3-6 lowercase topic tags (e.g. loneliness, gender equality, gaming culture)
- results: claimed results in one short line, or "" if none
- year: the year the campaign launched if the text states or clearly implies it (e.g. "2024 Clio Gold" -> 2024), else null
"""


def call(messages):
    body = json.dumps({"model": MODEL, "messages": messages,
                       "response_format": {"type": "json_object"}, "temperature": 0.2}).encode()
    req = urllib.request.Request("https://openrouter.ai/api/v1/chat/completions", data=body,
                                 headers={"Authorization": "Bearer sk-or-dummy",
                                          "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read())


def one(fn):
    slug = fn[:-5]
    out = os.path.join(OUT, fn)
    if os.path.exists(out):
        return slug, "skip", 0
    c = json.load(open(os.path.join(RAW, fn)))
    text = (f"Title: {c.get('title')}\nBrand: {c.get('brand')}\nAgency: {c.get('agency')}\n"
            f"Country: {c.get('country')}\nMedia: {c.get('medium_types')}\nIndustries: {c.get('industries')}\n\n"
            f"Collection: {c.get('source_collection')}\n\n{c.get('description','')}\n\n{c.get('summary_line','')}")[:8000]
    content = [{"type": "text", "text": PROMPT + "\n\nCAMPAIGN:\n" + text}]
    for u in (c.get("images") or [])[:2]:
        content.append({"type": "image_url", "image_url": {"url": u}})
    for attempt in range(3):
        try:
            r = call([{"role": "user", "content": content}])
            card = json.loads(r["choices"][0]["message"]["content"])
            cost = r.get("usage", {}).get("cost", 0)
            json.dump(card, open(out, "w"), ensure_ascii=False, indent=1)
            return slug, "ok", cost
        except Exception as e:  # retry without images once (image fetch failures)
            err = str(e)
            content = content[:1]
    return slug, "fail " + err[:120], 0


files = sorted(f for f in os.listdir(RAW) if f.endswith(".json"))
total = 0
with cf.ThreadPoolExecutor(8) as ex:
    for slug, st, cost in ex.map(one, files):
        total += cost or 0
        if st != "ok":
            print(slug, st)
print(f"done {len(files)} files, cost ${total:.4f}")
