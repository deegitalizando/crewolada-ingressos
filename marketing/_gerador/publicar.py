#!/usr/bin/env python3
"""Publica um post ou carrossel no Instagram @festacrewolada pela Graph API.

Uso: python3 publicar.py legenda.txt URL1 [URL2 ...]
     python3 publicar.py --reel legenda.txt URL_DO_MP4 [URL_DA_CAPA]
     python3 publicar.py --story URL_DA_IMAGEM_9x16   (story sem legenda; stickers não são suportados pela API)
As imagens precisam estar num link público em JPEG (ex.: https://crewolada.com/midia/campanha/...).
O token da página vai no cabeçalho Authorization (injetado pelo ambiente); não fica no código.
"""
import json, ssl, sys, time, urllib.parse, urllib.request

IG = '17841400092256888'  # @festacrewolada
G = 'https://graph.facebook.com/v21.0/'
CA = '/root/.ccr/ca-bundle.crt'
CTX = ssl.create_default_context(cafile=CA)


def call(method, path, **params):
    data = urllib.parse.urlencode(params).encode() if method == 'POST' else None
    url = G + path + ('' if method == 'POST' else '?' + urllib.parse.urlencode(params))
    req = urllib.request.Request(url, data=data, method=method)
    try:
        with urllib.request.urlopen(req, context=CTX, timeout=120) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        raise SystemExit(f'ERRO {path}: {e.read().decode()[:500]}')


def wait_ready(cid):
    for _ in range(90):
        st = call('GET', cid, fields='status_code,status').get('status_code')
        if st == 'FINISHED':
            return
        if st == 'ERROR':
            raise SystemExit(f'ERRO no container {cid}: {call("GET", cid, fields="status")}')
        time.sleep(4)
    raise SystemExit(f'container {cid} não ficou pronto')


def main():
    args = sys.argv[1:]
    if args[0] == '--story':
        cid = call('POST', f'{IG}/media', media_type='STORIES', image_url=args[1])['id']
        return finish(cid)
    reel = args[0] == '--reel'
    if reel:
        args = args[1:]
    caption = open(args[0], encoding='utf-8').read().strip()
    urls = args[1:]
    if reel:
        extra = {'cover_url': urls[1]} if len(urls) > 1 else {}
        cid = call('POST', f'{IG}/media', media_type='REELS', video_url=urls[0], caption=caption, share_to_feed='true', **extra)['id']
    elif len(urls) == 1:
        cid = call('POST', f'{IG}/media', image_url=urls[0], caption=caption)['id']
    else:
        kids = []
        for u in urls:
            k = call('POST', f'{IG}/media', image_url=u, is_carousel_item='true')['id']
            kids.append(k)
        for k in kids:
            wait_ready(k)
        cid = call('POST', f'{IG}/media', media_type='CAROUSEL', children=','.join(kids), caption=caption)['id']
    finish(cid)


def finish(cid):
    wait_ready(cid)
    for tent in range(12):
        try:
            mid = call('POST', f'{IG}/media_publish', creation_id=cid)['id']
            break
        except SystemExit as e:
            if '2207027' not in str(e) or tent == 11:
                raise
            time.sleep(10)
    info = call('GET', mid, fields='permalink,timestamp')
    print('PUBLICADO', mid, info.get('permalink'), info.get('timestamp'))


if __name__ == '__main__':
    main()
