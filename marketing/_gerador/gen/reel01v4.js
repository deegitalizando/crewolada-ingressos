// Reel 01/12 v4 — synced to DJ Dee's own narration (timeline.json from the audio edit).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { CSS, NOISE } = require('./base');

const OUT = process.env.OUT;
const AUDIO = process.env.AUDIO;
const TL = JSON.parse(fs.readFileSync(process.env.TL, 'utf8'));
const K = TL.k;
const FPS = 30, W = 1080, H = 1920;

const L = (txt, cls = '', d = 0, style = '') => `<div class="ln" style="${style}"><span class="in ${cls}" data-d="${d}">${txt}</span></div>`;
const lab = (txt, d = 0, style = '') => `<div class="lab fade" data-d="${d}" style="${style}">${txt}</div>`;
const ph = (n, x, y, w, r, d) => `<div class="print" data-d="${d}" style="left:${x}px;top:${y}px;width:${w}px;--r:${r}deg"><img src="foto${n}.jpg"></div>`;
const bgph = (n, extra = '') => `<div class="bgph" style="background-image:url(foto${n}.jpg);${extra}"></div><div class="duo"></div><div class="shade"></div>`;

// scenes: [startKey, bg, html(rel), opts]; rel(key, off) = seconds from scene start
const SCN = [
  ['K1', 'ink', (r) => `
    ${bgph(5)}
    <div class="logo fade" data-d="-1" style="left:50%;top:250px;width:330px;height:272px;transform:translateX(-50%)"></div>
    <div class="blk" style="top:820px;text-align:center">${L('<span data-count="2300" data-from="2000" data-cd="0" data-cdur=".9">2.000</span>', 'a mus num', -1, 'font-size:400px;line-height:.9')}</div>
    <div class="blk" style="top:1200px;text-align:center">${L('PESSOAS', 'a', -1, 'font-size:190px')}</div>
    <div class="blk" style="top:1400px;text-align:center">${L('numa noite só.', 'serif', r('K2', -.05))}</div>`, { cut: 1, photo: 1 }],
  ['K3', 'ink', (r) => `
    <div class="flash">${[3, 4, 2, 5, 3, 4].map((n, i) => `<div class="bgph fl" data-i="${i}" style="background-image:url(foto${n}.jpg)"></div>`).join('')}</div><div class="duo"></div><div class="shade"></div>
    <div class="blk" style="top:700px">${lab('ESSE FOI O NOSSO', 0)}</div>
    <div class="blk" style="top:760px">${L('RECORDE', 'a mus', .05, 'font-size:300px')}${L('DE PÚBLICO.', 'a', .3, 'font-size:220px')}</div>`, { cut: 1, photo: 1 }],
  ['K4a', 'bone', () => `<div class="blk" style="top:720px">${L('SEM', 'a ink', -.3, 'font-size:330px')}${L('ÁLCOOL.', 'a ink', -.25, 'font-size:330px')}</div>`, { cut: 1 }],
  ['K4b', 'mustard', () => `<div class="blk" style="top:720px">${L('SEM', 'a ink', -.3, 'font-size:330px')}${L('CIGARRO.', 'a ink', -.25, 'font-size:330px')}</div>`, { cut: 1 }],
  ['K5', 'ink', () => `<div class="blk" style="top:720px">${L('COM', 'a', -.3, 'font-size:330px')}${L('PROPÓSITO.', 'a mus', -.25, 'font-size:330px')}</div>`, { cut: 1 }],
  ['K6', 'ink', () => `
    <div class="blk" style="top:760px">${L('Mas nem sempre', 'serif big', .05)}${L('foi assim.', 'serif big mus', .45)}</div>`],
  ['K7', 'ink', (r) => `
    <div class="blk" style="top:520px">${L('Volta comigo pra', 'serif', .05)}</div>
    <div class="huge" style="left:60px;top:640px">${L('2008', 'a mus', r('K7', .9), 'font-size:560px;line-height:.86')}</div>`, { wipeOut: 1 }],
  ['K8', 'bone', () => `
    ${ph(1, 150, 300, 780, -3, 0)}
    <div class="blk" style="top:1190px">${lab('A PRIMEIRA CREWOLADA', .3)}</div>
    <div class="blk" style="top:1240px">${L('06.09.2008', 'a ink', .45, 'font-size:220px')}</div>`],
  ['K9', 'ink', (r) => `
    <div class="blk" style="top:620px">${lab('O COMEÇO', .02)}</div>
    <div class="blk" style="top:690px">${L('UM DJ', 'a', .05, 'font-size:260px')}${L('CRISTÃO', 'a mus', .35, 'font-size:260px')}</div>
    <div class="blk" style="top:1230px">${L('e uma pergunta simples:', 'serif', r('K10', 0))}</div>`],
  ['K11', 'ink', () => `
    <div class="quote fade" data-d="0">“</div>
    <div class="blk" style="top:640px">${L('POR QUE O JOVEM', 'a', .05, 'font-size:150px')}${L('CRISTÃO NÃO PODE', 'a', .75, 'font-size:150px')}${L('TER UM EVENTO PRA', 'a', 1.55, 'font-size:150px')}${L('SE DIVERTIR COM', 'a', 2.45, 'font-size:150px')}${L('<span class="mus">MÚSICA BOA?</span>', 'a', 3.35, 'font-size:150px')}</div>`],
  ['K12', 'bone', () => `
    <div class="blk" style="top:420px">${lab('A PRIMEIRA NOITE', .05)}</div>
    <div class="blk" style="top:470px">${L('<span data-count="100" data-pre="~" data-cd="1.0" data-cdur="1.2">~0</span>', 'a ink num', .9, 'font-size:470px;line-height:.9')}</div>
    <div class="rule" data-d="1.3" style="top:930px"></div>
    <div class="blk cols" style="top:970px">
      <div>${L('pessoas.', 'serif ink', 1.4)}</div>
      <div>${L('<span class="small ink">Local trocado dias antes.<br>Som pago com empréstimo.</span>', '', 1.6)}</div></div>`],
  ['K13', 'ink', () => `
    <div class="blk" style="top:560px">${lab('2008 — 2026', .05)}</div>
    <div class="tl" style="top:660px"><div class="tlbar"></div><div class="tldot"></div>
      <div class="tly" style="left:0">2008</div><div class="tly" style="right:0;text-align:right">2026</div></div>
    <div class="blk" style="top:800px">${L('<span data-count="18" data-cd=".1" data-cdur="1.2">0</span> ANOS', 'a', .05, 'font-size:330px;line-height:.9')}</div>
    <div class="blk" style="top:1150px">${L('DEPOIS.', 'a mus', .8, 'font-size:200px')}</div>`, { cut: 0 }],
  ['K14', 'mustard', () => `
    <div class="blk" style="top:470px">${lab('HOJE SOMOS', .05)}</div>
    <div class="blk" style="top:520px">${L('<span data-count="20" data-pre="+" data-cd=".3" data-cdur="1.4">+0</span> MIL', 'a ink num', .1, 'font-size:380px;line-height:.9')}</div>
    <div class="rule ink" data-d="1.2" style="top:920px"></div>
    <div class="blk" style="top:960px">${L('pessoas nas nossas', 'serif ink', 1.6)}${L('redes sociais.', 'serif ink', 1.8)}</div>
    <div class="blk" style="top:1230px">${L('@festacrewolada', 'b ink', 2.3)}</div>`],
  ['K15', 'ink', (r) => `
    <div class="blk" style="top:520px">${L('A CREWOLADA', 'a', 0, 'font-size:190px')}${L('NÃO É APENAS', 'a', .45, 'font-size:190px')}${L('UMA FESTA.', 'a', .9, 'font-size:190px')}</div>
    <div class="rule" data-d="${r('K15', 1.7)}" style="top:1090px"></div>
    <div class="blk" style="top:1120px">${L('É PROPÓSITO!', 'a mus', r('K15', 2.03), 'font-size:250px')}</div>`],
  ['K16', 'ink', () => `
    ${ph(2, 70, 290, 470, -5, .0)}${ph(4, 520, 270, 500, 4, .3)}
    ${ph(3, 90, 760, 480, 3, .6)}${ph(5, 510, 740, 510, -4, .9)}
    <div class="band fade" data-d=".9"></div>
    <div class="blk" style="top:1260px">${L('E VOCÊ FAZ', 'a', 1.0, 'font-size:170px')}${L('PARTE DISSO.', 'a mus', 1.4, 'font-size:170px')}</div>`],
  ['K17', 'ink', () => `<div class="flyer2 fade" data-d="0"><img src="flyer.jpg"></div>`],
  ['K18', 'ink', (r) => `
    <div class="blk" style="top:430px">${lab('QUER O LINK?', .02)}</div>
    <div class="blk" style="top:490px">${L('COMENTA', 'a', .05, 'font-size:230px')}${L('“INGRESSO”', 'a mus', .35, 'font-size:230px')}</div>
    <div class="blk" style="top:960px">${L('que eu te envio o link', 'serif', 1.2)}${L('no direct.', 'serif', 1.6)}</div>
    <div class="rule" data-d="${r('K19', -.2)}" style="top:1210px"></div>
    <div class="blk" style="top:1250px">${L('A GENTE SE VÊ POR LÁ!', 'a', r('K19', 0), 'font-size:120px')}</div>
    <div class="logo fade" data-d="${r('K19', .5)}" style="left:50%;top:1440px;width:200px;height:165px;transform:translateX(-50%)"></div>`],
];

