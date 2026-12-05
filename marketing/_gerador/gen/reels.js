// Motion reels (1080x1920, 30fps): kinetic typography rendered frame by frame, then encoded with ffmpeg.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { CSS, TICKER, NOISE } = require('./base');

const OUT = process.env.OUT;
const FPS = 30;
const W = 1080, H = 1920;

// ---------- element helpers ----------
const A = (a, d = 0, dur) => `data-a="${a}" data-d="${d}"${dur ? ` data-dur="${dur}"` : ''}`;
const h = (txt, size, a = 'up', d = 0, cls = '') => `<div class="anton fitl ${cls}" style="font-size:${size}px" ${A(a, d)}>${txt}</div>`;
const p = (txt, size = 46, a = 'up', d = 0, extra = '') => `<div style="font-size:${size}px;line-height:1.3;color:#ECE8DE;${extra}" ${A(a, d)}>${txt}</div>`;
const tape = (txt, size = 44, a = 'stamp', d = 0, cls = '', rot = -3) => `<div style="margin:18px 0;--r:${rot}deg" ${A(a, d)}><span class="tape ${cls}" style="font-size:${size}px">${txt}</span></div>`;
const mk = (txt, size = 64, a = 'up', d = 0, color = 'var(--gold)') => `<div class="marker" style="font-size:${size}px;color:${color};--r:-4deg" ${A(a, d)}>${txt}</div>`;
const sp = (px) => `<div style="height:${px}px"></div>`;
const count = (to, size, d = 0, suf = '', pre = '', cls = 'goldt') => `<div class="anton fitl ${cls}" style="font-size:${size}px" data-a="count" data-to="${to}" data-pre="${pre}" data-suf="${suf}" data-d="${d}" data-dur="1.1">${pre}0${suf}</div>`;

function cta(light = false) {
  return [3.4, `
    <div class="logo" style="position:relative;width:520px;height:430px;align-self:center;${light ? 'background-color:#0A0A0A;border-radius:40px;background-size:86%' : ''}" ${A('pop', 0)}></div>
    ${sp(30)}
    ${h('PRÉ-<span class="' + (light ? '' : 'goldt') + '">RÉVEILLON</span>', 170, 'up', .25, 'center')}
    <div class="arch center" style="font-size:40px;letter-spacing:.1em;margin-top:14px" ${A('up', .4)}>SÁB 19.12 · 22H · BANGU A.C.</div>
    ${sp(40)}
    <div style="align-self:center" ${A('pop', .6)}><span class="btn" style="font-size:38px">crewolada.com/prereveillon</span></div>
    ${sp(20)}
    ${mk('link na bio', 56, 'up', .9, light ? '#0A0A0A' : 'var(--gold)').replace('class="marker"', 'class="marker center"')}
  `, light ? 'goldbg' : ''];
}

// scene = [duration, html, bgClass?, opts?]
const REELS = [];
const R = (dir, file, scenes) => REELS.push({ dir, file, scenes });

R('01-12 Reel - 18 anos de historia', 'reel_18_anos.mp4', [
  [1.7, `${h('2008.', 380, 'pop', 0, 'goldt')}${tape('CAMPO GRANDE · ZONA OESTE · RJ', 40, 'stamp', .35)}`],
  [2.0, `${h('UM DJ', 260, 'up', 0)}${h('DA IGREJA', 200, 'up', .15, 'goldt')}${mk('+ uma pergunta...', 72, 'up', .7)}`],
  [2.6, `${h('POR QUE', 200, 'up', 0)}${h('ESCOLHER', 200, 'up', .12)}${h('ENTRE A <span class="goldt">FÉ</span>', 200, 'up', .24)}${h('E UMA NOITE', 150, 'up', .5, 'out')}${h('BOA DE MÚSICA?', 150, 'up', .62)}`],
  [2.2, `${p('na primeira noite', 50, 'up', 0)}${count(100, 420, .1, '', '~')}${h('PESSOAS', 180, 'up', .3)}`],
  [2.2, `${p('anos depois, numa noite só', 50, 'up', 0)}${count(2300, 330, .1, '', '+')}${h('PESSOAS', 180, 'up', .3)}`, 'goldbg'],
  [2.0, `${h('18 ANOS', 300, 'pop', 0)}${h('DEPOIS', 300, 'up', .2, 'out g')}`],
  [3.0, `${h('A CREWOLADA', 170, 'up', 0)}${h('NÃO É APENAS', 170, 'up', .15)}${h('UMA FESTA.', 200, 'up', .3, 'goldt')}${sp(30)}${tape('É FAMÍLIA.', 50, 'stamp', 1.0, 'w', -3)}${tape('É FÉ.', 50, 'stamp', 1.3, '', 2)}${tape('É PISTA.', 50, 'stamp', 1.6, 'm', -2)}`],
  cta(),
]);

