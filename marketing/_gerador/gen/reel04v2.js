// Reel 04/12 v2 — "Quem viveu, sabe." Cortes no ritmo (120 BPM = 0,5s), mesmo visual do reel final.
// Sai sem música (trilha em alta adicionada no app do Instagram).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { CSS, NOISE } = require('./base');

const OUT = process.env.OUT;
const FPS = 30, W = 1080, H = 1920, B = 0.5; // 1 batida = 0,5s

const L = (txt, cls = '', d = 0, style = '') => `<div class="ln" style="${style}"><span class="in ${cls}" data-d="${d}">${txt}</span></div>`;
const lab = (txt, d = 0, style = '') => `<div class="lab fade" data-d="${d}" style="${style}">${txt}</div>`;
const bgph = (n, pos = 'center', color = false) => `<div class="bgph${color ? ' col' : ''}" style="background-image:url(${typeof n === 'number' ? 'foto' + n : 'banco/' + n}.jpg);background-position:${pos}"></div>${color ? '<div class="shade lite"></div>' : '<div class="duo"></div><div class="shade"></div>'}`;

// rapid cuts: [foto, pos, color?, stamp]
const CUTS = [
  ['prereveillon2016_039', '50% 50%', 1, 'PRÉ-RÉVEILLON · 2016'], ['10anos2018_043', '50% 50%', 1, '10 ANOS · 2018'], ['ig_016', '50% 50%', 1, 'CREWOLADA · 2018'], ['prereveillon2015_004', '50% 50%', 1, 'PRÉ-RÉVEILLON · 2015'],
  ['viaduto2019_023', '50% 50%', 1, 'CAMPO GRANDE · 2019'], ['ig_013', '50% 40%', 1, 'BANGU A.C.'], ['10anos2018_039', '50% 50%', 1, '10 ANOS · 2018'], ['prereveillon2016_031', '50% 50%', 1, 'PRÉ-RÉVEILLON · 2016'],
  ['ig_027', '50% 50%', 1, 'CREWOLADA · 2016'], ['prereveillon2015_001', '50% 50%', 1, 'PRÉ-RÉVEILLON · 2015'], ['viaduto2019_041', '50% 50%', 1, 'CAMPO GRANDE · 2019'], ['10anos2018_041', '50% 50%', 1, '10 ANOS · 2018'],
];

let t = 0;
const S = [];
const scene = (dur, cls, html, o = {}) => { S.push({ s: t, e: t + dur, cls, html, o }); t += dur; };

scene(4 * B, 'ink', `
  ${bgph('ig_015', '50% 50%')}
  <div class="logo fade" data-d="0" style="left:50%;top:230px;width:260px;height:214px;transform:translateX(-50%)"></div>
  <div class="blk" style="top:640px">${L('QUEM', 'a', .05, 'font-size:330px')}${L('VIVEU,', 'a', .3, 'font-size:330px')}${L('SABE.', 'a mus', .6, 'font-size:330px')}</div>`, { cut: 1 });

CUTS.forEach(([n, pos, col, stamp], i) => scene(B, 'ink', `
  ${bgph(n, pos, col)}
  ${stamp ? `<div class="stampx">${stamp}</div>` : ''}
  <div class="blk" style="top:1380px">${i % 3 === 0 ? L(['a pista', 'os amigos', 'a resenha', 'o crew'][i / 3], 'serif big', 0) : ''}</div>`, { cut: 1 }));

scene(4 * B, 'bone', `
  <div class="blk" style="top:640px">${lab('ARQUIVO CREWOLADA', 0)}</div>
  <div class="blk" style="top:720px">${L('CADA FOTO,', 'a', .05, 'font-size:250px')}${L('UMA', 'a', .3, 'font-size:250px')}${L('HISTÓRIA.', 'a', .55, 'font-size:250px')}</div>`, { cut: 1 });

scene(6 * B, 'ink', `
  <div class="print" data-d=".05" data-bw="1" style="left:150px;top:360px;width:780px;--r:-3deg"><img src="foto1.jpg"><div class="cap">onde tudo começou</div></div>
  <div class="blk" style="top:1220px">${L('2008', 'a mus', .5, 'font-size:300px')}</div>`);

scene(5 * B, 'mustard', `
  <div class="blk" style="top:400px">${L('19.12', 'a', .05, 'font-size:360px')}${L('TEM', 'a', .3, 'font-size:230px')}${L('CAPÍTULO', 'a', .5, 'font-size:230px')}${L('NOVO.', 'a', .7, 'font-size:230px;color:#fff')}</div>`, { cut: 1 });

scene(8 * B, 'ink', `
  <div class="flyer2" style="left:230px;right:230px;top:260px"><img src="flyer.jpg"></div>
  <div class="band"></div>
  <div class="blk" style="top:1150px;text-align:center">${L('VEM PRA CREW!', 'a mus', .3, 'font-size:190px')}</div>
  <div class="blk" style="top:1370px;text-align:center">${lab('SÁB 19.12 · 22H · BANGU A.C.', .6)}</div>
  <div class="blk" style="top:1420px;text-align:center">${L('crewolada.com', 'serif', .8)}</div>`, { last: 1 });

