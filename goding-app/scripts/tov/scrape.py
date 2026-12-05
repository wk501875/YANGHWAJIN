# 토브성경 원본 수집 (한 요청씩 1.5초 간격, 이미 받은 건 건너뜀). 로그인 코드는 환경변수 H에서만 읽고 어디에도 쓰지 않음.
import os, sys, time, json, urllib.request, urllib.parse
OUT = sys.argv[1]
CH = [50,40,27,36,34,24,21,4,31,24,22,25,29,36,10,13,10,42,150,31,12,8,66,52,5,48,12,14,3,9,1,4,7,3,3,3,2,14,4,28,16,24,21,28,16,16,13,6,6,4,4,5,3,6,4,3,1,13,5,5,3,5,1,1,1,22]
cookie = 'hash=%s; c_churchid=86' % os.environ['H']
op = urllib.request.build_opener(urllib.request.ProxyHandler())
def post(data):
    for t in range(4):
        try:
            rq = urllib.request.Request('https://bible.jbch.org/inc/process.php', urllib.parse.urlencode(data).encode(), {'Cookie': cookie, 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Mozilla/5.0'})
            r = op.open(rq, timeout=40).read().decode('utf-8', 'replace')
            time.sleep(1.5)
            if '@@ok@@' in r: return r
            if r.startswith('@@@@'): return r  # 설교 없는 장: 빈 응답도 정상
            print('not ok', data, r[:80], flush=True)
        except Exception as e:
            print('err', data, type(e).__name__, flush=True)
        time.sleep(5 * (t + 1))
    return None
def save(path, txt):
    if txt is None: return
    with open(path + '.tmp', 'w') as f: f.write(txt)
    os.replace(path + '.tmp', path)
for b in range(1, 67):
    p = f'{OUT}/guide/{b:02d}.html'
    if not os.path.exists(p): save(p, post({'mode': 'loadBookguide', 'book': b, 'chapter': 1}))
    for c in range(1, CH[b-1] + 1):
        code = f'{b:02d}{c:03d}001'
        p = f'{OUT}/desc/{b:02d}{c:03d}.html'
        if not os.path.exists(p): save(p, post({'mode': 'loadDescript', 'book': b, 'chapter': c, 'code': code, 'seq': '', 'optionView': 2}))
        if not os.path.exists(p): continue
        parts = open(p).read().split('@@')
        bc, ec = parts[8], parts[9]
        q = f'{OUT}/sermon/{b:02d}{c:03d}.html'
        if not os.path.exists(q): save(q, post({'mode': 'loadSermon', 'bcode': bc, 'ecode': ec}))
    print('book', b, 'done', flush=True)
print('ALL DONE', flush=True)