function html() {
  const total = TL.total;
  const starts = SCN.map(([k], i) => (i ? K[k][0] - .04 : 0));
  const wipes = [];
  const scenes = SCN.map(([k, bg, fn, o = {}], i) => {
    const s0 = starts[i], s1 = i < SCN.length - 1 ? starts[i + 1] : total;
    if (o.wipeOut) wipes.push(s1);
    const rel = (key, off = 0) => +(K[key][0] - s0 + off).toFixed(3);
    return `<section class="sc ${bg}${o.cut ? ' cut' : ''}" data-s="${s0}" data-e="${s1}" data-i="${i + 1}"><div class="drift">${fn(rel)}</div></section>`;
  }).join('');
  return { total, page: `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}
  :root{--ink:#0F0F0E;--bone:#ECE6D8;--mus:#E5A71B}
  body{width:${W}px;height:${H}px;overflow:hidden;background:var(--ink);margin:0}
  .sc{position:absolute;inset:0;display:none;overflow:hidden;font-family:DM,sans-serif}
  .sc.ink{background:var(--ink);color:var(--bone)}.sc.bone{background:var(--bone);color:var(--ink)}.sc.mustard{background:var(--mus);color:var(--ink)}
  .drift{position:absolute;inset:0}
  .blk{position:absolute;left:90px;right:90px;z-index:3}
  .huge{position:absolute;z-index:3}
  .ln{overflow:hidden;display:block;padding:.16em 0 .1em;margin:-.16em 0 -.1em;white-space:nowrap}
  .ln .in{display:inline-block;will-change:transform}
  .a{font-family:Anton;text-transform:uppercase;line-height:.92;letter-spacing:-.005em}
  .ln:has(.a){font-family:Anton;line-height:.92}
  .serif{font-family:DM;font-weight:300;font-size:74px;letter-spacing:-.02em;line-height:1.1;font-style:italic}
  .serif.big{font-size:120px;font-weight:300}
  .small{font-family:DM;font-weight:400;font-size:40px;line-height:1.3;display:block}
  .num{font-variant-numeric:tabular-nums}
  .ink{color:var(--ink)}.mus{color:var(--mus)}.mustard .mus{color:var(--ink)}
  .lab{font-family:Archivo;font-size:26px;letter-spacing:.28em;text-transform:uppercase}
  .rule{position:absolute;left:90px;right:90px;height:2px;background:currentColor;transform-origin:left;z-index:3}
  .cols{display:grid;grid-template-columns:1fr 1.25fr;gap:40px;align-items:start}
  .b{font-family:Archivo;font-size:56px;letter-spacing:.04em}
  .quote{position:absolute;left:70px;top:330px;font-family:Anton;font-size:420px;line-height:1;color:var(--mus)}
  .tl{position:absolute;left:90px;right:90px;height:90px}
  .tlbar{position:absolute;left:0;top:20px;height:3px;background:var(--mus);width:0}
  .tl::before{content:'';position:absolute;left:0;right:0;top:21px;height:1px;background:rgba(236,230,216,.3)}
  .tldot{position:absolute;top:8px;width:28px;height:28px;border-radius:50%;background:var(--mus);margin-left:-14px;left:0}
  .tly{position:absolute;top:56px;font-family:Archivo;font-size:26px;letter-spacing:.2em}
  .bgph{position:absolute;inset:-4%;background-size:cover;background-position:center;filter:grayscale(1) contrast(1.35) brightness(.9);z-index:0}
  .duo{position:absolute;inset:0;background:#E5A71B;mix-blend-mode:multiply;z-index:1}
  .shade{position:absolute;inset:0;z-index:2;background:linear-gradient(180deg,rgba(15,15,14,.55) 0%,rgba(15,15,14,.1) 30%,rgba(15,15,14,.55) 55%,rgba(15,15,14,.95) 85%)}
  .flash .bgph{display:none}
  .print{position:absolute;background:#F3EFE6;padding:16px 16px 60px;box-shadow:0 40px 70px -25px rgba(0,0,0,.7);opacity:0;z-index:2}
  .print img{display:block;width:100%;filter:contrast(1.06) saturate(.82) sepia(.12)}
  .band{position:absolute;left:0;right:0;top:1180px;height:520px;background:linear-gradient(rgba(15,15,14,0),rgba(15,15,14,.96) 22%);z-index:2}
  .flyer2{position:absolute;left:120px;right:120px;top:330px;box-shadow:0 50px 90px -30px rgba(0,0,0,.8)}
  .flyer2 img{display:block;width:100%}
  .hud{position:absolute;inset:0;pointer-events:none;z-index:20;font-family:Archivo;font-size:21px;letter-spacing:.24em;color:#fff;mix-blend-mode:difference}
  .hud .c{position:absolute}
  .hud .tlc{left:90px;top:170px}.hud .trc{right:90px;top:170px}.hud .blc{left:90px;bottom:330px}.hud .brc{right:90px;bottom:330px}
  .mark{position:absolute;width:34px;height:34px;border-color:#fff;border-style:solid}
  .prog{position:absolute;left:90px;right:90px;bottom:300px;height:2px;background:rgba(255,255,255,.25)}
  .prog i{display:block;height:100%;background:#fff;width:0}
  .grain{position:absolute;inset:-50%;z-index:30;pointer-events:none;background-image:${NOISE};opacity:.11}
  .vig{position:absolute;inset:0;z-index:29;pointer-events:none;background:radial-gradient(120% 80% at 50% 45%,rgba(0,0,0,0) 55%,rgba(0,0,0,.35) 100%)}
  .wipe{position:absolute;left:0;right:0;height:100%;z-index:25;background:var(--mus);top:100%}
  #hit{position:absolute;inset:0;z-index:26;background:#fff;opacity:0;pointer-events:none}
  </style></head><body>
  ${scenes}
  <div class="wipe" id="wipe"></div><div id="hit"></div>
  <div class="hud">
    <div class="c tlc">CREWOLADA — 18 ANOS</div><div class="c trc" id="idx">01</div>
    <div class="c blc">RIO DE JANEIRO, RJ</div><div class="c brc">EST. 2008</div>
    <div class="mark" style="left:50px;top:120px;border-width:2px 0 0 2px"></div><div class="mark" style="right:50px;top:120px;border-width:2px 2px 0 0"></div>
    <div class="mark" style="left:50px;bottom:250px;border-width:0 0 2px 2px"></div><div class="mark" style="right:50px;bottom:250px;border-width:0 2px 2px 0"></div>
    <div class="prog"><i id="pg"></i></div>
  </div>
  <div class="vig"></div><div class="grain" id="gr"></div>
  <script>
  const T=${total};
  const cl=v=>Math.max(0,Math.min(1,v));
  const expo=x=>x>=1?1:1-Math.pow(2,-10*x);
  const inOut=x=>x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2;
  const sc=[...document.querySelectorAll('.sc')];
  const HITS=[${['K1', 'K4a', 'K4b', 'K5'].map((k) => (k === 'K1' ? -9 : K[k][0] - .04)).join(',')}];
  window.prep=async()=>{await document.fonts.ready;
    for(const s of sc){s.style.display='block';
      s.querySelectorAll('.blk .ln').forEach(ln=>{let fs=parseFloat(getComputedStyle(ln).fontSize);let g=0;
        while(ln.scrollWidth>ln.clientWidth+1&&fs>20&&g++<200){fs*=.98;ln.style.fontSize=fs+'px';}});
      s.style.display='none';}};
  window.R=(t,f)=>{
    for(const s of sc){const a=+s.dataset.s,e=+s.dataset.e;const on=t>=a&&t<e;s.style.display=on?'block':'none';if(!on)continue;
      const lt=t-a,dur=e-a,last=s===sc[sc.length-1];
      document.getElementById('idx').textContent=String(s.dataset.i).padStart(2,'0')+' / '+String(sc.length).padStart(2,'0');
      s.querySelector('.drift').style.transform='translateY('+(-22*lt/dur)+'px)';
      const out=(last||s.classList.contains('cut'))?0:inOut(cl((lt-(dur-.22))/.2));
      s.querySelectorAll('.in').forEach(el=>{const k=expo(cl((lt-(+el.dataset.d||0))/.65));el.style.transform='translateY('+((1-k)*105-out*105)+'%)';});
      s.querySelectorAll('.fade').forEach(el=>{const k=cl((lt-(+el.dataset.d||0))/.45);el.style.opacity=k*(1-out);
        if(el.classList.contains('logo'))el.style.transform='translateX(-50%) translateY('+(26*(1-expo(k)))+'px)';});
      s.querySelectorAll('.rule').forEach(el=>{const k=expo(cl((lt-(+el.dataset.d||0))/.8));el.style.transform='scaleX('+(k*(1-out))+')';});
      s.querySelectorAll('[data-count]').forEach(el=>{const k=expo(cl((lt-(+(el.dataset.cd||.1)))/(+(el.dataset.cdur||1.4))));const fr=+(el.dataset.from||0);const v=Math.round(fr+(+el.dataset.count-fr)*k);el.textContent=(el.dataset.pre||'')+v.toLocaleString('pt-BR');});
      const bar=s.querySelector('.tlbar');if(bar){const k=inOut(cl((lt-.2)/1.4));bar.style.width=(k*100)+'%';s.querySelector('.tldot').style.left=(k*100)+'%';}
      s.querySelectorAll('.bgph').forEach(el=>{el.style.transform='scale('+(1.04+.05*lt/dur)+')';});
      const fl=s.querySelectorAll('.fl');if(fl.length){const i=Math.min(fl.length-1,Math.floor(lt/.32));fl.forEach((el,j)=>el.style.display=j===i?'block':'none');}
      s.querySelectorAll('.print').forEach(el=>{const k=expo(cl((lt-(+el.dataset.d||0))/.6));const r=parseFloat(el.style.getPropertyValue('--r'))||0;
        el.style.opacity=Math.min(1,k*1.5);el.style.transform='translateY('+(120*(1-k))+'px) rotate('+(r+(1-k)*r*2)+'deg) scale('+(1.0+.02*lt)+')';});
      const fy=s.querySelector('.flyer2');if(fy){fy.style.transform='scale('+(1+.02*lt)+')';}
    }
    // short white hit on the punch cuts
    let hv=0;for(const h of HITS){const x=t-h;if(x>=0&&x<.1)hv=Math.max(hv,.35*(1-x/.1));}
    document.getElementById('hit').style.opacity=hv;
    const w=document.getElementById('wipe');let y=100;
    for(const c of [${wipes.join(',')}]){const x=(t-(c-.28))/.56;if(x>=0&&x<=1){y=100-inOut(x)*200;}}
    w.style.top=y+'%';
    document.getElementById('pg').style.width=(t/T*100)+'%';
    document.getElementById('gr').style.transform='translate('+((f*53)%200-100)+'px,'+((f*97)%200-100)+'px)';
  };
  </script></body></html>` };
}

