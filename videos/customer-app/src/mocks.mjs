// Phone screens drawn in HTML (390 × 844 layout px), for the parts we cannot screenshot:
// browsers, install prompts, home screens. Generic look — not a copy of any brand's UI.
const ICON = 'assets/brand/icon-512.png';
const SHOT = (k) => `assets/shots/${k}.png`;

const APPS = [
  ['Phone', '#22c55e'], ['Messages', '#38bdf8'], ['Camera', '#64748b'], ['Photos', '#f59e0b'],
  ['Clock', '#0f172a'], ['Maps', '#10b981'], ['Weather', '#3b82f6'], ['Notes', '#eab308'],
  ['Music', '#ef4444'], ['Mail', '#2563eb'], ['Calendar', '#f43f5e'], ['Settings', '#6b7280'],
  ['Files', '#0ea5e9'], ['Calculator', '#334155'], ['Store', '#8b5cf6'],
];
const glyph = (i) => ['●', '✉', '◉', '✿', '◷', '⌖', '☁', '✎', '♪', '✉', '▦', '⚙', '▤', '±', '⬡'][i % 15];

function homeGrid({ zenaaAt = [2, 3], dim = false, ios = false } = {}) {
  // 4 columns × rows; ZENAA icon at [col,row]
  const cells = [];
  let n = 0;
  for (let row = 0; row < 5; row++)
    for (let col = 0; col < 4; col++) {
      const x = 16 + col * 92 + 14; // icon left
      const y = 150 + row * 116 + (row >= zenaaAt[1] ? 0 : 0);
      const isZ = col === zenaaAt[0] && row === zenaaAt[1];
      if (isZ) {
        cells.push(`<div class="hm-app z" style="left:${x - 14}px;top:${y}px"><img src="${ICON}" class="hm-ic" style="border-radius:${ios ? 15 : 32}px"><span>ZENAA</span></div>`);
      } else {
        const [name, color] = APPS[n % APPS.length];
        cells.push(`<div class="hm-app" style="left:${x - 14}px;top:${y}px;opacity:${dim ? 0.35 : 1}"><div class="hm-ic" style="background:${color};border-radius:${ios ? 15 : 32}px">${glyph(n)}</div><span>${name}</span></div>`);
        n++;
      }
    }
  return cells.join('');
}

const statusTime = '17:30';
const HOME_CSS = `
.hm{position:absolute;inset:0;overflow:hidden;font-family:'Segoe UI',system-ui,sans-serif;color:#fff}
.hm-wall{position:absolute;inset:0;background:radial-gradient(120% 70% at 20% 10%,#2b4cff 0%,transparent 60%),radial-gradient(90% 60% at 90% 80%,#7c3aed 0%,transparent 60%),linear-gradient(160deg,#081033,#140a35)}
.hm-clock{position:absolute;left:0;right:0;top:40px;text-align:center;font-size:58px;font-weight:300;letter-spacing:1px}
.hm-date{position:absolute;left:0;right:0;top:112px;text-align:center;font-size:15px;opacity:.85}
.hm-app{position:absolute;width:92px;display:flex;flex-direction:column;align-items:center;gap:6px}
.hm-ic{width:64px;height:64px;display:flex;align-items:center;justify-content:center;font-size:26px;color:rgba(255,255,255,.92);box-shadow:0 6px 14px rgba(0,0,0,.35)}
.hm-app span{font-size:12.5px;text-shadow:0 1px 3px rgba(0,0,0,.6)}
.hm-dock{position:absolute;left:14px;right:14px;bottom:18px;height:88px;border-radius:30px;background:rgba(255,255,255,.14);backdrop-filter:blur(10px)}
`;

