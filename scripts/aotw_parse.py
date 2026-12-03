"""Parse a Firecrawl rawHtml blob of an Ads of the World campaign page into the raw campaign JSON.
Usage: python3 parse.py BLOB_JSON OUT_DIR COLLECTION AWARD(0/1)"""
import json, re, sys, os, html as H
from bs4 import BeautifulSoup

def parse(blob, collection, award):
    d = json.load(open(blob))
    h = d['rawHtml']; md = d.get('metadata', {})
    url = md.get('sourceURL') or md.get('url')
    slug = url.rstrip('/').split('/campaigns/')[-1]
    s = BeautifulSoup(h, 'html.parser')
    h1 = s.find('h1')
    title = h1.get_text(' ', strip=True) if h1 else (md.get('ogTitle') or '').split(' • ')[0]
    labels = {}
    for t in s.find_all('p', class_='text-grey'):
        k = t.get_text(strip=True)
        if k in ('Description', 'Credits', 'Categories') and k not in labels:
            labels[k] = t
    desc = ''
    if 'Description' in labels:
        nx = labels['Description'].find_next_sibling()
        if nx: desc = '\n\n'.join(p.get_text(' ', strip=True) for p in nx.find_all('p')) or nx.get_text('\n', strip=True)
    if not desc: desc = md.get('ogDescription') or md.get('description') or ''
    credits = ''
    if 'Credits' in labels:
        nx = labels['Credits'].find_next_sibling()
        if nx: credits = nx.get_text('\n', strip=True)[:1500]
    cats = {'countries': [], 'regions': [], 'medium_types': [], 'industries': []}
    scope = labels['Categories'].parent if 'Categories' in labels else s
    for a in scope.find_all('a', href=True):
        m = re.search(r'/(countries|regions|medium_types|industries)/', a['href'])
        if m:
            v = a.get_text(' ', strip=True)
            if v and v not in cats[m.group(1)]: cats[m.group(1)].append(v)
    brand = agency = ''
    for a in s.find_all('a', href=True):
        if not brand and '/brands/' in a['href'] and a.get_text(strip=True): brand = a.get_text(' ', strip=True)
        if not agency and '/agencies/' in a['href'] and a.get_text(strip=True): agency = a.get_text(' ', strip=True)
        if brand and agency: break
    # media region: between the title and the Description label
    a0 = h.find(str(h1)[:60]) if h1 else 0
    a1 = h.find('>Description<', max(a0, 0))
    region = h[max(a0, 0): a1 if a1 > 0 else len(h)]
    imgs = []
    for u in re.findall(r'https://image\.adsoftheworld\.com/[a-z0-9]{20,}', region):
        if u not in imgs: imgs.append(u)
    vids = []
    for u in re.findall(r'https://video\.adsoftheworld\.com/[^"\'\s<>]+?\.(?:mp4|webm|mov)', region):
        if u not in vids: vids.append(u)
    for yid in re.findall(r'youtube(?:-nocookie)?\.com/embed/([\w-]{11})', region):
        u = f'https://www.youtube.com/watch?v={yid}'
        if u not in vids: vids.append(u)
    for vid in re.findall(r'player\.vimeo\.com/video/(\d+)', region):
        u = f'https://vimeo.com/{vid}'
        if u not in vids: vids.append(u)
    summary = ''
    m = re.search(r'This\s+\w+\s+campaign titled[^<]{0,600}', h)
    if m: summary = H.unescape(m.group(0)).strip()
    year = None
    y = re.search(r'published in .*?(\d{4})', summary) or re.search(r'"uploadDate"\s*:\s*"(\d{4})', h)
    if y: year = int(y.group(1))
    return {
        'url': url, 'year': year, 'slug': slug, 'title': title, 'brand': brand, 'agency': agency,
        'description': desc, 'summary_line': summary,
        'country': ', '.join(cats['countries']), 'region': ', '.join(cats['regions']),
        'medium_types': cats['medium_types'], 'industries': cats['industries'],
        'images': imgs[:12], 'videos': vids, 'og_image': md.get('ogImage') or '',
        'credits_text': credits, 'source_collection': collection, 'award': bool(int(award)),
    }

if __name__ == '__main__':
    blob, out, col, aw = sys.argv[1:5]
    c = parse(blob, col, aw)
    p = os.path.join(out, c['slug'] + '.json')
    json.dump(c, open(p, 'w'), ensure_ascii=False, indent=1)
    print(c['slug'], len(c['description']), len(c['images']), len(c['videos']), c['brand'], '|', c['agency'], '|', c['country'], c['industries'])