const total = t;
const scenes = S.map((s, i) => `<section class="sc ${s.cls}${s.o.cut ? ' cut' : ''}" data-s="${s.s}" data-e="${s.e}" data-i="${i + 1}"><div class="drift">${s.html}</div></section>`).join('');

const page = `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}
  :root{--ink:#0F0F0E;--bone:#ECE6D8;--mus:#E5A71B}
  body{width:${W}px;height:${H}px;overflow:hidden;background:var(--ink);margin:0}
  .sc{position:absolute;inset:0;display:none;overflow:hidden;font-family:DM,sans-serif}
  .sc.ink{background:var(--ink);color:var(--bone)}.sc.bone{background:var(--bone);color:var(--ink)}.sc.mustard{background:var(--mus);color:var(--ink)}
  .drift{position:absolute;inset:0}
  .blk{position:absolute;left:90px;right:90px;z-index:3}
  .ln{overflow:hidden;display:block;padding:.16em 0 .1em;margin:-.16em 0 -.1em;white-space:nowrap}
  .ln .in{display:inline-block;will-change:transform}
  .a{font-family:Anton;text-transform:uppercase;line-height:.92;letter-spacing:-.005em}
  .ln:has(.a){font-family:Anton;line-height:.92}
  .serif{font-family:DM;font-weight:300;font-size:74px;letter-spacing:-.02em;line-height:1.1;font-style:italic}
  .serif.big{font-size:110px;color:#fff}
  .mus{color:var(--mus)}
  .lab{font-family:Archivo;font-size:26px;letter-spacing:.28em;text-transform:uppercase}
  .bgph{position:absolute;inset:-4%;background-size:cover;filter:grayscale(1) contrast(1.35) brightness(.9);z-index:0}
  .bgph.col{filter:contrast(1.1) saturate(.9) sepia(.15) brightness(.95)}
  .duo{position:absolute;inset:0;background:#E5A71B;mix-blend-mode:multiply;z-index:1}
  .shade{position:absolute;inset:0;z-index:2;background:linear-gradient(180deg,rgba(15,15,14,.55) 0%,rgba(15,15,14,.1) 30%,rgba(15,15,14,.55) 55%,rgba(15,15,14,.95) 85%)}
  .shade.lite{background:linear-gradient(180deg,rgba(15,15,14,.35) 0%,rgba(15,15,14,0) 30%,rgba(15,15,14,.2) 60%,rgba(15,15,14,.85) 90%)}
  .stampx{position:absolute;left:90px;top:230px;z-index:3;font-family:Archivo;font-size:26px;letter-spacing:.28em;color:#fff;border:2px solid #fff;padding:10px 18px}
  .print{position:absolute;background:#F3EFE6;padding:20px 20px 90px;box-shadow:0 40px 70px -25px rgba(0,0,0,.7);opacity:0;z-index:2}
  .print img{display:block;width:100%}
  .print .cap{position:absolute;left:0;right:0;bottom:22px;text-align:center;font-family:Marker;font-size:44px;color:#1b1b1b}
  .band{position:absolute;left:0;right:0;top:1000px;height:770px;background:linear-gradient(rgba(15,15,14,0),rgba(15,15,14,.97) 25%);z-index:2}
  .flyer2{position:absolute;box-shadow:0 50px 90px -30px rgba(0,0,0,.8);z-index:1}
  .flyer2 img{display:block;width:100%}
  .hud{position:absolute;inset:0;pointer-events:none;z-index:20;font-family:Archivo;font-size:21px;letter-spacing:.24em;color:#fff;mix-blend-mode:difference}
  .hud .c{position:absolute}
  .hud .tlc{left:90px;top:170px}.hud .trc{right:90px;top:170px}.hud .blc{left:90px;bottom:330px}.hud .brc{right:90px;bottom:330px}
  .hud.dark{mix-blend-mode:normal;color:var(--ink)}.hud.dark .mark{border-color:var(--ink)}.hud.dark .prog{background:rgba(0,0,0,.2)}.hud.dark .prog i{background:var(--ink)}
  .mark{position:absolute;width:34px;height:34px;border-color:#fff;border-style:solid}
  .prog{position:absolute;left:90px;right:90px;bottom:300px;height:2px;background:rgba(255,255,255,.25)}
  .prog i{display:block;height:100%;background:#fff;width:0}
  .grain{position:absolute;inset:-50%;z-index:30;pointer-events:none;background-image:${NOISE};opacity:.11}
  .vig{position:absolute;inset:0;z-index:29;pointer-events:none;background:radial-gradient(120% 80% at 50% 45%,rgba(0,0,0,0) 55%,rgba(0,0,0,.35) 100%)}
  #hit{position:absolute;inset:0;z-index:26;background:#fff;opacity:0;pointer-events:none}
  </style></head><body>
  ${scenes}<div id="hit"></div>
  <div class="hud">
    <div class="c tlc">CREWOLADA — ARQUIVO</div><div class="c trc" id="idx">01</div>
    <div class="c blc">QUEM VIVEU, SABE</div><div class="c brc">EST. 2008</div>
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
  const CUTS=sc.map(s=>+s.dataset.s).slice(1);
  window.prep=async()=>{await document.fonts.ready;
    const urls=[...new Set([...document.querySelectorAll('.bgph')].map(e=>e.style.backgroundImage.slice(5,-2)).concat([...document.querySelectorAll('img')].map(i=>i.src)))];
    await Promise.all(urls.map(u=>new Promise(r=>{const im=new Image();im.onload=im.onerror=()=>r();im.src=u;}).then(()=>{})));
    for(const s of sc){s.style.display='block';
      s.querySelectorAll('.blk .ln').forEach(ln=>{let fs=parseFloat(getComputedStyle(ln).fontSize);let g=0;
        while(ln.scrollWidth>ln.clientWidth+1&&fs>20&&g++<200){fs*=.98;ln.style.fontSize=fs+'px';}});
      s.style.display='none';}};
  window.R=(t,f)=>{
    for(const s of sc){const a=+s.dataset.s,e=+s.dataset.e;const on=t>=a&&t<e;s.style.display=on?'block':'none';if(!on)continue;
      const lt=t-a,dur=e-a;document.querySelector('.hud').classList.toggle('dark',s.classList.contains('mustard')||s.classList.contains('bone'));
      document.getElementById('idx').textContent=String(s.dataset.i).padStart(2,'0')+' / '+String(sc.length).padStart(2,'0');
      s.querySelector('.drift').style.transform='translateY('+(-18*lt/dur)+'px)';
      s.querySelectorAll('.in').forEach(el=>{const k=expo(cl((lt-(+el.dataset.d||0))/.5));el.style.transform='translateY('+((1-k)*105)+'%)';});
      s.querySelectorAll('.fade').forEach(el=>{const k=cl((lt-(+el.dataset.d||0))/.4);el.style.opacity=k;
        if(el.classList.contains('logo'))el.style.transform='translateX(-50%) translateY('+(26*(1-expo(k)))+'px)';});
      s.querySelectorAll('.bgph').forEach(el=>{el.style.transform='scale('+(1.06+.06*lt/dur)+')';});
      s.querySelectorAll('.print').forEach(el=>{const k=expo(cl((lt-(+el.dataset.d||0))/.6));const r=parseFloat(el.style.getPropertyValue('--r'))||0;
        el.style.opacity=Math.min(1,k*1.5);el.style.transform='translateY('+(120*(1-k))+'px) rotate('+(r+(1-k)*r*2)+'deg)';
        if(el.dataset.bw){const c=inOut(cl((lt-.9)/1.2));el.querySelector('img').style.filter='grayscale('+(1-c)+') contrast(1.06) sepia('+(.12*c)+')';}});
      const fy=s.querySelector('.flyer2');if(fy){fy.style.transform='scale('+(1+.015*lt)+')';}
    }
    let hv=0;for(const h of CUTS){const x=t-h;if(x>=0&&x<.08)hv=Math.max(hv,.14*(1-x/.08));}
    document.getElementById('hit').style.opacity=hv;
    document.getElementById('pg').style.width=(t/T*100)+'%';
    document.getElementById('gr').style.transform='translate('+((f*53)%200-100)+'px,'+((f*97)%200-100)+'px)';
  };
  </script></body></html>`;

