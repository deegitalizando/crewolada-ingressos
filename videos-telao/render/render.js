// Renderiza os vídeos quadro a quadro com Playwright + ffmpeg.
// Uso: node render.js <dj> [saida.mp4] | node render.js <dj> --stills 1,4,9
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MIME = { '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.js': 'text/javascript' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});

(async () => {
  const dj = process.argv[2] || 'marcio';
  const page_ = process.argv[5] || 'video.html';
  await new Promise(r => server.listen(0, r));
  const port = server.address().port;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('console', m => console.log('[page]', m.text()));
  page.on('pageerror', e => console.log('[err]', e.message));
  await page.goto(`http://localhost:${port}/render/${page_}?dj=${dj}`);
  await page.evaluate(() => window.ready);
  const { DUR, FPS } = await page.evaluate(() => window.META);

  if (process.argv[3] === '--stills') {
    const times = process.argv[4].split(',').map(Number);
    for (const t of times) {
      const url = await page.evaluate(t => window.renderFrame(t, 0.9), t);
      fs.writeFileSync(path.join(ROOT, 'render', `still_${dj}_${t}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
    }
  } else {
    const out = process.argv[3] || path.join(ROOT, 'saida', `${dj}.mp4`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', out], { stdio: ['pipe', 'inherit', 'inherit'] });
    const N = Math.round(DUR * FPS);
    for (let f = 0; f < N; f++) {
      const url = await page.evaluate(t => window.renderFrame(t, 0.95), f / FPS);
      const buf = Buffer.from(url.split(',')[1], 'base64');
      if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
      if (f % 60 === 0) console.log(dj, f, '/', N);
    }
    ff.stdin.end();
    await new Promise(r => ff.on('close', r));
    console.log('pronto', out);
  }
  await browser.close();
  server.close();
})();
