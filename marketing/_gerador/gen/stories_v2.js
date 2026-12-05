// Stories v2 (1080x1920) no visual do reel final: contagem regressiva diária + stories interativos.
// Área livre pra stickers do Instagram (enquete, caixinha, link) marcada com moldura tracejada.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { CSS, NOISE } = require('./base');

const OUT = process.env.OUT;
const W = 1080, H = 1920;

const bgph = (n, pos = 'center') => `<div class="bgph" style="background-image:url(foto${n}.jpg);background-position:${pos}"></div><div class="duo"></div><div class="shade"></div>`;
const hud = (tl, tr, bl = 'SÁB 19.12 · 22H', br = 'BANGU A.C.') => `
  <div class="hud"><div class="c tlc">${tl}</div><div class="c trc">${tr}</div><div class="c blc">${bl}</div><div class="c brc">${br}</div>
  <div class="mark" style="left:50px;top:200px;border-width:2px 0 0 2px"></div><div class="mark" style="right:50px;top:200px;border-width:2px 2px 0 0"></div>
  <div class="mark" style="left:50px;bottom:300px;border-width:0 0 2px 2px"></div><div class="mark" style="right:50px;bottom:300px;border-width:0 2px 2px 0"></div></div>`;
const slot = (top, h, txt) => process.env.API ? (txt.includes('link') ? `<div class="t lab" style="left:90px;right:90px;top:${top + 34}px;text-align:center;font-size:40px;letter-spacing:.18em">INGRESSOS · CREWOLADA.COM</div>` : '') : slotBox(top, h, txt);
const slotBox = (top, h, txt) => `<div class="slot" style="top:${top}px;height:${h}px"><span>${txt}</span></div>`;

const items = [];
const add = (dir, file, cls, html) => items.push({ dir, file, cls, html });

// ---------- contagem regressiva ----------
const CD = 'Stories extras - usar durante a campanha/Contagem regressiva - 1 por dia' + (process.env.API ? ' (versao API, sem sticker)' : '');
const frases = {
  14: ['AVISA', 'A GALERA.', 'Duas semanas pra pista.'],
  13: ['SEPARA', 'O LOOK.', 'Streetwear, conforto e tênis pra pista.'],
  12: ['QUAL MÚSICA', 'NÃO PODE FALTAR?', 'Responde aqui embaixo.'],
  11: ['QUEM VAI', 'CONTIGO?', 'Marca aqui embaixo.'],
  10: ['INGRESSO', 'NA MÃO?', 'Ingresso garantido é pista garantida.'],
  9: ['DESDE', '2008.', 'E dia 19 tem capítulo novo.'],
  8: ['ZERO ÁLCOOL.', '100% PISTA.', 'Chama quem nunca foi.'],
  7: ['UMA SEMANA', 'PRA PISTA.', 'Já garantiu o teu?'],
  6: ['CHARME, RAP,', 'SOUL E R&B.', 'O som que você ama, a noite toda.'],
  5: ['VEM PRA', 'CREW!', 'Último encontro de 2026.'],
  4: ['QUEM VIVEU,', 'SABE.', 'Quem não viveu, chegou a hora.'],
  3: ['SEM', 'DESCULPA.', 'Bangu Atlético Clube, 22h.'],
  2: ['SEPARA', 'A ROUPA.', 'Avisa a galera e chega junto.'],
};
const dias = Object.keys(frases).map(Number).sort((a, b) => b - a);
dias.forEach((n, i) => {
  const data = 19 - n;
  const tipo = i % 3; // 0 foto, 1 preto, 2 mostarda
  const [l1, l2, sub] = frases[n];
  const cls = tipo === 2 ? 'mustard' : 'ink';
  add(CD, `${String(data).padStart(2, '0')}-12_faltam_${n}_dias.png`, cls, `
    ${tipo === 0 ? bgph([5, 3, 4, 2][(i / 3) % 4], '50% 35%') : ''}
    <div class="t lab" style="left:90px;top:300px">CONTAGEM REGRESSIVA</div>
    <div class="t lab" style="right:90px;top:300px">${String(data).padStart(2, '0')}.12</div>
    <div class="rule" style="top:350px"></div>
    <div class="t a ${tipo === 2 ? '' : 'mus'}" style="left:70px;top:390px;font-size:${n > 9 ? 640 : 720}px;line-height:.86">${n}</div>
    <div class="t a" style="left:${n > 9 ? 660 : 480}px;top:820px;font-size:150px">${n === 1 ? 'DIA' : 'DIAS'}</div>
    <div class="t a fit" style="left:90px;top:1120px;font-size:120px">${l1}</div>
    <div class="t a fit ${tipo === 2 ? 'wh' : 'mus'}" style="left:90px;top:1240px;font-size:120px">${l2}</div>
    <div class="t serif" style="left:90px;right:90px;top:1390px">${sub}</div>
    ${slot(1480, 120, 'sticker de link: crewolada.com')}
    ${hud('CREWOLADA — PRÉ-RÉVEILLON', 'FALTAM ' + n)}`);
});
add(CD, '18-12_e_amanha.png', 'mustard', `
  <div class="t lab" style="left:90px;top:300px">CONTAGEM REGRESSIVA</div><div class="t lab" style="right:90px;top:300px">18.12</div>
  <div class="rule" style="top:350px"></div>
  <div class="t a" style="left:90px;top:420px;font-size:330px">É</div>
  <div class="t a fit" style="left:90px;top:720px;font-size:330px;color:#fff">AMANHÃ.</div>
  <div class="t serif" style="left:90px;right:90px;top:1110px">Sábado, 22h, Bangu Atlético Clube.<br>Vem pra Crew!</div>
  ${slot(1440, 160, 'sticker de link: crewolada.com')}
  ${hud('CREWOLADA — PRÉ-RÉVEILLON', 'FALTA 1')}`);
