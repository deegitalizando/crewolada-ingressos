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

const VO = JSON.parse(fs.readFileSync(path.join(__dirname, 'vo.json'), 'utf8')); // narration line lengths (s)
const PAD = [.15, .12, .12, .2, .4, .45, .45, .45, .45, .45, .45, 2.0, .6, 1.4];
const ph = (n, x, y, w, r, d) => `<div class="print" data-d="${d}" style="left:${x}px;top:${y}px;width:${w}px;--r:${r}deg"><img src="foto${n}.jpg"></div>`;
const SC = [
  // 1 HOOK — brand first, then the number
  ['ink', `
    <div class="logo fade" data-d="-1" style="left:50%;top:300px;width:400px;height:330px;transform:translateX(-50%)"></div>
    <div class="blk" style="top:700px">${lab('NUMA NOITE SÓ.', -1, 'text-align:center')}</div>
    <div class="blk" style="top:750px;text-align:center">${L('<span data-count="2300" data-from="1900" data-cd="0" data-cdur=".9">1.900</span>', 'a mus num', -1, 'font-size:400px;line-height:.9')}</div>
    <div class="blk" style="top:1130px;text-align:center">${L('PESSOAS.', 'a', -1, 'font-size:170px')}</div>`, { cut: 1 }],
  ['bone', `<div class="blk" style="top:700px">${L('SEM', 'a ink', -.3, 'font-size:330px')}${L('ÁLCOOL.', 'a ink', -.25, 'font-size:330px')}</div>`, { cut: 1 }],
  ['mustard', `<div class="blk" style="top:700px">${L('SEM', 'a ink', -.3, 'font-size:330px')}${L('CIGARRO.', 'a ink', -.25, 'font-size:330px')}</div>`, { cut: 1 }],
  ['ink', `<div class="blk" style="top:700px">${L('COM', 'a', -.3, 'font-size:330px')}${L('PROPÓSITO.', 'a mus', -.25, 'font-size:330px')}</div>`, { cut: 1 }],
  ['ink', `
    <div class="blk" style="top:640px">${L('COMO?', 'a', -.3, 'font-size:420px;line-height:.9')}</div>
    <div class="blk" style="top:1090px">${L('Volta comigo pra 2008.', 'serif mus', .5)}</div>`, { wipeOut: 1 }],
  // 6 the first night — archive photo
  ['bone', `
    ${ph(1, 150, 300, 780, -3, 0)}
    <div class="blk" style="top:1190px">${lab('A PRIMEIRA CREWOLADA', .3)}</div>
    <div class="blk" style="top:1240px">${L('06.09.2008', 'a ink', .35, 'font-size:220px')}</div>`],
  ['ink', `
    <div class="blk" style="top:620px">${lab('O COMEÇO', .05)}</div>
    <div class="blk" style="top:690px">${L('UM DJ', 'a', .1, 'font-size:260px')}${L('CRISTÃO', 'a mus', .3, 'font-size:260px')}</div>
    <div class="blk" style="top:1230px">${L('e uma pergunta simples:', 'serif', 1.3)}</div>`],
  ['ink', `
    <div class="quote fade" data-d="0">“</div>
    <div class="blk" style="top:640px">${L('POR QUE O JOVEM', 'a', .1, 'font-size:150px')}${L('CRISTÃO NÃO PODE', 'a', .7, 'font-size:150px')}${L('TER UM EVENTO PRA', 'a', 1.6, 'font-size:150px')}${L('SE DIVERTIR COM', 'a', 2.4, 'font-size:150px')}${L('<span class="mus">MÚSICA BOA?</span>', 'a', 3.4, 'font-size:150px')}</div>`],
  ['bone', `
    <div class="blk" style="top:420px">${lab('A PRIMEIRA NOITE', .05)}</div>
    <div class="blk" style="top:470px">${L('<span data-count="100" data-pre="~">~0</span>', 'a ink num', .1, 'font-size:470px;line-height:.9')}</div>
    <div class="rule" data-d=".5" style="top:930px"></div>
    <div class="blk cols" style="top:970px">
      <div>${L('pessoas.', 'serif ink', .55)}</div>
      <div>${L('<span class="small ink">Local trocado dias antes.<br>Som pago com empréstimo.</span>', '', .7)}</div></div>`],
  ['ink', `
    <div class="blk" style="top:560px">${lab('DE 100 A 2.300 PESSOAS POR NOITE', .05)}</div>
    <div class="tl" style="top:660px"><div class="tlbar"></div><div class="tldot"></div>
      <div class="tly" style="left:0">2008</div><div class="tly" style="right:0;text-align:right">2026</div></div>
    <div class="blk" style="top:800px">${L('<span data-count="18" data-pre="">0</span> ANOS', 'a', .2, 'font-size:330px;line-height:.9')}</div>
    <div class="blk" style="top:1150px">${L('e a pista continua cheia.', 'serif mus', 1.4)}</div>`],
  ['ink', `
    <div class="blk" style="top:520px">${L('A CREWOLADA', 'a', 0, 'font-size:190px')}${L('NÃO É APENAS', 'a', .3, 'font-size:190px')}${L('UMA FESTA.', 'a', .6, 'font-size:190px')}</div>
    <div class="rule" data-d="1.9" style="top:1090px"></div>
    <div class="blk" style="top:1120px">${L('É PROPÓSITO!', 'a mus', 2.3, 'font-size:250px')}</div>`],
  // 12 community — the old crowd photos
  ['ink', `
    ${ph(2, 70, 290, 470, -5, .0)}${ph(4, 520, 270, 500, 4, .35)}
    ${ph(3, 90, 760, 480, 3, .7)}${ph(5, 510, 740, 510, -4, 1.05)}
    <div class="band fade" data-d="1.2"></div>
    <div class="blk" style="top:1260px">${L('E VOCÊ FAZ', 'a', .05, 'font-size:170px')}${L('PARTE DISSO.', 'a mus', .2, 'font-size:170px')}</div>`],
  // 13 the real flyer
  ['ink', `<div class="flyer2 fade" data-d="0"><img src="flyer.jpg"></div>`],
  // 14 CTA
  ['ink', `
    <div class="blk" style="top:470px">${lab('QUER O LINK?', .05)}</div>
    <div class="blk" style="top:530px">${L('COMENTA', 'a', .1, 'font-size:230px')}${L('“INGRESSO”', 'a mus', .3, 'font-size:230px')}</div>
    <div class="blk" style="top:1000px">${L('que eu te envio o link.', 'serif', .9)}</div>
    <div class="rule" data-d="2.4" style="top:1130px"></div>
    <div class="blk" style="top:1170px">${L('TE VEJO LÁ!', 'a', 2.7, 'font-size:200px')}</div>`],
].map((s, i) => [VO[i] + PAD[i] + (i ? .05 : 0), ...s]);
const VO_START = []; { let t0 = 0; SC.forEach((s, i) => { VO_START.push(t0 + (i ? .05 : 0)); t0 += s[0]; }); }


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
  .print{position:absolute;background:#F3EFE6;padding:16px 16px 60px;box-shadow:0 40px 70px -25px rgba(0,0,0,.7);opacity:0}
  .print img{display:block;width:100%;filter:contrast(1.06) saturate(.82) sepia(.12)}
  .band{position:absolute;left:0;right:0;top:1180px;height:520px;background:linear-gradient(rgba(15,15,14,0),rgba(15,15,14,.96) 22%)}
  .flyer2{position:absolute;left:120px;right:120px;top:330px;box-shadow:0 50px 90px -30px rgba(0,0,0,.8)}
  .flyer2 img{display:block;width:100%}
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
      s.querySelectorAll('.print').forEach(el=>{const k=expo(cl((lt-(+el.dataset.d||0))/.6));const r=parseFloat(el.style.getPropertyValue('--r'))||0;
        el.style.opacity=Math.min(1,k*1.5);el.style.transform='translateY('+(120*(1-k))+'px) rotate('+(r+(1-k)*r*2)+'deg) scale('+(1.0+.025*lt)+')';});
      const fl=s.querySelector('.flyer2');if(fl){fl.style.transform='scale('+(1+.02*lt)+')';}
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
  const tts = path.join(__dirname, '..', 'tts');
  const ins = [], filt = [];
  VO_START.forEach((s, i) => { ins.push('-i', path.join(tts, `vo${i + 1}.wav`)); filt.push(`[${i + 1}:a]adelay=${Math.round(s * 1000)}|${Math.round(s * 1000)}[a${i}]`); });
  const mix = filt.join(';') + ';' + VO_START.map((_, i) => `[a${i}]`).join('') + `amix=inputs=${VO_START.length}:normalize=0,apad,loudnorm=I=-15:TP=-1.5[aout]`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', path.join(fdir, '%05d.jpg'),
    ...ins, '-filter_complex', mix, '-map', '0:v', '-map', '[aout]', '-shortest', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17',
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '128k', OUT]);
  console.log('ok', total.toFixed(1) + 's');
})();
