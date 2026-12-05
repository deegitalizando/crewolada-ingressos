// Carrossel 05/12: 18 anos em 7 fotos (base: carrossel 03/12 v2) — mesmo visual do reel final (preto/osso/mostarda, fotos em duotone, HUD editorial).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { CSS, NOISE } = require('./base');

const OUT = process.env.OUT;
const W = 1080, H = 1350, N = 8;

const bgph = (n, pos = 'center', extra = '') => `<div class="bgph" style="background-image:url(foto${n}.jpg);background-position:${pos};${extra}"></div><div class="duo"></div><div class="shade"></div>`;
const print = (src, x, y, w, r, cap = '') => `<div class="print" style="left:${x}px;top:${y}px;width:${w}px;transform:rotate(${r}deg)"><img src="${src}">${cap ? `<div class="cap">${cap}</div>` : ''}</div>`;
const hud = (i, left = 'CREWOLADA — PRÉ-RÉVEILLON', bl = 'SÁB 19.12 · 22H', br = 'BANGU A.C.') => `
  <div class="hud">
    <div class="c tlc">${left}</div><div class="c trc">${String(i).padStart(2, '0')} / ${String(N).padStart(2, '0')}</div>
    <div class="c blc">${bl}</div><div class="c brc">${br}</div>
    <div class="mark" style="left:40px;top:40px;border-width:2px 0 0 2px"></div><div class="mark" style="right:40px;top:40px;border-width:2px 2px 0 0"></div>
    <div class="mark" style="left:40px;bottom:40px;border-width:0 0 2px 2px"></div><div class="mark" style="right:40px;bottom:40px;border-width:0 2px 2px 0"></div>
  </div>`;
const motivo = (n) => `<div class="lab" style="position:absolute;left:90px;top:150px;z-index:3">MOTIVO ${n} DE 5</div>
  <div class="rule" style="top:200px"></div>`;
const next = (txt = 'arrasta →') => `<div class="next">${txt}</div>`;

const ano = (i, foto, pos, year, t1, body, cls = 'ink') => [`0${i}_${year.replace(/\W/g, '')}.png`, cls, `
    <div class="frame" style="background-image:url(banco/${foto}.jpg);background-position:${pos}"></div><div class="fshade"></div>
    <div class="t a mus" style="left:80px;top:700px;font-size:250px">${year}</div>
    <div class="t a" style="left:84px;top:950px;font-size:92px">${t1}</div>
    <div class="t body" style="left:86px;right:90px;top:1060px;font-size:36px">${body}</div>
    <div class="next" style="bottom:110px">${i < 8 ? 'arrasta →' : ''}</div>
    ${hud(i)}`];
const slides = [
  ['01_capa.png', 'ink', `
    <div class="frame" style="background-image:url(banco/viaduto2019_023.jpg);background-position:50% 50%"></div><div class="fshade"></div>
    <div class="t lab" style="left:90px;top:640px">CREWOLADA · 2008 → 2026</div>
    <div class="t a" style="left:84px;top:690px;font-size:200px">18 ANOS</div>
    <div class="t a mus" style="left:84px;top:880px;font-size:150px">EM 7 FOTOS</div>
    <div class="t serif" style="left:90px;right:90px;top:1060px;font-size:52px">arrasta e vê até onde a gente chegou</div>
    ${hud(1)}`],
  ano(2, 'e2008_005', '50% 40%', '2008', 'O COMEÇO', 'Um salão, um DJ, um som e uma galera que queria se divertir com propósito.'),
  ano(3, '5anos2013_030', '50% 50%', '2013', '5 ANOS', 'A pista já não cabia mais no salão.'),
  ano(4, 'prereveillon2013_018', '50% 50%', '2013', 'PRÉ-RÉVEILLON', 'Nasce a tradição de fechar o ano com a Crewolada.'),
  ano(5, 'prereveillon2016_039', '50% 50%', '2016', 'PISTA LOTADA', 'Globo espelhado, braço pra cima e ninguém parado.'),
  ano(6, '10anos2018_043', '50% 50%', '2018', '10 ANOS', 'Uma década de black music com fé.'),
  ano(7, 'ig_015', '50% 45%', 'BANGU', 'A NOSSA CASA', 'O Bangu Atlético Clube lotado. E é pra lá que a gente volta.'),
  ['08_2026.png', 'mustard', `
    <div class="t lab" style="left:90px;top:150px">PRÉ-RÉVEILLON CREWOLADA</div>
    <div class="t a" style="left:84px;top:260px;font-size:300px">2026</div>
    <div class="t a" style="left:84px;top:560px;font-size:120px">A PRÓXIMA</div>
    <div class="t a wh" style="left:84px;top:680px;font-size:120px">FOTO É SUA.</div>
    <div class="t body" style="left:86px;right:90px;top:860px;font-size:38px"><b>Sábado, 19/12 · 22h</b><br>Bangu Atlético Clube</div>
    <div class="t a" style="left:84px;top:1010px;font-size:110px">CREWOLADA.COM</div>
    ${hud(8, 'CREWOLADA — PRÉ-RÉVEILLON', 'VEM PRA CREW!', 'EST. 2008')}`],
];