add(CD, '19-12_e_hoje.png', 'ink', `
  ${bgph(5, '50% 40%')}
  <div class="logo" style="left:50%;top:300px;width:260px;height:214px;transform:translateX(-50%);z-index:3"></div>
  <div class="t a" style="left:90px;right:90px;top:620px;font-size:330px;text-align:center">É</div>
  <div class="t a mus" style="left:90px;right:90px;top:920px;font-size:330px;text-align:center">HOJE!</div>
  <div class="t serif" style="left:90px;right:90px;top:1290px;text-align:center">22h · Bangu Atlético Clube</div>
  ${slot(1440, 160, 'sticker de link: crewolada.com')}
  ${hud('CREWOLADA — PRÉ-RÉVEILLON', '19.12')}`);

// ---------- interativos ----------
const IN = 'Stories extras - usar durante a campanha/Interativos - enquete, caixinha, marcar';
add(IN, '01_enquete_vai_com_quem.png', 'ink', `
  ${bgph(4, '50% 35%')}
  <div class="t lab" style="left:90px;top:300px">ENQUETE</div><div class="rule" style="top:350px"></div>
  <div class="t a" style="left:90px;top:420px;font-size:200px">DIA 19 VOCÊ</div>
  <div class="t a mus" style="left:90px;top:610px;font-size:200px">VAI COM</div>
  <div class="t a mus" style="left:90px;top:800px;font-size:200px">QUEM?</div>
  ${slot(1080, 330, 'sticker de enquete<br>“COM A GALERA TODA” / “VOU CONHECER A GALERA LÁ”')}
  ${hud('CREWOLADA — PRÉ-RÉVEILLON', 'ENQUETE')}`);
add(IN, '02_caixinha_qual_musica.png', 'bone', `
  <div class="t lab" style="left:90px;top:300px">CAIXINHA</div><div class="rule" style="top:350px"></div>
  <div class="t a" style="left:90px;top:420px;font-size:180px">QUAL MÚSICA</div>
  <div class="t a" style="left:90px;top:590px;font-size:180px">NÃO PODE</div>
  <div class="t a mus2" style="left:90px;top:760px;font-size:180px">FALTAR?</div>
  <div class="t serif" style="left:90px;right:90px;top:970px">O DJ tá de olho nas respostas 👀</div>
  ${slot(1110, 330, 'sticker de caixinha de perguntas')}
  ${hud('CREWOLADA — PRÉ-RÉVEILLON', 'CAIXINHA')}`);
add(IN, '03_marca_quem_vai.png', 'mustard', `
  <div class="t lab" style="left:90px;top:300px">MARCA AQUI</div><div class="rule" style="top:350px"></div>
  <div class="t a" style="left:90px;top:420px;font-size:200px">MARCA QUEM</div>
  <div class="t a" style="left:90px;top:610px;font-size:200px">VAI ENTRAR</div>
  <div class="t a wh" style="left:90px;top:800px;font-size:200px">CONTIGO.</div>
  ${slot(1090, 330, 'marque os amigos aqui (@)')}
  ${hud('CREWOLADA — PRÉ-RÉVEILLON', 'MARCA')}`);
add(IN, '04_caixinha_foto_antiga.png', 'ink', `
  <div class="print" style="left:230px;top:330px;width:620px;transform:rotate(-3deg)"><img src="foto2.jpg"><div class="cap">arquivo crewolada</div></div>
  <div class="t a" style="left:90px;top:1060px;font-size:150px">TEM FOTO DE UMA</div>
  <div class="t a mus" style="left:90px;top:1200px;font-size:150px">CREWOLADA ANTIGA?</div>
  ${slot(1380, 220, 'sticker de caixinha: “me manda aqui”')}
  ${hud('CREWOLADA — ARQUIVO', 'CAIXINHA')}`);
