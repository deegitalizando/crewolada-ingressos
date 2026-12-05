// Static pieces: feed (1080x1350), stories (1080x1920), reel covers (1080x1920), CapCut overlays (transparent).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { ticker, top, page } = require('./base');

const OUT = process.env.OUT;
const items = [];
const add = (dir, file, w, h, cls, html, opts = {}) => items.push({ dir, file, w, h, cls, html, ...opts });

const D = {
  d01: '01-12 Reel - 18 anos de historia',
  d02: '02-12 Reel - POV chegando na Crewolada',
  d03: '03-12 Carrossel - 5 motivos',
  d04: '04-12 Reel - Nostalgia melhores momentos',
  d05: '05-12 Influenciadores - convites individuais',
  d06: '06-12 Reel - Qual musica nao pode faltar',
  d07: '07-12 Video - Convocando os CrewLovers',
  d08: '08-12 Reel - Aquela Black Music',
  d09: '09-12 Video - Historia desde 2008',
  d10: '10-12 Convocacao - Quem vai',
  d11: '11-12 Reel - Marque quem vai com voce',
  d12: '12-12 Influenciadores - chamada coletiva',
  d13: '13-12 Reel - Pista e convite direto',
  d14: '14-12 Post - Informacoes completas',
  d15: '15-12 Video - Ja garantiu seu ingresso',
  d16: '16-12 Contagem - Faltam 3 dias',
  d17: '17-12 Reel - Faltam 2 dias',
  d18: '18-12 Reel - E amanha',
  d19: '19-12 Reel - E HOJE + Stories ao vivo',
};

const glows = (a = '#E8B63E', b = '#FF2E88') =>
  `<div class="glow" style="width:700px;height:700px;background:${a};left:-260px;top:-200px"></div><div class="glow" style="width:600px;height:600px;background:${b};right:-300px;bottom:-160px;opacity:.18"></div>`;

// ---------- FEED 1080x1350 ----------
const FW = 1080, FH = 1350;

// 03/12 carrossel 5 motivos
add(D.d03, '01_capa.png', FW, FH, 'grain grid', `
 ${glows()}${top()}
 <div class="abs anton out g" style="left:40px;top:110px;font-size:620px;line-height:.8">5</div>
 <div class="abs st anton" style="left:330px;top:200px;font-size:190px;line-height:.98">MOTIVOS</div>
 <div class="abs st anton" style="left:330px;top:370px;font-size:96px;line-height:.98">PRA NÃO<br><span class="goldt">FICAR DE FORA</span></div>
 <div class="abs st" style="left:70px;top:720px;transform:rotate(-4deg)"><span class="tape" style="font-size:44px">PRÉ-RÉVEILLON CREWOLADA</span></div>
 <div class="abs st" style="left:120px;top:810px;transform:rotate(2deg)"><span class="tape k" style="font-size:34px">SÁB 19.12 · 22H · BANGU A.C.</span></div>
 <div class="abs st marker gold" style="right:70px;top:960px;font-size:56px;transform:rotate(-6deg)">arrasta pro lado →</div>
 <div class="logo" style="left:60px;top:1010px;width:220px;height:180px"></div>
 <div class="abs st" style="right:64px;top:1120px;color:#fff;opacity:.9"><div class="barcode"></div></div>
 ${ticker(1286)}
`);

