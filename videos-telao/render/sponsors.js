// Apoiadores: logos, QR codes para o Instagram e os elementos que os mostram.
// Para trocar uma logo, substitua o PNG em assets/logos/ (fundo transparente, logo colorida para fundo branco).
const SPONSORS = [
  { name: 'Ademicon Campo Grande', logo: 'ademicon.png', qr: 'ademicon.png', handle: '@ademicon.rio.campogrande' },
  { name: 'Aliance Brasil', logo: 'aliance_color.png', qr: 'aliance.png', handle: '@aliancebrasil' },
  { name: 'Sorriso Smart', logo: 'sorriso.png', qr: 'sorriso.png', handle: '@clinicasorrisosmart' },
];
const SP = { qrRects: [] };

async function loadSponsors() {
  const load = src => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  for (const s of SPONSORS) {
    s.img = await load('../assets/logos/' + s.logo);
    s.qrImg = await load('../assets/qr/' + s.qr);
  }
}

function spFitLogo(ctx, img, cx, cy, maxW, maxH, alpha = 1) {
  if (!img) return;
  const s = Math.min(maxW / img.width, maxH / img.height), w = img.width * s, h = img.height * s;
  ctx.save(); ctx.globalAlpha *= alpha; ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h); ctx.restore();
}

function spWppIcon(ctx, x, y, s) {
  ctx.save(); ctx.fillStyle = '#25d366'; ctx.beginPath(); ctx.roundRect(x - s / 2, y - s / 2, s, s, s * .28); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = s * .07; ctx.beginPath(); ctx.arc(x, y - s * .02, s * .3, Math.PI * 0.75, Math.PI * 2.62); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(x - s * .24, y + s * .17); ctx.lineTo(x - s * .32, y + s * .34); ctx.lineTo(x - s * .12, y + s * .27); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x, y - s * .02, s * .1, s * .14, -0.6, 0, 7); ctx.fill(); ctx.restore();
}
function spWebIcon(ctx, x, y, s) {
  ctx.save(); ctx.fillStyle = '#111'; ctx.beginPath(); ctx.roundRect(x - s / 2, y - s / 2, s, s, s * .28); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = s * .06; const r = s * .3;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(x, y, r * .45, r, 0, 0, 7); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.stroke(); ctx.restore();
}
function spIgIcon(ctx, x, y, s) {
  const g = ctx.createLinearGradient(x - s / 2, y + s / 2, x + s / 2, y - s / 2);
  g.addColorStop(0, '#feda75'); g.addColorStop(.35, '#fa7e1e'); g.addColorStop(.6, '#d62976'); g.addColorStop(.85, '#962fbf'); g.addColorStop(1, '#4f5bd5');
  ctx.save(); ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x - s / 2, y - s / 2, s, s, s * .28); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = s * .08;
  ctx.beginPath(); ctx.roundRect(x - s * .32, y - s * .32, s * .64, s * .64, s * .18); ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, s * .15, 0, 7); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + s * .19, y - s * .19, s * .045, 0, 7); ctx.fill(); ctx.restore();
}

// Cartão branco: logo, QR grande e @ do Instagram. k = entrada (0..1).
function spCard(ctx, s, cx, cy, k, accent, cw = 540, ch = 800) {
  if (k <= 0) return;
  const kb = Math.min(1, k < 1 ? (1 + 2.9 * Math.pow(k - 1, 3) + 1.9 * Math.pow(k - 1, 2)) : 1);
  const settle = k >= 1;
  ctx.save();
  ctx.translate(cx, cy + (1 - Math.min(1, k * 1.4)) * 500);
  if (!settle) ctx.rotate((1 - k) * 0.25);
  ctx.scale(kb, kb);
  const x0 = -cw / 2, y0 = -ch / 2;
  ctx.fillStyle = accent; ctx.fillRect(x0 + 18, y0 + 18, cw, ch);           // bloco de cor deslocado
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(x0, y0, cw, ch, 22); ctx.fill();
  if (s.title) {
    ctx.fillStyle = '#000'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    s.title.forEach((ln, i) => { let f = 66; ctx.font = `${f}px Anton`;
      while (ctx.measureText(ln).width > cw - 70 && f > 30) { f -= 2; ctx.font = `${f}px Anton`; }
      ctx.fillText(ln, 0, y0 + 75 + i * 78); });
  } else spFitLogo(ctx, s.img, 0, y0 + 108, cw - 90, 170);
  const q = cw - 90, qy = y0 + 215;
  ctx.fillStyle = '#000'; ctx.fillRect(x0 + 40, qy - 10, cw - 80, 3);
  ctx.imageSmoothingEnabled = false; ctx.drawImage(s.qrImg, -q / 2, qy, q, q); ctx.imageSmoothingEnabled = true;
  // @ do Instagram, ajustado para caber
  let fs = 50; ctx.font = `${fs}px Bebas`;
  while (ctx.measureText(s.handle).width > cw - 130 && fs > 28) { fs -= 2; ctx.font = `${fs}px Bebas`; }
  const tw = ctx.measureText(s.handle).width, iy = y0 + ch - 50;
  ({ web: spWebIcon, wpp: spWppIcon }[s.icon] || spIgIcon)(ctx, -tw / 2 - 30, iy, 46);
  ctx.fillStyle = '#000'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(s.handle, -tw / 2 + 4, iy + 3);
  ctx.restore();
  if (settle) SP.qrRects.push({ s, x: cx - q / 2, y: cy + qy, q });
}