add(IN, '05_quiz_desde_quando.png', 'ink', `
  ${bgph(3, '50% 30%')}
  <div class="t lab" style="left:90px;top:300px">QUIZ</div><div class="rule" style="top:350px"></div>
  <div class="t a" style="left:90px;top:420px;font-size:180px">DESDE QUANDO</div>
  <div class="t a" style="left:90px;top:590px;font-size:180px">VOCÊ VAI NA</div>
  <div class="t a mus" style="left:90px;top:760px;font-size:180px">CREWOLADA?</div>
  ${slot(1010, 400, 'sticker de quiz<br>“DESDE 2008” / “TEM UNS ANOS” / “VAI SER A PRIMEIRA VEZ”')}
  ${hud('CREWOLADA — PRÉ-RÉVEILLON', 'QUIZ')}`);

const page = (cls, inner) => `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}
  :root{--ink:#0F0F0E;--bone:#ECE6D8;--mus:#E5A71B}
  body{margin:0;width:${W}px;height:${H}px;overflow:hidden}
  .s{position:relative;width:${W}px;height:${H}px;overflow:hidden;font-family:DM,sans-serif}
  .s.ink{background:var(--ink);color:var(--bone)}.s.bone{background:var(--bone);color:var(--ink)}.s.mustard{background:var(--mus);color:var(--ink)}
  .t{position:absolute;z-index:3}
  .a{font-family:Anton;text-transform:uppercase;line-height:.92;letter-spacing:-.005em;white-space:nowrap}
  .mus{color:var(--mus)}.wh{color:#fff}.mus2{color:#B07D0E}
  .serif{font-family:DM;font-weight:300;font-style:italic;font-size:58px;line-height:1.15;letter-spacing:-.02em}
  .lab{font-family:Archivo;font-size:24px;letter-spacing:.28em;text-transform:uppercase}
  .rule{position:absolute;left:90px;right:90px;height:2px;background:currentColor;opacity:.85;z-index:3}
  .slot{position:absolute;left:120px;right:120px;z-index:3;border:3px dashed currentColor;border-radius:28px;opacity:.55;display:flex;align-items:center;justify-content:center;text-align:center}
  .slot span{font-family:Archivo;font-size:22px;letter-spacing:.16em;text-transform:uppercase;line-height:1.6}
  .bgph{position:absolute;inset:0;background-size:cover;filter:grayscale(1) contrast(1.35) brightness(.9);z-index:0}
  .duo{position:absolute;inset:0;background:#E5A71B;mix-blend-mode:multiply;z-index:1}
  .shade{position:absolute;inset:0;z-index:2;background:linear-gradient(180deg,rgba(15,15,14,.75) 0%,rgba(15,15,14,.35) 30%,rgba(15,15,14,.7) 55%,rgba(15,15,14,.96) 80%)}
  .print{position:absolute;background:#F3EFE6;padding:18px 18px 80px;box-shadow:0 40px 70px -25px rgba(0,0,0,.75);z-index:2}
  .print img{display:block;width:100%;filter:contrast(1.06) saturate(.82) sepia(.12)}
  .print .cap{position:absolute;left:0;right:0;bottom:18px;text-align:center;font-family:Marker;font-size:40px;color:#1b1b1b}
  .hud{position:absolute;inset:0;pointer-events:none;z-index:20;font-family:Archivo;font-size:20px;letter-spacing:.24em;color:#fff;mix-blend-mode:difference}
  .mustard .hud,.bone .hud{mix-blend-mode:normal;color:var(--ink)}.mustard .mark,.bone .mark{border-color:var(--ink)!important}
  .hud .c{position:absolute}
  .hud .tlc{left:90px;top:240px}.hud .trc{right:90px;top:240px}.hud .blc{left:90px;bottom:330px}.hud .brc{right:90px;bottom:330px}
  .mark{position:absolute;width:32px;height:32px;border-color:#fff;border-style:solid}
  .grain{position:absolute;inset:0;z-index:30;pointer-events:none;background-image:${NOISE};opacity:.12}
  .vig{position:absolute;inset:0;z-index:29;pointer-events:none;background:radial-gradient(120% 80% at 50% 45%,rgba(0,0,0,0) 55%,rgba(0,0,0,.3) 100%)}
  </style></head><body><div class="s ${cls}">${inner}<div class="vig"></div><div class="grain"></div></div></body></html>`;

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: W, height: H } });
  const tmp = path.join(__dirname, '_st.html');
  for (const it of items) {
    const dir = path.join(OUT, it.dir);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(tmp, page(it.cls, it.html));
    await p.goto('file://' + tmp);
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(100);
    await p.evaluate(() => document.querySelectorAll('.a').forEach((el) => {
      let fs = parseFloat(getComputedStyle(el).fontSize), g = 0;
      while (el.getBoundingClientRect().right > 990 && g++ < 200) { fs *= .98; el.style.fontSize = fs + 'px'; }
    }));
    await p.screenshot({ path: path.join(dir, it.file), type: 'png' });
  }
  fs.unlinkSync(tmp);
  await b.close();
  console.log(items.length, 'stories');
})();
