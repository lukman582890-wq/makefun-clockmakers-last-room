// The Clockmaker's Last Room — a one-room point-and-click escape game.
// Everything is drawn procedurally on one canvas; every sound is synthesized
// with WebAudio. No assets, no fonts, no network.
const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const W = 1280, H = 800;
let scale = 1, ox = 0, oy = 0;
function resize() {
  cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio;
  scale = Math.min(cv.width / W, cv.height / H);
  ox = (cv.width - W * scale) / 2; oy = (cv.height - H * scale) / 2;
}
addEventListener('resize', resize); resize();

// ---------- deterministic pseudo-random (stable art every frame) ----------
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------- puzzle constants (the whole chain, in one place) ----------
const DRAWER_CODE = '3142';          // star counts in the painting, left to right
const SAFE_SEQ = [7, 3, 9];          // torn notes: LEFT to 7, RIGHT to 3, LEFT to 9
const DOOR_CODE = '1607';            // clock died at 8:35 -> hour doubled (16), minute-hand number (07)
const DIAL_SYMBOLS = ['☀', '★', '☾', '⚙', '✦'];
const DIAL_ANSWER = 2;               // ☾ — "what watches at midnight"
const ITEMS = {
  screwdriver: { name: 'Screwdriver', desc: 'Flat-head, well loved.' },
  noteA: { name: 'Torn Note (left)', desc: 'Click again to read.' },
  silverKey: { name: 'Silver Key', desc: 'Small, cold, promising.' },
  windKey: { name: 'Winding Key', desc: 'Butterfly wings of brass.' },
  noteB: { name: 'Torn Note (right)', desc: 'Click again to read.' },
  ornateKey: { name: 'Ornate Key', desc: 'Heavy as a secret.' },
};
const S = {
  inv: [], sel: null, drawer: false, vent: false, cabinet: false, wound: false,
  safe: false, locks: [false, false, false], won: false, modal: null,
  msg: 'The door has three locks. The clockmaker left clues in plain sight — start by looking closely.',
  hintsUsed: 0, muted: false, elapsed: 0, started: performance.now(), frozen: false,
  doorDial: 0, safeVal: 0, safeSeq: [], padBuf: '', padTarget: 'drawer', shake: 0, doorOpen: 0,
};
const mouse = { x: -99, y: -99 };
let buttons = [];   // rebuilt every frame: {x,y,w,h,label,fn,hot}
let hotspots = [];  // rebuilt every frame: {x,y,w,h,label,fn}

