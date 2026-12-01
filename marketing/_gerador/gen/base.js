// Shared visual identity for the Pre-Reveillon campaign (streetwear: black, gold, tape, grain).
const path = require('path');
const S = path.resolve(__dirname, '..');
const F = (n) => 'file://' + path.join(S, 'fonts', n);
const IMG = (n) => 'file://' + path.join(__dirname, n);

const NOISE = "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .55 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

const TICKER = '19.12 SÁB ✦ 22H ✦ BANGU ATLÉTICO CLUBE ✦ CREWOLADA.COM/PRERÉVEILLON ✦ ';

const CSS = `
@font-face{font-family:Anton;src:url(${F('Anton.ttf')})}
@font-face{font-family:Marker;src:url(${F('PermanentMarker.ttf')})}
@font-face{font-family:Archivo;src:url(${F('ArchivoBlack.ttf')})}
@font-face{font-family:Bebas;src:url(${F('BebasNeue.ttf')})}
@font-face{font-family:DM;src:url(${F('dm-sans.woff2')});font-weight:100 1000}
:root{--gold:#E8B63E;--gold2:#FFE08A;--gold3:#9A6E16;--ink:#0A0A0A;--paper:#F1EDE4;--mag:#FF2E88;--cy:#22A6FF;
 --goldgrad:linear-gradient(135deg,#8C6414 0%,#E9C66A 28%,#FFF0B8 46%,#D4A23A 62%,#8C6414 100%)}
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:transparent}
.cv{position:relative;overflow:hidden;background:#0B0B0B;color:#fff;font-family:DM,sans-serif}
.cv.paper{background:var(--paper);color:var(--ink)}
.cv.goldbg{background:var(--gold);color:var(--ink)}
.grain::after{content:'';position:absolute;inset:0;background-image:${NOISE};opacity:.16;mix-blend-mode:overlay;pointer-events:none;z-index:50}
.paper.grain::after{opacity:.35;mix-blend-mode:multiply}
.grid::before{content:'';position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.045) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.045) 1px,transparent 1px);background-size:60px 60px;pointer-events:none}
.paper.grid::before{background-image:linear-gradient(rgba(0,0,0,.06) 1px,transparent 1px),linear-gradient(90deg,rgba(0,0,0,.06) 1px,transparent 1px)}
.glow{position:absolute;border-radius:50%;filter:blur(90px);opacity:.35;pointer-events:none}
.abs{position:absolute}
.anton{font-family:Anton;text-transform:uppercase;line-height:.88;letter-spacing:-.005em}
.bebas{font-family:Bebas;letter-spacing:.02em}
.arch{font-family:Archivo;text-transform:uppercase}
.marker{font-family:Marker}
.gold{color:var(--gold)}
.goldt{padding-top:.16em;margin-top:-.16em;background:var(--goldgrad);-webkit-background-clip:text;background-clip:text;color:transparent}
.out{color:transparent;-webkit-text-stroke:3px #fff}
.out.g{-webkit-text-stroke-color:var(--gold)}
.out.k{-webkit-text-stroke-color:var(--ink)}
.tape{display:inline-block;white-space:nowrap;background:var(--gold);color:#0A0A0A;font-family:Archivo;text-transform:uppercase;padding:12px 26px;letter-spacing:.04em;
 box-shadow:0 10px 30px -10px rgba(0,0,0,.6);position:relative}
.tape.w{background:#F4F1E8}.tape.k{background:#0A0A0A;color:#fff}.tape.m{background:var(--mag);color:#fff}
.tape::before,.tape::after{content:'';position:absolute;top:0;bottom:0;width:10px;background:inherit;
 clip-path:polygon(0 0,100% 8%,30% 20%,100% 34%,20% 50%,100% 64%,30% 78%,100% 92%,0 100%)}
.tape::before{left:-9px}.tape::after{right:-9px;transform:scaleX(-1)}
.top{position:absolute;left:56px;right:56px;display:flex;justify-content:space-between;align-items:center;font-family:Archivo;font-size:17px;letter-spacing:.22em;text-transform:uppercase;z-index:5}
.top .dot{display:inline-block;width:12px;height:12px;border-radius:50%;background:var(--gold);margin-right:10px;vertical-align:middle}
.ticker{position:absolute;left:-40px;right:-40px;height:64px;background:var(--gold);color:#0A0A0A;font-family:Archivo;font-size:22px;letter-spacing:.08em;white-space:nowrap;overflow:hidden;display:flex;align-items:center;z-index:6}
.ticker.k{background:#0A0A0A;color:var(--gold);border-top:2px solid var(--gold);border-bottom:2px solid var(--gold)}
.barcode{height:54px;width:210px;background:repeating-linear-gradient(90deg,currentColor 0 3px,transparent 3px 6px,currentColor 6px 7px,transparent 7px 11px,currentColor 11px 15px,transparent 15px 17px)}
.stamp{display:inline-flex;flex-direction:column;align-items:center;justify-content:center;border:4px solid var(--gold);color:var(--gold);border-radius:14px;padding:10px 18px;font-family:Archivo;text-transform:uppercase;line-height:1.05;text-align:center}
.logo{position:absolute;background:url(${IMG('logo.png')}) center/contain no-repeat}
.flyer{position:absolute;background:url(${IMG('flyer.jpg')}) center/cover no-repeat}
.star{position:absolute;width:var(--s,60px);height:var(--s,60px);background:var(--gold);clip-path:polygon(50% 0,58% 42%,100% 50%,58% 58%,50% 100%,42% 58%,0 50%,42% 42%)}
.scribble{position:absolute;height:14px;background:var(--gold);border-radius:8px;transform:rotate(-2deg)}
.num{font-family:Anton;line-height:.8}
.chip{display:inline-block;border:2.5px solid currentColor;border-radius:999px;padding:8px 20px;font-family:Archivo;font-size:20px;letter-spacing:.08em;text-transform:uppercase}
.btn{display:inline-flex;align-items:center;gap:16px;background:#0A0A0A;color:#fff;border:3px solid var(--gold);border-radius:999px;padding:22px 40px;font-family:Archivo;font-size:30px;letter-spacing:.02em}
.paper .btn{background:#0A0A0A}
`;

function ticker(y, k = false, rep = 4) {
  return `<div class="ticker ${k ? 'k' : ''}" style="top:${y}px"><span style="padding-left:20px">${TICKER.repeat(rep)}</span></div>`;
}
function top(y = 48, left = 'CREWOLADA <span class="gold">®</span>', right = 'EST. 2008 — RJ') {
  return `<div class="top" style="top:${y}px"><span><span class="dot"></span>${left}</span><span>${right}</span></div>`;
}
function page(w, h, cls, inner, extraCss = '') {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}${extraCss}</style></head><body><div id="cv" class="cv ${cls}" style="width:${w}px;height:${h}px">${inner}</div></body></html>`;
}

module.exports = { NOISE, CSS, ticker, top, page, IMG, TICKER };
