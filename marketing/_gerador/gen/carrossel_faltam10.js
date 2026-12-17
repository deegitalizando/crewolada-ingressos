// Carrossel extra: A gente já lotou esse lugar (Bangu) (base: carrossel 03/12 v2) — mesmo visual do reel final (preto/osso/mostarda, fotos em duotone, HUD editorial).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { CSS, NOISE } = require('./base');

const OUT = process.env.OUT;
const W = 1080, H = 1350, N = { faq: 6, lote: 1, sabia: 4, ultimos: 1 }[process.env.PIECE];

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

const fullc = (f, pos) => `<div class="bgc" style="background-image:url(banco/${f}.jpg);background-position:${pos}"></div><div class="shc"></div>`;
const PIECES = {
faq: [
  ['01_capa.png', 'ink', `
    ${fullc('ig_013', '50% 40%')}
    <div class="t lab" style="left:90px;top:150px">FALTAM 10 DIAS</div>
    <div class="t a" style="left:90px;top:670px;font-size:150px">TUDO QUE</div>
    <div class="t a" style="left:90px;top:820px;font-size:150px">VOCÊ PRECISA</div>
    <div class="t a mus" style="left:90px;top:965px;font-size:150px">SABER.</div>
    <div class="t serif" style="left:90px;right:90px;top:1110px;font-size:50px">salva esse post e manda pra quem vai contigo</div>
    ${hud(1)}`],
  ['02_quando_onde.png', 'ink', `
    ${fullc('prereveillon2016_031', '50% 50%')}
    <div class="t lab" style="left:90px;top:150px">QUANDO E ONDE</div>
    <div class="t a mus" style="left:90px;top:630px;font-size:230px">SÁB 19.12</div>
    <div class="t a" style="left:90px;top:890px;font-size:130px">PORTÕES ÀS 22H</div>
    <div class="t body" style="left:90px;right:90px;top:1040px;font-size:44px"><b>Bangu Atlético Clube</b> · Rio de Janeiro.<br>Chega cedo e evita fila na entrada.</div>
    ${hud(2)}`],
  ['03_lotes.png', 'bone', `
    <div class="t lab" style="left:90px;top:150px">INGRESSOS POR LOTE</div>
    <div class="t a" style="left:90px;top:230px;font-size:150px">QUEM CHEGA ANTES</div>
    <div class="t a" style="left:90px;top:370px;font-size:150px">PAGA MENOS.</div>
    <div class="row off" style="top:600px"><span class="a">LOTE 1 · R$ 20</span><span class="st">ESGOTADO</span></div>
    <div class="row on" style="top:760px"><span class="a">LOTE 2 · R$ 25</span><span class="st">À VENDA</span></div>
    <div class="row" style="top:940px"><span class="a">LOTE 3 · R$ 30</span><span class="st">EM BREVE</span></div>
    <div class="t body" style="left:90px;right:90px;top:1110px;font-size:40px">Quando um lote acaba, o preço sobe e <b>não volta</b>.</div>
    ${hud(3)}`],
  ['04_como_comprar.png', 'ink', `
    <div class="t lab" style="left:90px;top:150px">COMO COMPRAR</div>
    <div class="t a" style="left:90px;top:230px;font-size:150px">EM 1 MINUTO.</div>
    <div class="step" style="top:470px"><span class="n">01</span><span class="tx">Entra em <b>crewolada.com</b></span></div>
    <div class="step" style="top:670px"><span class="n">02</span><span class="tx">Paga com <b>Pix ou cartão</b></span></div>
    <div class="step" style="top:870px"><span class="n">03</span><span class="tx">Recebe o <b>QR Code</b> no WhatsApp e no e-mail</span></div>
    <div class="t serif" style="left:90px;right:90px;top:1110px;font-size:48px">Na entrada, é só mostrar o QR Code no celular.</div>
    ${hud(4)}`],
  ['05_o_clima.png', 'ink', `
    ${fullc('10anos2018_043', '50% 40%')}
    <div class="t lab" style="left:90px;top:150px">O CLIMA</div>
    <div class="t a" style="left:90px;top:680px;font-size:140px">CHARME, RAP,</div>
    <div class="t a mus" style="left:90px;top:820px;font-size:140px">SOUL E R&amp;B.</div>
    <div class="tags" style="top:990px;font-size:0"><span>SEM ÁLCOOL</span><span>SEM CIGARRO</span><span>COM PROPÓSITO</span></div>
    <div class="t serif" style="left:90px;right:90px;top:1170px;font-size:44px">Black music cristã desde 2008.</div>
    ${hud(5)}`],
  ['06_cta.png', 'mustard', `
    <div class="t lab" style="left:90px;top:150px">PRÉ-RÉVEILLON CREWOLADA</div>
    <div class="t a" style="left:90px;top:300px;font-size:250px">VEM PRA</div>
    <div class="t a wh" style="left:90px;top:530px;font-size:250px">CREW!</div>
    <div class="t body" style="left:90px;right:90px;top:820px;font-size:44px"><b>Sábado, 19/12 · 22h</b><br>Bangu Atlético Clube</div>
    <div class="t a" style="left:90px;top:960px;font-size:120px">CREWOLADA.COM</div>
    <div class="t serif" style="left:90px;right:90px;top:1110px;font-size:48px">ou comenta <span class="up">INGRESSO</span> que a gente te manda o link.</div>
    ${hud(6, 'CREWOLADA — PRÉ-RÉVEILLON', 'VEM PRA CREW!', 'EST. 2008')}`],
],
lote: [
  ['01_primeiro_lote_esgotado.png', 'ink', `
    ${fullc('ig_015', '50% 50%')}
    <div class="t lab" style="left:90px;top:150px">INGRESSOS · PRÉ-RÉVEILLON</div>
    <div class="t a" style="left:90px;top:560px;font-size:230px">LOTE 1</div>
    <div class="stamp" style="left:110px;top:800px;font-size:170px">ESGOTADO</div>
    <div class="t a" style="left:90px;top:1040px;font-size:76px">LOTE 2: <span class="mus">R$ 25</span> · DEPOIS VIRA R$ 30</div>
    <div class="t serif" style="left:90px;right:90px;top:1140px;font-size:46px">Garante o teu em crewolada.com</div>
    ${hud(1)}`],
],
sabia: [
  ['01_voce_sabia.png', 'bone', `
    <div class="t lab" style="left:90px;top:150px">VOCÊ SABIA?</div>
    <div class="rule" style="top:200px"></div>
    <div class="t a" style="left:90px;top:300px;font-size:170px">VOCÊ SABIA</div>
    <div class="t a" style="left:90px;top:460px;font-size:170px">QUE COM</div>
    <div class="t a" style="left:70px;top:620px;font-size:470px;color:#E5A71B;-webkit-text-stroke:0">R$ 1</div>
    <div class="t serif" style="left:90px;top:1090px;font-size:60px">real…</div>
    <div class="next" style="bottom:110px">arrasta →</div>
    ${hud(1)}`],
  ['02_mais_49.png', 'mustard', `
    <div class="t lab" style="left:90px;top:150px">VOCÊ SABIA?</div>
    <div class="rule" style="top:200px"></div>
    <div class="t a wh" style="left:70px;top:290px;font-size:400px">+R$ 49</div>
    <div class="t a" style="left:90px;top:700px;font-size:150px">DO SEU</div>
    <div class="t a" style="left:90px;top:850px;font-size:150px">NAMORADO /</div>
    <div class="t a" style="left:90px;top:1000px;font-size:150px">MARIDO…</div>
    <div class="next" style="bottom:110px">arrasta →</div>
    ${hud(2)}`],
  ['03_um_par.png', 'ink', `
    ${fullc('ig_028', '50% 35%')}
    <div class="t lab" style="left:90px;top:150px">VOCÊ SABIA?</div>
    <div class="t a" style="left:90px;top:640px;font-size:110px">VOCÊ CONSEGUE COMPRAR</div>
    <div class="t a mus" style="left:90px;top:760px;font-size:170px">1 PAR DE</div>
    <div class="t a mus" style="left:90px;top:920px;font-size:170px">INGRESSOS</div>
    <div class="t serif" style="left:90px;right:90px;top:1100px;font-size:54px">pra curtir a Crewolada nesse sábado?</div>
    <div class="next" style="bottom:110px">arrasta →</div>
    ${hud(3, 'CREWOLADA — PRÉ-RÉVEILLON', 'LOTE 2 · R$ 25 CADA', 'BANGU A.C.')}`],
  ['04_cta.png', 'ink', `
    ${fullc('ig_015', '50% 50%')}
    <div class="t lab" style="left:90px;top:150px">SÁB 19.12 · 22H · BANGU A.C.</div>
    <div class="t a" style="left:90px;top:560px;font-size:150px">FALTAM APENAS</div>
    <div class="t a mus" style="left:90px;top:700px;font-size:260px">5 DIAS.</div>
    <div class="t a" style="left:90px;top:960px;font-size:130px">TE VEJO LÁ?</div>
    <div class="t serif" style="left:90px;right:90px;top:1110px;font-size:50px">Comenta <span class="up">INGRESSO</span> que te envio o link.</div>
    ${hud(4, 'CREWOLADA — PRÉ-RÉVEILLON', 'VEM PRA CREW!', 'CREWOLADA.COM')}`],
],
ultimos: [
  ['01_ultimos_ingressos_lote2.png', 'ink', `
    ${fullc('prereveillon2016_039', '50% 50%')}
    <div class="t lab" style="left:90px;top:150px">FALTAM 2 DIAS · SÁB 19.12</div>
    <div class="t a" style="left:90px;top:520px;font-size:200px">ÚLTIMOS</div>
    <div class="t a" style="left:90px;top:700px;font-size:200px">INGRESSOS</div>
    <div class="stamp" style="left:110px;top:900px;font-size:130px">LOTE 2 · R$ 25</div>
    <div class="t a" style="left:90px;top:1080px;font-size:70px">DEPOIS VIRA <span class="mus">R$ 30</span> E NÃO VOLTA.</div>
    <div class="t serif" style="left:90px;right:90px;top:1160px;font-size:44px">crewolada.com · ou comenta <span class="up">INGRESSO</span></div>
    ${hud(1)}`],
],
};
const slides = PIECES[process.env.PIECE];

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

  .row{position:absolute;left:90px;right:90px;display:flex;align-items:baseline;justify-content:space-between;border-bottom:2px solid currentColor;padding-bottom:18px;z-index:3}
  .row .a{font-size:96px}.row .st{font-family:Archivo;font-size:26px;letter-spacing:.22em}
  .row.off{opacity:.38}.row.off .a{text-decoration:line-through;text-decoration-thickness:8px}
  .row.on{color:var(--ink);background:var(--mus);margin:0 -30px;padding:18px 30px;border:0}
  .step{position:absolute;left:90px;right:90px;z-index:3;display:flex;gap:40px;align-items:baseline}
  .step .n{font-family:Anton;font-size:120px;color:var(--mus);line-height:1}.step .tx{font-family:DM;font-size:50px;line-height:1.2}.step b{font-weight:700}
  .stamp{position:absolute;z-index:3;border:8px solid var(--mus);color:var(--mus);font-family:Anton;text-transform:uppercase;padding:10px 40px 18px;transform:rotate(-7deg);line-height:1}
  .grain{position:absolute;inset:0;z-index:30;pointer-events:none;background-image:${NOISE};opacity:.12}
  .vig{position:absolute;inset:0;z-index:29;pointer-events:none;background:radial-gradient(120% 80% at 50% 45%,rgba(0,0,0,0) 55%,rgba(0,0,0,.3) 100%)}
  </style></head><body><div class="s ${cls}">${inner}<div class="vig"></div><div class="grain"></div></div></body></html>`;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: W, height: H } });
  const tmp = path.join(__dirname, '_car10.html');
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
