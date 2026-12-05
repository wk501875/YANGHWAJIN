# public/tov 대신 Supabase 비공개 보관함 'tov'에 올려요. 키는 환경변수로만: SK (service_role), URL (https://<ref>.supabase.co)
import os, sys, urllib.request
SRC = sys.argv[1]; SK = os.environ['SK']; URL = os.environ['URL'].rstrip('/')
op = urllib.request.build_opener(urllib.request.ProxyHandler())
n = 0
for root, _, files in os.walk(SRC):
    for f in sorted(files):
        if not f.endswith('.json'): continue
        path = os.path.relpath(os.path.join(root, f), SRC).replace(os.sep, '/')
        body = open(os.path.join(root, f), 'rb').read()
        rq = urllib.request.Request(f'{URL}/storage/v1/object/tov/{path}', body, method='POST', headers={
            'Authorization': f'Bearer {SK}', 'apikey': SK, 'Content-Type': 'application/json', 'x-upsert': 'true', 'Cache-Control': 'max-age=3600'})
        op.open(rq, timeout=60).read(); n += 1
print('uploaded', n)