(async () => {
  const { total, page } = html();
  const f = path.join(__dirname, '_r04.html');
  fs.writeFileSync(f, page);
  const browser = await chromium.launch();
  const pg = await browser.newPage({ viewport: { width: W, height: H } });
  await pg.goto('file://' + f);
  await pg.evaluate(() => window.prep());
  const fdir = path.join(__dirname, 'frames_r04');
  fs.rmSync(fdir, { recursive: true, force: true }); fs.mkdirSync(fdir);
  const only = process.env.AT ? process.env.AT.split(',').map(Number) : null;
  const n = Math.round(total * FPS);
  for (let k = 0; k < n; k++) {
    if (only && !only.includes(k)) continue;
    await pg.evaluate(([t, k]) => window.R(t, k), [k / FPS, k]);
    await pg.screenshot({ path: path.join(fdir, String(k).padStart(5, '0') + '.jpg'), type: 'jpeg', quality: 93 });
  }
  await browser.close();
  if (only) return console.log('frames', fdir);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', path.join(fdir, '%05d.jpg'), '-i', AUDIO,
    '-map', '0:v', '-map', '1:a', '-shortest', '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-maxrate', '10M', '-bufsize', '20M',
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '192k', OUT]);
  console.log('ok', total.toFixed(1) + 's');
})();
