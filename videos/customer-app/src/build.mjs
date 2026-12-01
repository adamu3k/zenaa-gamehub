// Builds one HyperFrames composition per episode (ep01.html … ep32.html) + the voice-over.
// Usage: node src/build.mjs [episodeNumber…]   (no numbers = all)
// Voice: Kokoro TTS at KOKORO_URL (default http://localhost:8880, OpenAI-style /v1/audio/speech).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EPISODES, SERIES, SITE } from './episodes.mjs';
import { mockHtml } from './mocks.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const KOKORO = process.env.KOKORO_URL ?? 'http://localhost:8880';
const VOICE = process.env.VOICE ?? 'af_heart';
const FFPROBE = process.env.FFPROBE ?? 'ffprobe';
const meta = JSON.parse(readFileSync(join(ROOT, 'assets/shots/meta.json'), 'utf8'));
const shotH = (k) => (meta[k]?.full ? meta[k].h : 844);

// ── layout (canvas px) ──
// LAYOUT=landscape → 1920×1080 (phone on the right, words on the left), else 1080×1920 portrait.
const LAND = process.env.LAYOUT === 'landscape';
const W = LAND ? 1920 : 1080, H = LAND ? 1080 : 1920;
const SW = LAND ? 410 : 560, S = SW / 390, SH = Math.round(844 * S);
const BEZ = LAND ? 13 : 16, STAT = LAND ? 28 : 34;
const PW = SW + BEZ * 2, PH = SH + STAT + BEZ * 2;
const PX = LAND ? 1180 : (W - PW) / 2, PY = LAND ? Math.round((H - PH) / 2) : 470;
const EP_DIR = LAND ? 'episodes-landscape' : 'episodes';
const SX = PX + BEZ, SY = PY + BEZ + STAT; // screen origin on canvas