const motivos = [
  ['01', '18 ANOS<br>DE PISTA', 'Desde setembro de 2008. De ~100 pessoas na primeira noite a <b>mais de 2 mil numa noite só</b>. Não é hype. É história.', 'EST. 2008', ''],
  ['02', 'BLACK MUSIC<br>QUE RESPEITA<br>SUA FÉ', 'Charme, rap, soul, R&amp;B e hip hop gospel. O som que você ama, num lugar onde <b>ninguém precisa esconder a fé nem a vontade de dançar.</b>', 'CHARME · RAP · SOUL', 'paper'],
  ['03', 'SEM ÁLCOOL.<br>SEM CIGARRO.<br><span class="gold">SÓ VIBE.</span>', 'A energia vem de outro lugar. Pista cheia, gente bonita e <b>uma noite confortável pra todo mundo</b>, do começo ao fim.', 'VIBE LIMPA', ''],
  ['04', 'FÉ NO MEIO<br>DA PISTA', 'A noite abre com oração e o som para por alguns minutos pra uma palavra rápida. <b>Depois? A pista volta mais forte.</b>', 'ORA · DANÇA · REPETE', 'goldbg'],
  ['05', 'DE VOLTA<br>PRA CASA:<br><span class="gold">BANGU</span>', 'O Bangu Atlético Clube já foi casa da Crewolada. Dia 19/12 a gente volta pra <b>fechar 2026 do jeito certo: com a família CrewLovers.</b>', 'HOME SWEET HOME', ''],
];
motivos.forEach(([n, t, body, chip, cls], i) => {
  const light = cls === 'paper' || cls === 'goldbg';
  add(D.d03, `0${i + 2}_motivo_${n}.png`, FW, FH, `${cls} grain grid`, `
   ${light ? '' : glows(i % 2 ? '#22A6FF' : '#E8B63E', '#FF2E88')}
   ${top(48, 'CREWOLADA <span class="' + (light ? '' : 'gold') + '">®</span>', `MOTIVO ${n}/05`)}
   <div class="abs anton out ${light ? 'k' : 'g'}" style="right:30px;top:80px;font-size:420px;opacity:${light ? .9 : 1}">${n}</div>
   <div class="abs st" style="left:60px;top:150px;transform:rotate(-3deg)"><span class="tape ${light ? 'k' : ''}" style="font-size:28px">${chip}</span></div>
   <div class="abs st anton" style="left:60px;top:470px;font-size:${t.split('<br>').length > 2 ? 128 : 150}px;line-height:.98">${t}</div>
   <div class="abs st" style="left:64px;right:120px;top:${t.split('<br>').length > 2 ? 900 : 820}px;font-size:38px;line-height:1.35;${light ? 'color:#1b1b1b' : 'color:#e9e6dd'}">${body}</div>
   <div class="abs st marker" style="right:60px;bottom:110px;font-size:40px;transform:rotate(-5deg);${light ? '' : 'color:var(--gold)'}">${i < 4 ? 'tem mais →' : 'último →'}</div>
   ${ticker(1286, !light)}
  `);
});
add(D.d03, '07_cta.png', FW, FH, 'grain grid', `
  ${glows('#E8B63E', '#22A6FF')}${top(48, 'CREWOLADA <span class="gold">®</span>', 'E AÍ?')}
  <div class="abs anton goldt" style="left:50px;top:130px;font-size:400px;line-height:.98">BORA?</div>
  <div class="abs st anton" style="left:60px;top:480px;font-size:92px;line-height:.98">PRÉ-RÉVEILLON<br>CREWOLADA</div>
  <div class="abs st" style="left:60px;top:700px;font-size:38px;line-height:1.4;color:#e9e6dd">Sábado, <b>19 de dezembro</b>, às <b>22h</b><br>Bangu Atlético Clube — Rio de Janeiro</div>
  <div class="abs st" style="left:60px;top:860px"><span class="btn">INGRESSOS ➜ crewolada.com/prereveillon</span></div>
  <div class="abs st" style="left:70px;top:1000px;transform:rotate(-3deg)"><span class="tape m" style="font-size:30px">LOTES LIMITADOS — QUANDO VIRA, VIRA</span></div>
  <div class="abs st marker gold" style="right:60px;top:1110px;font-size:44px;transform:rotate(-4deg)">salva e manda pra galera</div>
  <div class="logo" style="left:60px;top:1100px;width:200px;height:160px"></div>
  ${ticker(1286)}
`);