R('09-12 Video - Historia desde 2008', 'video_historia_2008.mp4', [
  [2.4, `${mk('a nossa história', 80, 'up', 0)}${h('2008', 400, 'pop', .2, 'goldt')}${h('→ 2026', 220, 'left', .6, 'out')}`],
  [3.0, `${tape('CAP. 01 — O DJ', 40, 'stamp', 0)}${h('DIEGO,', 200, 'up', .15)}${h('O DJ DEE,', 200, 'up', .3, 'goldt')}${p('cresceu dentro da igreja e aprendeu a discotecar com um amigo. Tocando em eventos de igreja, viu a reação da juventude.', 50, 'up', .6)}`],
  [3.0, `${h('FALTAVA', 220, 'up', 0)}${h('UMA FESTA', 220, 'up', .15)}${h('PRA GENTE.', 220, 'up', .3, 'goldt')}${p('Um lugar onde ninguém precisasse esconder a fé nem a vontade de dançar.', 50, 'up', .7)}`],
  [3.2, `${tape('CAP. 02 — SETEMBRO DE 2008', 40, 'stamp', 0)}${h('O LOCAL MUDOU', 150, 'up', .2)}${h('DIAS ANTES.', 150, 'up', .35, 'goldt')}${p('Foi preciso pegar um <b>empréstimo</b> pra pagar o salão e o som.', 52, 'up', .8)}`],
  [2.6, `${p('mesmo assim, apareceram', 50, 'up', 0)}${count(100, 420, .1, '', '~')}${h('PESSOAS', 180, 'up', .3)}${mk('e a noite aconteceu.', 70, 'up', 1.2)}`, 'goldbg'],
  [3.4, `${tape('CAP. 03 — A NOITE CREWOLADA', 40, 'stamp', 0)}${h('ORAÇÃO', 190, 'left', .15)}${h('BLACK MUSIC', 190, 'left', .35, 'goldt')}${h('PALAVRA', 190, 'left', .55)}${h('E PISTA DE NOVO.', 150, 'left', .75, 'out')}${p('Charme, rap, soul e hip hop gospel. Sem álcool, sem cigarro.', 48, 'up', 1.2)}`],
  [2.8, `${h('A CADA', 200, 'up', 0)}${h('DOIS MESES', 200, 'up', .15, 'goldt')}${p('A festa cresceu. E o <b>Bangu Atlético Clube</b> virou uma das nossas casas.', 52, 'up', .6)}`],
  [2.6, `${p('no auge, numa noite só', 50, 'up', 0)}${count(2300, 330, .1, '', '~')}${h('PESSOAS', 180, 'up', .3)}`],
  [2.8, `${tape('CAP. 04 — 2026', 40, 'stamp', 0)}${h('A CREWOLADA', 180, 'up', .15)}${h('CONTINUA.', 230, 'up', .3, 'goldt')}${p('Tardezinha no Rio da Prata. E agora...', 52, 'up', .8)}`],
  [3.0, `${h('DE VOLTA', 230, 'pop', 0)}${h('PRA CASA:', 230, 'up', .2)}${h('BANGU.', 300, 'pop', .5)}`, 'goldbg'],
  [2.6, `${h('18 ANOS.', 260, 'up', 0, 'goldt')}${h('MESMA FÉ.', 200, 'up', .25)}${h('MESMA PISTA.', 200, 'up', .5, 'out')}`],
  cta(),
]);