// ---------- tiny drawing helpers ----------
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function fill(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); }
function grad(x, y, w, h, stops, vertical = true) {
  const g = vertical ? ctx.createLinearGradient(x, y, x, y + h) : ctx.createLinearGradient(x, y, x + w, y);
  for (const [p, c] of stops) g.addColorStop(p, c); ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
}
function txt(s, x, y, size = 16, color = '#f3e5c8', align = 'left', font = 'Georgia,serif', weight = '') {
  ctx.fillStyle = color; ctx.font = `${weight} ${size}px ${font}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}
function wrap(s, x, y, maxW, lh, size = 17, color = '#f3e5c8', align = 'center') {
  ctx.font = `${size}px Georgia,serif`;
  const words = s.split(' '); let line = '', yy = y;
  for (const w of words) {
    if (ctx.measureText(line + ' ' + w).width > maxW && line) { txt(line, x, yy, size, color, align); line = w; yy += lh; }
    else line = line ? line + ' ' + w : w;
  }
  if (line) txt(line, x, yy, size, color, align);
  return yy;
}
function shadow(x, y, w, h, blur = 18, a = .45) {
  ctx.save(); ctx.shadowColor = `rgba(0,0,0,${a})`; ctx.shadowBlur = blur; ctx.shadowOffsetY = 8;
  fill(x, y, w, h, 'rgba(0,0,0,0.01)'); ctx.restore();
}
function wood(x, y, w, h, base = '#6b4423', dark = '#4a2c14', seed = 7) {
  grad(x, y, w, h, [[0, base], [.5, dark], [1, base]]);
  const r = rng(seed); ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 1.4;
  for (let i = 0; i < h / 9; i++) {
    ctx.beginPath(); const yy = y + r() * h;
    ctx.moveTo(x, yy); ctx.bezierCurveTo(x + w * .3, yy + (r() - .5) * 7, x + w * .7, yy + (r() - .5) * 7, x + w, yy); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,214,150,0.10)';
  for (let i = 0; i < h / 14; i++) { const yy = y + r() * h; ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy + (r() - .5) * 5); ctx.stroke(); }
  ctx.restore();
}
function brass(x, y, w, h, r = 6) {
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, '#e8c476'); g.addColorStop(.45, '#b8862f'); g.addColorStop(.55, '#8a5f1c'); g.addColorStop(1, '#d9ae55');
  ctx.fillStyle = g; rr(x, y, w, h, r); ctx.fill();
  ctx.strokeStyle = 'rgba(60,38,5,.8)'; ctx.lineWidth = 1.5; ctx.stroke();
}
function circle(x, y, r, c) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); }
function ring(x, y, r, c, lw = 3) { ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke(); }
function fmtTime(s) { return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(Math.floor(s % 60)).padStart(2, '0'); }

// ---------- synthesized sound ----------
let AC = null;
function audio() { if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); return AC; }
function tone(f, dur = .15, type = 'sine', gain = .12, slideTo = null, delay = 0) {
  if (S.muted) return;
  try {
    const ac = audio(), t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + .02);
  } catch (e) { /* audio is decoration */ }
}
const sfx = {
  click: () => tone(1400, .05, 'square', .04),
  pick: () => { tone(660, .1, 'triangle', .1); tone(990, .14, 'triangle', .1, null, .07); },
  error: () => tone(160, .22, 'sawtooth', .07, 110),
  creak: () => tone(90, .5, 'sawtooth', .05, 55),
  clunk: () => { tone(120, .18, 'square', .14, 60); tone(880, .1, 'triangle', .08, null, .05); },
  chime: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, .5, 'sine', .1, null, i * .16)),
  tick: () => tone(2000, .03, 'square', .03),
  win: () => [392, 523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, .6, 'triangle', .12, null, i * .13)),
};
function say(m) { S.msg = m; document.getElementById('status').textContent = m; }
function give(id, m) { if (!S.inv.includes(id)) S.inv.push(id); sfx.pick(); say(m); }
function objective() {
  if (S.won) return 'You are out. The clockmaker would be proud.';
  if (S.locks.every(Boolean)) return 'All three locks are open…';
  if (S.inv.includes('ornateKey') || S.locks.some(Boolean)) return 'Open all three locks on the door.';
  if (S.wound && !S.safe) return 'The clock chimed a secret. The wall safe is waiting.';
  if (S.inv.includes('windKey')) return 'Wind the grandfather clock.';
  if (S.inv.includes('silverKey')) return 'Something small and silver fits the bookshelf cabinet.';
  if (S.inv.includes('screwdriver')) return 'A screwdriver loves screws. Check the vent.';
  if (S.drawer) return 'Search what the drawer gave you.';
  return 'Find a way into the desk drawer.';
}

// ---------- the room ----------
function drawRoom(now) {
  // wallpaper: deep teal-green with a faint damask diamond pattern
  grad(0, 44, W, 520, [[0, '#2c4a44'], [.6, '#23403a'], [1, '#1a322d']]);
  ctx.save(); ctx.strokeStyle = 'rgba(232,196,118,0.07)'; ctx.lineWidth = 1;
  for (let x = -40; x < W + 40; x += 56) for (let y = 60; y < 560; y += 56) {
    ctx.beginPath(); ctx.moveTo(x, y + 18); ctx.lineTo(x + 18, y); ctx.lineTo(x + 36, y + 18); ctx.lineTo(x + 18, y + 36); ctx.closePath(); ctx.stroke();
    circle(x + 18, y + 18, 2, 'rgba(232,196,118,0.10)');
  }
  ctx.restore();
  // wainscot + skirting
  wood(0, 470, W, 94, '#5a3a1e', '#3e2712', 31);
  ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2;
  for (let x = 30; x < W; x += 150) { ctx.strokeRect(x, 486, 118, 62); }
  fill(0, 464, W, 8, '#7a5327'); fill(0, 556, W, 10, '#2e1c0c');
  // floorboards in perspective
  grad(0, 566, W, 130, [[0, '#4c3018'], [1, '#6e4722']]);
  ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 2;
  for (let i = 0; i <= 12; i++) { ctx.beginPath(); ctx.moveTo(640 + (i - 6) * 105, 566); ctx.lineTo(640 + (i - 6) * 175, 696); ctx.stroke(); }
  for (const y of [588, 618, 656]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  // rug
  ctx.save(); ctx.translate(600, 648); ctx.scale(1, .34);
  circle(0, 0, 300, '#6e2430'); circle(0, 0, 272, '#8a3040'); circle(0, 0, 238, '#5c1d28');
  ring(0, 0, 256, '#d9ae55', 5); ring(0, 0, 210, 'rgba(217,174,85,.5)', 3);
  ctx.fillStyle = 'rgba(217,174,85,.55)';
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; ctx.save(); ctx.rotate(a); ctx.fillRect(222, -5, 22, 10); ctx.restore(); }
  ctx.restore();
  drawWindow(now); drawShelf(); drawPainting(415, 92, 232, 196, false);
  drawClock(now); drawSafe(); drawDesk(); drawVent(); drawDoor(now);
  // hanging lamp + warm light pool
  const flick = 1 + Math.sin(now / 90) * .012 + Math.sin(now / 37) * .008;
  ctx.strokeStyle = '#1c1208'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(600, 44); ctx.lineTo(600, 60); ctx.stroke();
  grad(556, 60, 88, 34, [[0, '#8a5f1c'], [1, '#caa14e']]);
  ctx.beginPath(); ctx.moveTo(600, 56); ctx.lineTo(644, 94); ctx.lineTo(556, 94); ctx.closePath(); ctx.fillStyle = '#a87c33'; ctx.fill();
  ctx.strokeStyle = '#5e4212'; ctx.stroke();
  circle(600, 96, 11, '#ffe9b0'); circle(600, 96, 19, 'rgba(255,220,140,.35)');
  const lg = ctx.createRadialGradient(600, 110, 40, 600, 330, 620 * flick);
  lg.addColorStop(0, 'rgba(255,196,96,0.20)'); lg.addColorStop(.6, 'rgba(255,170,70,0.07)'); lg.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = lg; ctx.fillRect(0, 44, W, 652);
  // dust motes drifting in the lamplight
  const r = rng(99);
  for (let i = 0; i < 46; i++) {
    const bx = 180 + r() * 920, by = 90 + r() * 520, sp = .4 + r();
    const x = bx + Math.sin(now / 2600 * sp + i) * 16, y = by + Math.cos(now / 3400 * sp + i * 2) * 12;
    circle(x, y, 1.4, 'rgba(255,230,170,0.35)');
  }
  // vignette
  const vg = ctx.createRadialGradient(640, 370, 380, 640, 370, 900);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vg; ctx.fillRect(0, 44, W, 652);
}
function drawWindow(now) {
  const x = 46, y = 84, w = 168, h = 262;
  shadow(x, y, w, h);
  // arched dusk sky
  ctx.save(); ctx.beginPath();
  ctx.moveTo(x, y + h); ctx.lineTo(x, y + 70); ctx.quadraticCurveTo(x + w / 2, y - 46, x + w, y + 70); ctx.lineTo(x + w, y + h); ctx.closePath(); ctx.clip();
  grad(x, y - 40, w, h + 60, [[0, '#1d2a55'], [.45, '#4a3a6e'], [.78, '#b45a4a'], [1, '#e08a4e']]);
  const r = rng(5);
  for (let i = 0; i < 42; i++) circle(x + r() * w, y + r() * 150, r() * 1.6 + .5, 'rgba(255,255,240,.85)');
  circle(x + 122, y + 58, 19, '#f6ecd2'); circle(x + 114, y + 52, 16, '#2a3560');
  // rooftops silhouette
  ctx.fillStyle = '#141c38'; ctx.beginPath(); ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + 216); ctx.lineTo(x + 38, y + 192); ctx.lineTo(x + 74, y + 216); ctx.lineTo(x + 104, y + 200);
  ctx.lineTo(x + 136, y + 222); ctx.lineTo(x + w, y + 208); ctx.lineTo(x + w, y + h); ctx.closePath(); ctx.fill();
  for (let i = 0; i < 9; i++) fill(x + 12 + r() * (w - 26), y + 222 + r() * 30, 6, 8, 'rgba(255,196,96,.9)');
  ctx.restore();
  // frame + mullions
  ctx.strokeStyle = '#3e2712'; ctx.lineWidth = 10;
  ctx.beginPath(); ctx.moveTo(x, y + h); ctx.lineTo(x, y + 70); ctx.quadraticCurveTo(x + w / 2, y - 46, x + w, y + 70); ctx.lineTo(x + w, y + h); ctx.stroke();
  ctx.lineWidth = 6; ctx.beginPath();
  ctx.moveTo(x + w / 2, y + 6); ctx.lineTo(x + w / 2, y + h); ctx.moveTo(x, y + 168); ctx.lineTo(x + w, y + 168); ctx.stroke();
  fill(x - 8, y + h, w + 16, 12, '#5a3a1e');
  // curtains
  for (const s of [0, 1]) {
    const cx = s ? x + w - 26 : x - 2;
    grad(cx, y + 8, 30, h - 30, [[0, '#7a2436'], [1, '#4e1424']], false);
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2;
    for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(cx + i * 7, y + 12); ctx.quadraticCurveTo(cx + i * 7 + (s ? -4 : 4), y + 150, cx + i * 7, y + h - 26); ctx.stroke(); }
    brass(cx + (s ? 16 : 2), y + 196, 12, 8, 4);
  }
  // plant on the sill
  fill(x + 66, y + h - 26, 34, 26, '#9a4a2e'); fill(x + 62, y + h - 32, 42, 9, '#b45a38');
  ctx.strokeStyle = '#3f7a4a'; ctx.lineWidth = 4;
  for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(x + 83, y + h - 30); ctx.quadraticCurveTo(x + 83 + i * 13, y + h - 58, x + 83 + i * 19, y + h - 72 + Math.abs(i) * 9); ctx.stroke(); }
}
const BOOK_COLORS = ['#8a3040', '#2e5a6e', '#b8862f', '#4a6e3a', '#5e3a6e', '#a85a2e', '#33506e', '#7a2436'];
function drawShelf() {
  const x = 238, y = 100, w = 152, h = 462;
  shadow(x, y, w, h); wood(x, y, w, h, '#5f3c1d', '#3e2712', 41);
  fill(x + 8, y + 8, w - 16, h - 16, '#2a1a0c');
  const r = rng(17);
  for (let shelf = 0; shelf < 3; shelf++) {
    const sy = y + 22 + shelf * 104;
    let bx = x + 16;
    while (bx < x + w - 34) {
      const bw = 13 + r() * 11, bh = 62 + r() * 24, c = BOOK_COLORS[Math.floor(r() * 8)];
      if (r() < .12) { bx += 16; continue; }
      grad(bx, sy + 84 - bh, bw, bh, [[0, c], [1, '#00000055']]);
      fill(bx + 2, sy + 84 - bh + 8, bw - 4, 3, 'rgba(232,196,118,.75)');
      fill(bx + 2, sy + 84 - bh + 16, bw - 4, 2, 'rgba(232,196,118,.45)');
      bx += bw + 2.5;
    }
    // a leaning book + tiny globe on the middle shelf
    if (shelf === 1) {
      ctx.save(); ctx.translate(x + w - 34, sy + 84); ctx.rotate(.32); fill(-7, -66, 14, 66, '#33506e'); fill(-5, -58, 10, 3, '#e8c476'); ctx.restore();
    }
    if (shelf === 0) { circle(x + w - 40, sy + 56, 21, '#2e5a6e'); ctx.strokeStyle = '#7ab5a0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x + w - 40, sy + 56, 21, 8, .5, 0, 7); ctx.stroke(); fill(x + w - 46, sy + 76, 12, 8, '#8a5f1c'); }
    wood(x + 8, sy + 84, w - 16, 10, '#6b4423', '#4a2c14', 50 + shelf);
  }
  // locked cabinet at the base
  const cy = y + 338;
  wood(x + 12, cy, w - 24, 108, '#654222', '#452b13', 61);
  ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 2; ctx.strokeRect(x + 22, cy + 10, w - 44, 88);
  ctx.beginPath(); ctx.moveTo(x + w / 2, cy + 4); ctx.lineTo(x + w / 2, cy + 104); ctx.stroke();
  if (S.cabinet) {
    fill(x + 26, cy + 14, w - 52, 80, '#1d1208');
    txt('empty, but for dust', x + w / 2, cy + 54, 11.5, '#a98f63', 'center', 'Georgia,serif', 'italic');
  } else {
    brass(x + w / 2 - 13, cy + 40, 26, 30, 5);
    circle(x + w / 2, cy + 52, 5, '#2a1a05'); fill(x + w / 2 - 2.5, cy + 52, 5, 11, '#2a1a05');
    txt('CABINET', x + w / 2, cy + 24, 11, '#d9c493', 'center', 'Georgia,serif', 'bold');
  }
}
// The painting: four constellations whose star counts are the drawer code.
const CONSTELLATIONS = [
  { n: 3, pts: [[0, 1], [.45, 0], [1, .7]] },
  { n: 1, pts: [[.5, .45]] },
  { n: 4, pts: [[0, .8], [.35, .1], [.7, .55], [1, 0]] },
  { n: 2, pts: [[.15, .2], [.85, .8]] },
];
function drawPainting(x, y, w, h, zoom) {
  shadow(x, y, w, h);
  brass(x - 9, y - 9, w + 18, h + 18, 4);
  grad(x, y, w, h, [[0, '#16224a'], [.55, '#24356e'], [1, '#3a2c5e']]);
  const r = rng(23);
  for (let i = 0; i < (zoom ? 130 : 70); i++) circle(x + r() * w, y + r() * h * .8, r() * 1.3 + .4, 'rgba(255,255,245,.55)');
  // moon + hills + a lone tower
  circle(x + w * .86, y + h * .18, h * .085, '#f6ecd2'); circle(x + w * .86 - h * .04, y + h * .15, h * .075, '#1d2a55');
  ctx.fillStyle = '#101a38'; ctx.beginPath(); ctx.moveTo(x, y + h);
  ctx.quadraticCurveTo(x + w * .3, y + h * .68, x + w * .55, y + h * .86);
  ctx.quadraticCurveTo(x + w * .8, y + h * .72, x + w, y + h * .9); ctx.lineTo(x + w, y + h); ctx.closePath(); ctx.fill();
  fill(x + w * .68, y + h * .58, w * .055, h * .3, '#0c142e');
  ctx.beginPath(); ctx.moveTo(x + w * .665, y + h * .58); ctx.lineTo(x + w * .707, y + h * .47); ctx.lineTo(x + w * .75, y + h * .58); ctx.closePath(); ctx.fillStyle = '#0c142e'; ctx.fill();
  fill(x + w * .695, y + h * .66, w * .022, h * .05, '#ffd98a');
  // four bright constellations in a row — the clue in plain sight
  CONSTELLATIONS.forEach((c, i) => {
    const gx = x + w * (.07 + i * .235), gy = y + h * .14, gw = w * .19, gh = h * .4;
    ctx.strokeStyle = 'rgba(255,233,176,.75)'; ctx.lineWidth = zoom ? 2.4 : 1.6;
    ctx.beginPath();
    c.pts.forEach((p, j) => { const px = gx + p[0] * gw, py = gy + p[1] * gh; j ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
    if (c.pts.length > 1) ctx.stroke();
    for (const p of c.pts) {
      const px = gx + p[0] * gw, py = gy + p[1] * gh, sr = zoom ? 7 : 4.6;
      circle(px, py, sr * 1.9, 'rgba(255,233,176,.28)'); circle(px, py, sr * .62, '#fff6d8');
      ctx.strokeStyle = 'rgba(255,246,216,.9)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(px - sr, py); ctx.lineTo(px + sr, py); ctx.moveTo(px, py - sr); ctx.lineTo(px, py + sr); ctx.stroke();
    }
    txt(['I', 'II', 'III', 'IV'][i], gx + gw / 2, y + h * .63, zoom ? 19 : 13, '#e8c476', 'center', 'Georgia,serif', 'bold');
  });
  if (!zoom) txt('“Four Sisters” — E. Hart, 1897', x + w / 2, y + h + 26, 13, '#cbb98a', 'center', 'Georgia,serif', 'italic');
}
function drawClockFace(cx, cy, r, now) {
  circle(cx, cy, r + 7, '#8a5f1c'); circle(cx, cy, r, '#f3e8cf'); ring(cx, cy, r - 3, '#b8862f', 2);
  for (let i = 0; i < 60; i++) {
    const a = i / 60 * Math.PI * 2, big = i % 5 === 0;
    ctx.strokeStyle = '#4a3418'; ctx.lineWidth = big ? 3 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.sin(a) * (r - (big ? 13 : 8)), cy - Math.cos(a) * (r - (big ? 13 : 8)));
    ctx.lineTo(cx + Math.sin(a) * (r - 4), cy - Math.cos(a) * (r - 4)); ctx.stroke();
  }
  const numerals = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  numerals.forEach((n, i) => {
    const a = i / 12 * Math.PI * 2;
    txt(n, cx + Math.sin(a) * (r - 26), cy - Math.cos(a) * (r - 26), r * .17, '#3a2810', 'center', 'Georgia,serif', 'bold');
  });
  // stopped at 8:35 — or ticking again once wound
  let hour = 8 + 35 / 60, min = 35;
  if (S.wound) { const t = now / 1000; min = 35 + t / 6; hour = 8 + min / 60; }
  const hand = (frac, len, wdt, c) => {
    const a = frac * Math.PI * 2;
    ctx.strokeStyle = c; ctx.lineWidth = wdt; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx - Math.sin(a) * len * .18, cy + Math.cos(a) * len * .18);
    ctx.lineTo(cx + Math.sin(a) * len, cy - Math.cos(a) * len); ctx.stroke(); ctx.lineCap = 'butt';
  };
  hand(hour / 12, r * .52, 7, '#2a1c0c'); hand(min / 60, r * .78, 5, '#2a1c0c');
  if (S.wound) hand((now / 1000 % 60) / 60, r * .85, 2, '#a83a3a');
  circle(cx, cy, 6, '#8a5f1c');
  txt('HART & SON', cx, cy - r * .34, r * .13, '#7a5c28', 'center', 'Georgia,serif', 'bold');
  txt(S.wound ? '· ticking ·' : '· stopped ·', cx, cy + r * .4, r * .14, '#7a5c28', 'center', 'Georgia,serif', 'italic');
}
function drawClock(now) {
  const x = 672, y = 92, w = 104, h = 474;
  shadow(x, y, w, h);
  wood(x, y, w, h, '#5f3c1d', '#3a2310', 71);
  // arched hood
  ctx.beginPath(); ctx.moveTo(x - 6, y + 66); ctx.quadraticCurveTo(x + w / 2, y - 34, x + w + 6, y + 66);
  ctx.lineTo(x + w + 6, y + 78); ctx.lineTo(x - 6, y + 78); ctx.closePath(); ctx.fillStyle = '#654222'; ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.stroke();
  circle(x + w / 2, y + 8, 9, '#caa14e'); circle(x - 2, y + 62, 7, '#caa14e'); circle(x + w + 2, y + 62, 7, '#caa14e');
  drawClockFace(x + w / 2, y + 118, 46, now);
  // glass trunk with pendulum + weights
  fill(x + 16, y + 196, w - 32, 196, '#170f07');
  ctx.strokeStyle = '#8a5f1c'; ctx.lineWidth = 3; ctx.strokeRect(x + 16, y + 196, w - 32, 196);
  const swing = S.wound ? Math.sin(now / 480) * .34 : .1;
  const px = x + w / 2 + Math.sin(swing) * 128, py = y + 214 + Math.cos(swing) * 128;
  ctx.strokeStyle = '#caa14e'; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.moveTo(x + w / 2, y + 214); ctx.lineTo(px, py); ctx.stroke();
  circle(px, py + 12, 17, '#d9ae55'); ring(px, py + 12, 17, '#8a5f1c', 3);
  txt('☾', px, py + 13, 17, '#5e4212', 'center');
  for (const s of [-1, 1]) {
    const wx = x + w / 2 + s * 30;
    ctx.strokeStyle = 'rgba(202,161,78,.6)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(wx, y + 200); ctx.lineTo(wx, y + 300); ctx.stroke();
    grad(wx - 7, y + 300, 14, 44, [[0, '#caa14e'], [1, '#7a5518']]);
  }
  // glass glare
  ctx.fillStyle = 'rgba(200,225,255,0.07)';
  ctx.beginPath(); ctx.moveTo(x + 22, y + 392); ctx.lineTo(x + 52, y + 196); ctx.lineTo(x + 72, y + 196); ctx.lineTo(x + 42, y + 392); ctx.closePath(); ctx.fill();
  // base plinth + winding hole
  wood(x - 4, y + 404, w + 8, 62, '#654222', '#452b13', 73);
  ctx.strokeRect(x + 10, y + 416, w - 20, 38);
  circle(x + w / 2, y + 435, 8, '#170f07'); ring(x + w / 2, y + 435, 8, '#caa14e', 2.5);
}
function drawSafe() {
  const x = 796, y = 128, w = 92, h = 112;
  shadow(x, y, w, h);
  grad(x, y, w, h, [[0, '#4d565e'], [.5, '#394149'], [1, '#2b323a']]);
  ctx.strokeStyle = '#141a20'; ctx.lineWidth = 3; ctx.strokeRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.lineWidth = 1.5; ctx.strokeRect(x + 7, y + 7, w - 14, h - 14);
  for (const [rx, ry] of [[12, 12], [w - 12, 12], [12, h - 12], [w - 12, h - 12]]) circle(x + rx, y + ry, 3.5, '#20262e');
  txt('HART SAFE Co.', x + w / 2, y + 22, 11, '#cfd8e0', 'center', 'Georgia,serif', 'bold');
  // combination dial
  const cx = x + w / 2, cy = y + 62;
  circle(cx, cy, 27, '#20262e'); ring(cx, cy, 27, '#9fb2c0', 3);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2 - Math.PI / 2;
    txt(String(i), cx + Math.cos(a) * 20, cy + Math.sin(a) * 20, 10, '#cfd8e0', 'center', 'Verdana,sans-serif', 'bold');
  }
  circle(cx, cy, 9, '#394149'); ring(cx, cy, 9, '#9fb2c0', 2);
  ctx.fillStyle = '#e8c476'; ctx.beginPath();
  ctx.moveTo(cx - 5, cy - 36); ctx.lineTo(cx + 5, cy - 36); ctx.lineTo(cx, cy - 28); ctx.closePath(); ctx.fill();
  if (S.safe) txt('OPEN ✓', cx, y + h - 14, 12, '#8fe3a8', 'center', 'Verdana,sans-serif', 'bold');
  else { fill(x + w - 16, y + 44, 7, 40, '#20262e'); circle(x + w - 12.5, y + 64, 7, '#4d565e'); }
}
function drawDesk() {
  const x = 420, y = 452, w = 300, h = 150;
  shadow(x, y + 20, w, h);
  // legs + body
  wood(x + 14, y + 96, 20, 62, '#4a2c14', '#2e1c0c', 81); wood(x + w - 34, y + 96, 20, 62, '#4a2c14', '#2e1c0c', 83);
  wood(x + 8, y + 30, w - 16, 84, '#654222', '#452b13', 85);
  // left drawers (decoration) + right keypad drawer (the puzzle)
  for (let i = 0; i < 2; i++) {
    wood(x + 22, y + 42 + i * 36, 104, 30, '#6e4722', '#4a2c14', 87 + i);
    brass(x + 62, y + 52 + i * 36, 24, 7, 3);
  }
  const dx = x + 142, dy = y + 42, dw = 128, dh = 66;
  wood(dx, dy, dw, dh, S.drawer ? '#7a5327' : '#6e4722', '#4a2c14', 91);
  ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 2; ctx.strokeRect(dx, dy, dw, dh);
  if (S.drawer) {
    fill(dx + 8, dy + 8, dw - 16, 26, '#170f07');
    txt('drawer open ✓', dx + dw / 2, dy + 52, 13, '#8fe3a8', 'center', 'Georgia,serif', 'italic');
  } else {
    // little brass keypad on the drawer face
    brass(dx + dw / 2 - 26, dy + 8, 52, 50, 5);
    fill(dx + dw / 2 - 19, dy + 13, 38, 12, '#12241c');
    txt('····', dx + dw / 2, dy + 20, 12, '#7ee2a8', 'center', 'Verdana,sans-serif', 'bold');
    for (let r2 = 0; r2 < 3; r2++) for (let c = 0; c < 3; c++)
      circle(dx + dw / 2 - 14 + c * 14, dy + 34 + r2 * 10, 3.6, '#3a2810');
  }
  // desktop: papers, inkwell, candle, magnifier, stacked books, teacup
  wood(x - 8, y + 14, w + 16, 20, '#7a5327', '#54371a', 93);
  ctx.save(); ctx.translate(x + 66, y + 12); ctx.rotate(-.06);
  fill(-42, -12, 84, 24, '#e8dcc0'); ctx.strokeStyle = 'rgba(90,70,40,.6)'; ctx.lineWidth = 1;
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-34, -5 + i * 6); ctx.lineTo(30 - i * 9, -5 + i * 6); ctx.stroke(); }
  ctx.restore();
  circle(x + 128, y + 6, 9, '#1d2a55'); ring(x + 128, y + 6, 9, '#caa14e', 2);
  fill(x + 196, y - 16, 12, 28, '#e8dcc0'); fill(x + 190, y + 10, 24, 5, '#8a5f1c');
  circle(x + 202, y - 24, 6, 'rgba(255,190,80,.9)'); circle(x + 202, y - 24, 13, 'rgba(255,180,70,.25)');
  ring(x + 158, y + 4, 13, '#caa14e', 3.5);
  ctx.strokeStyle = '#5a3a1e'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x + 168, y + 12); ctx.lineTo(x + 184, y + 22); ctx.stroke();
  fill(x + 240, y - 4, 46, 12, '#8a3040'); fill(x + 246, y - 16, 38, 12, '#2e5a6e'); fill(x + 252, y - 27, 30, 11, '#b8862f');
  txt('gears', x + 261, y - 21, 8, '#f3e5c8', 'center', 'Georgia,serif', 'italic');
  // chair back in front
  wood(x + 118, y + 118, 76, 12, '#54371a', '#38220e', 95);
  for (let i = 0; i < 4; i++) wood(x + 126 + i * 18, y + 128, 8, 34, '#54371a', '#38220e', 96 + i);
}
function drawVent() {
  const x = 70, y = 492, w = 128, h = 66;
  shadow(x, y, w, h, 10);
  grad(x, y, w, h, [[0, '#5a646e'], [1, '#394149']]);
  ctx.strokeStyle = '#141a20'; ctx.lineWidth = 3; ctx.strokeRect(x, y, w, h);
  if (S.vent) {
    fill(x + 8, y + 8, w - 16, h - 16, '#0c0f12');
    txt('vent open ✓', x + w / 2, y + h / 2, 13, '#8fe3a8', 'center', 'Georgia,serif', 'italic');
    ctx.save(); ctx.translate(x + w + 6, y + h - 4); ctx.rotate(.5);
    grad(0, -h + 10, 14, h - 10, [[0, '#5a646e'], [1, '#394149']]); ctx.restore();
  } else {
    for (let i = 0; i < 5; i++) { fill(x + 12, y + 12 + i * 11, w - 24, 6, '#20262e'); fill(x + 12, y + 12 + i * 11, w - 24, 2, 'rgba(255,255,255,.18)'); }
    for (const [rx, ry] of [[10, 10], [w - 10, 10], [10, h - 10], [w - 10, h - 10]]) {
      circle(x + rx, y + ry, 5, '#9fb2c0');
      ctx.strokeStyle = '#394149'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x + rx - 3.5, y + ry); ctx.lineTo(x + rx + 3.5, y + ry); ctx.stroke();
    }
  }
  txt('VENT', x + w / 2, y - 12, 11, '#cbb98a', 'center', 'Georgia,serif', 'bold');
}
function drawDoor(now) {
  const x = 916, y = 78, w = 300, h = 512;
  shadow(x - 8, y, w + 16, h, 26);
  // stone architrave
  grad(x - 18, y - 18, w + 36, h + 18, [[0, '#6e6258'], [1, '#4a423a']]);
  ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 2;
  for (let i = 1; i < 6; i++) { ctx.beginPath(); ctx.moveTo(x - 18, y - 18 + i * 88); ctx.lineTo(x - 2, y - 18 + i * 88); ctx.moveTo(x + w + 2, y - 18 + i * 88); ctx.lineTo(x + w + 18, y - 18 + i * 88); ctx.stroke(); }
  txt('✦  THE  WAY  OUT  ✦', x + w / 2, y - 9, 13, '#e8c476', 'center', 'Georgia,serif', 'bold');
  if (S.won) {
    // open doorway: dawn light spills in
    grad(x, y, w, h, [[0, '#ffe9b0'], [.55, '#ffc978'], [1, '#e08a4e']]);
    circle(x + w * .62, y + 150, 52, 'rgba(255,252,230,.95)');
    ctx.fillStyle = 'rgba(122,74,42,.55)';
    ctx.beginPath(); ctx.moveTo(x, y + h); ctx.quadraticCurveTo(x + w * .4, y + h * .72, x + w, y + h * .84); ctx.lineTo(x + w, y + h); ctx.closePath(); ctx.fill();
    // the door itself, swung toward us on the left
    ctx.save(); ctx.translate(x, y); ctx.transform(.42, .06, 0, 1, 0, 0);
    wood(0, 0, w, h, '#5f3c1d', '#3a2310', 101);
    ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 3; ctx.strokeRect(26, 30, w - 52, 190); ctx.strokeRect(26, 268, w - 52, 200);
    ctx.restore();
    const lg = ctx.createLinearGradient(x, y + h, x - 260, y + h + 60);
    lg.addColorStop(0, 'rgba(255,214,130,.4)'); lg.addColorStop(1, 'rgba(255,214,130,0)');
    ctx.fillStyle = lg; ctx.beginPath();
    ctx.moveTo(x + 30, y + h); ctx.lineTo(x + w - 10, y + h); ctx.lineTo(x + w - 240, y + h + 84); ctx.lineTo(x - 190, y + h + 84); ctx.closePath(); ctx.fill();
    return;
  }
  // closed door: heavy planks, iron bands, three locks
  wood(x, y, w, h, '#654222', '#402810', 101);
  ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 2.5;
  for (let i = 1; i < 5; i++) { ctx.beginPath(); ctx.moveTo(x + i * w / 5, y); ctx.lineTo(x + i * w / 5, y + h); ctx.stroke(); }
  ctx.lineWidth = 3; ctx.strokeRect(x + 24, y + 26, w - 48, 150); ctx.strokeRect(x + 24, y + 330, w - 48, 150);
  for (const by of [y + 196, y + 306]) {
    grad(x, by, w, 17, [[0, '#4d565e'], [1, '#242b33']]);
    for (let i = 0; i < 7; i++) circle(x + 24 + i * 42, by + 8.5, 4, '#141a20');
  }
  // peephole + handle ring
  circle(x + w / 2, y + 92, 10, '#8a5f1c'); circle(x + w / 2, y + 92, 5, '#170f07');
  ring(x + w - 44, y + 262, 19, '#394149', 6); circle(x + w - 44, y + 240, 8, '#4d565e');
  // LOCK I — brass keyhole plate (left)
  const l1x = x + 58, l1y = y + 252;
  brass(l1x - 27, l1y - 40, 54, 80, 9);
  circle(l1x, l1y - 8, 11, S.locks[0] ? '#8fe3a8' : '#241605');
  ctx.beginPath(); ctx.moveTo(l1x - 7, l1y - 2); ctx.lineTo(l1x + 7, l1y - 2); ctx.lineTo(l1x + 10, l1y + 22); ctx.lineTo(l1x - 10, l1y + 22); ctx.closePath();
  ctx.fillStyle = S.locks[0] ? '#8fe3a8' : '#241605'; ctx.fill();
  txt(S.locks[0] ? 'I ✓' : 'LOCK I', l1x, l1y + 58, 13, S.locks[0] ? '#8fe3a8' : '#f3e5c8', 'center', 'Georgia,serif', 'bold');
  // LOCK II — keypad (centre)
  const l2x = x + w / 2, l2y = y + 252;
  brass(l2x - 34, l2y - 46, 68, 92, 8);
  fill(l2x - 25, l2y - 38, 50, 19, '#12241c');
  txt(S.locks[1] ? 'OPEN' : '····', l2x, l2y - 28, 14, '#7ee2a8', 'center', 'Verdana,sans-serif', 'bold');
  for (let r2 = 0; r2 < 4; r2++) for (let c = 0; c < 3; c++) {
    circle(l2x - 18 + c * 18, l2y - 6 + r2 * 15, 6, '#2a1c0c');
    txt('123456789*0#'[r2 * 3 + c], l2x - 18 + c * 18, l2y - 5 + r2 * 15, 9, '#e8c476', 'center', 'Verdana,sans-serif', 'bold');
  }
  txt(S.locks[1] ? 'II ✓' : 'LOCK II', l2x, l2y + 62, 13, S.locks[1] ? '#8fe3a8' : '#f3e5c8', 'center', 'Georgia,serif', 'bold');
  // LOCK III — rotating symbol dial ring (right of keypad, above handle)
  const l3x = x + w - 58, l3y = y + 150;
  circle(l3x, l3y, 40, '#2a1c0c'); ring(l3x, l3y, 40, '#caa14e', 5); ring(l3x, l3y, 30, 'rgba(202,161,78,.45)', 2);
  DIAL_SYMBOLS.forEach((s, i) => {
    const a = -Math.PI / 2 + (i - S.doorDial) * (Math.PI * 2 / 5);
    txt(s, l3x + Math.cos(a) * 35, l3y + Math.sin(a) * 35, 15, i === S.doorDial ? '#ffe9b0' : 'rgba(243,229,200,.55)', 'center');
  });
  circle(l3x, l3y, 17, '#4a2c14'); ring(l3x, l3y, 17, '#caa14e', 3);
  txt(DIAL_SYMBOLS[S.doorDial], l3x, l3y + 1, 19, '#ffe9b0', 'center');
  ctx.fillStyle = '#e8c476'; ctx.beginPath();
  ctx.moveTo(l3x - 6, l3y - 52); ctx.lineTo(l3x + 6, l3y - 52); ctx.lineTo(l3x, l3y - 43); ctx.closePath(); ctx.fill();
  txt(S.locks[2] ? 'III ✓' : 'LOCK III', l3x, l3y + 58, 13, S.locks[2] ? '#8fe3a8' : '#f3e5c8', 'center', 'Georgia,serif', 'bold');
}
// ---------- HUD: top bar + inventory ----------
function drawItemIcon(id, cx, cy, s = 1) {
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
  if (id === 'screwdriver') {
    ctx.rotate(-.7); grad(-7, -30, 14, 34, [[0, '#a83a3a'], [1, '#6e1f1f']]);
    fill(-3, 4, 6, 26, '#c8d2da'); ctx.beginPath(); ctx.moveTo(-3, 30); ctx.lineTo(3, 30); ctx.lineTo(0, 38); ctx.closePath(); ctx.fillStyle = '#9fb2c0'; ctx.fill();
  } else if (id === 'noteA' || id === 'noteB') {
    ctx.rotate(id === 'noteA' ? -.08 : .08);
    fill(-24, -30, 48, 60, '#e8dcc0'); ctx.strokeStyle = 'rgba(90,70,40,.7)'; ctx.lineWidth = 1.4;
    for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(-16, -18 + i * 10); ctx.lineTo(16 - (i % 3) * 7, -18 + i * 10); ctx.stroke(); }
    ctx.fillStyle = '#a83a3a'; ctx.beginPath(); ctx.arc(12, 20, 7, 0, 7); ctx.fill();
    txt(id === 'noteA' ? 'L' : 'R', -14, 22, 13, '#7a5c28', 'center', 'Georgia,serif', 'bold');
  } else if (id === 'silverKey' || id === 'ornateKey') {
    const c = id === 'silverKey' ? '#c8d2da' : '#e8c476', d = id === 'silverKey' ? '#7e8c98' : '#8a5f1c';
    ctx.rotate(.5); ring(-16, -16, 13, c, 6);
    if (id === 'ornateKey') txt('☾', -16, -15, 15, c, 'center');
    ctx.strokeStyle = c; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(-7, -7); ctx.lineTo(24, 24); ctx.stroke();
    fill(14, 20, 7, 13, d); fill(24, 28, 7, 11, d);
  } else if (id === 'windKey') {
    ctx.strokeStyle = '#e8c476'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.ellipse(-17, -8, 14, 9, -.6, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(17, -8, 14, 9, .6, 0, 7); ctx.stroke();
    fill(-4, -6, 8, 30, '#caa14e'); fill(-9, 24, 18, 9, '#8a5f1c');
    circle(0, -8, 6, '#e8c476');
  }
  ctx.restore();
}
function drawHUD() {
  // top bar
  grad(0, 0, W, 44, [[0, '#3a2812'], [1, '#241605']]);
  fill(0, 42, W, 2, '#caa14e');
  txt('🕰  THE CLOCKMAKER’S LAST ROOM', 18, 22, 19, '#f3e5c8', 'left', 'Georgia,serif', 'bold');
  txt('⏱ ' + fmtTime(S.elapsed), 838, 22, 18, '#ffe9b0', 'center', 'Verdana,sans-serif', 'bold');
  txt('🔒 ' + S.locks.filter(Boolean).length + ' / 3 locks open', 968, 22, 15, '#cbb98a', 'center', 'Georgia,serif', 'italic');
  const btn = (x, label, fn) => {
    const hov = mouse.x > x && mouse.x < x + 86 && mouse.y > 7 && mouse.y < 37 && !S.modal;
    brass(x, 7, 86, 30, 7); if (hov) { ctx.fillStyle = 'rgba(255,255,255,.22)'; rr(x, 7, 86, 30, 7); ctx.fill(); }
    txt(label, x + 43, 23, 14, '#2a1c0c', 'center', 'Georgia,serif', 'bold');
    buttons.push({ x, y: 7, w: 86, h: 30, label, fn, top: true });
  };
  btn(1076, '💡 Hint', useHint);
  btn(1174, S.muted ? '🔇 Sound' : '🔊 Sound', () => { S.muted = !S.muted; if (!S.muted) sfx.click(); });
  // objective + message strip above inventory
  grad(0, 660, W, 34, [[0, 'rgba(20,12,5,0)'], [1, 'rgba(20,12,5,.88)']]);
  txt('◆ ' + objective(), 18, 678, 15, '#e8c476', 'left', 'Georgia,serif', 'bold');
  // inventory bar
  grad(0, 694, W, 106, [[0, '#2e1f10'], [1, '#1a1107']]);
  fill(0, 694, W, 2, '#caa14e');
  txt('INVENTORY', 18, 716, 13, '#a98f63', 'left', 'Georgia,serif', 'bold');
  txt(S.sel ? 'Selected: ' + ITEMS[S.sel].name + ' — click where to use it' : 'Click an item to select it, then click where to use it', 18, 740, 14, '#cbb98a', 'left', 'Georgia,serif', 'italic');
  wrap(S.msg, 18, 768, 560, 19, 15, '#f3e5c8', 'left');
  const slotW = 96, startX = 648;
  for (let i = 0; i < 6; i++) {
    const x = startX + i * (slotW + 6), y = 706;
    const id = S.inv[i];
    rr(x, y, slotW, 82, 9);
    ctx.fillStyle = id && S.sel === id ? '#5e4212' : '#241605'; ctx.fill();
    ctx.strokeStyle = id && S.sel === id ? '#ffe9b0' : 'rgba(202,161,78,.45)';
    ctx.lineWidth = id && S.sel === id ? 3 : 1.5; ctx.stroke();
    if (id) {
      drawItemIcon(id, x + slotW / 2, y + 32, .82);
      txt(ITEMS[id].name.replace(' (', '\n(').split('\n')[0], x + slotW / 2, y + 68, 11.5, '#f3e5c8', 'center', 'Georgia,serif', 'bold');
      hotspots.push({ x, y, w: slotW, h: 82, label: ITEMS[id].name + ' — ' + ITEMS[id].desc, inv: true, fn: () => clickItem(id) });
    } else txt('·', x + slotW / 2, y + 41, 20, 'rgba(202,161,78,.3)', 'center');
  }
}
function clickItem(id) {
  if (S.sel === id && (id === 'noteA' || id === 'noteB')) { S.modal = id; sfx.click(); return; }
  S.sel = S.sel === id ? null : id; sfx.click();
  say(S.sel ? ITEMS[id].name + ' selected. ' + ITEMS[id].desc : 'Put away.');
}
// ---------- modals ----------
function panel(w, h, title) {
  fill(0, 44, W, 650, 'rgba(10,6,3,.62)');
  const x = (W - w) / 2, y = 44 + (650 - h) / 2;
  shadow(x, y, w, h, 34, .6);
  grad(x, y, w, h, [[0, '#3d2c17'], [1, '#261a0d']]);
  ctx.strokeStyle = '#caa14e'; ctx.lineWidth = 2.5; rr(x, y, w, h, 14); ctx.stroke();
  txt(title, x + w / 2, y + 34, 24, '#ffe9b0', 'center', 'Georgia,serif', 'bold');
  fill(x + 30, y + 56, w - 60, 1.5, 'rgba(202,161,78,.5)');
  const hov = mouse.x > x + w - 52 && mouse.x < x + w - 12 && mouse.y > y + 12 && mouse.y < y + 52;
  circle(x + w - 32, y + 32, 17, hov ? '#a83a3a' : '#5e2a2a'); ring(x + w - 32, y + 32, 17, '#caa14e', 2);
  txt('✕', x + w - 32, y + 33, 16, '#fff', 'center', 'Verdana,sans-serif', 'bold');
  buttons.push({ x: x + w - 52, y: y + 12, w: 40, h: 40, label: 'Close (Esc)', fn: closeModal });
  return { x, y, w, h };
}
function mButton(x, y, w, h, label, fn, opts = {}) {
  const hov = mouse.x > x && mouse.x < x + w && mouse.y > y && mouse.y < y + h;
  if (opts.brass) brass(x, y, w, h, 9);
  else { rr(x, y, w, h, 9); ctx.fillStyle = opts.green ? '#2e6e42' : '#4a3418'; ctx.fill(); ctx.strokeStyle = '#caa14e'; ctx.lineWidth = 1.6; ctx.stroke(); }
  if (hov) { ctx.fillStyle = 'rgba(255,255,255,.18)'; rr(x, y, w, h, 9); ctx.fill(); }
  txt(label, x + w / 2, y + h / 2 + 1, opts.size || 17, opts.brass ? '#2a1c0c' : '#f3e5c8', 'center', opts.font || 'Georgia,serif', 'bold');
  buttons.push({ x, y, w, h, label, fn });
}
function closeModal() { S.modal = null; S.padBuf = ''; sfx.click(); }
function drawModal(now) {
  const m = S.modal; if (!m) return;
  if (m === 'painting') {
    const p = panel(760, 540, '“Four Sisters” — E. Hart, 1897');
    drawPainting(p.x + 70, p.y + 84, 620, 330, true);
    wrap('Four sisters of stars, painted brighter than all the rest. The clockmaker counted them every night — left to right, I, II, III, IV. A clue hiding in plain sight…', p.x + p.w / 2, p.y + 458, 640, 24, 17, '#f3e5c8');
  } else if (m === 'clock') {
    const p = panel(560, 560, 'Grandfather Clock — Hart & Son');
    drawClockFace(p.x + p.w / 2, p.y + 238, 128, now);
    if (S.wound) {
      wrap('It ticks again, proud as a heartbeat. Under the pendulum bob, an engraving catches the light: “The ring turns to what watches at midnight.” The bob itself is stamped with a crescent moon ☾.', p.x + p.w / 2, p.y + 408, 470, 24, 16.5);
      mButton(p.x + p.w / 2 - 110, p.y + 486, 220, 44, 'Listen to the chime', () => { sfx.chime(); say('Bong… bong… The chime rolls around the room like a secret being told twice.'); });
    } else {
      wrap('Stopped dead at 8:35 — the hour hand past VIII, the minute hand on VII. Below the face, a square winding hole waits for its key.', p.x + p.w / 2, p.y + 408, 470, 24, 16.5);
      if (S.inv.includes('windKey')) mButton(p.x + p.w / 2 - 130, p.y + 486, 260, 44, '🗝 Wind it with the brass key', windClock, { brass: true });
      else txt('(you need a winding key)', p.x + p.w / 2, p.y + 508, 15, '#a98f63', 'center', 'Georgia,serif', 'italic');
    }
  } else if (m === 'keypad') {
    const door = S.padTarget === 'door';
    const p = panel(430, 560, door ? 'Lock II — Door Keypad' : 'Desk Drawer Keypad');
    txt(door ? 'Four digits. The notes + the dead clock know them.' : 'Four digits. Something in this room counts to four…', p.x + p.w / 2, p.y + 82, 15, '#cbb98a', 'center', 'Georgia,serif', 'italic');
    const shakeX = S.shake > 0 ? Math.sin(now / 18) * 6 * S.shake : 0;
    fill(p.x + 95 + shakeX, p.y + 104, 240, 56, '#12241c');
    ctx.strokeStyle = '#caa14e'; ctx.lineWidth = 2; ctx.strokeRect(p.x + 95 + shakeX, p.y + 104, 240, 56);
    txt((S.padBuf + '····').slice(0, 4).split('').join(' '), p.x + p.w / 2 + shakeX, p.y + 133, 34, '#7ee2a8', 'center', 'Verdana,sans-serif', 'bold');
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'CLR', '0', '⏎'];
    keys.forEach((k, i) => {
      const kx = p.x + 95 + (i % 3) * 84, ky = p.y + 182 + Math.floor(i / 3) * 72;
      mButton(kx, ky, 72, 60, k, () => padKey(k), { brass: k !== '⏎', green: k === '⏎', size: k === 'CLR' ? 16 : 24, font: 'Verdana,sans-serif' });
    });
    txt('Keyboard works too — digits, Backspace, Enter.', p.x + p.w / 2, p.y + 492, 13.5, '#a98f63', 'center', 'Georgia,serif', 'italic');
  } else if (m === 'safe') {
    const p = panel(560, 560, 'Wall Safe — Hart Safe Co.');
    txt('Turn the dial to a number, press ENTER NUMBER. Three numbers, in order.', p.x + p.w / 2, p.y + 82, 15, '#cbb98a', 'center', 'Georgia,serif', 'italic');
    const cx = p.x + p.w / 2, cy = p.y + 252;
    circle(cx, cy, 128, '#20262e'); ring(cx, cy, 128, '#9fb2c0', 5); ring(cx, cy, 104, 'rgba(159,178,192,.35)', 2);
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2 - Math.PI / 2;
      const sel = i === S.safeVal;
      if (sel) circle(cx + Math.cos(a) * 112, cy + Math.sin(a) * 112, 17, '#e8c476');
      txt(String(i), cx + Math.cos(a) * 112, cy + Math.sin(a) * 112, 19, sel ? '#2a1c0c' : '#cfd8e0', 'center', 'Verdana,sans-serif', 'bold');
    }
    // rotating grip showing current value at top marker
    const ga = S.safeVal / 12 * Math.PI * 2 - Math.PI / 2;
    ctx.strokeStyle = '#e8c476'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ga) * 84, cy + Math.sin(ga) * 84); ctx.stroke(); ctx.lineCap = 'butt';
    circle(cx, cy, 30, '#394149'); ring(cx, cy, 30, '#9fb2c0', 3);
    txt(String(S.safeVal), cx, cy + 1, 26, '#ffe9b0', 'center', 'Verdana,sans-serif', 'bold');
    ctx.fillStyle = '#e8c476'; ctx.beginPath();
    ctx.moveTo(cx - 10, cy - 152); ctx.lineTo(cx + 10, cy - 152); ctx.lineTo(cx, cy - 136); ctx.closePath(); ctx.fill();
    buttons.push({ x: cx - 128, y: cy - 128, w: 256, h: 256, label: 'Drag / click the dial', dial: true, cx, cy });
    // sequence progress
    for (let i = 0; i < 3; i++) {
      circle(cx - 52 + i * 52, p.y + 424, 19, S.safeSeq[i] !== undefined ? '#2e6e42' : '#241605');
      ring(cx - 52 + i * 52, p.y + 424, 19, '#caa14e', 2);
      txt(S.safeSeq[i] !== undefined ? String(S.safeSeq[i]) : '?', cx - 52 + i * 52, p.y + 425, 18, '#f3e5c8', 'center', 'Verdana,sans-serif', 'bold');
    }
    mButton(p.x + 56, p.y + 466, 104, 48, '◀ Turn', () => { S.safeVal = (S.safeVal + 11) % 12; sfx.tick(); });
    mButton(p.x + 176, p.y + 466, 208, 48, 'ENTER NUMBER', safeEnter, { green: true });
    mButton(p.x + 400, p.y + 466, 104, 48, 'Turn ▶', () => { S.safeVal = (S.safeVal + 1) % 12; sfx.tick(); });
  } else if (m === 'noteA' || m === 'noteB') {
    const p = panel(520, 470, m === 'noteA' ? 'Torn Note — Left Half' : 'Torn Note — Right Half');
    ctx.save(); ctx.translate(p.x + p.w / 2, p.y + 252); ctx.rotate(m === 'noteA' ? -.02 : .02);
    fill(-190, -140, 380, 280, '#e8dcc0');
    ctx.strokeStyle = 'rgba(90,70,40,.5)'; ctx.strokeRect(-190, -140, 380, 280);
    const lines = m === 'noteA'
      ? ['My dearest thief of time,', '', 'The safe sings when turned', 'LEFT to seven…', '', 'And the door keypad?', 'The hour the clock died —']
      : ['…then RIGHT to three,', 'and LEFT again to nine.', 'Mind the order, darling.', '', '— doubled, then the', 'minute hand’s number.', '', '— E. Hart'];
    lines.forEach((l, i) => txt(l, 0, -104 + i * 34, 21, '#4a3418', 'center', 'Georgia,serif', i === 3 || i === 5 ? 'bold' : 'italic'));
    ctx.restore();
    txt('The other half would complete the thought…', p.x + p.w / 2, p.y + 428, 15, '#a98f63', 'center', 'Georgia,serif', 'italic');
  } else if (m === 'door') {
    const p = panel(780, 540, 'The Door — Three Locks');
    const col = (i, title, drawFn, btnLabel, btnFn, btnOpts) => {
      const x = p.x + 36 + i * 244;
      rr(x, p.y + 84, 224, 360, 12); ctx.fillStyle = S.locks[i] ? 'rgba(46,110,66,.25)' : 'rgba(0,0,0,.28)'; ctx.fill();
      ctx.strokeStyle = S.locks[i] ? '#8fe3a8' : 'rgba(202,161,78,.55)'; ctx.lineWidth = 2; ctx.stroke();
      txt(title, x + 112, p.y + 116, 18, '#ffe9b0', 'center', 'Georgia,serif', 'bold');
      drawFn(x + 112, p.y + 216);
      txt(S.locks[i] ? '✓ OPEN' : '🔒 locked', x + 112, p.y + 322, 17, S.locks[i] ? '#8fe3a8' : '#e8a0a0', 'center', 'Georgia,serif', 'bold');
      if (!S.locks[i] && btnLabel) mButton(x + 22, p.y + 356, 180, 52, btnLabel, btnFn, btnOpts || { brass: true, size: 15.5 });
    };
    col(0, 'LOCK I · Key', (cx, cy) => { brass(cx - 34, cy - 56, 68, 112, 10); circle(cx, cy - 14, 14, '#241605'); fill(cx - 6, cy - 8, 12, 38, '#241605'); },
      S.inv.includes('ornateKey') ? '🗝 Insert ornate key' : 'Needs a key…', () => {
        if (!S.inv.includes('ornateKey')) { sfx.error(); say('No key you own fits this grand old keyhole. The safe might know something.'); return; }
        S.locks[0] = true; sfx.clunk(); say('The ornate key turns like it remembers you. LOCK I is open!'); checkWin();
      });
    col(1, 'LOCK II · Keypad', (cx, cy) => {
      brass(cx - 40, cy - 58, 80, 116, 9); fill(cx - 30, cy - 48, 60, 22, '#12241c');
      txt('····', cx, cy - 36, 16, '#7ee2a8', 'center', 'Verdana,sans-serif', 'bold');
      for (let r2 = 0; r2 < 3; r2++) for (let c = 0; c < 3; c++) circle(cx - 20 + c * 20, cy - 8 + r2 * 22, 7, '#2a1c0c');
    }, 'Enter the code', () => { S.padTarget = 'door'; S.padBuf = ''; S.modal = 'keypad'; sfx.click(); });
    col(2, 'LOCK III · Dial Ring', (cx, cy) => {
      circle(cx, cy, 62, '#2a1c0c'); ring(cx, cy, 62, '#caa14e', 6);
      DIAL_SYMBOLS.forEach((s, i) => {
        const a = -Math.PI / 2 + (i - S.doorDial) * (Math.PI * 2 / 5);
        txt(s, cx + Math.cos(a) * 50, cy + Math.sin(a) * 50, 21, i === S.doorDial ? '#ffe9b0' : 'rgba(243,229,200,.5)', 'center');
      });
      circle(cx, cy, 25, '#4a2c14'); ring(cx, cy, 25, '#caa14e', 3);
      txt(DIAL_SYMBOLS[S.doorDial], cx, cy + 1, 27, '#ffe9b0', 'center');
      ctx.fillStyle = '#e8c476'; ctx.beginPath(); ctx.moveTo(cx - 8, cy - 80); ctx.lineTo(cx + 8, cy - 80); ctx.lineTo(cx, cy - 68); ctx.closePath(); ctx.fill();
      txt('click ring to turn', cx, cy + 84, 13, '#a98f63', 'center', 'Georgia,serif', 'italic');
      buttons.push({ x: cx - 66, y: cy - 66, w: 132, h: 132, label: 'Turn the dial ring', fn: () => { S.doorDial = (S.doorDial + 1) % 5; sfx.tick(); say('The ring clicks to ' + DIAL_SYMBOLS[S.doorDial] + '. Engage it when the right symbol sits at the top.'); } });
    }, '⚙ Engage ring', () => {
      if (S.doorDial === DIAL_ANSWER) { S.locks[2] = true; sfx.clunk(); say('☾ — what watches at midnight. The ring seats with a deep, satisfied clunk. LOCK III is open!'); checkWin(); }
      else { sfx.error(); S.shake = 1; say('The ring refuses ' + DIAL_SYMBOLS[S.doorDial] + '. Something in this room knows the right symbol…'); }
    });
    wrap('Key, code, and symbol — the clockmaker trusted no single secret.', p.x + p.w / 2, p.y + 486, 640, 24, 16, '#cbb98a');
  } else if (m === 'win') {
    const p = panel(620, 470, '🌅  YOU ESCAPED!');
    drawItemIcon('ornateKey', p.x + p.w / 2, p.y + 150, 1.5);
    const rating = S.elapsed < 300 && S.hintsUsed === 0 ? '★★★ Master Clockmaker' : S.elapsed < 600 ? '★★☆ Journeyman of Locks' : '★☆☆ Out, and that is what matters';
    txt('Time: ' + fmtTime(S.elapsed) + '    ·    Hints used: ' + S.hintsUsed, p.x + p.w / 2, p.y + 238, 21, '#ffe9b0', 'center', 'Verdana,sans-serif', 'bold');
    txt(rating, p.x + p.w / 2, p.y + 278, 22, '#e8c476', 'center', 'Georgia,serif', 'bold');
    wrap('Dawn spills through the doorway. Behind you, the old clock ticks on — eight thirty-five, and finally moving.', p.x + p.w / 2, p.y + 326, 500, 25, 16.5);
    mButton(p.x + p.w / 2 - 120, p.y + 380, 240, 52, '↻ Play Again', () => location.hash = '', { brass: true, size: 19 });
    buttons[buttons.length - 1].fn = () => { location.reload(); };
  }
}
// ---------- puzzle logic ----------
function padKey(k) {
  if (k === 'CLR') { S.padBuf = ''; sfx.click(); return; }
  if (k === '⏎') return padEnter();
  if (S.padBuf.length < 4) { S.padBuf += k; sfx.tick(); if (S.padBuf.length === 4) setTimeout(padEnter, 160); }
}
function padEnter() {
  if (S.padBuf.length < 4) { sfx.error(); say('Four digits, no fewer.'); return; }
  if (S.padTarget === 'drawer') {
    if (S.padBuf === DRAWER_CODE) {
      S.drawer = true; S.modal = null; S.padBuf = ''; sfx.clunk();
      give('screwdriver', '3-1-4-2 — the sisters approve. The drawer slides open: a screwdriver!');
      S.inv.push('noteA'); say('The drawer opens! Inside: a screwdriver and the left half of a torn note. (Click the note twice to read it.)');
    } else { sfx.error(); S.shake = 1; S.padBuf = ''; say('Buzz. Wrong. Count something in this room, left to right…'); }
  } else {
    if (S.padBuf === DOOR_CODE) {
      S.locks[1] = true; S.modal = 'door'; S.padBuf = ''; sfx.clunk();
      say('1-6-0-7. LOCK II springs open!'); checkWin();
    } else { sfx.error(); S.shake = 1; S.padBuf = ''; say('Buzz. The notes and the dead clock disagree with that.'); }
  }
}
function safeEnter() {
  S.safeSeq.push(S.safeVal); sfx.tick();
  if (S.safeSeq.length < 3) { say('The dial settles on ' + S.safeVal + '. ' + (3 - S.safeSeq.length) + ' more number(s)…'); return; }
  if (S.safeSeq.join() === SAFE_SEQ.join()) {
    S.safe = true; S.modal = null; S.safeSeq = []; sfx.clunk(); setTimeout(() => sfx.chime(), 150);
    give('ornateKey', '7… 3… 9. The safe sighs open. Inside, on velvet: the ornate door key!');
  } else { sfx.error(); S.shake = 1; S.safeSeq = []; say('Clunk… nothing. Wrong order. The torn notes, read together, sing the sequence.'); }
}
function windClock() {
  if (S.wound) return;
  S.wound = true; S.sel = null; sfx.creak(); setTimeout(() => sfx.chime(), 350);
  say('You wind the clock. The pendulum swings, the chime rolls out — and the moon-stamped bob ☾ catches the light. “The ring turns to what watches at midnight.”');
}
function checkWin() {
  if (S.locks.every(Boolean) && !S.won) {
    S.won = true; S.frozen = true; S.modal = 'win'; sfx.creak(); setTimeout(() => sfx.win(), 300);
    say('All three locks open. The door swings wide on the dawn. You escaped in ' + fmtTime(S.elapsed) + '!');
  }
}
const HINTS = [
  () => !S.drawer && 'Look at the painting. Four bright constellations — count the stars in each, left to right. That count opens the desk drawer.',
  () => S.drawer && !S.vent && 'Select the screwdriver, then click the vent grate under the window. Four screws are begging for it.',
  () => S.vent && !S.cabinet && 'The silver key from the vent fits the bookshelf cabinet. Select it, then click the cabinet.',
  () => S.cabinet && !S.wound && 'Select the brass winding key and click the grandfather clock (or open the clock and use the wind button).',
  () => S.wound && !S.safe && 'Read both torn notes together: LEFT to seven, RIGHT to three, LEFT to nine. Enter 7, 3, 9 on the safe dial.',
  () => S.safe && !S.locks[0] && 'Click the door, then insert the ornate key into Lock I.',
  () => S.locks[0] && !S.locks[1] && 'Door code: the clock died at 8:35. Hour doubled = 16, minute-hand number = 07. Enter 1607 on Lock II.',
  () => S.locks[1] && !S.locks[2] && 'Turn Lock III’s ring to ☾ — what watches at midnight — then engage it.',
  () => 'Examine everything. The clockmaker hid every clue in plain sight.',
];
let hintStage = -1, hintCount = 0;
function useHint() {
  const stage = HINTS.findIndex(h => h());
  hintCount = stage === hintStage ? hintCount + 1 : 0; hintStage = stage;
  S.hintsUsed++; sfx.click();
  say('💡 ' + HINTS[stage]());
}
function wrongUse(target) {
  sfx.error();
  const wit = {
    vent: 'The ' + ITEMS[S.sel].name + ' does not unscrew anything. Screws want a screwdriver.',
    cabinet: 'That does not fit the cabinet lock. Small, silver, key-shaped — that is the shape of hope.',
    clock: 'The clock ignores the ' + ITEMS[S.sel].name + '. It wants winding, with its own brass key.',
    door: 'The door is unimpressed by the ' + ITEMS[S.sel].name + '. Three locks, three proper answers.',
  };
  say(wit[target] || 'That does nothing here. The clockmaker shakes his head somewhere.');
  S.sel = null;
}
function roomHotspots() {
  const hs = (x, y, w, h, label, fn) => hotspots.push({ x, y, w, h, label, fn });
  hs(415, 92, 232, 196, 'Painting “Four Sisters” — examine', () => { S.modal = 'painting'; sfx.click(); });
  hs(46, 84, 168, 262, 'Window — dusk over the rooftops', () => { sfx.click(); say('Dusk, rooftops, one brave moon. No way out that way — the drop would ruin your evening.'); });
  hs(672, 92, 104, 474, S.wound ? 'Grandfather clock — ticking' : 'Grandfather clock — stopped at 8:35', () => {
    if (S.sel === 'windKey' && !S.wound) return windClock();
    if (S.sel && S.sel !== 'windKey') return wrongUse('clock');
    S.modal = 'clock'; sfx.click();
  });
  hs(796, 128, 92, 112, S.safe ? 'Wall safe — open' : 'Wall safe — combination dial', () => {
    if (S.safe) { say('The safe stands open and empty. The ornate key was its whole secret.'); return; }
    S.safeSeq = []; S.modal = 'safe'; sfx.click();
  });
  hs(238, 100, 152, 338, 'Bookshelf — Hart’s library', () => { sfx.click(); say('Horology, astronomy, one suspicious cookbook. The cabinet below is the interesting part.'); });
  hs(250, 438, 128, 108, S.cabinet ? 'Cabinet — open' : 'Locked cabinet', () => {
    if (S.cabinet) { say('Empty but for dust and a faint smell of cedar.'); return; }
    if (S.sel === 'silverKey') {
      S.cabinet = true; S.sel = null; sfx.clunk();
      S.inv.push('windKey', 'noteB');
      say('The silver key turns. Inside: a brass winding key and the right half of the torn note!');
      sfx.pick();
    } else if (S.sel) wrongUse('cabinet');
    else { sfx.error(); say('Locked. A small silver key would fit this perfectly.'); }
  });
  hs(420, 452, 300, 160, S.drawer ? 'Desk — drawer open' : 'Desk — keypad drawer', () => {
    if (S.drawer) { say('Papers, ink, candlelight. The drawer has given up its secrets.'); return; }
    S.padTarget = 'drawer'; S.padBuf = ''; S.modal = 'keypad'; sfx.click();
  });
  hs(70, 492, 128, 66, S.vent ? 'Vent — open' : 'Vent grate — four screws', () => {
    if (S.vent) { say('Dark, dusty, and now key-less.'); return; }
    if (S.sel === 'screwdriver') {
      S.vent = true; S.sel = null; sfx.creak();
      give('silverKey', 'Four screws later, the grate swings aside. Taped inside: a small silver key!');
    } else if (S.sel) wrongUse('vent');
    else { sfx.error(); say('Four flat-head screws. If only you had a flat-head screwdriver…'); }
  });
  hs(916, 78, 300, 512, S.won ? 'The open door — dawn!' : 'The door — three locks', () => {
    if (S.won) { S.modal = 'win'; return; }
    if (S.sel === 'ornateKey' && !S.locks[0]) {
      S.locks[0] = true; S.sel = null; sfx.clunk();
      say('The ornate key turns like it remembers you. LOCK I is open!'); checkWin(); return;
    }
    if (S.sel && S.sel !== 'ornateKey') return wrongUse('door');
    S.modal = 'door'; sfx.click();
  });
}
// ---------- input ----------
function toGame(e) {
  const r = cv.getBoundingClientRect();
  return { x: ((e.clientX - r.left) * devicePixelRatio - ox) / scale, y: ((e.clientY - r.top) * devicePixelRatio - oy) / scale };
}
cv.addEventListener('pointermove', e => { const p = toGame(e); mouse.x = p.x; mouse.y = p.y; });
cv.addEventListener('pointerdown', e => {
  const p = toGame(e); mouse.x = p.x; mouse.y = p.y; audio();
  // modal buttons first (last drawn = topmost), then top bar, then hotspots
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h) {
      if (b.dial) {
        const a = Math.atan2(p.y - b.cy, p.x - b.cx) + Math.PI / 2;
        S.safeVal = ((Math.round(a / (Math.PI * 2) * 12) % 12) + 12) % 12; sfx.tick(); return;
      }
      if (S.modal && !b.top) return b.fn();
      if (!S.modal && b.top) return b.fn();
      if (S.modal && b.top) return; // top bar inert under modal
    }
  }
  if (S.modal) return;
  for (let i = hotspots.length - 1; i >= 0; i--) {
    const h = hotspots[i];
    if (p.x > h.x && p.x < h.x + h.w && p.y > h.y && p.y < h.y + h.h) return h.fn();
  }
});
addEventListener('keydown', e => {
  if (e.key === 'Escape' && S.modal) closeModal();
  else if ((e.key === 'h' || e.key === 'H') && !S.modal) useHint();
  else if (e.key === 'm' || e.key === 'M') { S.muted = !S.muted; }
  else if (S.modal === 'keypad') {
    if (/^[0-9]$/.test(e.key)) padKey(e.key);
    else if (e.key === 'Backspace') S.padBuf = S.padBuf.slice(0, -1);
    else if (e.key === 'Enter') padEnter();
  } else if (S.modal === 'safe') {
    if (e.key === 'ArrowLeft') { S.safeVal = (S.safeVal + 11) % 12; sfx.tick(); }
    else if (e.key === 'ArrowRight') { S.safeVal = (S.safeVal + 1) % 12; sfx.tick(); }
    else if (e.key === 'Enter') safeEnter();
  }
});
// ---------- screenshot / deep-link states (real, reachable game states) ----------
function applyHash() {
  const h = location.hash.replace('#', '');
  if (h === 'shot2') { S.padTarget = 'drawer'; S.padBuf = '31'; S.modal = 'keypad'; S.elapsed = 96; S.frozen = true; say('Four digits. Something in this room counts to four…'); }
  else if (h === 'shot3') {
    Object.assign(S, { drawer: true, vent: true, cabinet: true, wound: true, safe: true, elapsed: 754, frozen: true });
    S.inv = ['screwdriver', 'noteA', 'silverKey', 'windKey', 'noteB', 'ornateKey'];
    S.locks = [true, false, false];
    say('Lock I is open. The keypad and the moon-ring remain.');
  } else if (h === 'shot4') {
    Object.assign(S, { drawer: true, vent: true, cabinet: true, wound: true, safe: true, won: true, elapsed: 532, frozen: true, hintsUsed: 1 });
    S.inv = ['screwdriver', 'noteA', 'silverKey', 'windKey', 'noteB', 'ornateKey'];
    S.locks = [true, true, true]; S.doorDial = DIAL_ANSWER; S.modal = 'win';
    say('All three locks open. The door swings wide on the dawn.');
  } else if (h === 'painting') { S.modal = 'painting'; S.frozen = true; }
  else if (h === 'safe') { S.modal = 'safe'; S.safeVal = 7; S.safeSeq = [7]; S.frozen = true; }
  else if (h === 'door') { S.modal = 'door'; S.frozen = true; }
}
applyHash();
window.__clockmaker = S; // state handle for automated playthrough checks
// ---------- main loop ----------
let lastTickSec = -1;
function frame(now) {
  if (!S.frozen && !S.won) S.elapsed = (now - S.started) / 1000;
  if (S.shake > 0) S.shake = Math.max(0, S.shake - .04);
  if (S.wound && !S.muted && AC) { const s = Math.floor(now / 1000); if (s !== lastTickSec) { lastTickSec = s; tone(1800, .025, 'square', .012); } }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#17100b'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.setTransform(scale, 0, 0, scale, ox, oy);
  buttons = []; hotspots = [];
  drawRoom(now);
  roomHotspots();
  drawHUD();
  drawModal(now);
  // hover highlight + label (room only, not under a modal)
  let hover = null;
  if (!S.modal) for (let i = hotspots.length - 1; i >= 0; i--) {
    const h = hotspots[i];
    if (mouse.x > h.x && mouse.x < h.x + h.w && mouse.y > h.y && mouse.y < h.y + h.h) { hover = h; break; }
  } else for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (!b.top && mouse.x > b.x && mouse.x < b.x + b.w && mouse.y > b.y && mouse.y < b.y + b.h) { hover = b; break; }
  }
  cv.style.cursor = hover ? 'pointer' : 'default';
  if (hover && !hover.inv) {
    ctx.strokeStyle = 'rgba(255,233,176,.85)'; ctx.lineWidth = 2.5;
    ctx.setLineDash([7, 5]); rr(hover.x - 3, hover.y - 3, hover.w + 6, hover.h + 6, 10); ctx.stroke(); ctx.setLineDash([]);
  }
  if (hover) {
    ctx.font = 'bold 14px Georgia,serif';
    const tw = ctx.measureText(hover.label).width + 22;
    const lx = Math.max(8, Math.min(W - tw - 8, mouse.x - tw / 2));
    const ly = Math.max(50, mouse.y - 44);
    rr(lx, ly, tw, 30, 8); ctx.fillStyle = 'rgba(20,12,5,.92)'; ctx.fill();
    ctx.strokeStyle = '#caa14e'; ctx.lineWidth = 1.5; ctx.stroke();
    txt(hover.label, lx + tw / 2, ly + 16, 14, '#ffe9b0', 'center', 'Georgia,serif', 'bold');
  }
  requestAnimationFrame(frame);
}
frame(performance.now()); // first paint synchronously, then rAF takes over