const MOCKS = {
  'browser-url': () => `
<style>
.br{position:absolute;inset:0;background:#f4f5f8;font-family:'Segoe UI',system-ui,sans-serif;color:#111}
.br-top{position:absolute;left:0;right:0;top:0;height:64px;background:#fff;border-bottom:1px solid #e3e5ea;display:flex;align-items:center;padding:0 12px;gap:10px}
.br-url{flex:1;height:42px;border-radius:21px;background:#eef0f4;display:flex;align-items:center;padding:0 16px;font-size:17px;gap:8px;border:2px solid #1d44f9}
.br-type{display:inline-block;overflow:hidden;white-space:nowrap;vertical-align:bottom}
.br-caret{display:inline-block;width:2px;height:20px;background:#1d44f9;margin-left:1px}
.br-sug{position:absolute;left:0;right:0;top:64px;background:#fff}
.br-sug div{padding:14px 18px;border-bottom:1px solid #eef0f3;font-size:15px;display:flex;gap:12px;align-items:center}
.br-qr{position:absolute;left:40px;right:40px;top:300px;background:#0b1236;border-radius:22px;padding:22px;color:#fff;text-align:center}
.br-qr .q{width:150px;height:150px;margin:12px auto;background:#fff;border-radius:10px;padding:10px;display:grid;grid-template-columns:repeat(9,1fr);gap:2px}
.br-qr .q i{background:#0b1236;border-radius:1px}
</style>
<div class="br">
  <div class="br-top"><span style="font-size:20px">⌂</span><div class="br-url"><span style="color:#16a34a">🔒</span><span class="br-type" data-type>zenaamegagames.online</span><span class="br-caret"></span></div><span style="font-size:22px">⋮</span></div>
  <div class="br-sug"><div>🔎 <span><b>zenaamegagames.online</b></span></div><div>🌐 <span>zenaamegagames.online/portal</span></div></div>
  <div class="br-qr"><div style="font-weight:700;font-size:17px">Or scan the QR code</div><div style="opacity:.75;font-size:13px">on the poster at the counter</div>
    <div class="q">${Array.from({ length: 81 }, (_, i) => ((i * 7 + (i % 9) * 3 + Math.floor(i / 9) * 5) % 3 === 0 || [0, 1, 2, 9, 11, 18, 19, 20, 6, 7, 8, 15, 17, 24, 25, 26, 54, 55, 56, 63, 65, 72, 73, 74].includes(i) ? '<i></i>' : '<b></b>')).join('')}</div>
  </div>
</div>`,

  'android-dialog': () => `
<style>
.ad{position:absolute;inset:0;font-family:'Segoe UI',system-ui,sans-serif}
.ad img.bgs{position:absolute;inset:0;width:100%;filter:brightness(.38)}
.ad-box{position:absolute;left:30px;right:30px;top:300px;height:240px;background:#fff;border-radius:26px;padding:24px;color:#111;box-shadow:0 20px 60px rgba(0,0,0,.5)}
.ad-box h3{margin:0 0 16px;font-size:21px;font-weight:600}
.ad-row{display:flex;gap:14px;align-items:center}
.ad-row img{width:52px;height:52px;border-radius:14px}
.ad-btns{position:absolute;right:20px;bottom:12px;display:flex;gap:6px}
.ad-btns span{padding:10px 18px;border-radius:20px;font-weight:600;font-size:15px;color:#1d44f9}
.ad-btns span.go{background:#1d44f9;color:#fff;width:96px;text-align:center}
</style>
<div class="ad"><img class="bgs" src="${SHOT('home-2')}">
  <div class="ad-box"><h3>Install app?</h3>
    <div class="ad-row"><img src="${ICON}"><div><div style="font-weight:600;font-size:17px">ZENAA GAMEHUB</div><div style="font-size:14px;color:#555">zenaamegagames.online</div></div></div>
    <div class="ad-btns"><span>Cancel</span><span class="go">Install</span></div>
  </div></div>`,

  'android-home': () => `<style>${HOME_CSS}</style>
<div class="hm"><div class="hm-wall"></div><div class="hm-clock">${statusTime}</div><div class="hm-date">Monday, 30 November</div>${homeGrid({ zenaaAt: [2, 2] })}<div class="hm-dock"></div></div>`,

  'android-longpress': () => `<style>${HOME_CSS}
.lp-menu{position:absolute;left:140px;top:410px;width:220px;background:#fff;color:#111;border-radius:20px;padding:8px 0;font-family:'Segoe UI',system-ui,sans-serif;box-shadow:0 18px 40px rgba(0,0,0,.45)}
.lp-menu div{height:50px;display:flex;align-items:center;gap:12px;padding:0 20px;font-size:16px}
.lp-glow{position:absolute;left:213px;top:265px;width:72px;height:72px;border-radius:24px;box-shadow:0 0 0 6px rgba(255,255,255,.35),0 0 40px rgba(204,240,42,.6)}
</style>
<div class="hm"><div class="hm-wall" style="filter:brightness(.55)"></div>${homeGrid({ zenaaAt: [2, 1], dim: true })}<div class="lp-glow"></div>
<div class="lp-menu"><div>ⓘ&nbsp; App info</div><div style="color:#dc2626;font-weight:600">🗑&nbsp; Uninstall</div></div></div>`,

  'ios-safari': () => `
<style>
.sf{position:absolute;inset:0;background:#0b0d12;font-family:-apple-system,'Segoe UI',system-ui,sans-serif}
.sf img{position:absolute;left:0;top:0;width:100%}
.sf-bar{position:absolute;left:0;right:0;bottom:0;height:120px;background:rgba(245,246,248,.97);border-top:1px solid #d8dae0}
.sf-url{position:absolute;left:16px;right:16px;top:10px;height:44px;border-radius:14px;background:#e4e6eb;display:flex;align-items:center;justify-content:center;font-size:16px;color:#111}
.sf-icons{position:absolute;left:0;right:0;top:66px;display:flex;justify-content:space-around;color:#1d6cf2;font-size:26px}
.sf-share{display:inline-flex;width:30px;height:30px;align-items:center;justify-content:center;position:relative}
.sf-share:before{content:'';position:absolute;left:6px;top:11px;width:16px;height:16px;border:2.5px solid #1d6cf2;border-top:none;border-radius:2px}
.sf-share:after{content:'↑';position:absolute;left:8px;top:-4px;font-size:20px;font-weight:700}
</style>
<div class="sf"><img src="${SHOT('home-2')}">
  <div class="sf-bar"><div class="sf-url">🔒 zenaamegagames.online</div>
  <div class="sf-icons"><span>‹</span><span style="opacity:.4">›</span><span class="sf-share"></span><span>📖</span><span>⧉</span></div></div></div>`,

  'ios-sheet': () => `
<style>
.sh{position:absolute;inset:0;font-family:-apple-system,'Segoe UI',system-ui,sans-serif}
.sh img.bgs{position:absolute;inset:0;width:100%;filter:brightness(.45)}
.sh-sheet{position:absolute;left:0;right:0;top:250px;bottom:0;background:#f2f2f6;border-radius:18px 18px 0 0;color:#111}
.sh-head{display:flex;gap:12px;align-items:center;padding:18px 18px 12px}
.sh-head img{width:46px;height:46px;border-radius:11px}
.sh-people{display:flex;gap:18px;padding:8px 18px 16px;border-bottom:1px solid #ddd}
.sh-people i{width:58px;height:58px;border-radius:50%;display:block}
.sh-list{margin:14px;background:#fff;border-radius:14px;overflow:hidden}
.sh-list div{height:52px;display:flex;align-items:center;justify-content:space-between;padding:0 16px;border-bottom:1px solid #eee;font-size:16px}
</style>
<div class="sh"><img class="bgs" src="${SHOT('home-2')}"><div class="sh-sheet">
  <div class="sh-head"><img src="${ICON}"><div><div style="font-weight:600">ZENAA GAMEHUB</div><div style="font-size:13px;color:#777">zenaamegagames.online</div></div></div>
  <div class="sh-people"><i style="background:#38bdf8"></i><i style="background:#22c55e"></i><i style="background:#f59e0b"></i><i style="background:#a78bfa"></i></div>
  <div class="sh-list"><div>Copy <span>⧉</span></div><div>Add to Reading List <span>👓</span></div><div>Add Bookmark <span>📖</span></div></div>
  <div class="sh-list" style="margin-top:0"><div style="font-weight:600">Add to Home Screen <span>⊞</span></div><div>Find on Page <span>🔍</span></div></div>
</div></div>`,

  'ios-add': () => `
<style>
.ia{position:absolute;inset:0;background:#f2f2f6;color:#111;font-family:-apple-system,'Segoe UI',system-ui,sans-serif}
.ia-nav{height:110px;display:flex;align-items:flex-end;justify-content:space-between;padding:0 18px 18px;font-size:17px}
.ia-nav b{font-weight:600}
.ia-nav span{color:#1d6cf2}
.ia-card{margin:10px 16px;background:#fff;border-radius:14px;padding:16px;display:flex;gap:14px;align-items:center}
.ia-card img{width:64px;height:64px;border-radius:15px}
.ia-name{flex:1;border-bottom:1px solid #ddd;padding:8px 0;font-size:17px}
.ia-hint{margin:6px 22px;font-size:13px;color:#777}
.ia-kb{position:absolute;left:0;right:0;bottom:0;height:290px;background:#d1d4da;display:grid;grid-template-columns:repeat(10,1fr);gap:6px;padding:12px 4px}
.ia-kb i{background:#fff;border-radius:6px;height:44px;display:flex;align-items:center;justify-content:center;font-style:normal;font-size:18px}
</style>
<div class="ia"><div class="ia-nav" style="height:100px;padding-bottom:14px"><span>Cancel</span><b>Add to Home Screen</b><span style="font-weight:600">Add</span></div>
<div class="ia-card"><img src="${ICON}"><div style="flex:1"><div class="ia-name">ZENAA</div><div style="font-size:13px;color:#888;margin-top:6px">zenaamegagames.online</div></div></div>
<div class="ia-hint">An icon will be added to your Home Screen so you can quickly open this app.</div>
<div class="ia-kb">${'QWERTYUIOPASDFGHJKL'.split('').map((c) => `<i>${c}</i>`).join('')}<i></i>${'ZXCVBNM'.split('').map((c) => `<i>${c}</i>`).join('')}</div></div>`,

  'ios-home': () => `<style>${HOME_CSS}</style>
<div class="hm"><div class="hm-wall" style="background:radial-gradient(100% 70% at 80% 0%,#ff7a59 0%,transparent 55%),radial-gradient(90% 70% at 0% 100%,#1d44f9 0%,transparent 60%),linear-gradient(170deg,#1a1240,#0a0f2c)"></div><div class="hm-clock">${statusTime}</div><div class="hm-date">Monday 30 November</div>${homeGrid({ zenaaAt: [2, 2], ios: true })}<div class="hm-dock"></div></div>`,

  'ios-longpress': () => `<style>${HOME_CSS}
.lp-menu{position:absolute;left:150px;top:410px;width:210px;background:rgba(245,245,248,.97);color:#111;border-radius:14px;overflow:hidden;font-family:-apple-system,'Segoe UI',system-ui,sans-serif;box-shadow:0 18px 40px rgba(0,0,0,.45)}
.lp-menu div{height:50px;display:flex;align-items:center;justify-content:space-between;padding:0 16px;font-size:16px;border-bottom:1px solid #ddd}
.lp-glow{position:absolute;left:213px;top:265px;width:72px;height:72px;border-radius:18px;box-shadow:0 0 0 6px rgba(255,255,255,.35),0 0 40px rgba(204,240,42,.6)}
</style>
<div class="hm"><div class="hm-wall" style="filter:blur(2px) brightness(.5);background:radial-gradient(100% 70% at 80% 0%,#ff7a59 0%,transparent 55%),radial-gradient(90% 70% at 0% 100%,#1d44f9 0%,transparent 60%),linear-gradient(170deg,#1a1240,#0a0f2c)"></div>${homeGrid({ zenaaAt: [2, 1], dim: true, ios: true })}<div class="lp-glow"></div>
<div class="lp-menu"><div>Share <span>⇪</span></div><div>Edit Home Screen <span>▦</span></div><div style="color:#dc2626;margin-top:0;border-bottom:none;height:56px">Remove <span>⊖</span></div></div></div>`,

  'account-safe': () => `
<style>
.as{position:absolute;inset:0;background:linear-gradient(170deg,#0b1236,#050817);color:#fff;font-family:'Segoe UI',system-ui,sans-serif;display:flex;flex-direction:column;align-items:center;padding-top:110px;gap:18px}
.as-sh{width:120px;height:140px;background:#1d44f9;clip-path:polygon(50% 0,100% 18%,100% 55%,50% 100%,0 55%,0 18%);display:flex;align-items:center;justify-content:center;font-size:62px;color:#ccf02a}
.as h2{margin:8px 0 0;font-size:30px}
.as-list{width:300px;display:flex;flex-direction:column;gap:12px;margin-top:10px}
.as-list div{background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:14px 16px;font-size:17px;display:flex;gap:12px}
.as-btn{margin-top:18px;background:#7c5cff;border-radius:14px;padding:14px 60px;font-weight:700;font-size:17px}
</style>
<div class="as"><div class="as-sh">✓</div><h2>All safe</h2><div style="opacity:.75">Removing the app only removes the icon</div>
<div class="as-list"><div>💰 Wallet balance</div><div>⏱ Saved time</div><div>⭐ Points &amp; rank</div><div>📅 Bookings</div></div>
<div class="as-btn">Sign in again</div></div>`,

  speaker: () => `
<style>
.sp{position:absolute;inset:0;background:linear-gradient(170deg,#0e1538,#050817);color:#fff;font-family:'Segoe UI',system-ui,sans-serif}
.sp-pc{position:absolute;left:30px;right:30px;top:90px;height:220px;border-radius:18px;background:#141b3f;border:2px solid #2a3570;padding:16px}
.sp-pc .t{font-size:13px;opacity:.7;letter-spacing:1px}
.sp-toast{margin-top:14px;background:#123a20;border:1px solid #22c55e;border-radius:12px;padding:12px 14px;font-size:15px}
.sp-spk{position:absolute;left:50%;top:380px;transform:translateX(-50%);width:120px;height:120px;border-radius:50%;background:#1d44f9;display:flex;align-items:center;justify-content:center;font-size:58px;box-shadow:0 0 0 14px rgba(29,68,249,.25),0 0 0 30px rgba(29,68,249,.12)}
.sp-bub{position:absolute;left:26px;right:26px;top:560px;background:#ccf02a;color:#0b1236;border-radius:22px;padding:20px 22px;font-size:24px;font-weight:800;line-height:1.25}
.sp-bub:before{content:'';position:absolute;left:50%;top:-14px;margin-left:-14px;border:14px solid transparent;border-top:none;border-bottom-color:#ccf02a}
</style>
<div class="sp"><div class="sp-pc"><div class="t">COUNTER PC · ZENAA</div>
<div class="sp-toast">🎁 <b>Weekly Warrior</b> — GH₵20.00 bonus added to <b>Kwame Asante</b></div>
<div class="sp-toast" style="background:#1b2350;border-color:#3b4a9a">🔊 Speaker on</div></div>
<div class="sp-spk" data-pulse>🔊</div>
<div class="sp-bub" data-pop>“Kwame, your promo bonus has been added. Thank you!”</div></div>`,
};

export function mockHtml(name) {
  const f = MOCKS[name];
  if (!f) throw new Error('No mock ' + name);
  return f();
}
