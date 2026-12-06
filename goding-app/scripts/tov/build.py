# 토브성경 원본(raw) → 앱이 바로 쓰는 깔끔한 JSON (public/tov/)
import json, os, re, sys, html
RAW, DIC, KOR, OUT = sys.argv[1:5]
os.makedirs(f'{OUT}/chapters', exist_ok=True); os.makedirs(f'{OUT}/dic', exist_ok=True)

def text(s):
    s = re.sub(r'\s+', ' ', s or '')  # 원본 줄바꿈은 HTML에서 의미 없음
    s = re.sub(r'<br\s*/?>', '\n', s)
    s = re.sub(r'</(div|p|li)>', '\n', s)
    s = re.sub(r'<[^>]+>', '', s)
    s = html.unescape(s).replace('\r', '')
    s = re.sub(r'[ \t ]+', ' ', s)
    s = re.sub(r' *\n *', '\n', s)
    return re.sub(r'\n{3,}', '\n\n', s).strip()

def media(block):
    yt = re.search(r"youtube\.com/embed/([\w-]{6,})", block)
    mp4 = re.search(r"loadMedia_mp4\('[^']*', '([^']+)'\)", block)
    mp3 = re.search(r"loadMedia_mp3\('[^']*', '((?:https?)://[^']+)'\)", block)
    out = {}
    if yt: out['youtube'] = yt.group(1)
    elif mp4 and mp4.group(1).startswith('http'): out['video'] = mp4.group(1)
    if mp3: out['audio'] = mp3.group(1)
    return out

def ymd(s):
    m = re.match(r'(\d{2})\.(\d{1,2})\.(\d{1,2})', s.strip())
    if not m: return None
    y = int(m.group(1)); y += 2000 if y < 50 else 1900
    return f'{y:04d}-{int(m.group(2)):02d}-{int(m.group(3)):02d}'

def sermons(raw):
    out = []
    for blk in re.split(r"<div class='sermon_post'>", raw)[1:]:
        t = re.search(r"<div class='title'>(.*?)</div>", blk, re.S)
        infos = re.findall(r"<div class='info'>(.*?)</div>", blk, re.S)
        sid = re.search(r"mediabox btn-group' id='(\d+)'", blk)
        if not t: continue
        it = {'id': int(sid.group(1)) if sid else None, 'ref': text(t.group(1))}
        for raw_i in infos:
            a = text(raw_i)
            m = re.match(r'(\d{2})년 (\d{1,2})월 (\d{1,2})일$', a)
            if m: it['date'] = ymd(f'{m[1]}.{m[2]}.{m[3]}'); continue
            d = ymd(a.split(' ', 1)[0])
            if d:
                it['date'] = d
                if ' ' in a: it['speaker'] = a.split(' ', 1)[1].strip()
                continue
            if a.endswith('목사') or a.endswith('선교사') or a.endswith('전도사'):
                it['speaker'] = a; continue
            title, _, kind = a.rpartition(' • ')
            it['title'] = title or a
            if title and kind: it['kind'] = kind
        it.update(media(blk))
        if it.get('youtube') or it.get('video') or it.get('audio'): out.append(it)
    return out

labels = {int(l['book']): l for l in json.load(open(KOR))['labels']}
books, stats = [], {'chapters': 0, 'titles': 0, 'tags': 0, 'sermons': 0}
for b in range(1, 67):
    L = labels[b]; n = int(L['last_chapter'])
    bk = {'book': b, 'name': L['long_label'], 'short': L['short_label'], 'testament': L['testament'], 'section': L['section'], 'chapters': n}
    gp = f'{RAW}/guide/{b:02d}.html'
    if os.path.exists(gp):
        g = open(gp).read()
        bk['guide'] = [{'title': text(t), 'text': text(d)} for t, d in re.findall(r"<div class='guide_post'>\s*<div class='title'>(.*?)</div>\s*<div class='descript'>(.*?)</div>\s*<div class='addfile'>", g, re.S) if text(d) not in ('', '-')]
        lec = sermons(g)
        if lec: bk['lectures'] = lec
    chs = []
    for c in range(1, n + 1):
        dp = f'{RAW}/desc/{b:02d}{c:03d}.html'
        if not os.path.exists(dp): continue
        d = open(dp).read().split('@@')[2]
        heads = []
        for code, t in re.findall(r"<div class='bible_comment com_(\d{8})'>(.*?)</div>", d, re.S):
            refs = [{'text': text(rt), 'code': rc} for rc, rt in re.findall(r'<a class="link_descript" tar="(\d{8})">(.*?)</a>', t, re.S)]
            h = {'v': int(code[-3:]), 'text': text(re.sub(r'<a class="link_descript".*?</a>', '', t, flags=re.S))}
            if refs: h['refs'] = refs  # 같은 내용이 나오는 다른 본문 (예: 눅 3:23-38)
            if h['text']: heads.append(h)
        tags = {}
        for code, t in re.findall(r"<div class='tags[^']*' data-code='(\d{8})'>(.*?)</div>", d, re.S):
            ws = [w.strip() for w in html.unescape(t).split(',') if w.strip()]
            if ws: tags[str(int(code[-3:]))] = ws
        ch = {'c': c}
        if heads: ch['title'] = heads[0]['text']; ch['headings'] = heads
        if tags: ch['tags'] = tags
        sp = f'{RAW}/sermon/{b:02d}{c:03d}.html'
        if os.path.exists(sp):
            sm = sermons(open(sp).read())
            if sm: ch['sermons'] = sm
        chs.append(ch)
        stats['chapters'] += 1; stats['titles'] += bool(heads); stats['tags'] += sum(map(len, tags.values())); stats['sermons'] += len(ch.get('sermons', []))
    if chs:
        json.dump({'book': b, 'name': bk['name'], 'chapters': chs}, open(f'{OUT}/chapters/{b:02d}.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    books.append(bk)
json.dump(books, open(f'{OUT}/books.json', 'w'), ensure_ascii=False, separators=(',', ':'))

def short(t):
    # 구절 아래에 보여 줄 한 줄 요약: 첫 문장 (번호 '1. '는 빼고, 70자까지)
    t = re.sub(r'^\d+\.\s*', '', t.split('\n')[0].strip())
    m = re.match(r'(.+?(?:[다요음함임]|[다요음함임]\([^)]*\))\.)(\s|$)', t)
    s = m.group(1) if m else t
    return s if len(s) <= 70 else s[:68].rstrip() + '…'

# 사전: 목록(index.json) + 본문은 id 100개씩 묶음(dic/NN.json)
ents = json.load(open(DIC))['entries']
index, buckets = [], {}
for e in ents:
    i = int(e['id']); w = e['word'].strip()
    row = {'id': i, 'word': w}
    for k, src in (('eng', 'word_eng1'), ('eng2', 'word_eng2'), ('hanja', 'word_cha')):
        v = (e.get(src) or '').strip()
        if v: row[k] = v
    index.append(row)
    t = text(e['descript'])
    buckets.setdefault(i // 100, {})[str(i)] = t
    row['s'] = short(t)
index.sort(key=lambda r: (r['word'], r['id']))
json.dump(index, open(f'{OUT}/dic/index.json', 'w'), ensure_ascii=False, separators=(',', ':'))
for k, v in buckets.items():
    json.dump(v, open(f'{OUT}/dic/{k:03d}.json', 'w'), ensure_ascii=False, separators=(',', ':'))
stats['dictionary'] = len(index)
print(json.dumps(stats, ensure_ascii=False))