R('06-12 Reel - Qual musica nao pode faltar', 'reel_qual_musica.mp4', [
  [2.6, `${h('QUAL MÚSICA', 190, 'up', 0)}${h('NÃO PODE', 230, 'up', .15)}${h('FALTAR?', 300, 'pop', .35, 'goldt')}`],
  [0.6, `${h('CHARME', 330, 'pop', 0)}`, 'goldbg'],
  [0.6, `${h('RAP', 460, 'pop', 0, 'goldt')}`],
  [0.6, `${h('SOUL', 420, 'pop', 0)}`, 'paper'],
  [0.6, `${h('R&amp;B', 440, 'pop', 0, 'out g')}`],
  [0.8, `${h('HIP HOP', 300, 'pop', 0)}${h('GOSPEL', 300, 'pop', .1)}`, 'goldbg'],
  [3.4, `${h('COMENTA', 260, 'up', 0, 'goldt')}${h('A TUA', 260, 'up', .15)}${mk('a mais pedida entra no set do dia 19', 64, 'up', .7)}${tape('1 MÚSICA POR COMENTÁRIO', 40, 'stamp', 1.2)}`],
  cta(),
]);

R('07-12 Video - Convocando os CrewLovers', 'video_crewlovers_versao_texto.mp4', [
  [2.2, `${h('ALÔ,', 300, 'pop', 0)}${h('CREWLOVERS', 220, 'up', .25, 'goldt')}`],
  [2.6, `${h('ISSO AQUI', 200, 'up', 0)}${h('É UMA', 200, 'up', .15)}${h('CONVOCAÇÃO.', 200, 'pop', .35, 'goldt')}`],
  [3.0, `${p('Você que', 56, 'up', 0)}${h('DANÇOU', 180, 'left', .15)}${h('CANTOU', 180, 'left', .35, 'goldt')}${h('FEZ AMIZADE', 180, 'left', .55)}${h('ACHOU SEU CREW', 150, 'left', .75, 'out')}${p('numa Crewolada...', 56, 'up', 1.1)}`],
  [2.6, `${h('DIA 19.12', 230, 'pop', 0, 'goldt')}${h('A GENTE', 200, 'up', .2)}${h('TE ESPERA.', 200, 'up', .35)}`, 'goldbg'],
  [2.4, `${h('TRAZ', 260, 'up', 0)}${h('QUEM NUNCA', 200, 'up', .15, 'goldt')}${h('FOI.', 260, 'pop', .35)}`],
  cta(),
]);

R('10-12 Convocacao - Quem vai', 'reel_convocacao.mp4', [
  [2.2, `${h('CONVOCAÇÃO', 200, 'pop', 0, 'goldt')}${h('GERAL', 300, 'up', .2)}`],
  [3.0, `${h('QUEM VAI', 220, 'up', 0)}${h('PASSAR O', 220, 'up', .15)}${h('PRÉ-RÉVEILLON', 170, 'pop', .35, 'goldt')}${h('COM A GENTE?', 170, 'up', .55)}`],
  [2.8, `${tape('COMENTA “EU VOU”', 64, 'stamp', 0)}${mk('e marca quem vai com você', 70, 'up', .4)}`, 'goldbg'],
  cta(),
]);

R('11-12 Reel - Marque quem vai com voce', 'reel_marque.mp4', [
  [2.0, `${h('MARCA', 360, 'pop', 0)}${h('AQUELE', 260, 'up', .2, 'goldt')}${h('QUE...', 260, 'up', .35)}`],
  [1.6, `${mk('...nunca perdeu uma Crewolada', 116, 'pop', 0, '#fff')}`],
  [1.6, `${mk('...sabe todos os passinhos de charme', 116, 'pop', 0, '#0A0A0A')}`, 'goldbg'],
  [1.6, `${mk('...canta mais alto que o som', 116, 'pop', 0, '#fff')}`],
  [1.6, `${mk('...vai te dar carona', 116, 'pop', 0, '#0A0A0A')}`, 'paper'],
  [1.8, `${mk('...ainda não conhece a Crewolada', 116, 'pop', 0, 'var(--gold)')}`],
  [2.6, `${h('MARCA', 300, 'up', 0)}${h('AÍ EMBAIXO', 220, 'up', .15, 'goldt')}${tape('SEM DESCULPA', 54, 'stamp', .6, 'm')}`],
  cta(),
]);