// 14/12 informações completas
add(D.d14, '01_capa.png', FW, FH, 'grain grid', `
  ${glows()}${top(48, 'CREWOLADA <span class="gold">®</span>', 'GUIA OFICIAL')}
  <div class="abs st" style="left:520px;top:150px;width:500px;height:625px;transform:rotate(5deg);box-shadow:0 40px 80px -20px rgba(0,0,0,.8)"><div class="flyer" style="inset:0"></div></div>
  <div class="abs st" style="left:640px;top:120px;transform:rotate(-8deg)"><span class="tape w" style="font-size:22px;padding:8px 40px">&nbsp;</span></div>
  <div class="abs st anton" style="left:60px;top:170px;font-size:150px;line-height:.98">TUDO<br>QUE VOCÊ<br><span class="goldt">PRECISA</span><br>SABER</div>
  <div class="abs st" style="left:60px;top:860px;transform:rotate(-3deg)"><span class="tape" style="font-size:40px">PRÉ-RÉVEILLON · 19.12</span></div>
  <div class="abs st" style="left:64px;top:980px;font-size:36px;color:#e9e6dd;line-height:1.4">Data, local, ingressos e como funciona a noite.<br><b>Salva esse post</b> e manda no grupo da galera.</div>
  <div class="abs st marker gold" style="right:60px;top:1150px;font-size:46px;transform:rotate(-5deg)">arrasta →</div>
  ${ticker(1286)}
`);
add(D.d14, '02_quando_onde.png', FW, FH, 'paper grain grid', `
  ${top(48, 'CREWOLADA ®', 'QUANDO & ONDE')}
  <div class="abs arch" style="left:60px;top:150px;font-size:30px;letter-spacing:.2em">QUANDO</div>
  <div class="abs st anton" style="left:56px;top:190px;font-size:300px;line-height:.98">19.12</div>
  <div class="abs st" style="left:64px;top:450px;transform:rotate(-2deg)"><span class="tape k" style="font-size:44px">SÁBADO · A PARTIR DAS 22H</span></div>
  <div class="scribble" style="left:60px;top:600px;width:960px;height:6px;background:#0A0A0A;transform:none"></div>
  <div class="abs arch" style="left:60px;top:650px;font-size:30px;letter-spacing:.2em">ONDE</div>
  <div class="abs st anton" style="left:56px;top:700px;font-size:170px;line-height:.98">BANGU<br>ATLÉTICO<br>CLUBE</div>
  <div class="abs st" style="left:64px;top:1170px;font-size:36px">Bangu · Rio de Janeiro/RJ — <b>de volta pra casa.</b></div>
  <div class="star" style="--s:90px;right:90px;top:690px;background:#0A0A0A"></div>
  ${ticker(1286, true)}
`);
add(D.d14, '03_ingressos.png', FW, FH, 'grain grid', `
  ${glows('#E8B63E', '#22A6FF')}${top(48, 'CREWOLADA <span class="gold">®</span>', 'INGRESSOS')}
  <div class="abs st anton" style="left:60px;top:140px;font-size:170px">INGRESSOS</div>
  <div class="abs st" style="left:60px;top:330px;font-size:38px;color:#e9e6dd">Só pelo site oficial:</div>
  <div class="abs st" style="left:60px;top:390px"><span class="btn" style="font-size:40px">crewolada.com/prereveillon</span></div>
  <div class="abs st" style="left:60px;top:540px;right:60px;display:grid;grid-template-columns:repeat(3,1fr);gap:18px">
    ${[['1º LOTE', '20'], ['2º LOTE', '25'], ['3º LOTE', '30']].map(([l, p], i) => `<div style="border:3px solid ${i ? 'rgba(255,255,255,.35)' : 'var(--gold)'};border-radius:18px;padding:26px 20px;text-align:center;${i ? '' : 'background:rgba(232,182,62,.12)'}">
      <div class="arch" style="font-size:24px;letter-spacing:.12em;${i ? '' : 'color:var(--gold)'}">${l}</div>
      <div class="anton" style="font-size:120px;margin-top:10px"><span style="font-size:44px;vertical-align:top">R$</span>${p}</div></div>`).join('')}
  </div>
  <div class="abs st" style="left:64px;right:60px;top:860px;font-size:36px;line-height:1.5;color:#e9e6dd">
   ✦ Pagamento em <b>Pix ou cartão</b>, direto no site<br>
   ✦ Ingresso digital com <b>QR Code no seu WhatsApp e e-mail</b><br>
   ✦ Na entrada é só mostrar o QR Code no celular</div>
  <div class="abs st" style="left:64px;top:1120px;transform:rotate(-3deg)"><span class="tape m" style="font-size:32px">ESGOTOU O LOTE? O PREÇO SOBE.</span></div>
  ${ticker(1286)}
`);
add(D.d14, '04_como_funciona.png', FW, FH, 'goldbg grain grid', `
  ${top(48, 'CREWOLADA ®', 'A NOITE')}
  <div class="abs st anton" style="left:60px;top:140px;font-size:150px;line-height:.98">COMO É UMA<br>NOITE DE<br>CREWOLADA</div>
  ${[['ORAÇÃO', 'A noite abre com a gente junto, entregando tudo pra Deus.'], ['BLACK MUSIC', 'Charme, rap, soul, R&B e hip hop gospel a noite inteira.'], ['PALAVRA NA PISTA', 'Uma pausa rápida, uma mensagem certeira. E a festa volta.'], ['VIBE LIMPA', 'Sem bebida alcoólica e sem cigarro. Confortável pra todo mundo.']].map(([t, b], i) => `
   <div class="abs st" style="left:60px;right:60px;top:${560 + i * 165}px;display:flex;gap:28px;align-items:flex-start">
     <div class="anton" style="font-size:96px;line-height:.98;width:110px;-webkit-text-stroke:3px #0A0A0A;color:transparent">0${i + 1}</div>
     <div><div class="anton" style="font-size:58px">${t}</div><div style="font-size:31px;margin-top:6px;line-height:1.3">${b}</div></div></div>`).join('')}
  ${ticker(1286, true)}
`);

// 10/12 convocação
add(D.d10, 'post_convocacao.png', FW, FH, 'grain grid', `
  ${glows()}${top(48, 'CREWOLADA <span class="gold">®</span>', 'CONVOCAÇÃO GERAL')}
  <div class="abs st anton" style="left:60px;top:150px;font-size:118px;line-height:.98">QUEM VAI<br>PASSAR O</div>
  <div class="abs st anton goldt" style="left:52px;top:370px;font-size:215px;line-height:.98">PRÉ-<br>RÉVEILLON</div>
  <div class="abs st anton" style="left:60px;top:740px;font-size:118px;line-height:.98">COM A<br><span class="out">CREWOLADA?</span></div>
  <div class="abs st" style="left:60px;top:1010px;transform:rotate(-4deg)"><span class="tape" style="font-size:46px">COMENTA “EU VOU”</span></div>
  <div class="abs st marker gold" style="left:520px;top:1110px;font-size:46px;transform:rotate(-5deg)">e marca quem vai contigo</div>
  <div class="logo" style="right:50px;top:110px;width:180px;height:150px"></div>
  ${ticker(1286)}
`);

