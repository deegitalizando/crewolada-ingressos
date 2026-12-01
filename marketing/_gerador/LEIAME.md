# Gerador das artes da campanha

Scripts que geraram as artes e os reels da pasta "Campanha Pre-Reveillon 19-12". Para mudar um texto ou um preço e gerar tudo de novo:

```bash
cd marketing/_gerador/gen
OUT="../../Campanha Pre-Reveillon 19-12" node images.js   # artes PNG (feed, stories, capas, overlays)
OUT="../../Campanha Pre-Reveillon 19-12" node reels.js    # reels MP4 (precisa de ffmpeg)
OUT="../../Campanha Pre-Reveillon 19-12" python3 docs.py  # roteiros e legendas
```

Precisa do Playwright (`npm i playwright`) e do ffmpeg. Fontes: Anton, Permanent Marker, Archivo Black e Bebas Neue (Google Fonts, licença OFL).