R('14-12 Post - Informacoes completas', 'reel_informacoes.mp4', [
  [2.0, `${h('ANOTA', 360, 'pop', 0, 'goldt')}${h('AÍ.', 360, 'up', .2)}`],
  [2.2, `${tape('QUANDO', 40, 'stamp', 0, 'k')}${h('SÁBADO', 220, 'up', .15)}${h('19.12', 360, 'pop', .3)}${h('22H', 220, 'up', .5, 'out k')}`, 'goldbg'],
  [2.2, `${tape('ONDE', 40, 'stamp', 0)}${h('BANGU', 300, 'up', .15, 'goldt')}${h('ATLÉTICO', 220, 'up', .3)}${h('CLUBE', 220, 'up', .45)}`],
  [2.6, `${tape('INGRESSOS', 40, 'stamp', 0)}${h('SÓ NO SITE', 200, 'up', .15)}${p('Pix ou cartão. Ingresso com <b>QR Code</b> direto no seu <b>WhatsApp e e-mail</b>.', 54, 'up', .5)}${tape('POR LOTES — QUANDO VIRA, SOBE', 40, 'stamp', 1.0, 'm')}`],
  [2.6, `${tape('A NOITE', 40, 'stamp', 0)}${h('ORAÇÃO', 170, 'left', .1)}${h('BLACK MUSIC', 170, 'left', .25, 'goldt')}${h('PALAVRA', 170, 'left', .4)}${h('VIBE LIMPA', 170, 'left', .55, 'out')}${p('sem álcool e sem cigarro', 50, 'up', .9)}`],
  cta(),
]);

R('15-12 Video - Ja garantiu seu ingresso', 'reel_ja_garantiu.mp4', [
  [2.4, `${h('VOCÊ JÁ', 260, 'up', 0)}${h('GARANTIU', 260, 'up', .15, 'goldt')}${h('O SEU?', 260, 'pop', .35)}`],
  [2.8, `<div ${A('up', 0)} class="arch" style="font-size:64px;display:flex;align-items:center;gap:30px"><span style="width:90px;height:90px;border:6px solid #fff;border-radius:14px;display:inline-block"></span>AINDA NÃO</div>${sp(40)}
    <div ${A('up', .4)} class="arch gold" style="font-size:64px;display:flex;align-items:center;gap:30px"><span style="width:90px;height:90px;border:6px solid var(--gold);border-radius:14px;display:inline-flex;align-items:center;justify-content:center;font-size:80px" data-a="pop" data-d="1">✓</span>JÁ GARANTI</div>
    ${sp(50)}${mk('se você marcou a primeira... corre.', 66, 'up', 1.4)}`],
  [2.4, `${h('O LOTE', 300, 'up', 0)}${h('VIRA', 330, 'pop', .2, 'goldt')}${h('SEM AVISO.', 230, 'up', .4)}`, ''],
  [2.4, `${h('PIX OU', 260, 'up', 0)}${h('CARTÃO', 260, 'up', .15, 'goldt')}${p('Leva 2 minutos. O QR Code chega no seu WhatsApp.', 54, 'up', .5)}`, 'goldbg'],
  cta(),
]);

const countdownReel = (dir, file, big, sub, line, light) => R(dir, file, [
  [1.2, `${h(sub[0], 330, 'pop', 0)}`],
  [2.4, `${h(big, big.length > 2 ? 330 : 900, 'pop', 0, light ? '' : 'goldt')}${sub[1] ? h(sub[1], 260, 'up', .3, 'out' + (light ? ' k' : '')) : ''}`, light ? 'goldbg' : ''],
  [2.2, `${h(line[0], 200, 'up', 0)}${h(line[1], 200, 'up', .15, 'goldt')}${tape(line[2], 46, 'stamp', .5, 'm')}`],
  cta(light),
]);
countdownReel('16-12 Contagem - Faltam 3 dias', 'reel_faltam_3_dias.mp4', '3', ['FALTAM', 'DIAS'], ['AINDA', 'DÁ TEMPO', 'MAS O LOTE TÁ ACABANDO'], false);
countdownReel('17-12 Reel - Faltam 2 dias', 'reel_faltam_2_dias.mp4', '2', ['FALTAM', 'DIAS'], ['CONVOCAÇÃO', 'GERAL', 'CHAMA A GALERA TODA'], false);
countdownReel('18-12 Reel - E amanha', 'reel_e_amanha.mp4', 'AMANHÃ', ['É...', ''], ['ÚLTIMA', 'CHAMADA', 'GARANTE HOJE NO SITE'], false);
countdownReel('19-12 Reel - E HOJE + Stories ao vivo', 'reel_e_hoje.mp4', 'HOJE', ['É...', ''], ['PORTÕES', 'ÀS 22H', 'NOS VEMOS NA PISTA'], true);