// 11/12 marque quem vai — ingresso streetwear
add(D.d11, 'post_marque_quem_vai.png', FW, FH, 'paper grain grid', `
  ${top(48, 'CREWOLADA ®', 'ADMIT TWO')}
  <div class="abs st anton" style="left:60px;top:140px;font-size:150px;line-height:.98">MARCA QUEM<br>VAI COM <span style="color:var(--gold);-webkit-text-stroke:3px #0A0A0A">VOCÊ</span></div>
  <div class="abs st" style="left:60px;top:470px;width:960px;height:520px;background:#0A0A0A;color:#fff;border-radius:26px;transform:rotate(-2deg);box-shadow:0 40px 60px -25px rgba(0,0,0,.6);overflow:hidden">
    <div style="position:absolute;left:690px;top:-20px;bottom:-20px;border-left:5px dashed rgba(255,255,255,.35)"></div>
    <div style="position:absolute;left:660px;top:-35px;width:60px;height:60px;border-radius:50%;background:var(--paper)"></div>
    <div style="position:absolute;left:660px;bottom:-35px;width:60px;height:60px;border-radius:50%;background:var(--paper)"></div>
    <div class="arch gold" style="position:absolute;left:44px;top:40px;font-size:24px;letter-spacing:.2em">PRÉ-RÉVEILLON CREWOLADA · 19.12 · 22H</div>
    <div class="anton" style="position:absolute;left:44px;top:110px;font-size:96px">EU +</div>
    <div style="position:absolute;left:44px;top:250px;width:590px;border-bottom:5px solid var(--gold)"></div>
    <div class="marker" style="position:absolute;left:60px;top:190px;font-size:50px;color:#bbb">@marca_aqui</div>
    <div class="arch" style="position:absolute;left:44px;top:300px;font-size:22px;letter-spacing:.14em;opacity:.7">BANGU ATLÉTICO CLUBE — RIO DE JANEIRO</div>
    <div style="position:absolute;left:44px;top:380px;color:#fff"><div class="barcode" style="width:300px"></div></div>
    <div class="anton" style="position:absolute;left:730px;top:60px;font-size:60px;line-height:.98;text-align:center;width:200px">ADMIT<br><span class="gold" style="font-size:150px">2</span></div>
    <div class="arch" style="position:absolute;left:730px;top:400px;width:200px;text-align:center;font-size:20px;letter-spacing:.14em">Nº 2008</div>
  </div>
  <div class="abs st" style="left:60px;top:1080px;font-size:38px;line-height:1.35">Quem é o seu <b>+1</b> do Pré-Réveillon?<br>Marca aqui embaixo. <b>Sem desculpa.</b></div>
  ${ticker(1286, true)}
`);