const page = (cls, inner) => `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}
  :root{--ink:#0F0F0E;--bone:#ECE6D8;--mus:#E5A71B}
  body{margin:0;width:${W}px;height:${H}px;overflow:hidden}
  .s{position:relative;width:${W}px;height:${H}px;overflow:hidden;font-family:DM,sans-serif}
  .s.ink{background:var(--ink);color:var(--bone)}.s.bone{background:var(--bone);color:var(--ink)}.s.mustard{background:var(--mus);color:var(--ink)}
  .t{position:absolute;z-index:3}
  .a{font-family:Anton;text-transform:uppercase;line-height:.92;letter-spacing:-.005em;white-space:nowrap}
  .mus{color:var(--mus)}.wh{color:#fff}.mustard .mus{color:var(--ink)}
  .serif{font-family:DM;font-weight:300;font-style:italic;font-size:62px;line-height:1.12;letter-spacing:-.02em}
  .serif .up{font-style:normal;font-weight:700;letter-spacing:-.01em}
  .body{font-family:DM;font-weight:400;font-size:40px;line-height:1.32}
  .body b{font-weight:700}
  .lab{font-family:Archivo;font-size:24px;letter-spacing:.28em;text-transform:uppercase}
  .rule{position:absolute;left:90px;right:90px;height:2px;background:currentColor;opacity:.85;z-index:3}
  .tags{position:absolute;left:90px;right:90px;display:flex;flex-wrap:wrap;gap:14px;z-index:3}
  .tags span{font-family:Archivo;font-size:28px;letter-spacing:.12em;border:2px solid currentColor;border-radius:999px;padding:10px 24px}
  .frame{position:absolute;left:0;top:0;width:1080px;height:860px;background-size:cover;z-index:0;filter:contrast(1.06) saturate(1.05)}
  .fshade{position:absolute;inset:0;z-index:2;background:linear-gradient(180deg,rgba(15,15,14,.65) 0%,rgba(15,15,14,0) 14%,rgba(15,15,14,0) 40%,rgba(15,15,14,.85) 56%,rgba(15,15,14,1) 66%)}
  .bgc{position:absolute;inset:0;background-size:cover;filter:contrast(1.08) saturate(1.05);z-index:0}
  .shc{position:absolute;inset:0;z-index:2;background:linear-gradient(180deg,rgba(15,15,14,.75) 0%,rgba(15,15,14,.05) 22%,rgba(15,15,14,.1) 50%,rgba(15,15,14,.92) 72%,rgba(15,15,14,.98) 100%)}
  .bgph{position:absolute;inset:0;background-size:cover;filter:grayscale(1) contrast(1.35) brightness(.9);z-index:0}
  .duo{position:absolute;inset:0;background:#E5A71B;mix-blend-mode:multiply;z-index:1}
  .shade{position:absolute;inset:0;z-index:2;background:linear-gradient(180deg,rgba(15,15,14,.7) 0%,rgba(15,15,14,.15) 30%,rgba(15,15,14,.55) 55%,rgba(15,15,14,.96) 82%)}
  .print{position:absolute;background:#F3EFE6;padding:14px 14px 54px;box-shadow:0 40px 70px -25px rgba(0,0,0,.75);z-index:2}
  .print img{display:block;width:100%;filter:contrast(1.06) saturate(.82) sepia(.12)}
  .print .cap{position:absolute;left:0;right:0;bottom:12px;text-align:center;font-family:Marker;font-size:30px;color:#1b1b1b}
  .flyer2{position:absolute;z-index:3;box-shadow:0 50px 90px -30px rgba(0,0,0,.85)}
  .flyer2 img{display:block;width:100%}
  .next{position:absolute;right:90px;bottom:110px;z-index:3;font-family:Archivo;font-size:24px;letter-spacing:.22em;text-transform:uppercase}
  .hud{position:absolute;inset:0;pointer-events:none;z-index:20;font-family:Archivo;font-size:19px;letter-spacing:.24em;color:#fff;mix-blend-mode:difference}
  .hud .c{position:absolute}
  .hud .tlc{left:90px;top:70px}.hud .trc{right:90px;top:70px}.hud .blc{left:90px;bottom:62px}.hud .brc{right:90px;bottom:62px}
  .mustard .hud,.bone .hud{mix-blend-mode:normal;color:var(--ink)}.mustard .mark,.bone .mark{border-color:var(--ink)}
  .mark{position:absolute;width:30px;height:30px;border-color:#fff;border-style:solid}
  .grain{position:absolute;inset:0;z-index:30;pointer-events:none;background-image:${NOISE};opacity:.12}
  .vig{position:absolute;inset:0;z-index:29;pointer-events:none;background:radial-gradient(120% 80% at 50% 45%,rgba(0,0,0,0) 55%,rgba(0,0,0,.3) 100%)}
  </style></head><body><div class="s ${cls}">${inner}<div class="vig"></div><div class="grain"></div></div></body></html>`;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: W, height: H } });
  const tmp = path.join(__dirname, '_car5.html');
  for (const [file, cls, html] of slides) {
    fs.writeFileSync(tmp, page(cls, html));
    await p.goto('file://' + tmp);
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(150);
    // shrink any big line that overflows the safe area
    await p.evaluate(() => document.querySelectorAll('.a').forEach((el) => {
      let fs = parseFloat(getComputedStyle(el).fontSize), g = 0;
      while (el.getBoundingClientRect().right > 1000 && g++ < 200) { fs *= .98; el.style.fontSize = fs + 'px'; }
    }));
    await p.screenshot({ path: path.join(OUT, file), type: 'png' });
    console.log(file);
  }
  fs.unlinkSync(tmp);
  await b.close();
})();