R('Kit geral - overlays para qualquer video', 'cartela_final_3s_para_colar_no_fim.mp4', [cta()]);

// ---------- page ----------
function html(reel) {
  let t0 = 0;
  const scenes = reel.scenes.map(([dur, inner, bg]) => {
    const s = `<section class="scene ${bg || ''}" data-s="${t0}" data-e="${t0 + dur}">${inner}</section>`;
    t0 += dur;
    return s;
  });
  reel.total = t0;
  return `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}
  body{width:${W}px;height:${H}px;overflow:hidden;background:#0B0B0B}
  .stage{position:absolute;inset:0;overflow:hidden;background:#0B0B0B}
  .scene{position:absolute;inset:0;display:none;flex-direction:column;justify-content:center;padding:300px 70px 430px;background:#0B0B0B;color:#fff;overflow:hidden;font-family:DM,sans-serif}
  .scene::before{content:'';position:absolute;inset:0;z-index:0;background-image:linear-gradient(rgba(255,255,255,.05) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.05) 1px,transparent 1px);background-size:60px 60px}
  .scene::after{content:'';position:absolute;z-index:0;width:900px;height:900px;left:-380px;top:-300px;border-radius:50%;background:radial-gradient(circle,rgba(232,182,62,.38),rgba(232,182,62,0) 65%)}
  .scene.goldbg::before,.scene.paper::before{background-image:linear-gradient(rgba(0,0,0,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(0,0,0,.07) 1px,transparent 1px)}
  .scene.goldbg::after,.scene.paper::after{display:none}
  .scene.goldbg{background:var(--gold);color:#0A0A0A}.scene.paper{background:var(--paper);color:#0A0A0A}
  .scene.goldbg p,.scene.goldbg div[style*="ECE8DE"],.scene.paper div[style*="ECE8DE"]{color:#1a1a1a!important}
  .scene .goldt{}
  .scene.goldbg .goldt,.scene.paper .goldt{background:none;color:#0A0A0A;-webkit-text-stroke:0}
  .scene.goldbg .out{-webkit-text-stroke-color:#0A0A0A}
  .fitl{white-space:nowrap;line-height:.98}
  .center{text-align:center;align-self:center}
  [data-a]{will-change:transform,opacity}
  .bgfx{position:absolute;inset:0;pointer-events:none;z-index:1}
  .scene>*{position:relative;z-index:2}
  .fx{position:absolute;inset:0;pointer-events:none;z-index:40}
  #flash{background:#fff;opacity:0}
  #grain{background-image:var(--noise);opacity:.14;mix-blend-mode:overlay}
  .topr{position:absolute;top:150px;left:56px;right:56px;z-index:30;display:flex;justify-content:space-between;font-family:Archivo;font-size:22px;letter-spacing:.2em;mix-blend-mode:difference;color:#fff}
  </style></head><body><div class="stage">
  ${scenes.join('')}
  <div class="topr"><span>● CREWOLADA ®</span><span>PRÉ-RÉVEILLON 19.12</span></div>
  <div class="ticker" id="tk" style="top:${H - 330}px;z-index:30"><span id="tkt" style="padding-left:20px">${TICKER.repeat(8)}</span></div>
  <div class="fx" id="grain"></div><div class="fx" id="flash"></div>
  </div>
  <script>
  const clamp=(v)=>Math.max(0,Math.min(1,v));
  const out3=(x)=>1-Math.pow(1-x,3);
  const back=(x)=>{const c1=1.70158,c3=c1+1;return 1+c3*Math.pow(x-1,3)+c1*Math.pow(x-1,2)};
  const scenes=[...document.querySelectorAll('.scene')];
  // fit headlines to width once (all scenes visible for measuring)
  window.prep=async()=>{await document.fonts.ready;
    for(const sc of scenes){sc.style.display='flex';
      sc.querySelectorAll('.fitl').forEach(e=>{e.style.display='inline-block';let fs=parseFloat(e.style.fontSize);const max=${W - 140};
        while(e.scrollWidth>max&&fs>20){fs*=.97;e.style.fontSize=fs+'px'} e.style.display='block'; if(e.classList.contains('center'))e.style.textAlign='center';});
      // shrink whole scene if too tall
      let k=1; while(sc.scrollHeight>sc.clientHeight+2&&k>.5){k*=.95;sc.querySelectorAll('.fitl').forEach(e=>e.style.fontSize=parseFloat(e.style.fontSize)*.95+'px')}
      sc.style.display='none';}
  };
  window.R=(t,frame)=>{
    let cut=0;
    for(const sc of scenes){const s=+sc.dataset.s,e=+sc.dataset.e;const on=t>=s&&t<e;sc.style.display=on?'flex':'none';if(!on)continue;cut=s;
      const lt=t-s;const z=1+0.05*(lt/(e-s));sc.style.transform='scale('+z+')';
      sc.querySelectorAll('[data-a]').forEach(el=>{const d=+el.dataset.d||0;const dur=+el.dataset.dur||(el.dataset.a==='pop'||el.dataset.a==='stamp'?.32:.45);
        const x=clamp((lt-d)/dur);const a=el.dataset.a;const r=el.style.getPropertyValue('--r')||'0deg';
        if(a==='up'){const k=out3(x);el.style.opacity=k;el.style.transform='translateY('+(90*(1-k))+'px)';el.style.filter='blur('+(8*(1-k))+'px)'}
        else if(a==='left'){const k=out3(x);el.style.opacity=k;el.style.transform='translateX('+(-160*(1-k))+'px)'}
        else if(a==='fade'){el.style.opacity=x}
        else if(a==='pop'){const k=x>=1?1:back(x);el.style.opacity=clamp(x*3);el.style.transform='scale('+(1.9-0.9*k)+')';}
        else if(a==='stamp'){const k=x>=1?1:back(x);el.style.opacity=clamp(x*3);el.style.transform='rotate('+r+') scale('+(2.2-1.2*k)+')';}
        else if(a==='count'){const k=out3(x);el.style.opacity=clamp(x*4);const v=Math.round(+el.dataset.to*k);el.textContent=el.dataset.pre+v.toLocaleString('pt-BR')+el.dataset.suf;}
      });}
    const ft=t-cut;document.getElementById('flash').style.opacity=cut>0?Math.max(0,.55*(1-ft/.12)):0;
    document.getElementById('tkt').style.transform='translateX('+(-(t*140)%1600)+'px)';
    const g=document.getElementById('grain');g.style.backgroundPosition=((frame*137)%300)+'px '+((frame*71)%300)+'px';
  };
  </script></body></html>`;
}