// Countdown feed + stories
const countdown = [
  [D.d16, '3', 'FALTAM', 'DIAS', 'Ainda dá tempo de garantir o seu.'],
  [D.d17, '2', 'FALTAM', 'DIAS', 'Convocação geral: chama a galera toda.'],
  [D.d18, '1', 'É', 'AMANHÃ', 'Última chamada pra garantir no site.'],
  [D.d19, '0', 'É', 'HOJE', 'Portões às 22h. Nos vemos na pista.'],
];
countdown.forEach(([dir, n, a, b, line]) => {
  const today = n === '0';
  const big = today ? 'HOJE' : n === '1' ? 'AMANHÃ' : n;
  add(dir, 'post_feed_contagem.png', FW, FH, `${today ? 'goldbg' : ''} grain grid`, `
    ${today ? '' : glows()}${top(48, 'CREWOLADA ' + (today ? '®' : '<span class="gold">®</span>'), 'PRÉ-RÉVEILLON 19.12')}
    ${n === '2' || n === '3' ? `
      <div class="abs st anton" style="left:60px;top:150px;font-size:170px">FALTAM</div>
      <div class="abs anton goldt" style="left:20px;top:330px;font-size:820px;line-height:.82">${n}</div>
      <div class="abs anton out" style="left:560px;top:660px;font-size:240px">DIAS</div>` : `
      <div class="abs st anton" style="left:60px;top:160px;font-size:260px">É</div>
      <div class="abs st anton ${today ? '' : 'goldt'}" style="left:50px;top:400px;font-size:${today ? 470 : 300}px;line-height:.98">${big}</div>
      ${today ? '' : '<div class="abs st anton out" style="left:56px;top:700px;font-size:160px">ÚLTIMA<br>CHAMADA</div>'}`}
    <div class="abs st" style="left:60px;top:1040px;transform:rotate(-3deg)"><span class="tape ${today ? 'k' : ''}" style="font-size:40px">${line.toUpperCase()}</span></div>
    <div class="abs st" style="left:64px;top:1160px;font-size:34px">Ingressos: <b>crewolada.com/prereveillon</b></div>
    ${ticker(1286, today)}
  `);
  add(dir, 'story_contagem.png', 1080, 1920, `${today ? 'goldbg' : ''} grain grid`, `
    ${today ? '' : glows()}${top(130, 'CREWOLADA ' + (today ? '®' : '<span class="gold">®</span>'), 'PRÉ-RÉVEILLON')}
    <div class="abs st anton" style="left:60px;top:300px;font-size:200px">${a}</div>
    <div class="abs st anton ${today ? '' : 'goldt'}" style="left:40px;top:${n === '2' || n === '3' ? 470 : 520}px;font-size:${n === '2' || n === '3' ? 900 : (today ? 480 : 320)}px;line-height:${n === '2' || n === '3' ? '.82' : '.98'}">${big}</div>
    ${n === '2' || n === '3' ? '<div class="abs anton out" style="left:560px;top:920px;font-size:260px">DIAS</div>' : ''}
    <div class="abs st" style="left:60px;top:1260px;transform:rotate(-3deg)"><span class="tape ${today ? 'k' : ''}" style="font-size:40px">${line.toUpperCase()}</span></div>
    <div class="abs st" style="left:60px;right:60px;top:1420px;height:150px;border:4px dashed ${today ? '#0A0A0A' : 'var(--gold)'};border-radius:24px;display:flex;align-items:center;justify-content:center" class="arch"><span class="arch" style="font-size:26px;letter-spacing:.14em;opacity:.8">COLE AQUI O STICKER DE LINK</span></div>
    ${ticker(1700, today)}
  `);
});

// ---------- STORIES 1080x1920 (templates for stickers) ----------
const SW = 1080, SH = 1920;
const storyBase = (dir, file, cls, inner) => add(dir, file, SW, SH, `${cls} grain grid`, inner);
const stickerBox = (y, label, k) => `<div class="abs st" style="left:90px;right:90px;top:${y}px;height:240px;border:4px dashed ${k ? '#0A0A0A' : 'var(--gold)'};border-radius:28px;display:flex;align-items:center;justify-content:center"><span class="arch" style="font-size:26px;letter-spacing:.14em;opacity:.8;text-align:center;padding:0 40px;line-height:1.5">${label}</span></div>`;

storyBase(D.d15, 'story_enquete_ja_garantiu.png', '', `${glows()}${top(130)}
  <div class="abs st anton" style="left:60px;top:330px;font-size:170px;line-height:.98">VOCÊ JÁ<br><span class="goldt">GARANTIU</span><br>O SEU?</div>
  ${stickerBox(900, 'STICKER DE ENQUETE: “JÁ GARANTI” / “VOU GARANTIR AGORA”')}
  <div class="abs st" style="left:60px;top:1210px;transform:rotate(-3deg)"><span class="tape m" style="font-size:34px">O LOTE VIRA SEM AVISO</span></div>
  ${stickerBox(1340, 'STICKER DE LINK: crewolada.com/prereveillon')}
  ${ticker(1700)}`);
storyBase(D.d06, 'story_caixinha_musica.png', 'paper', `${top(130, 'CREWOLADA ®', 'PEDE A TUA')}
  <div class="abs st anton" style="left:60px;top:320px;font-size:150px;line-height:.98">QUAL MÚSICA<br>NÃO PODE<br><span style="color:var(--gold);-webkit-text-stroke:3px #0A0A0A">FALTAR</span><br>NO DIA 19?</div>
  ${stickerBox(1000, 'STICKER DE CAIXINHA DE PERGUNTA', true)}
  <div class="abs st marker" style="left:80px;top:1300px;font-size:50px;transform:rotate(-4deg)">charme, rap, soul, R&amp;B, hip hop gospel...</div>
  ${ticker(1700, true)}`);
storyBase(D.d06, 'story_quiz_estilo.png', '', `${glows('#22A6FF', '#E8B63E')}${top(130)}
  <div class="abs st anton" style="left:60px;top:320px;font-size:150px;line-height:.98">QUAL É A<br>SUA <span class="goldt">VIBE</span><br>NA PISTA?</div>
  ${stickerBox(900, 'ENQUETE: CHARME / RAP / SOUL / HIP HOP GOSPEL')}
  ${ticker(1700)}`);
