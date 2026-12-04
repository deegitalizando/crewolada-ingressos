// Carrossel extra: A gente já lotou esse lugar (Bangu) (base: carrossel 03/12 v2) — mesmo visual do reel final (preto/osso/mostarda, fotos em duotone, HUD editorial).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { CSS, NOISE } = require('./base');

const OUT = process.env.OUT;
const W = 1080, H = 1350, N = 3;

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

const N3 = 3;
const fullc = (f, pos) => `<div class="bgc" style="background-image:url(banco/${f}.jpg);background-position:${pos}"></div><div class="shc"></div>`;
const slides = [
  ['01_capa.png', 'ink', `
    ${fullc('ig_015', '50% 50%')}
    <div class="t lab" style="left:90px;top:150px">BANGU ATLÉTICO CLUBE</div>
    <div class="t a" style="left:90px;top:760px;font-size:150px">A GENTE JÁ</div>
    <div class="t a" style="left:90px;top:890px;font-size:150px">LOTOU ESSE</div>
    <div class="t a mus" style="left:90px;top:1020px;font-size:150px">LUGAR.</div>
    <div class="next" style="bottom:110px">arrasta →</div>
    ${hud(1)}`],
  ['02_a_gente_volta.png', 'ink', `
    ${fullc('ig_013', '50% 40%')}
    
    <div class="t a mus" style="left:90px;top:700px;font-size:190px">19.12</div>
    <div class="t a" style="left:90px;top:875px;font-size:150px">A GENTE</div>
    <div class="t a" style="left:90px;top:1005px;font-size:150px">VOLTA.</div>
    <div class="next" style="bottom:110px">arrasta →</div>
    ${hud(2)}`],
  ['03_cta.png', 'ink', `
    <div class="flyer2" style="left:90px;top:150px;width:470px;transform:rotate(-3deg)"><img src="flyer.jpg"></div>
    <div class="t lab" style="left:610px;top:200px">DE VOLTA PRA CASA</div>
    <div class="t a mus" style="left:610px;top:250px;font-size:120px">SÁB<br>19.12</div>
    <div class="t a" style="left:610px;top:510px;font-size:84px">22H</div>
    <div class="t body" style="left:610px;right:80px;top:620px;font-size:34px">Bangu Atlético Clube<br>Rio de Janeiro</div>
    <div class="rule" style="top:800px"></div>
    <div class="t lab" style="left:90px;top:840px">INGRESSOS</div>
    <div class="t a" style="left:90px;top:890px;font-size:120px">CREWOLADA<span class="mus">.COM</span></div>
    <div class="t serif" style="left:90px;right:90px;top:1050px;font-size:56px">quem viveu, sabe. vem pra Crew!</div>
    ${hud(3, 'CREWOLADA — PRÉ-RÉVEILLON', 'VEM PRA CREW!', 'EST. 2008')}`],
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
  const tmp = path.join(__dirname, '_car3.html');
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