// Tela inteira de apoiadores com os 3 QR codes.
function spWall(ctx, t, T0, accent, W, H) {
  const lt = t - T0;
  // título
  const k0 = Math.max(0, Math.min(1, lt / 0.3)), e0 = 1 - Math.pow(1 - k0, 3);
  ctx.save(); ctx.globalAlpha = e0; ctx.translate(W / 2, 105);
  ctx.font = '120px Anton'; const tw = ctx.measureText('APOIO').width;
  ctx.fillStyle = accent; ctx.fillRect(-tw / 2 - 40, -72, tw + 80, 144);
  ctx.fillStyle = '#000'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('APOIO', 0, 8);
  ctx.font = '52px Marker'; ctx.fillStyle = '#fff'; ctx.textAlign = 'left';
  ctx.fillText('aponte a câmera e siga!', tw / 2 + 80, 10);
  ctx.textAlign = 'right'; ctx.font = '56px Bebas'; ctx.letterSpacing = '6px';
  ctx.fillText('QUEM FORTALECE A CREW', -tw / 2 - 80, 8); ctx.letterSpacing = '0px';
  ctx.restore();
  // cartões
  SP.qrRects = [];
  const xs = [W / 2 - 610, W / 2, W / 2 + 610];
  SPONSORS.forEach((s, i) => {
    const k = Math.max(0, Math.min(1, (lt - 0.25 - i * 0.18) / 0.5));
    spCard(ctx, s, xs[i], 615, k, accent, 540, 800);
  });
}

// Depois do grão: redesenha os QR codes limpos, para a leitura ficar perfeita.
function spRedrawQRs(ctx) {
  ctx.save(); ctx.imageSmoothingEnabled = false;
  for (const r of SP.qrRects) { ctx.fillStyle = '#fff'; ctx.fillRect(r.x, r.y, r.q, r.q); ctx.drawImage(r.s.qrImg, r.x, r.y, r.q, r.q); }
  ctx.restore(); SP.qrRects = [];
}

// Selo de canto que alterna os apoiadores.
function spBug(ctx, t, x, y, alpha, period = 2.2) {
  if (alpha <= 0) return;
  const n = SPONSORS.length, i = Math.floor(t / period) % n, f = (t % period) / period;
  const w = 340, h = 150;
  ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y);
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 16); ctx.fill();
  ctx.fillStyle = '#000'; ctx.fillRect(-w / 2, -h / 2 - 40, 130, 40);
  ctx.fillStyle = '#fff'; ctx.font = '32px Bebas'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.letterSpacing = '5px'; ctx.fillText('APOIO', -w / 2 + 67, -h / 2 - 18); ctx.letterSpacing = '0px';
  // troca com deslize
  const inK = Math.min(1, f / 0.12), outK = Math.max(0, (f - 0.88) / 0.12);
  const dy = (1 - (1 - Math.pow(1 - inK, 3))) * 40 - outK * 40;
  ctx.beginPath(); ctx.rect(-w / 2, -h / 2, w, h); ctx.clip();
  spFitLogo(ctx, SPONSORS[i].img, 0, dy, w - 50, h - 36, 1 - outK);
  ctx.restore();
}

// Faixa branca com as 3 logos.
function spStrip(ctx, W, y, h, alpha = 1) {
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, y, W, h);
  ctx.fillStyle = '#000'; ctx.font = '44px Bebas'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.letterSpacing = '8px'; ctx.fillText('APOIO', 90, y + h / 2 + 3); ctx.letterSpacing = '0px';
  const x0 = 360, span = W - x0 - 80, cell = span / SPONSORS.length;
  SPONSORS.forEach((s, i) => {
    spFitLogo(ctx, s.img, x0 + cell * (i + 0.5), y + h / 2, cell - 90, h - 50);
    if (i > 0) { ctx.fillStyle = '#ddd'; ctx.fillRect(x0 + cell * i - 1, y + 30, 2, h - 60); }
  });
  ctx.restore();
}