storyBase(D.d11, 'story_marque.png', 'goldbg', `${top(130, 'CREWOLADA ®', 'TEU +1')}
  <div class="abs st anton" style="left:60px;top:330px;font-size:190px;line-height:.98">MARCA<br>QUEM VAI<br>COM VOCÊ</div>
  ${stickerBox(1000, 'STICKER DE MENÇÃO @', true)}
  <div class="abs st marker" style="left:80px;top:1300px;font-size:54px;transform:rotate(-4deg)">e repostem juntos!</div>
  ${ticker(1700, true)}`);
storyBase(D.d10, 'story_eu_vou.png', '', `${glows()}${top(130)}
  <div class="abs st anton" style="left:60px;top:320px;font-size:140px;line-height:.98">QUEM VAI<br>PASSAR O<br><span class="goldt">PRÉ-RÉVEILLON</span><br>COM A GENTE?</div>
  ${stickerBox(1010, 'ENQUETE: “EU VOU!” / “TÔ PENSANDO”')}
  ${stickerBox(1300, 'STICKER DE LINK')}
  ${ticker(1700)}`);
storyBase('Stories extras - usar durante a campanha', 'story_lote_virou.png', 'goldbg', `${top(130, 'CREWOLADA ®', 'ALERTA')}
  <div class="abs st anton" style="left:60px;top:330px;font-size:240px;line-height:.98">O LOTE<br>VIROU!</div>
  <div class="abs st" style="left:64px;top:860px;font-size:44px;line-height:1.35">O <b>__º lote esgotou</b>.<br>Agora é <b>R$ __</b> até acabar o próximo.</div>
  ${stickerBox(1140, 'STICKER DE LINK', true)}
  ${ticker(1700, true)}`);
storyBase('Stories extras - usar durante a campanha', 'story_ultimos_ingressos.png', '', `${glows('#FF2E88', '#E8B63E')}${top(130)}
  <div class="abs st anton" style="left:60px;top:330px;font-size:200px;line-height:.98">ÚLTIMOS<br><span class="goldt">INGRESSOS</span><br>DO LOTE</div>
  <div class="abs st" style="left:60px;top:960px;transform:rotate(-3deg)"><span class="tape m" style="font-size:40px">DEPOIS DISSO, O PREÇO SOBE</span></div>
  ${stickerBox(1140, 'STICKER DE LINK')}
  ${ticker(1700)}`);
storyBase('Stories extras - usar durante a campanha', 'story_link.png', '', `${glows()}${top(130)}
  <div class="logo" style="left:240px;top:280px;width:600px;height:500px"></div>
  <div class="abs st anton" style="left:60px;right:60px;top:830px;font-size:150px;text-align:center">PRÉ-<span class="goldt">RÉVEILLON</span></div>
  <div class="abs arch" style="left:0;right:0;top:990px;text-align:center;font-size:36px;letter-spacing:.12em">SÁB 19.12 · 22H · BANGU A.C.</div>
  ${stickerBox(1110, 'STICKER DE LINK: crewolada.com/prereveillon')}
  ${ticker(1700)}`);

// 19/12 — sequência de stories do dia
const hoje = [
  ['01_bom_dia', 'goldbg', 'BOM DIA,<br>CREWLOVERS.', 'HOJE TEM.', 'É o último aquecimento antes de 2027.'],
  ['02_bastidores', '', 'BASTIDORES:<br><span class="goldt">MONTANDO</span><br>A PISTA', 'GRAVE AQUI POR CIMA', 'Use como capa e grave a montagem do som por cima.'],
  ['03_ainda_da_tempo', '', 'AINDA<br>DÁ <span class="goldt">TEMPO?</span>', 'DÁ. MAS CORRE.', 'Garante no site antes de sair de casa.'],
  ['04_portoes', 'paper', 'PORTÕES<br>ÀS 22H', 'QR CODE NA MÃO', 'Deixa o ingresso aberto no celular e entra rapidinho.'],
  ['05_ao_vivo', '', 'TAMO<br><span class="goldt">AO VIVO</span>', 'BANGU A.C.', 'Marca @festacrewolada nos seus stories que a gente reposta.'],
  ['06_obrigado', 'goldbg', 'OBRIGADO,<br>CREWLOVERS.', 'QUE NOITE.', 'Posta tua foto e marca a gente. Até 2027!'],
];
hoje.forEach(([f, cls, title, tape, line]) => {
  const light = cls === 'paper' || cls === 'goldbg';
  storyBase(D.d19 + '/Stories do dia', `story_${f}.png`, cls, `${light ? '' : glows()}${top(130, 'CREWOLADA ' + (light ? '®' : '<span class="gold">®</span>'), '19.12 · PRÉ-RÉVEILLON')}
    <div class="abs st anton" style="left:60px;top:340px;font-size:${title.split('<br>').length > 2 ? 160 : 200}px;line-height:.98">${title}</div>
    <div class="abs st" style="left:60px;top:${title.split('<br>').length > 2 ? 900 : 820}px;transform:rotate(-3deg)"><span class="tape ${light ? 'k' : ''}" style="font-size:44px">${tape}</span></div>
    <div class="abs st" style="left:64px;right:64px;top:${title.split('<br>').length > 2 ? 1040 : 960}px;font-size:40px;line-height:1.35">${line}</div>
    ${ticker(1700, light)}`);
});

