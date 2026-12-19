# Vídeos para o telão – Crewolada

Vídeos de 20s, 1920x1080, 30fps, sem som, em loop. Um por DJ, com a logo do DJ, da Crewolada e da Aliance Brasil (apoio).

- `assets/logos/`: logos com fundo removido (`render/prep_logos.py` gera a partir dos originais em `assets/`)
- `assets/fotos/`: fotos reais das edições, tiradas do Instagram @festacrewolada
- `render/video.html`: a animação (canvas). Abra com `?dj=marcio|manocris|blayd|dee&t=9` para ver um quadro
- `render/render.js`: renderiza com Playwright + ffmpeg

- `render/qr.html`: vídeos com QR code (`?dj=aliance` ou `?dj=crewolada`). Render: `node render.js aliance ../saida/aliance_instagram_qr.mp4 x qr.html`

```bash
cd videos-telao/render
node render.js dee ../saida/crewolada_dj_dee.mp4
```
