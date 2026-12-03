// Carrossel 03/12 v2 — mesmo visual do reel final (preto/osso/mostarda, fotos em duotone, HUD editorial).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { CSS, NOISE } = require('./base');

const OUT = process.env.OUT;
const W = 1080, H = 1350, N = 7;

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

const slides = [
  // 1 — capa
  ['01_capa.png', 'ink', `
    ${bgph(5, '50% 40%')}
    <div class="logo" style="left:50%;top:120px;width:250px;height:206px;transform:translateX(-50%);z-index:3"></div>
    <div class="t a mus" style="left:80px;right:80px;top:380px;font-size:520px;text-align:center;line-height:.82">5</div>
    <div class="t a" style="left:80px;right:80px;top:800px;font-size:150px;text-align:center">MOTIVOS</div>
    <div class="t serif" style="left:80px;right:80px;top:960px;text-align:center">pra não ficar de fora do<br><b class="up">Pré-Réveillon Crewolada</b></div>
    ${next()}${hud(1)}`],

  // 2 — 18 anos
  ['02_motivo_01.png', 'ink', `
    ${motivo(1)}
    <div class="t a" style="left:90px;top:270px;font-size:230px">18 ANOS</div>
    <div class="t a mus" style="left:90px;top:490px;font-size:150px">DE PISTA</div>
    ${print('foto1.jpg', 590, 700, 390, 4, 'onde tudo começou')}
    <div class="t body" style="left:90px;width:460px;top:720px;font-size:36px">Desde 2008 a Crewolada reúne a <b>juventude cristã do Rio</b> em torno da black music.<br><br>Uma história que <b class="mus">passa de geração em geração</b>.</div>
    ${next()}${hud(2)}`],

  // 3 — música
  ['03_motivo_02.png', 'bone', `
    ${motivo(2)}
    <div class="t a" style="left:90px;top:290px;font-size:178px">O SOM QUE</div>
    <div class="t a" style="left:90px;top:470px;font-size:178px">VOCÊ AMA</div>
    <div class="tags" style="top:700px"><span>CHARME</span><span>RAP</span><span>SOUL</span><span>R&amp;B</span><span>HIP HOP</span></div>
    <div class="t serif" style="left:90px;right:90px;top:880px">Charme pra dançar junto, rap pra cantar alto, soul e R&amp;B pra fechar a noite.</div>
    <div class="t body" style="left:90px;right:90px;top:1110px;font-size:34px">Só pedrada, do primeiro ao último som.</div>
    ${next()}${hud(3)}`],

  // 4 — sem álcool
  ['04_motivo_03.png', 'mustard', `
    ${motivo(3)}
    <div class="t a" style="left:90px;top:290px;font-size:205px">ZERO ÁLCOOL.</div>
    <div class="t a" style="left:90px;top:500px;font-size:205px">ZERO CIGARRO.</div>
    <div class="t a" style="left:90px;top:710px;font-size:205px;color:#fff;-webkit-text-stroke:0">100% PISTA.</div>
    <div class="t body" style="left:90px;right:90px;top:990px">Chama a família, a galera da igreja e aquele amigo que nunca foi. <b>Aqui todo mundo fica à vontade.</b></div>
    ${next()}${hud(4)}`],

  // 5 — propósito
  ['05_motivo_04.png', 'ink', `
    ${bgph(3, '50% 30%')}
    ${motivo(4)}
    <div class="t lab" style="left:90px;top:520px">ENCONTRO · AMIZADE · ALEGRIA</div>
    <div class="t a mus" style="left:90px;top:580px;font-size:200px">MAIS QUE<br>UMA FESTA.</div>
    <div class="t body" style="left:90px;right:90px;top:990px">É fé vivida com alegria. Quem vai uma vez <b>entende por que volta todo ano</b>.</div>
    ${next()}${hud(5)}`],

  // 6 — fechar o ano
  ['06_motivo_05.png', 'ink', `
    ${motivo(5)}
    ${print('foto4.jpg', 90, 250, 420, -4)}
    ${print('foto2.jpg', 570, 290, 410, 5)}
    <div class="t a" style="left:90px;top:780px;font-size:200px">VEM PRA</div>
    <div class="t a mus" style="left:90px;top:960px;font-size:200px">CREW!</div>
    <div class="t body" style="left:640px;right:90px;top:1000px;font-size:32px">O último encontro de 2026 é no Bangu. <b>Junta a galera e chega junto.</b></div>
    ${next('último →')}${hud(6)}`],

  // 7 — CTA
  ['07_cta.png', 'ink', `
    <div class="flyer2" style="left:90px;top:150px;width:470px;transform:rotate(-3deg)"><img src="flyer.jpg"></div>
    <div class="t lab" style="left:610px;top:200px">BORA?</div>
    <div class="t a mus" style="left:610px;top:250px;font-size:120px">SÁB<br>19.12</div>
    <div class="t a" style="left:610px;top:510px;font-size:84px">22H</div>
    <div class="t body" style="left:610px;right:80px;top:620px;font-size:34px">Bangu Atlético Clube<br>Rio de Janeiro</div>
    <div class="rule" style="top:800px"></div>
    <div class="t lab" style="left:90px;top:840px">INGRESSOS</div>
    <div class="t a" style="left:90px;top:890px;font-size:120px">CREWOLADA<span class="mus">.COM</span></div>
    <div class="t serif" style="left:90px;right:90px;top:1050px;font-size:56px">vem pra Crew!</div>
    <div class="logo" style="right:90px;top:1030px;width:150px;height:124px;z-index:3"></div>
    ${hud(7, 'CREWOLADA — PRÉ-RÉVEILLON', 'TE VEJO LÁ', 'EST. 2008')}`],
];

const page = (cls, inner) => `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}
  :root{--ink:#0F0F0E;--bone:#ECE6D8;--mus:#E5A71B}
  body{margin:0;width:${W}px;height:${H}px;overflow:hidden}
  .s{position:relative;width:${W}px;height:${H}px;overflow:hidden;font-family:DM,sans-serif}
  .s.ink{background:var(--ink);color:var(--bone)}.s.bone{background:var(--bone);color:var(--ink)}.s.mustard{background:var(--mus);color:var(--ink)}
  .t{position:absolute;z-index:3}
  .a{font-family:Anton;text-transform:uppercase;line-height:.92;letter-spacing:-.005em;white-space:nowrap}
  .mus{color:var(--mus)}.mustard .mus{color:var(--ink)}
  .serif{font-family:DM;font-weight:300;font-style:italic;font-size:62px;line-height:1.12;letter-spacing:-.02em}
  .serif .up{font-style:normal;font-weight:700;letter-spacing:-.01em}
  .body{font-family:DM;font-weight:400;font-size:40px;line-height:1.32}
  .body b{font-weight:700}
  .lab{font-family:Archivo;font-size:24px;letter-spacing:.28em;text-transform:uppercase}
  .rule{position:absolute;left:90px;right:90px;height:2px;background:currentColor;opacity:.85;z-index:3}
  .tags{position:absolute;left:90px;right:90px;display:flex;flex-wrap:wrap;gap:14px;z-index:3}
  .tags span{font-family:Archivo;font-size:28px;letter-spacing:.12em;border:2px solid currentColor;border-radius:999px;padding:10px 24px}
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
  const tmp = path.join(__dirname, '_car.html');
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
