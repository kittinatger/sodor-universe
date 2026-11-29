// models.js: engines and rolling stock, built from the research database. An engine's shape follows its wheel
// arrangement and type as the wiki gives them (tank, saddle, pannier, well or side tank; tender engine; rack
// tank; tram; diesel with bogies or rigid frame; railcar); its colours, lining, running board and wheels follow
// the wiki's livery text; its number follows the infobox. Sizes follow the gauge: Skarloey Railway engines are
// about two-thirds the size of standard-gauge ones, Arlesdale's 15 in gauge engines about a third.
import {mat, add, box, cylX, cylY, cylZ, glass, canvasTex, hash, rng, canon} from './core.js';

const BLACK = 0x18191b, RED = 0xc8262b, BRASS = 0xc9a23a;
export const SCALE = {standard: 1, narrow: 0.64, rack: 0.7, miniature: 0.34, industrial: 0.55};

// ------------------------------------------------------------------ the wheel arrangement
export function parseConfig(cfg, kind){
  const c = (cfg || '').replace(/["“”].*$/, '').trim();
  let m = c.match(/^(\d+)-(\d+)-(\d+)(?:-(\d+))?\s*([A-Za-z]*)/);
  if(m && !/[A-Z]o/.test(c)){
    const a = +m[1], b = +m[2], d = +m[3], e = m[4] ? +m[4] : null, suf = m[5] || '';
    if(e !== null) return {steam: true, lead: a / 2, drive: (b + d) / 2, trail: e / 2, suf, articulated: true};
    return {steam: !/D|H|E/.test(suf) || kind === 'tank', lead: a / 2, drive: b / 2, trail: d / 2, suf};
  }
  const bog = c.match(/^(A1A|Bo|Co|B|C)'?-?\s*(A1A|Bo|Co|B|C)?/);
  if(bog){ const ax = s => s ? (s === 'A1A' || s[0] === 'C' ? 3 : 2) : 0; return {steam: false, bogies: [ax(bog[1]), ax(bog[2])].filter(Boolean)}; }
  if(/4w|4 ?wheel/i.test(c)) return {steam: false, drive: 2, lead: 0, trail: 0};
  return {steam: kind !== 'diesel' && kind !== 'electric' && kind !== 'railcar', lead: 0, drive: 3, trail: 0, suf: ''};
}

// ------------------------------------------------------------------ colours from the livery text
function phraseColour(text, words){
  const t = (text || '').toLowerCase();
  for(const w of words){ const m = t.match(new RegExp('(\\w+(?:[ -]\\w+)?)\\s+' + w)); if(m){ const c = NAMED[m[1].split(/[ -]/).pop()] || NAMED[m[1]]; if(c !== undefined) return c; } }
  return null;
}
const NAMED = {red: RED, black: BLACK, white: 0xf0efe8, yellow: 0xf2c419, gold: 0xd4af37, blue: 0x2a6fc9, green: 0x2e8b3a, grey: 0x8a8d91, gray: 0x8a8d91, brown: 0x6b4a2e, silver: 0xb8bcc0, orange: 0xe8731e, brass: BRASS, cream: 0xe9e1c4, purple: 0x6a3a8a, teal: 0x1f7a7a};
export function liveryOf(e){
  const src = canon.era === 'RWS' && e.rws && e.rws.colours && e.rws.colours.main ? e.rws : e;
  const c = src.colours || {}, text = src.livery || '';
  const fallback = /Skarloey/.test(e.railway) ? 0xc8262b : /Arlesdale/.test(e.railway) ? 0x2a7a3a : /North Western/.test(e.railway) ? 0x2a6fc9 : 0x2e6a3a;
  const main = c.main != null ? c.main : fallback;
  return {main, second: c.second != null ? c.second : BLACK, lining: c.lining != null ? c.lining : (main === BLACK ? RED : 0xf2c419),
    runningBoard: phraseColour(text, ['running ?boards?', 'footplates?', 'valances?']) ?? BLACK, wheels: phraseColour(text, ['wheels']) ?? (/North Western|Skarloey/.test(e.railway) && e.kind !== 'diesel' ? main : BLACK),
    bufferbeam: phraseColour(text, ['buffer ?beams?']) ?? RED, dome: /brass dome/i.test(text) ? BRASS : main, number: src.number || (e.number && e.number.n) || ''};
}

// ------------------------------------------------------------------ the face
const faceCache = new Map();
function faceMat(name, cheerful = 0.6){
  if(faceCache.has(name)) return faceCache.get(name);
  const r = rng(hash(name)), brow = (r() - 0.4) * 1.2, smile = cheerful * (0.5 + r() * 0.6) - 0.15, look = (r() - 0.5) * 0.8;
  const t = canvasTex(256, 256, (x, w) => {
    x.scale(2, 2); x.fillStyle = '#c9ccce'; x.beginPath(); x.arc(64, 64, 63, 0, 7); x.fill();
    x.fillStyle = 'rgba(0,0,0,0.07)'; x.beginPath(); x.arc(64, 74, 48, 0, 7); x.fill();
    for(const s of [-1, 1]){ const ex = 64 + s * 21; x.fillStyle = '#fff'; x.beginPath(); x.ellipse(ex, 52, 12, 10, 0, 0, 7); x.fill();
      x.fillStyle = '#20262b'; x.beginPath(); x.arc(ex + look * 4, 53, 5.5, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(ex + look * 4 + 1.8, 51, 1.6, 0, 7); x.fill();
      x.strokeStyle = '#3a3c40'; x.lineWidth = 4.5; x.lineCap = 'round'; x.beginPath(); x.moveTo(64 + s * 33, 36 - brow * 3); x.lineTo(64 + s * 11, 36 + brow * 5); x.stroke(); }
    x.fillStyle = 'rgba(0,0,0,0.12)'; x.beginPath(); x.arc(64, 71, 7, 0, 7); x.fill();
    x.strokeStyle = '#4a2a2a'; x.lineWidth = 4.5; x.beginPath(); x.moveTo(44, 88); x.quadraticCurveTo(64, 88 + smile * 22, 84, 88); x.stroke();
    x.strokeStyle = 'rgba(0,0,0,0.35)'; x.lineWidth = 3; x.beginPath(); x.arc(64, 64, 61, 0, 7); x.stroke(); });
  const m = new THREE.MeshStandardMaterial({map: t, roughness: 0.55}); faceCache.set(name, m); return m;
}
function numberMat(num, fg = '#f2c419', edge = '#c8262b'){
  return new THREE.MeshStandardMaterial({map: canvasTex(128, 128, (x) => { x.clearRect(0, 0, 128, 128); x.font = 'bold 96px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 8; x.strokeStyle = edge; x.strokeText(num, 64, 70); x.fillStyle = fg; x.fillText(num, 64, 70); }), transparent: true, roughness: 0.5});
}

// a wheelset: two wheels, spoked face, on an axle (the group spins about x)
function wheelset(p, r, z, gauge, color){
  const g = new THREE.Group(); g.position.set(0, r, z); p.add(g);
  for(const s of [-1, 1]){ cylX(g, r, r, 0.14, mat(color, 0.5), s * (gauge / 2 + 0.07), 0, 0, 22); cylX(g, r * 0.25, r * 0.25, 0.18, mat(BLACK, 0.6), s * (gauge / 2 + 0.08), 0, 0, 10);
    for(let k = 0; k < 8; k++){ const sp = box(g, 0.05, r * 1.7, 0.07, mat(color, 0.5), s * (gauge / 2 + 0.15), 0, 0); sp.rotation.x = k * Math.PI / 8; }
    cylX(g, r * 1.04, r * 1.04, 0.05, mat(0xb8bcc0, 0.35, 0.6), s * (gauge / 2 + 0.005), 0, 0, 22); }
  cylX(g, 0.08, 0.08, gauge, mat(0x3a3c40, 0.5), 0, 0, 0, 8);
  return {g, r};
}

// ------------------------------------------------------------------ steam
function steam(e, L, cfg){
  const g = new THREE.Group(), lv = liveryOf(e), M = mat(lv.main, 0.42), LN = mat(lv.lining, 0.4), BK = mat(BLACK, 0.6), gauge = 1.435;
  const tender = e.kind === 'tender' || /tender/i.test(e.type), tank = !tender || /saddle tank tender/i.test(e.type);
  const tk = e.kind === 'saddle' ? 'saddle' : e.kind === 'pannier' ? 'pannier' : e.kind === 'well' ? 'well' : tank ? 'side' : 'none';
  const nLead = cfg.lead || 0, nDrive = cfg.drive || 3, nTrail = cfg.trail || 0;
  const big = tender && nLead >= 2, dR = big ? 1.0 : tender ? 0.85 : 0.68, lR = 0.48;
  const axles = []; let z = 0;
  const pitch = dR * 2 + 0.25, span = (nDrive - 1) * pitch, front = (nLead ? 1.0 + nLead * 1.1 : 1.1) + span / 2, back = (nTrail ? 1.0 + nTrail * 1.1 : 1.0) + span / 2 + (tank ? 1.6 : 0.4);
  const len = front + back + 0.6, zc = (front - back) / 2;               // engine length; the model is centred on its length
  const F = len / 2, R = -len / 2;
  for(let k = 0; k < nDrive; k++) axles.push(Object.assign(wheelset(g, dR, zc + span / 2 - k * pitch, gauge, lv.wheels), {coupled: true}));
  for(let k = 0; k < nLead; k++) axles.push(wheelset(g, lR, zc + span / 2 + dR + 0.7 + k * 1.1, gauge, lv.wheels));
  for(let k = 0; k < nTrail; k++) axles.push(wheelset(g, lR, zc - span / 2 - dR - 0.7 - k * 1.1, gauge, lv.wheels));
  // coupling rods over the driving wheels
  if(nDrive > 1) for(const s of [-1, 1]) box(g, 0.08, 0.14, span + 0.3, mat(0xb8bcc0, 0.35, 0.6), s * (gauge / 2 + 0.28), dR, zc);
  // frames, running board and valance, bufferbeams and buffers
  const deck = dR * 2 + 0.25;
  box(g, 2.0, 0.6, len - 0.4, BK, 0, deck - 0.35, 0);
  box(g, 2.75, 0.08, len - 0.3, mat(lv.runningBoard, 0.5), 0, deck, 0);
  for(const s of [-1, 1]) box(g, 0.04, 0.3, len - 0.3, mat(lv.bufferbeam === RED ? lv.runningBoard : lv.bufferbeam, 0.5), s * 1.375, deck - 0.15, 0);
  for(const e2 of [1, -1]){ box(g, 2.6, 0.5, 0.2, mat(lv.bufferbeam, 0.5), 0, deck - 0.2, e2 * (len / 2 - 0.1)); for(const s of [-1, 1]){ cylZ(g, 0.12, 0.12, 0.45, BK, s * 0.85, deck - 0.2, e2 * (len / 2 + 0.15), 10); cylZ(g, 0.2, 0.2, 0.06, mat(0x9a9da1, 0.35, 0.6), s * 0.85, deck - 0.2, e2 * (len / 2 + 0.4), 14); } }
  // cylinders
  for(const s of [-1, 1]) cylZ(g, 0.36, 0.36, 1.2, M, s * 1.12, deck - 0.05, F - 1.2 - (nLead ? 0.2 : 0), 14);
  // boiler, smokebox, chimney, dome, safety valves
  const cabL = tender ? 2.2 : 1.9, bunkL = tank ? 1.3 : 0, bR = big ? 0.86 : 0.74, bY = deck + bR + 0.12;
  const bF = F - 0.35, bB = R + bunkL + cabL, bLen = bF - bB - 1.0;
  cylZ(g, bR, bR, bLen, M, 0, bY, bB + bLen / 2, 24);
  for(let k = 0; k <= 3; k++) add(g, new THREE.TorusGeometry(bR + 0.01, 0.025, 6, 24), LN, 0, bY, bB + 0.3 + k * (bLen - 0.6) / 3);
  cylZ(g, bR + 0.04, bR + 0.04, 1.0, BK, 0, bY, bF - 0.5, 24);
  add(g, new THREE.CircleGeometry(bR * 0.92, 28), faceMat(e.name, /Diesel 10|Spencer|Diesel$/.test(e.name) ? 0.1 : 0.7), 0, bY, bF + 0.012);
  cylY(g, 0.24, 0.3, 0.9, BK, 0, bY + bR + 0.4, bF - 0.55, 12); cylY(g, 0.33, 0.27, 0.15, BK, 0, bY + bR + 0.85, bF - 0.55, 12);
  if(e.kind !== 'saddle'){ cylY(g, 0.32, 0.38, 0.4, mat(lv.dome, lv.dome === BRASS ? 0.3 : 0.42, lv.dome === BRASS ? 0.6 : 0), 0, bY + bR + 0.15, bB + bLen * 0.55, 14); add(g, new THREE.SphereGeometry(0.32, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(lv.dome, 0.42), 0, bY + bR + 0.35, bB + bLen * 0.55); }
  cylY(g, 0.1, 0.12, 0.35, mat(BRASS, 0.3, 0.6), 0, bY + bR + 0.15, bB + 0.4, 10);
  // tanks
  if(tk === 'side') for(const s of [-1, 1]){ box(g, 0.62, 1.35, bLen * 0.82, M, s * (bR + 0.32), deck + 0.7, bB + bLen * 0.48); box(g, 0.64, 0.05, bLen * 0.82, LN, s * (bR + 0.32), deck + 1.3, bB + bLen * 0.48); }
  if(tk === 'saddle'){ const sd = add(g, new THREE.CylinderGeometry(bR + 0.22, bR + 0.22, bLen * 0.78, 24, 1, false, -Math.PI / 2 - 1.2, Math.PI + 2.4), M, 0, bY - 0.05, bB + bLen * 0.5); sd.rotation.x = Math.PI / 2; }
  if(tk === 'pannier') for(const s of [-1, 1]) box(g, 0.5, 1.0, bLen * 0.8, M, s * (bR + 0.12), bY + 0.2, bB + bLen * 0.5);
  // the number on the tanks (or the cab), facing out each side
  const numM = lv.number ? numberMat(String(lv.number)) : null;
  // cab
  const cabZ = bB - cabL / 2, cabH = 1.9, roofY = deck + cabH + 0.55;
  box(g, 2.6, cabH, cabL, M, 0, deck + cabH / 2, cabZ); box(g, 2.8, 0.1, cabL + 0.5, mat(BLACK, 0.6), 0, roofY - 0.4, cabZ);
  for(const s of [-1, 1]){ add(g, new THREE.PlaneGeometry(0.7, 0.6), glass(), s * 1.31, deck + 1.35, cabZ + 0.2).rotation.y = s * Math.PI / 2; box(g, 0.02, 0.05, cabL, LN, s * 1.305, deck + 0.8, cabZ); }
  for(const s of [-1, 1]) add(g, new THREE.CircleGeometry(0.22, 16), glass(), s * 0.75, deck + 1.45, cabZ + cabL / 2 + 0.01);
  if(numM) for(const s of [-1, 1]){ const pl = add(g, new THREE.PlaneGeometry(0.8, 0.8), numM, s * (tk === 'side' ? bR + 0.64 : 1.32), tk === 'side' ? deck + 0.75 : deck + 0.9, tk === 'side' ? bB + bLen * 0.48 : cabZ - 0.35); pl.rotation.y = s * Math.PI / 2; }
  // bunker with coal
  if(tank){ box(g, 2.5, 1.5, bunkL, M, 0, deck + 0.75, R + bunkL / 2); box(g, 2.2, 0.3, bunkL - 0.2, mat(0x141414, 0.95), 0, deck + 1.55, R + bunkL / 2); }
  g.userData = {len, axles, chimney: new THREE.Vector3(0, bY + bR + 1.0, bF - 0.55), deck};
  const parts = [{g, len}];
  if(tender && !/saddle tank tender/i.test(e.type)){ const t = tenderModel(lv, nLead >= 2 ? 3 : 3); parts.push(t); }
  return parts;
}
function tenderModel(lv, nAx){
  const g = new THREE.Group(), len = nAx >= 4 ? 7.6 : 6.6, M = mat(lv.main, 0.42), r = 0.6, axles = [];
  for(let k = 0; k < nAx; k++) axles.push(wheelset(g, r, len / 2 - 1.2 - k * ((len - 2.4) / Math.max(1, nAx - 1)), 1.435, lv.wheels));
  const deck = r * 2 + 0.25;
  box(g, 2.0, 0.5, len - 0.3, mat(BLACK, 0.6), 0, deck - 0.3, 0); box(g, 2.75, 0.08, len - 0.2, mat(lv.runningBoard, 0.5), 0, deck, 0);
  box(g, 2.6, 1.9, len - 0.6, M, 0, deck + 0.95, -0.1); box(g, 2.3, 0.35, len - 1.4, mat(0x141414, 0.95), 0, deck + 1.95, 0.2);
  for(const s of [-1, 1]){ box(g, 0.02, 1.5, len - 1.0, mat(lv.lining, 0.4), s * 1.305, deck + 0.95, -0.1); box(g, 0.025, 1.4, len - 1.1, M, s * 1.31, deck + 0.95, -0.1); }
  if(lv.number){ const nm = numberMat(String(lv.number)); for(const s of [-1, 1]) add(g, new THREE.PlaneGeometry(1.1, 1.1), nm, s * 1.33, deck + 0.95, -0.1).rotation.y = s * Math.PI / 2; }
  for(const e2 of [1, -1]) box(g, 2.6, 0.45, 0.2, mat(lv.bufferbeam, 0.5), 0, deck - 0.2, e2 * (len / 2 - 0.1));
  g.userData = {len, axles}; return {g, len};
}

// ------------------------------------------------------------------ diesels, electrics, railcars, trams
function diesel(e, cfg){
  const g = new THREE.Group(), lv = liveryOf(e), M = mat(lv.main, 0.45), S2 = mat(lv.second, 0.45), BK = mat(BLACK, 0.6), axles = [];
  const shunter = /shunter/i.test(e.type) || !cfg.bogies, nb = cfg.bogies || [], ax = nb.length ? nb : [];
  const len = shunter ? 7.5 + (cfg.drive || 3) * 0.6 : 16 + (ax[0] === 3 ? 3 : 0), r = shunter ? 0.6 : 0.55, deck = r * 2 + 0.35;
  if(shunter){ const n = cfg.drive || 3; for(let k = 0; k < n; k++) axles.push(wheelset(g, r, (k - (n - 1) / 2) * 1.5, 1.435, BLACK)); }
  else for(const e2 of [1, -1]){ const n = ax[e2 > 0 ? 0 : 1] || 2, bc = e2 * (len / 2 - 3.2); box(g, 2.2, 0.6, 1.6 * n, BK, 0, r + 0.1, bc); for(let k = 0; k < n; k++) axles.push(wheelset(g, r, bc + (k - (n - 1) / 2) * 1.6, 1.435, BLACK)); }
  box(g, 2.7, 0.35, len - 0.3, BK, 0, deck, 0);
  if(shunter){
    box(g, 2.0, 1.9, len * 0.58, M, 0, deck + 1.1, len * 0.15); box(g, 2.7, 2.7, len * 0.3, M, 0, deck + 1.5, -len * 0.3); box(g, 2.85, 0.15, len * 0.34, mat(BLACK, 0.6), 0, deck + 2.9, -len * 0.3);
    for(const s of [-1, 1]) add(g, new THREE.PlaneGeometry(1.2, 0.9), glass(), s * 1.36, deck + 2.1, -len * 0.3).rotation.y = s * Math.PI / 2;
    for(let k = 0; k < 5; k++) box(g, 1.6, 0.08, 0.05, mat(0x2a2a2a, 0.6), 0, deck + 0.7 + k * 0.25, len / 2 - 0.02);
    add(g, new THREE.CircleGeometry(0.6, 24), faceMat(e.name, /Diesel 10|Diesel$|'Arry|Bert|Dennis/.test(e.name) ? 0.05 : 0.6), 0, deck + 1.1, len * 0.15 + len * 0.29 + 0.012);
  } else {
    box(g, 2.75, 2.6, len - 0.6, M, 0, deck + 1.45, 0); box(g, 2.8, 0.3, len - 0.8, S2, 0, deck + 0.55, 0);
    for(const e2 of [1, -1]){ add(g, new THREE.PlaneGeometry(2.1, 0.8), glass(), 0, deck + 2.2, e2 * (len / 2 - 0.29)).rotation.y = e2 > 0 ? 0 : Math.PI; const fc = add(g, new THREE.CircleGeometry(0.6, 24), faceMat(e.name, 0.55), 0, deck + 1.1, e2 * (len / 2 - 0.29)); fc.rotation.y = e2 > 0 ? 0 : Math.PI; }
    for(let k = 0; k < 6; k++) for(const s of [-1, 1]) add(g, new THREE.PlaneGeometry(0.9, 0.7), glass(), s * 1.38, deck + 2.2, -len / 2 + 2.5 + k * (len - 5) / 5).rotation.y = s * Math.PI / 2;
  }
  for(const e2 of [1, -1]) box(g, 2.6, 0.45, 0.2, mat(lv.bufferbeam, 0.5), 0, deck - 0.1, e2 * (len / 2 - 0.1));
  g.userData = {len, axles, deck}; return [{g, len}];
}
function railcar(e){
  const g = new THREE.Group(), lv = liveryOf(e), M = mat(lv.main, 0.45), len = 14, r = 0.5, deck = 1.3, axles = [];
  for(const e2 of [1, -1]) for(let k = 0; k < 2; k++) axles.push(wheelset(g, r, e2 * (len / 2 - 2.4) + (k - 0.5) * 1.8, 1.435, BLACK));
  box(g, 2.7, 2.6, len, M, 0, deck + 1.3, 0); box(g, 2.75, 0.25, len, mat(lv.second, 0.45), 0, deck + 0.5, 0);
  for(let k = 0; k < 8; k++) for(const s of [-1, 1]) add(g, new THREE.PlaneGeometry(1.1, 0.8), glass(), s * 1.36, deck + 1.9, -len / 2 + 1.5 + k * (len - 3) / 7).rotation.y = s * Math.PI / 2;
  for(const e2 of [1, -1]){ const fc = add(g, new THREE.CircleGeometry(0.55, 24), faceMat(e.name, 0.6), 0, deck + 1.1, e2 * (len / 2 + 0.01)); fc.rotation.y = e2 > 0 ? 0 : Math.PI; add(g, new THREE.PlaneGeometry(2.0, 0.7), glass(), 0, deck + 2.0, e2 * (len / 2 + 0.01)).rotation.y = e2 > 0 ? 0 : Math.PI; }
  g.userData = {len, axles, deck}; return [{g, len}];
}
function tram(e, cfg){
  const parts = steam(e, 0, Object.assign({}, cfg, {lead: 0, trail: 0})), g = parts[0].g, lv = liveryOf(e), len = g.userData.len, deck = g.userData.deck;
  const body = new THREE.Group(); g.add(body);
  box(body, 2.7, 2.5, len, mat(lv.main, 0.6), 0, deck + 1.25, 0); box(body, 2.9, 0.15, len + 0.3, mat(0x5a5d61, 0.6), 0, deck + 2.6, 0);
  for(const s of [-1, 1]) box(body, 0.05, 0.9, len - 0.2, mat(lv.second === BLACK ? 0x3a2a1e : lv.second, 0.6), s * 1.36, deck - 0.05, 0);
  for(const e2 of [1, -1]){ const fc = add(body, new THREE.CircleGeometry(0.55, 24), faceMat(e.name, 0.7), 0, deck + 1.0, e2 * (len / 2 + 0.01)); fc.rotation.y = e2 > 0 ? 0 : Math.PI; }
  for(let k = 0; k < 4; k++) for(const s of [-1, 1]) add(body, new THREE.PlaneGeometry(0.8, 0.8), glass(), s * 1.36, deck + 1.7, -len / 2 + 1 + k * (len - 2) / 3).rotation.y = s * Math.PI / 2;
  return parts;
}

// ------------------------------------------------------------------ an engine, ready to place on the line: one or two parts (engine, tender)
export function buildEngine(e){
  const cfg = parseConfig(e.config, e.kind), sc = SCALE[e.gauge] || 1;
  let parts;
  if(e.kind === 'railcar') parts = railcar(e);
  else if(e.kind === 'tram') parts = tram(e, cfg);
  else if(!cfg.steam || e.kind === 'diesel' || e.kind === 'electric') parts = diesel(e, cfg);
  else parts = steam(e, 0, cfg);
  parts.forEach(p => { p.g.scale.setScalar(sc); p.len *= sc; p.scale = sc; });
  return parts;
}

// ------------------------------------------------------------------ rolling stock
export function coach(color, sc = 1, name){
  const g = new THREE.Group(), len = 16, deck = 1.25, axles = [];
  for(const e2 of [1, -1]) for(let k = 0; k < 2; k++) axles.push(wheelset(g, 0.46, e2 * (len / 2 - 2.6) + (k - 0.5) * 2.0, 1.435, BLACK));
  box(g, 2.7, 2.5, len, mat(color, 0.5), 0, deck + 1.25, 0); box(g, 2.75, 0.08, len, mat(0xe9e1c4, 0.5), 0, deck + 2.0, 0);
  const rf = add(g, new THREE.CylinderGeometry(1.45, 1.45, len + 0.1, 16, 1, false, -0.9, 1.8), mat(0x4a4d52, 0.7), 0, deck + 1.55, 0); rf.rotation.x = Math.PI / 2; rf.rotation.y = Math.PI;
  for(let k = 0; k < 7; k++) for(const s of [-1, 1]) add(g, new THREE.PlaneGeometry(1.2, 0.85), glass(), s * 1.36, deck + 1.55, -len / 2 + 1.6 + k * (len - 3.2) / 6).rotation.y = s * Math.PI / 2;
  if(name){ for(const e2 of [1, -1]){ const fc = add(g, new THREE.CircleGeometry(0.5, 22), faceMat(name, 0.8), 0, deck + 1.3, e2 * (len / 2 + 0.01)); fc.rotation.y = e2 > 0 ? 0 : Math.PI; } }
  g.userData = {len, axles}; g.scale.setScalar(sc); return {g, len: len * sc, scale: sc};
}
export function wagon(kind, sc = 1){
  const g = new THREE.Group(), len = kind === 'log' ? 9 : 6, deck = 1.0, axles = [];
  for(const e2 of [1, -1]) axles.push(wheelset(g, 0.45, e2 * (len / 2 - 1.3), 1.435, BLACK));
  box(g, 2.4, 0.3, len, mat(0x3a3a3a, 0.7), 0, deck, 0);
  if(kind === 'truck'){ const c = [0x6b4a2e, 0x8a8d91, 0x5a3a2a][Math.floor(Math.random() * 3)]; box(g, 2.5, 1.0, len, mat(c, 0.8), 0, deck + 0.65, 0); box(g, 2.3, 0.6, len - 0.3, mat(0x1a1a1a, 0.95), 0, deck + 0.9, 0); }
  if(kind === 'van'){ box(g, 2.5, 2.2, len, mat(0x7a5a3a, 0.75), 0, deck + 1.2, 0); box(g, 2.6, 0.1, len + 0.1, mat(0x4a4d52, 0.7), 0, deck + 2.35, 0); }
  if(kind === 'log') for(let k = 0; k < 5; k++) cylZ(g, 0.38, 0.38, len - 0.4, mat(0x7a5a38, 0.85), -0.8 + (k % 3) * 0.8, deck + 0.5 + (k > 2 ? 0.7 : 0), 0, 10);
  if(kind === 'slate'){ box(g, 2.2, 0.8, len - 0.2, mat(0x4a4d52, 0.8), 0, deck + 0.55, 0); }
  g.userData = {len, axles}; g.scale.setScalar(sc); return {g, len: len * sc, scale: sc};
}
