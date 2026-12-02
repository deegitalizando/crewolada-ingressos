// Reel 01/12 v2 — editorial motion design: flat colors, strict grid, mask reveals, film grain.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { CSS, NOISE, IMG } = require('./base');

const OUT = process.env.OUT;
const FPS = 30, W = 1080, H = 1920;

// line with mask reveal: d = delay in scene (s)
const L = (txt, cls = '', d = 0, style = '') => `<div class="ln" style="${style}"><span class="in ${cls}" data-d="${d}">${txt}</span></div>`;
const lab = (txt, d = 0, style = '') => `<div class="lab fade" data-d="${d}" style="${style}">${txt}</div>`;

const SC = [
  // HOOK (0–4.6s): payoff first + contradiction, text fully visible on frame 0
  [1.5, 'ink', `
    <div class="blk" style="top:500px">${lab('UMA NOITE. UMA FESTA.', -1)}</div>
    <div class="blk" style="top:560px">${L('<span data-count="2300" data-from="1900" data-cd="0" data-cdur=".8">1.900</span>', 'a mus num', -1, 'font-size:430px;line-height:.9')}</div>
    <div class="blk" style="top:1000px">${L('PESSOAS.', 'a', -1, 'font-size:200px')}</div>`, { cut: 1 }],
  [0.75, 'bone', `<div class="blk" style="top:700px">${L('SEM', 'a ink', -.3, 'font-size:330px')}${L('ÁLCOOL.', 'a ink', -.25, 'font-size:330px')}</div>`, { cut: 1 }],
  [0.75, 'mustard', `<div class="blk" style="top:700px">${L('SEM', 'a ink', -.3, 'font-size:330px')}${L('CIGARRO.', 'a ink', -.25, 'font-size:330px')}</div>`, { cut: 1 }],
  [0.9, 'ink', `<div class="blk" style="top:700px">${L('COM', 'a', -.3, 'font-size:330px')}${L('ORAÇÃO.', 'a mus', -.25, 'font-size:330px')}</div>`, { cut: 1 }],
  [1.6, 'ink', `
    <div class="blk" style="top:640px">${L('COMO?', 'a', -.3, 'font-size:420px;line-height:.9')}</div>
    <div class="blk" style="top:1090px">${L('Volta comigo pra 2008.', 'serif mus', .35)}</div>`, { wipeOut: 1 }],
  // STORY
  [2.3, 'bone', `
    <div class="blk" style="top:330px">${lab('CAPÍTULO 01 &nbsp;/&nbsp; SETEMBRO DE 2008', .1)}</div>
    <div class="blk" style="top:420px">${L('Campo Grande,', 'serif', .25)}${L('Zona Oeste do Rio.', 'serif', .35)}</div>
    <div class="huge" style="left:-30px;bottom:300px">${L('2008', 'a ink', .0, 'font-size:640px;line-height:.86')}</div>`],
  [2.4, 'ink', `
    <div class="blk" style="top:640px">${lab('O COMEÇO', .05)}</div>
    <div class="blk" style="top:720px">${L('UM DJ', 'a', .1, 'font-size:250px')}${L('DA IGREJA', 'a', .18, 'font-size:250px')}</div>
    <div class="blk" style="top:1270px">${L('e uma pergunta simples.', 'serif mus', .55)}</div>`],
  [3.2, 'ink', `
    <div class="quote fade" data-d="0">“</div>
    <div class="blk" style="top:640px">${L('POR QUE ESCOLHER', 'a', .1, 'font-size:150px')}${L('ENTRE A <span class="mus">FÉ</span>', 'a', .2, 'font-size:150px')}${L('E UMA NOITE BOA', 'a', .3, 'font-size:150px')}${L('DE MÚSICA?', 'a', .4, 'font-size:150px')}</div>`],
  [2.6, 'bone', `
    <div class="blk" style="top:420px">${lab('A PRIMEIRA NOITE', .05)}</div>
    <div class="blk" style="top:470px">${L('<span data-count="100" data-pre="~">~0</span>', 'a ink num', .1, 'font-size:470px;line-height:.9')}</div>
    <div class="rule" data-d=".5" style="top:930px"></div>
    <div class="blk cols" style="top:970px">
      <div>${L('pessoas.', 'serif ink', .55)}</div>
      <div>${L('<span class="small ink">Local trocado dias antes.<br>Som pago com empréstimo.</span>', '', .7)}</div></div>`],
  [2.6, 'ink', `
    <div class="blk" style="top:560px">${lab('DE 100 A 2.300 PESSOAS POR NOITE', .05)}</div>
    <div class="tl" style="top:660px"><div class="tlbar"></div><div class="tldot"></div>
      <div class="tly" style="left:0">2008</div><div class="tly" style="right:0;text-align:right">2026</div></div>
    <div class="blk" style="top:800px">${L('<span data-count="18" data-pre="">0</span> ANOS', 'a', .3, 'font-size:330px;line-height:.9')}</div>
    <div class="blk" style="top:1150px">${L('e a pista continua cheia.', 'serif mus', .9)}</div>`],
  [3.3, 'ink', `
    <div class="blk" style="top:520px">${L('A CREWOLADA', 'a', 0, 'font-size:190px')}${L('NÃO É APENAS', 'a', .1, 'font-size:190px')}${L('UMA FESTA.', 'a mus', .2, 'font-size:190px')}</div>
    <div class="rule" data-d=".9" style="top:1170px"></div>
    <div class="blk trio" style="top:1210px">
      ${L('FAMÍLIA', 'b', 1.1)}${L('FÉ', 'b mus', 1.3)}${L('PISTA', 'b', 1.5)}</div>`],
  [3.6, 'ink', `
    <div class="logo fade" data-d="0" style="left:50%;top:330px;width:420px;height:345px;transform:translateX(-50%)"></div>
    <div class="blk" style="top:730px">${lab('PRÉ-RÉVEILLON CREWOLADA', .2)}</div>
    <div class="blk table" style="top:800px">
      ${[['DATA', 'SÁB 19.12'], ['HORA', '22H'], ['LOCAL', 'BANGU ATLÉTICO CLUBE'], ['INGRESSOS', 'CREWOLADA.COM/PRERÉVEILLON']].map(([k, v], i) => `
      <div class="row"><div class="rule" data-d="${.3 + i * .12}" style="position:relative;top:0"></div>
        <div class="kv">${L(k, 'k', .35 + i * .12)}${L(v, 'v' + (i === 3 ? ' mus' : ''), .4 + i * .12)}</div></div>`).join('')}
      <div class="rule" data-d=".9" style="position:relative;top:0"></div>
    </div>
    <div class="blk" style="top:1330px">${lab('LINK NA BIO', 1.1, 'color:var(--mus)')}</div>`],
];