(async () => {
  const f = path.join(__dirname, '_r04b.html');
  fs.writeFileSync(f, page);
  const browser = await chromium.launch();
  const pg = await browser.newPage({ viewport: { width: W, height: H } });
  await pg.goto('file://' + f);
  await pg.evaluate(() => window.prep());
  const fdir = process.env.FRAMES || path.join(__dirname, 'frames_r04b');
  fs.rmSync(fdir, { recursive: true, force: true }); fs.mkdirSync(fdir, { recursive: true });
  const only = process.env.AT ? process.env.AT.split(',').map(Number) : null;
  const n = Math.round(total * FPS);
  for (let k = 0; k < n; k++) {
    if (only && !only.includes(k)) continue;
    await pg.evaluate(([t, k]) => window.R(t, k), [k / FPS, k]);
    await pg.screenshot({ path: path.join(fdir, String(k).padStart(5, '0') + '.jpg'), type: 'jpeg', quality: 93 });
  }
  await browser.close();
  fs.unlinkSync(f);
  if (only) return console.log('frames', fdir);
  execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-framerate', String(FPS), '-i', path.join(fdir, '%05d.jpg'),
    '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-shortest',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-maxrate', '10M', '-bufsize', '20M',
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '128k', OUT]);
  fs.rmSync(fdir, { recursive: true, force: true });
  console.log('ok', total.toFixed(1) + 's');
})();