// ── voice ──
async function voice(text, v = VOICE) {
  mkdirSync(join(ROOT, 'assets/vo'), { recursive: true });
  const id = createHash('sha1').update(v + '|' + text).digest('hex').slice(0, 16);
  const rel = `assets/vo/${id}.mp3`;
  const abs = join(ROOT, rel);
  if (!existsSync(abs)) {
    const r = await fetch(`${KOKORO}/v1/audio/speech`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'kokoro', input: text, voice: v, response_format: 'mp3', speed: 1.0 }) });
    if (!r.ok) throw new Error(`TTS ${r.status}: ${await r.text()}`);
    writeFileSync(abs, Buffer.from(await r.arrayBuffer()));
  }
  const d = Number(execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', abs]).toString().trim());
  return { src: rel, dur: d };
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r2 = (n) => Math.round(n * 1000) / 1000;
const pad2 = (n) => String(n).padStart(2, '0');

async function buildEpisode(idx) {
  const ep = EPISODES[idx];
  const n = idx + 1;
  const total = EPISODES.length;
  const next = EPISODES[idx + 1];
  const audio = []; // {src,start,dur,vol}
  const tl = []; // timeline js lines
  const add = (s) => tl.push(s);

  // ── intro ──
  const introVo = await voice(`Part ${n}. ${ep.say}`);
  const INTRO = Math.max(3.0, 0.5 + introVo.dur + 0.5);
  audio.push({ src: introVo.src, start: 0.5, dur: introVo.dur, vol: 1 });
  audio.push({ src: 'assets/sfx/whoosh.wav', start: 0.05, dur: 0.45, vol: 0.5 });
  audio.push({ src: 'assets/sfx/whoosh.wav', start: INTRO - 0.45, dur: 0.45, vol: 0.45 });

  // ── steps ──
  let t = INTRO;
  const layers = []; // {key, html, from}
  const stepEls = [];
  let prevKey = null, prevLayer = -1, prevScroll = 0;
  for (let i = 0; i < ep.steps.length; i++) {
    const st = ep.steps[i];
    const vo = await voice(st.say);
    const vo2 = st.say2 ? await voice(st.say2, st.voice2 ?? 'am_michael') : null;
    const voStart = t + 0.25;
    let speechEnd = voStart + vo.dur;
    if (vo2) speechEnd += 0.35 + vo2.dur;
    const m = st.img ? meta[st.img] : null;
    if (st.img && !m) throw new Error(`${ep.slug}: no screenshot ${st.img}`);
    const tapBox = st.tap === true ? m?.tap : st.tap || null;
    const ringBox = st.ring === true ? m?.ring : st.ring || null;
    if (st.tap === true && !tapBox) console.warn(`  ! ${ep.slug} step ${i + 1}: no tap box for ${st.img}`);
    if (st.ring === true && !ringBox) console.warn(`  ! ${ep.slug} step ${i + 1}: no ring box for ${st.img}`);
    const tapAt = tapBox ? Math.max(voStart + vo.dur * 0.82, t + 1.1) : null;
    const end = Math.max(speechEnd + 0.45, tapAt ? tapAt + 0.6 : 0, t + 2.2);
    const dur = end - t;
    audio.push({ src: vo.src, start: voStart, dur: vo.dur, vol: 1 });
    if (vo2) audio.push({ src: vo2.src, start: voStart + vo.dur + 0.35, dur: vo2.dur, vol: 1 });
    if (tapAt) audio.push({ src: 'assets/sfx/tap.wav', start: tapAt, dur: 0.06, vol: 0.7 });

    // screen layer
    const key = st.img ? `img:${st.img}` : `mock:${st.mock}`;
    const h = st.img ? shotH(st.img) : 844;
    let scrollPx = 0;
    if (st.scroll != null && h > 844) scrollPx = Math.min(h - 844, Math.max(0, st.scroll <= 1 ? st.scroll * (h - 844) : st.scroll));
    let li;
    if (key === prevKey) {
      li = prevLayer;
      if (scrollPx !== prevScroll) add(`tl.to('#L${li} .scroller',{y:${-scrollPx},duration:${r2(Math.min(1.1, dur * 0.6))},ease:'power2.inOut'},${r2(t + 0.1)});`);
    } else {
      li = layers.length;
      const inner = st.img
        ? `<div class="scroller"><img src="assets/shots/${st.img}.png" style="width:390px;height:${h}px;display:block"></div>`
        : `<div class="scroller" style="height:844px">${mockHtml(st.mock)}</div>`;
      layers.push(inner);
      add(`tl.set('#L${li} .scroller',{y:${-scrollPx}},0);`);
      if (i === 0) add(`tl.set('#L${li}',{opacity:1},0);`);
      else {
        add(`tl.fromTo('#L${li}',{opacity:0,x:46},{opacity:1,x:0,duration:0.38,ease:'power3.out'},${r2(t)});`);
        add(`tl.to('#L${prevLayer}',{opacity:0,duration:0.2},${r2(t + 0.25)});`);
      }
      // mock-specific motion
      if (st.mock === 'browser-url') add(`tl.fromTo('#L${li} [data-type]',{clipPath:'inset(0 100% 0 0)'},{clipPath:'inset(0 0% 0 0)',duration:1.4,ease:'steps(21)'},${r2(t + 0.4)});`);
      if (st.mock === 'speaker') {
        add(`tl.fromTo('#L${li} [data-pulse]',{scale:1},{scale:1.12,duration:0.35,yoyo:true,repeat:${Math.ceil(dur / 0.35)},ease:'sine.inOut'},${r2(t)});`);
        add(`tl.fromTo('#L${li} [data-pop]',{opacity:0,scale:0.6,y:30},{opacity:1,scale:1,y:0,duration:0.5,ease:'back.out(2)'},${r2(vo2 ? voStart + vo.dur + 0.3 : t + 0.8)});`);
      }
    }
    prevKey = key; prevLayer = li; prevScroll = scrollPx;

    // highlight ring
    let els = '';
    if (ringBox) {
      const y = ringBox.y - (m?.full ? scrollPx : 0);
      els += `<div class="ring" id="R${i}" style="left:${ringBox.x - 5}px;top:${y - 5}px;width:${ringBox.w + 10}px;height:${ringBox.h + 10}px"></div>`;
      add(`tl.fromTo('#R${i}',{opacity:0,scale:1.18},{opacity:1,scale:1,duration:0.45,ease:'back.out(2.2)'},${r2(t + 0.35)});`);
      add(`tl.to('#R${i}',{opacity:0,duration:0.2},${r2(end - 0.2)});`);
    }
    // tap: finger glides in, presses, ripple
    if (tapBox) {
      const cx = tapBox.x + tapBox.w / 2, cy = tapBox.y + tapBox.h / 2 - (m?.full ? scrollPx : 0);
      els += `<div class="press" id="P${i}" style="left:${tapBox.x}px;top:${tapBox.y - (m?.full ? scrollPx : 0)}px;width:${tapBox.w}px;height:${tapBox.h}px"></div>`;
      els += `<div class="ripple" id="Q${i}" style="left:${cx - 26}px;top:${cy - 26}px"></div>`;
      els += `<div class="finger" id="F${i}" style="left:${cx - 23}px;top:${cy - 23}px"></div>`;
      add(`tl.fromTo('#F${i}',{opacity:0,x:60,y:110,scale:1.25},{opacity:1,x:0,y:0,scale:1,duration:0.5,ease:'power3.out'},${r2(tapAt - 0.55)});`);
      add(`tl.to('#F${i}',{scale:0.72,duration:0.09,ease:'power2.in'},${r2(tapAt)});`);
      add(`tl.to('#F${i}',{scale:1,duration:0.18,ease:'power2.out'},${r2(tapAt + 0.09)});`);
      add(`tl.fromTo('#P${i}',{opacity:0},{opacity:0.32,duration:0.08,yoyo:true,repeat:1,immediateRender:false},${r2(tapAt)});`);
      add(`tl.fromTo('#Q${i}',{opacity:0.9,scale:0.3},{opacity:0,scale:2.4,duration:0.55,ease:'power2.out',immediateRender:false},${r2(tapAt)});`);
      add(`tl.to('#F${i}',{opacity:0,duration:0.2},${r2(end - 0.15)});`);
    }
    stepEls.push(els);
    // camera push-in
    const zb = st.zoom ? ringBox || tapBox : null;
    if (zb) {
      const ox = SX + (zb.x + zb.w / 2) * S, oy = SY + (zb.y + zb.h / 2 - (m?.full ? scrollPx : 0)) * S;
      add(`tl.set('#cam',{transformOrigin:'${r2(ox)}px ${r2(oy)}px'},${r2(t)});`);
      add(`tl.to('#cam',{scale:1.32,duration:0.7,ease:'power2.inOut'},${r2(t + 0.35)});`);
      add(`tl.to('#cam',{scale:1,duration:0.5,ease:'power2.inOut'},${r2(end - 0.5)});`);
    }
    // caption + progress
    add(`tl.fromTo('#C${i}',{opacity:0,y:36},{opacity:1,y:0,duration:0.42,ease:'power3.out'},${r2(t + 0.05)});`);
    if (i < ep.steps.length - 1) add(`tl.to('#C${i}',{opacity:0,y:-26,duration:0.25,ease:'power2.in'},${r2(end - 0.12)});`);
    add(`tl.to('#D${i}',{width:46,backgroundColor:'#ccf02a',duration:0.3},${r2(t)});`);
    if (i > 0) add(`tl.to('#D${i - 1}',{width:14,backgroundColor:'rgba(204,240,42,.55)',duration:0.3},${r2(t)});`);
    t = end;
  }
  const STEPS_END = t;

  // ── outro ──
  const outroText = next ? `Next up: ${next.say}` : 'That’s the customer app. See you at Zena Game Hub!';
  const outVo = await voice(outroText);
  const OUT = Math.max(3.4, 0.6 + outVo.dur + 0.8);
  audio.push({ src: 'assets/sfx/whoosh.wav', start: STEPS_END - 0.1, dur: 0.45, vol: 0.45 });
  audio.push({ src: 'assets/sfx/ding.wav', start: STEPS_END + 0.35, dur: 0.6, vol: 0.5 });
  audio.push({ src: outVo.src, start: STEPS_END + 0.6, dur: outVo.dur, vol: 1 });
  const TOTAL = r2(STEPS_END + OUT);

  // intro motion
  add(`tl.fromTo('#iLogo',{opacity:0,scale:0.2,rotation:-14},{opacity:1,scale:1,rotation:0,duration:0.7,ease:'back.out(1.8)'},0.1);`);
  add(`tl.fromTo('#iGlow',{opacity:0,scale:0.4},{opacity:1,scale:1.15,duration:1.2,ease:'power2.out'},0.15);`);
  add(`tl.fromTo('#iBrand .ch',{opacity:0,y:60,rotationX:-80},{opacity:1,y:0,rotationX:0,duration:0.5,stagger:0.035,ease:'back.out(2)'},0.45);`);
  add(`tl.fromTo('#iBar',{scaleX:0},{scaleX:1,duration:0.45,ease:'power3.inOut'},0.95);`);
  add(`tl.fromTo('#iPart',{opacity:0,y:30,scale:0.8},{opacity:1,y:0,scale:1,duration:0.4,ease:'back.out(2)'},1.1);`);
  add(`tl.fromTo('#iTitle .w',{opacity:0,y:80},{opacity:1,y:0,duration:0.5,stagger:0.07,ease:'power3.out'},1.25);`);
  add(`tl.fromTo('#iSeries',{opacity:0},{opacity:0.8,duration:0.4},1.5);`);
  add(`tl.to('#intro',{opacity:0,scale:0.92,duration:0.4,ease:'power2.in'},${r2(INTRO - 0.5)});`);
  // main in
  add(`tl.fromTo('#head',{opacity:0,y:-40},{opacity:1,y:0,duration:0.5,ease:'power3.out'},${r2(INTRO - 0.1)});`);
  add(`tl.fromTo('#phone',{opacity:0,y:420,rotation:6},{opacity:1,y:0,rotation:0,duration:0.7,ease:'power3.out'},${r2(INTRO - 0.15)});`);
  add(`tl.fromTo('#foot',{opacity:0},{opacity:1,duration:0.4},${r2(INTRO)});`);
  // main out + outro in
  add(`tl.to('#phone',{y:260,opacity:0,scale:0.85,duration:0.55,ease:'power2.in'},${r2(STEPS_END - 0.1)});`);
  add(`tl.to(['#head','#caps','#foot'],{opacity:0,duration:0.35},${r2(STEPS_END - 0.05)});`);
  add(`tl.fromTo('#oCheck',{opacity:0,scale:0.2,rotation:-30},{opacity:1,scale:1,rotation:0,duration:0.55,ease:'back.out(2)'},${r2(STEPS_END + 0.3)});`);
  add(`tl.fromTo('#oCheck path',{strokeDashoffset:120},{strokeDashoffset:0,duration:0.45,ease:'power2.out'},${r2(STEPS_END + 0.55)});`);
  add(`tl.fromTo('#oDone',{opacity:0,y:50},{opacity:1,y:0,duration:0.45,ease:'power3.out'},${r2(STEPS_END + 0.5)});`);
  add(`tl.fromTo('#oNext',{opacity:0,y:50},{opacity:1,y:0,duration:0.5,ease:'power3.out'},${r2(STEPS_END + 0.85)});`);
  add(`tl.fromTo('#oSite',{opacity:0,scale:0.85},{opacity:1,scale:1,duration:0.45,ease:'back.out(2)'},${r2(STEPS_END + 1.2)});`);
  add(`tl.fromTo('#oLogo',{opacity:0,y:20},{opacity:1,y:0,duration:0.4},${r2(STEPS_END + 1.4)});`);
  // background drift (whole video)
  add(`tl.fromTo('#blobA',{x:-80,y:-40},{x:120,y:160,duration:${TOTAL},ease:'sine.inOut'},0);`);
  add(`tl.fromTo('#blobB',{x:60,y:80},{x:-140,y:-120,duration:${TOTAL},ease:'sine.inOut'},0);`);
  add(`tl.fromTo('#bigNum',{x:40,rotation:-8},{x:-60,rotation:-4,duration:${TOTAL},ease:'none'},0);`);
  add(`tl.fromTo('#grid',{backgroundPosition:'0px 0px'},{backgroundPosition:'0px ${Math.round(TOTAL * 18)}px',duration:${TOTAL},ease:'none'},0);`);

  const brand = 'ZENAA MEGA GAMES'.split('').map((c) => (c === ' ' ? '<span class="ch sp"> </span>' : `<span class="ch">${c}</span>`)).join('');
  const title = ep.title.toUpperCase();
  const titleSize = LAND ? (title.length > 34 ? 84 : title.length > 22 ? 100 : 118) : title.length > 34 ? 92 : title.length > 22 ? 108 : 128;
  const headSize = LAND ? (ep.title.length > 26 ? 62 : 76) :Math.min(58, Math.floor(980 / (ep.title.length * 0.5)));
  const caps = ep.steps
    .map((st, i) => `<div class="cap" id="C${i}"><div class="num">${i + 1}</div><div class="txt">${esc(st.cap)}</div></div>`)
    .join('');
  const dots = ep.steps.map((_, i) => `<i id="D${i}"></i>`).join('');
  const layerHtml = layers.map((inner, i) => `<div class="layer" id="L${i}" style="opacity:0">${inner}</div>`).join('');
  const audioHtml = audio
    .map((a, i) => `<audio id="A${i}" src="${a.src}" data-start="${r2(a.start)}" data-duration="${r2(a.dur)}" data-volume="${a.vol}" data-track-index="${3 + (i % 3)}"></audio>`)
    .join('\n    ');

  const html = `<!doctype html>
<html lang="en" data-resolution="${LAND ? 'landscape' : 'portrait'}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=${W}, height=${H}" />
<title>${esc(`ZENAA · ${SERIES} · Part ${n} · ${ep.title}`)}</title>
<script src="assets/gsap.min.js"></script>
<style>
@font-face { font-family: 'Anton'; src: url('assets/fonts/anton.woff2') format('woff2'); font-display: block; }
:root { --bg:#050817; --navy:#041568; --blue:#1d44f9; --pop:#ccf02a; --violet:#7c5cff; --ink:#eef1ff; --muted:#9aa3c7; }
* { margin:0; padding:0; box-sizing:border-box; }
html, body { width:${W}px; height:${H}px; overflow:hidden; background:var(--bg); }
#root { position:relative; width:${W}px; height:${H}px; overflow:hidden; font-family:'Segoe UI', system-ui, sans-serif; color:var(--ink); }
.full { position:absolute; inset:0; }
#bg { background: radial-gradient(130% 80% at 50% 0%, #0c1a6b 0%, transparent 60%), linear-gradient(180deg, #050817 0%, #070c26 100%); }
.blob { position:absolute; border-radius:50%; filter:blur(120px); opacity:.55; }
#blobA { width:760px; height:760px; left:-220px; top:120px; background:var(--blue); }
#blobB { width:680px; height:680px; right:-240px; top:1100px; background:var(--violet); opacity:.42; }
#grid { position:absolute; inset:0; background-image: linear-gradient(rgba(255,255,255,.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.045) 1px, transparent 1px); background-size: 72px 72px; -webkit-mask-image: radial-gradient(80% 60% at 50% 45%, #000 30%, transparent 100%); }
#bigNum { position:absolute; right:-60px; top:560px; font-family:Anton; font-size:980px; line-height:1; color:transparent; -webkit-text-stroke:3px rgba(204,240,42,.07); }
.stripe { position:absolute; left:-200px; width:1500px; height:16px; background:var(--pop); transform:rotate(-8deg); opacity:.9; }
/* intro */
#intro { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:26px; text-align:center; }
#iGlow { position:absolute; left:50%; top:610px; width:640px; height:640px; margin:-320px 0 0 -320px; border-radius:50%; background: radial-gradient(circle, rgba(29,68,249,.75) 0%, rgba(29,68,249,0) 65%); }
#iLogo { width:420px; position:relative; filter: drop-shadow(0 24px 50px rgba(0,0,0,.55)); }
#iBrand { font-family:Anton; font-size:96px; letter-spacing:6px; color:#fff; perspective:600px; position:relative; }
#iBrand .ch { display:inline-block; }
#iBrand .ch:nth-child(-n+5) { color:var(--pop); }
#iBrand .sp { width:30px; }
#iBar { width:520px; height:10px; background:var(--pop); border-radius:5px; transform-origin:left center; }
#iPart { font-family:Anton; font-size:44px; letter-spacing:4px; background:var(--blue); color:#fff; padding:10px 34px; border-radius:999px; box-shadow:0 10px 30px rgba(29,68,249,.5); }
#iTitle { font-family:Anton; font-size:${titleSize}px; line-height:1.02; max-width:960px; color:#fff; text-transform:uppercase; }
#iTitle .w { display:inline-block; margin:0 12px; }
#iSeries { font-size:30px; letter-spacing:8px; color:var(--muted); text-transform:uppercase; font-weight:600; }
/* main */
#head { position:absolute; left:60px; right:60px; top:58px; }
#head .row { display:flex; align-items:center; gap:18px; }
#head img { height:64px; }
#head .brand { font-family:Anton; font-size:34px; letter-spacing:3px; }
#head .brand b { color:var(--pop); font-weight:400; }
#head .chip { margin-left:auto; font-family:Anton; font-size:28px; letter-spacing:2px; background:rgba(204,240,42,.14); border:2px solid var(--pop); color:var(--pop); padding:6px 20px; border-radius:999px; }
#head h1 { margin-top:22px; font-family:Anton; font-weight:400; font-size:${headSize}px; line-height:1.05; text-transform:uppercase; letter-spacing:1px; white-space:nowrap; }
#caps { position:absolute; left:60px; right:60px; top:262px; height:180px; }
.cap { position:absolute; left:0; right:0; top:0; display:flex; gap:22px; align-items:center; opacity:0; background:rgba(14,21,56,.78); border:2px solid rgba(255,255,255,.1); border-radius:30px; padding:20px 26px; min-height:150px; box-shadow:0 20px 40px rgba(0,0,0,.35); }
.cap .num { flex:none; width:84px; height:84px; border-radius:24px; background:var(--pop); color:#0b1236; font-family:Anton; font-size:52px; display:flex; align-items:center; justify-content:center; }
.cap .txt { font-size:46px; font-weight:800; line-height:1.12; letter-spacing:-.5px; }
#cam { position:absolute; inset:0; }
#phone { position:absolute; left:${PX}px; top:${PY}px; width:${PW}px; height:${PH}px; border-radius:72px; background:linear-gradient(145deg,#2a2f45,#0d0f18); padding:${BEZ}px; box-shadow: 0 0 0 3px rgba(255,255,255,.08), 0 60px 120px rgba(0,0,0,.6), 0 0 120px rgba(29,68,249,.35); }
#phone .inner { position:relative; width:${SW}px; height:${SH + STAT}px; border-radius:58px; overflow:hidden; background:#0b0d12; }
#phone .stat { height:${STAT}px; display:flex; align-items:center; justify-content:space-between; padding:0 44px; font-size:19px; font-weight:700; color:#fff; background:#0d1020; }
#phone .stat .cut { position:absolute; left:50%; top:9px; width:18px; height:18px; margin-left:-9px; border-radius:50%; background:#000; box-shadow:0 0 0 3px #1b1f30; }
#phone .stat .ico { display:flex; gap:8px; align-items:center; }
#phone .bat { width:30px; height:15px; border:2px solid #fff; border-radius:4px; position:relative; }
#phone .bat:after { content:''; position:absolute; left:2px; top:2px; bottom:2px; width:70%; background:#fff; border-radius:1px; }
.screen { position:absolute; left:0; top:${STAT}px; width:${SW}px; height:${SH}px; overflow:hidden; }
.ui { position:absolute; left:0; top:0; width:390px; height:844px; transform:scale(${S}); transform-origin:0 0; }
.layer { position:absolute; inset:0; overflow:hidden; }
.scroller { position:absolute; left:0; top:0; width:390px; }
.ring { position:absolute; border:3px solid var(--pop); border-radius:14px; box-shadow:0 0 0 4px rgba(204,240,42,.22), 0 0 26px rgba(204,240,42,.55); opacity:0; pointer-events:none; }
.press { position:absolute; background:#fff; border-radius:12px; opacity:0; }
.finger { position:absolute; width:46px; height:46px; border-radius:50%; background:rgba(255,255,255,.42); border:3px solid #fff; box-shadow:0 6px 18px rgba(0,0,0,.45); opacity:0; }
.ripple { position:absolute; width:52px; height:52px; border-radius:50%; border:4px solid var(--pop); opacity:0; }
#foot { position:absolute; left:60px; right:60px; bottom:54px; display:flex; align-items:center; justify-content:space-between; }
#dots { display:flex; gap:10px; align-items:center; }
#dots i { display:block; width:14px; height:14px; border-radius:8px; background:rgba(255,255,255,.22); }
#foot .site { font-size:30px; font-weight:700; letter-spacing:.5px; color:#fff; opacity:.85; }
#foot .site b { color:var(--pop); }
/* outro */
#outro { display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; gap:34px; }
#oCheck { width:220px; height:220px; border-radius:50%; background:var(--pop); display:flex; align-items:center; justify-content:center; box-shadow:0 0 0 22px rgba(204,240,42,.15), 0 0 90px rgba(204,240,42,.5); }
#oCheck path { stroke-dasharray:120; }
#oDone { font-family:Anton; font-size:120px; letter-spacing:2px; }
#oNext { max-width:900px; }
#oNext .k { font-size:30px; letter-spacing:8px; color:var(--pop); font-weight:800; }
#oNext .t { margin-top:12px; font-family:Anton; font-size:66px; line-height:1.08; text-transform:uppercase; }
#oSite { font-size:40px; font-weight:800; background:var(--blue); border-radius:999px; padding:18px 44px; box-shadow:0 14px 40px rgba(29,68,249,.5); }
#oLogo { height:96px; margin-top:16px; }
${LAND ? `/* landscape: logo left of the intro words; words left of the phone */
#blobA { left:-160px; top:-120px; }
#blobB { right:-120px; top:380px; }
#bigNum { right:auto; left:-30px; top:300px; font-size:760px; }
#intro { flex-direction:row; gap:90px; text-align:left; }
#intro .ilogo { position:relative; flex:none; display:flex; align-items:center; justify-content:center; }
#iGlow { left:50%; top:50%; }
#iLogo { width:460px; }
#intro .itext { display:flex; flex-direction:column; align-items:flex-start; gap:22px; max-width:1050px; }
#iBrand { font-size:84px; }
#iBar { width:460px; }
#iTitle { max-width:1050px; }
#iTitle .w { margin:0 22px 0 0; }
#head { left:110px; right:auto; width:960px; top:96px; }
#head h1 { margin-top:30px; white-space:normal; }
#caps { left:110px; right:auto; width:960px; top:390px; }
.cap { padding:26px 30px; min-height:180px; }
.cap .num { width:96px; height:96px; font-size:60px; }
.cap .txt { font-size:52px; }
#foot { left:110px; right:auto; width:960px; bottom:96px; }
#outro { gap:24px; }
#oCheck { width:170px; height:170px; }
#oDone { font-size:104px; }
#oNext .t { font-size:60px; }
#oNext { max-width:1400px; }
#oLogo { height:80px; margin-top:4px; }
#phone { border-radius:58px; }
#phone .inner { border-radius:46px; }
#phone .stat { font-size:15px; padding:0 34px; }
#phone .stat .cut { top:7px; width:14px; height:14px; margin-left:-7px; }
#phone .bat { width:24px; height:12px; }` : ''}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${TOTAL}" data-width="${W}" data-height="${H}" data-fps="30">
  <div id="bg" class="clip full" data-start="0" data-duration="${TOTAL}" data-track-index="0">
    <div class="blob" id="blobA"></div><div class="blob" id="blobB"></div>
    <div id="grid"></div>
    <div id="bigNum">${pad2(n)}</div>
    <div class="stripe" style="top:${LAND ? 980 : 1700}px;opacity:.12"></div>
  </div>

  <div id="intro" class="clip full" data-start="0" data-duration="${r2(INTRO)}" data-track-index="1">
${LAND ? '    <div class="ilogo">\n' : ''}    <div id="iGlow"></div>
    <img id="iLogo" src="assets/brand/logo-mark.png" alt="" />
${LAND ? '    </div><div class="itext">\n' : ''}    <div id="iBrand">${brand}</div>
    <div id="iBar"></div>
    <div id="iPart">PART ${pad2(n)}</div>
    <div id="iTitle">${title.split(' ').map((w) => `<span class="w">${esc(w)}</span>`).join(' ')}</div>
    <div id="iSeries">${esc(SERIES)} · how-to</div>
${LAND ? '    </div>\n' : ''}  </div>

  <div id="main" class="clip full" data-start="${r2(INTRO - 0.45)}" data-duration="${r2(STEPS_END - INTRO + 0.45 + 0.7)}" data-track-index="2">
    <div id="head">
      <div class="row"><img src="assets/brand/logo-mark.png" alt="" /><div class="brand"><b>ZENAA</b> MEGA GAMES</div><div class="chip">PART ${pad2(n)} / ${total}</div></div>
      <h1>${esc(ep.title)}</h1>
    </div>
    <div id="caps">${caps}</div>
    <div id="cam">
      <div id="phone"><div class="inner">
        <div class="stat"><span>17:30</span><span class="cut"></span><span class="ico"><span>▂▄▆</span><span>●</span><span class="bat"></span></span></div>
        <div class="screen"><div class="ui">
          ${layerHtml}
          ${stepEls.join('\n          ')}
        </div></div>
      </div></div>
    </div>
    <div id="foot"><div id="dots">${dots}</div><div class="site"><b>▶</b> ${SITE}</div></div>
  </div>

  <div id="outro" class="clip full" data-start="${r2(STEPS_END - 0.1)}" data-duration="${r2(OUT + 0.1)}" data-track-index="1">
    <div id="oCheck"><svg width="120" height="120" viewBox="0 0 120 120"><path d="M28 62 L52 86 L94 36" fill="none" stroke="#0b1236" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
    <div id="oDone">${next ? 'THAT’S IT!' : 'YOU’RE ALL SET!'}</div>
    <div id="oNext">${next ? `<div class="k">NEXT · PART ${pad2(n + 1)}</div><div class="t">${esc(next.title)}</div>` : `<div class="k">THE END · ${total} PARTS</div><div class="t">See you at ZENAA GAMEHUB</div>`}</div>
    <div id="oSite">${SITE}</div>
    <img id="oLogo" src="assets/brand/logo-mark.png" alt="" />
  </div>

    ${audioHtml}
</div>
<script>
  const tl = gsap.timeline({ paused: true });
  ${tl.join('\n  ')}
  window.__timelines = window.__timelines || {};
  window.__timelines["main"] = tl;
  tl.seek(0);
</script>
</body>
</html>
`;
  // Episodes live in episodes/; render.mjs copies one at a time to index.html (a project has one root).
  mkdirSync(join(ROOT, EP_DIR), { recursive: true });
  const file = `${EP_DIR}/ep${pad2(n)}.html`;
  writeFileSync(join(ROOT, file), html);
  return { file, n, slug: ep.slug, title: ep.title, seconds: TOTAL };
}

const want = process.argv.slice(2).map(Number).filter(Boolean);
const list = [];
for (let i = 0; i < EPISODES.length; i++) {
  if (want.length && !want.includes(i + 1)) continue;
  const r = await buildEpisode(i);
  list.push(r);
  console.log(`${r.file}  ${r.seconds.toFixed(1)} s  ${r.title}`);
}
writeFileSync(join(ROOT, `${EP_DIR}.json`),JSON.stringify(list, null, 1));