function html() {
  let t0 = 0;
  const total = SC.reduce((a, s) => a + s[0], 0);
  const wipes = [];
  const scenes = SC.map(([dur, bg, inner, o = {}], i) => {
    if (o.wipeOut || i === SC.length - 2) wipes.push(t0 + dur);
    const s = `<section class="sc ${bg}${o.cut ? ' cut' : ''}" data-s="${t0}" data-e="${t0 + dur}" data-i="${i + 1}"><div class="drift">${inner}</div></section>`;
    t0 += dur; return s;
  }).join('');
  return { total, page: `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}
  :root{--ink:#0F0F0E;--bone:#ECE6D8;--mus:#E5A71B}
  body{width:${W}px;height:${H}px;overflow:hidden;background:var(--ink);margin:0}
  .sc{position:absolute;inset:0;display:none;overflow:hidden;font-family:DM,sans-serif}
  .sc.ink{background:var(--ink);color:var(--bone)}.sc.bone{background:var(--bone);color:var(--ink)}.sc.mustard{background:var(--mus);color:var(--ink)}
  .drift{position:absolute;inset:0}
  .blk{position:absolute;left:90px;right:90px}
  .huge{position:absolute}
  .ln{overflow:hidden;display:block;padding:.16em 0 .1em;margin:-.16em 0 -.1em;white-space:nowrap}
  .ln .in{display:inline-block;will-change:transform}
  .a{font-family:Anton;text-transform:uppercase;line-height:.92;letter-spacing:-.005em}
  .ln:has(.a){font-family:Anton;line-height:.92}
  .serif{font-family:DM;font-weight:300;font-size:74px;letter-spacing:-.02em;line-height:1.1;font-style:italic}
  .small{font-family:DM;font-weight:400;font-size:40px;line-height:1.3;display:block}
  .num{font-variant-numeric:tabular-nums}
  .ink{color:var(--ink)}.mus{color:var(--mus)}
  .mustard .mus{color:var(--ink)}
  .lab{font-family:Archivo;font-size:26px;letter-spacing:.28em;text-transform:uppercase}
  .rule{position:absolute;left:90px;right:90px;height:2px;background:currentColor;transform-origin:left}
  .cols{display:grid;grid-template-columns:1fr 1.25fr;gap:40px;align-items:start}
  .trio{display:flex;justify-content:space-between}
  .b{font-family:Archivo;font-size:56px;letter-spacing:.06em}
  .quote{position:absolute;left:70px;top:330px;font-family:Anton;font-size:420px;line-height:1;color:var(--mus)}
  .tl{position:absolute;left:90px;right:90px;height:90px}
  .tlbar{position:absolute;left:0;top:20px;height:3px;background:var(--mus);width:0}
  .tl::before{content:'';position:absolute;left:0;right:0;top:21px;height:1px;background:rgba(236,230,216,.3)}
  .tldot{position:absolute;top:8px;width:28px;height:28px;border-radius:50%;background:var(--mus);margin-left:-14px;left:0}
  .tly{position:absolute;top:56px;font-family:Archivo;font-size:26px;letter-spacing:.2em}
  .table .row{position:relative}
  .table .kv{display:grid;grid-template-columns:260px 1fr;padding:22px 0;align-items:baseline}
  .k{font-family:Archivo;font-size:24px;letter-spacing:.24em;opacity:.7}
  .v{font-family:Anton;font-size:60px;letter-spacing:.01em}
  /* editorial frame */
  .hud{position:absolute;inset:0;pointer-events:none;z-index:20;font-family:Archivo;font-size:21px;letter-spacing:.24em;color:#fff;mix-blend-mode:difference}
  .hud .c{position:absolute}
  .hud .tlc{left:90px;top:170px}.hud .trc{right:90px;top:170px}.hud .blc{left:90px;bottom:330px}.hud .brc{right:90px;bottom:330px}
  .mark{position:absolute;width:34px;height:34px;border-color:#fff;border-style:solid}
  .prog{position:absolute;left:90px;right:90px;bottom:300px;height:2px;background:rgba(255,255,255,.25)}
  .prog i{display:block;height:100%;background:#fff;width:0}
  .grain{position:absolute;inset:-50%;z-index:30;pointer-events:none;background-image:${NOISE};opacity:.11}
  .vig{position:absolute;inset:0;z-index:29;pointer-events:none;background:radial-gradient(120% 80% at 50% 45%,rgba(0,0,0,0) 55%,rgba(0,0,0,.35) 100%)}
  .wipe{position:absolute;left:0;right:0;height:100%;z-index:25;background:var(--mus);top:100%}
  </style></head><body>
  ${scenes}
  <div class="wipe" id="wipe"></div>
  <div class="hud">
    <div class="c tlc">CREWOLADA — 18 ANOS</div><div class="c trc" id="idx">01 / 08</div>
    <div class="c blc">RIO DE JANEIRO, RJ</div><div class="c brc">EST. 2008</div>
    <div class="mark" style="left:50px;top:120px;border-width:2px 0 0 2px"></div><div class="mark" style="right:50px;top:120px;border-width:2px 2px 0 0"></div>
    <div class="mark" style="left:50px;bottom:250px;border-width:0 0 2px 2px"></div><div class="mark" style="right:50px;bottom:250px;border-width:0 2px 2px 0"></div>
    <div class="prog"><i id="pg"></i></div>
  </div>
  <div class="vig"></div><div class="grain" id="gr"></div>
  <script>
  const T=${total};
  window.prep=async()=>{await document.fonts.ready;
    for(const s of document.querySelectorAll('.sc')){s.style.display='block';
      s.querySelectorAll('.blk .ln').forEach(ln=>{let fs=parseFloat(getComputedStyle(ln).fontSize);let g=0;
        while(ln.scrollWidth>ln.clientWidth+1&&fs>20&&g++<200){fs*=.98;ln.style.fontSize=fs+'px';}});
      s.style.display='none';}};
  const cl=v=>Math.max(0,Math.min(1,v));
  const expo=x=>x>=1?1:1-Math.pow(2,-10*x);
  const inOut=x=>x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2;
  const sc=[...document.querySelectorAll('.sc')];
    window.R=(t,f)=>{
    for(const s of sc){const a=+s.dataset.s,e=+s.dataset.e;const on=t>=a&&t<e;s.style.display=on?'block':'none';if(!on)continue;
      const lt=t-a,dur=e-a,last=s===sc[sc.length-1];
      document.getElementById('idx').textContent=String(s.dataset.i).padStart(2,'0')+' / '+String(sc.length).padStart(2,'0');
      s.querySelector('.drift').style.transform='translateY('+(-26*lt/dur)+'px)';
      const out=(last||s.classList.contains('cut'))?0:inOut(cl((lt-(dur-.26))/.24));
      s.querySelectorAll('.in').forEach(el=>{const k=expo(cl((lt-(+el.dataset.d||0))/.7));el.style.transform='translateY('+((1-k)*105-out*105)+'%)';});
      s.querySelectorAll('.fade').forEach(el=>{const k=cl((lt-(+el.dataset.d||0))/.5);el.style.opacity=k*(1-out);
        if(el.classList.contains('logo'))el.style.transform='translateX(-50%) translateY('+(30*(1-expo(k)))+'px)';});
      s.querySelectorAll('.rule').forEach(el=>{const k=expo(cl((lt-(+el.dataset.d||0))/.8));el.style.transform='scaleX('+(k*(1-out))+')';});
      s.querySelectorAll('[data-count]').forEach(el=>{const k=expo(cl((lt-(+(el.dataset.cd||.1)))/(+(el.dataset.cdur||1.4))));const fr=+(el.dataset.from||0);const v=Math.round(fr+(+el.dataset.count-fr)*k);el.textContent=(el.dataset.pre||'')+v.toLocaleString('pt-BR');});
      const bar=s.querySelector('.tlbar');if(bar){const k=inOut(cl((lt-.2)/1.6));bar.style.width=(k*100)+'%';s.querySelector('.tldot').style.left=(k*100)+'%';}
    }
    // mustard wipe crossing the cut into the "no auge" scene and into the CTA
    const w=document.getElementById('wipe');let y=100;
    for(const c of [${wipes.join(',')}]){const x=(t-(c-.28))/.56;if(x>=0&&x<=1){y=100-inOut(x)*200;}}
    w.style.top=y+'%';
    document.getElementById('pg').style.width=(t/T*100)+'%';
    const g=document.getElementById('gr');g.style.transform='translate('+((f*53)%200-100)+'px,'+((f*97)%200-100)+'px)';
  };
  </script></body></html>` };
}

(async () => {
  const { total, page } = html();
  const f = path.join(__dirname, '_r01.html');
  fs.writeFileSync(f, page);
  const browser = await chromium.launch();
  const pg = await browser.newPage({ viewport: { width: W, height: H } });
  await pg.goto('file://' + f);
  await pg.evaluate(() => window.prep());
  const fdir = path.join(__dirname, 'frames_r01');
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
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', path.join(fdir, '%05d.jpg'),
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-shortest', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17',
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '128k', OUT]);
  console.log('ok', total.toFixed(1) + 's');
})();