// ---------- CAPAS DE REELS 1080x1920 (conteúdo dentro da área 3:4 central) ----------
const capas = [
  [D.d01, '18 ANOS', 'DE HISTÓRIA', 'NÃO É APENAS UMA FESTA.', ''],
  [D.d02, 'POV:', 'VOCÊ CHEGANDO NA CREWOLADA', 'PRÉ-RÉVEILLON 19.12', ''],
  [D.d04, 'MELHORES', 'MOMENTOS', 'QUEM VIVEU, SABE.', 'paper'],
  [D.d06, 'QUAL MÚSICA', 'NÃO PODE FALTAR?', 'COMENTA A TUA', ''],
  [D.d07, 'CHAMANDO', 'OS CREWLOVERS', 'É COM VOCÊ', 'goldbg'],
  [D.d08, 'QUANDO TOCA', 'AQUELA BLACK MUSIC', 'QUE MARCOU SUA VIDA', ''],
  [D.d09, '2008 → 2026', 'A NOSSA HISTÓRIA', '18 ANOS DE CREWOLADA', 'paper'],
  [D.d11, 'MARCA', 'QUEM VAI COM VOCÊ', 'SEM DESCULPA', 'goldbg'],
  [D.d13, 'A PISTA', 'TÁ TE CHAMANDO', 'SÁB 19.12 · 22H', ''],
  [D.d15, 'JÁ GARANTIU', 'SEU INGRESSO?', 'O LOTE VIRA SEM AVISO', ''],
  [D.d17, 'FALTAM 2', 'DIAS', 'CONVOCAÇÃO GERAL', ''],
  [D.d18, 'É', 'AMANHÃ', 'ÚLTIMA CHAMADA', 'goldbg'],
  [D.d19, 'É', 'HOJE!', 'NOS VEMOS NA PISTA', 'goldbg'],
];
capas.forEach(([dir, a, b, tape, cls]) => {
  const light = cls === 'paper' || cls === 'goldbg';
  add(dir, 'capa_reel.png', SW, SH, `${cls} grain grid`, `
    ${light ? '' : glows()}${top(320, 'CREWOLADA ' + (light ? '®' : '<span class="gold">®</span>'), 'PRÉ-RÉVEILLON 19.12')}
    <div class="abs st anton ${light ? '' : 'goldt'}" style="left:60px;right:60px;top:470px;font-size:${a.length > 8 ? 230 : 320}px;line-height:.98">${a}</div>
    <div class="abs st anton" style="left:60px;right:60px;top:${a.length > 8 ? 650 : 720}px;font-size:${b.length > 14 ? 190 : 260}px;line-height:.98">${b}</div>
    <div class="abs st" style="left:60px;top:1240px;transform:rotate(-3deg)"><span class="tape ${light ? 'k' : ''}" style="font-size:44px">${tape}</span></div>
    <div class="logo" style="right:60px;top:1330px;width:200px;height:165px;${light ? 'background-color:#0A0A0A;border-radius:24px;background-size:84%' : ''}"></div>
    ${light ? '' : '<div class="star" style="--s:70px;left:80px;top:1400px"></div>'}
  `);
});

// ---------- OVERLAYS TRANSPARENTES p/ CapCut (1080x1920) ----------
const OV = (dir, file, inner) => add(dir, file, SW, SH, 'ov', inner, { transparent: true });
const shadow = 'text-shadow:0 6px 30px rgba(0,0,0,.65)';
OV(D.d02, 'overlay_01_POV_titulo.png', `<div class="abs st anton" style="left:60px;right:60px;top:300px;font-size:150px;${shadow}">POV:</div>
  <div class="abs st" style="left:60px;top:470px;transform:rotate(-2deg)"><span class="tape" style="font-size:46px">VOCÊ CHEGANDO NA CREWOLADA</span></div>`);