(async () => {
  const only = process.argv[2];
  const list = REELS.filter((r) => !only || r.file.includes(only));
  const browser = await chromium.launch();
  const work = path.join(__dirname, 'frames');
  await Promise.all([0, 1, 2, 3].map(async (wi) => {
    const pg = await browser.newPage({ viewport: { width: W, height: H } });
    for (let i = wi; i < list.length; i += 4) {
      const reel = list[i];
      const fdir = path.join(work, reel.file);
      fs.rmSync(fdir, { recursive: true, force: true });
      fs.mkdirSync(fdir, { recursive: true });
      const f = path.join(__dirname, `_reel${wi}.html`);
      fs.writeFileSync(f, html(reel).replace('#grain{background-image:var(--noise)', `#grain{background-image:${NOISE}`));
      await pg.goto('file://' + f);
      await pg.evaluate(() => window.prep());
      const n = Math.round(reel.total * FPS);
      for (let k = 0; k < n; k++) {
        await pg.evaluate(([t, k]) => window.R(t, k), [k / FPS, k]);
        await pg.screenshot({ path: path.join(fdir, String(k).padStart(5, '0') + '.jpg'), type: 'jpeg', quality: 92 });
      }
      const dest = path.join(OUT, reel.dir);
      fs.mkdirSync(dest, { recursive: true });
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', path.join(fdir, '%05d.jpg'),
        '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-shortest', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18',
        '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '128k', path.join(dest, reel.file)]);
      fs.rmSync(fdir, { recursive: true, force: true });
      console.log('done', reel.file, reel.total.toFixed(1) + 's');
    }
  }));
  await browser.close();
})();