OV(D.d02, 'overlay_02_portao.png', `<div class="abs st" style="left:60px;top:1250px;transform:rotate(-3deg)"><span class="tape w" style="font-size:40px">QR CODE NA MÃO ✔</span></div>`);
OV(D.d02, 'overlay_03_ouve_o_grave.png', `<div class="abs st marker" style="left:70px;top:1180px;font-size:80px;color:#fff;transform:rotate(-5deg);${shadow}">aí você ouve o grave...</div>`);
OV(D.d02, 'overlay_04_pista.png', `<div class="abs st anton goldt" style="left:60px;top:1150px;font-size:220px;filter:drop-shadow(0 8px 20px rgba(0,0,0,.7))">E A PISTA<br>TÁ CHEIA</div>`);
OV(D.d04, 'overlay_quem_viveu_sabe.png', `<div class="abs st anton" style="left:60px;right:60px;top:300px;font-size:130px;${shadow}">QUEM VIVEU,<br><span class="goldt">SABE.</span></div>`);
OV(D.d04, 'overlay_selo_ano_EDITAR.png', `<div class="abs st" style="left:60px;top:1300px"><span class="stamp" style="font-size:40px;background:rgba(0,0,0,.55)">EDIÇÃO<br><span style="font-size:80px">20__</span></span></div>`);
OV(D.d08, 'overlay_quando_toca.png', `<div class="abs st anton" style="left:60px;right:60px;top:290px;font-size:112px;line-height:.98;${shadow}">QUANDO TOCA AQUELA<br><span class="goldt">BLACK MUSIC</span><br>QUE MARCOU SUA VIDA</div>`);
OV(D.d08, 'overlay_reacao.png', `<div class="abs st marker" style="left:70px;top:1220px;font-size:76px;color:#fff;transform:rotate(-4deg);${shadow}">e a pista inteira canta junto</div>`);
OV(D.d13, 'overlay_pista_chamando.png', `<div class="abs st anton" style="left:60px;right:60px;top:300px;font-size:150px;${shadow}">A PISTA<br><span class="goldt">TÁ TE CHAMANDO</span></div>`);
OV(D.d13, 'overlay_cta_final.png', `<div class="abs st" style="left:60px;right:60px;top:1150px;background:rgba(10,10,10,.82);border:3px solid var(--gold);border-radius:26px;padding:36px 40px">
  <div class="anton" style="font-size:90px">PRÉ-RÉVEILLON</div><div class="arch gold" style="font-size:32px;margin-top:8px;letter-spacing:.06em">SÁB 19.12 · 22H · BANGU A.C.</div>
  <div class="arch" style="font-size:30px;margin-top:14px">CREWOLADA.COM/PRERÉVEILLON</div></div>`);
OV('Kit geral - overlays para qualquer video', 'overlay_rodape_evento.png', `${ticker(1560, true)}`);
OV('Kit geral - overlays para qualquer video', 'overlay_logo_canto.png', `<div class="logo" style="right:50px;top:250px;width:200px;height:165px;filter:drop-shadow(0 6px 20px rgba(0,0,0,.6))"></div>`);
OV('Kit geral - overlays para qualquer video', 'overlay_cta_ingressos.png', `<div class="abs st" style="left:60px;right:60px;top:1150px;background:rgba(10,10,10,.82);border:3px solid var(--gold);border-radius:26px;padding:36px 40px">
  <div class="anton" style="font-size:90px">GARANTE O TEU</div><div class="arch gold" style="font-size:32px;margin-top:8px">CREWOLADA.COM/PRERÉVEILLON</div>
  <div class="arch" style="font-size:28px;margin-top:14px;letter-spacing:.06em">SÁB 19.12 · 22H · BANGU ATLÉTICO CLUBE</div></div>`);
OV(D.d05, 'overlay_convite_influencer.png', `<div class="abs st" style="left:60px;top:300px;transform:rotate(-3deg)"><span class="tape" style="font-size:42px">TE CONVIDO PRO PRÉ-RÉVEILLON</span></div>
  <div class="abs st" style="left:60px;right:60px;top:1250px;background:rgba(10,10,10,.82);border:3px solid var(--gold);border-radius:26px;padding:30px 36px">
  <div class="arch gold" style="font-size:30px">CREWOLADA · SÁB 19.12 · 22H</div><div class="arch" style="font-size:28px;margin-top:10px">CREWOLADA.COM/PRERÉVEILLON</div></div>`);
OV(D.d12, 'overlay_chamada_coletiva.png', `<div class="abs st anton" style="left:60px;right:60px;top:300px;font-size:140px;${shadow}">TÁ TODO MUNDO<br><span class="goldt">INDO.</span> E VOCÊ?</div>`);

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ deviceScaleFactor: 1 });
  const pg = await ctx.newPage();
  const only = process.argv[2];
  for (const it of items) {
    if (only && !(it.dir + '/' + it.file).includes(only)) continue;
    const dir = path.join(OUT, it.dir);
    fs.mkdirSync(dir, { recursive: true });
    await pg.setViewportSize({ width: it.w, height: it.h });
    fs.writeFileSync(path.join(__dirname, '_tmp.html'), page(it.w, it.h, it.cls, it.html, it.transparent ? '.cv.ov{background:transparent}' : ''));
    await pg.goto('file://' + path.join(__dirname, '_tmp.html'), { waitUntil: 'load' });
    await pg.evaluate(require('./layout'));
    await pg.locator('#cv').screenshot({ path: path.join(dir, it.file), omitBackground: !!it.transparent });
  }
  await browser.close();
  console.log('ok', items.length);
})();
