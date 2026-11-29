// railway.js: every line on the map as track on the ground. Each line is a centreline sampled every 5 m along
// the route traced from the TV-series map; its level follows the ground smoothed into railway grades, runs
// straight through tunnels, and crosses water on bridges. The Main Line is double track. Track is drawn for
// its gauge: standard (1435 mm), the Skarloey Railway's 2 ft 3 in, the Culdee Fell's 800 mm rack, the
// Arlesdale Railway's 15 in; closed lines are grassed-over trackbeds.
import {pxToWorld, clamp, lerp, mat, add, box, cylY, canvasTex, hex, canon} from './core.js';
import {heightAt} from './terrain.js';
import {scene, view} from './world.js';

export const GAUGE = {standard: 1.435, narrow: 0.686, rack: 0.8, miniature: 0.381, industrial: 0.61, closed: 1.435};
export const BED = {standard: 3.4, narrow: 2.3, rack: 2.4, miniature: 1.3, industrial: 1.9, closed: 3.4};
const LANE = 1.78;                                           // half the distance between the Main Line's two tracks
const DS = 5;                                                // metres between samples

export class Line {
  constructor(d, tunnels){
    Object.assign(this, {id: d.id, name: d.name, kind: d.kind, canon: d.canon, color: parseInt(d.color, 16), stopNames: d.stops});
    const ctrl = d.path.map(p => { const w = pxToWorld(p[0], p[1]); return new THREE.Vector3(w.x, 0, w.z); });
    const curve = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal');
    curve.arcLengthDivisions = Math.max(200, Math.ceil(curve.getLength() / 2));
    const n = Math.max(3, Math.ceil(curve.getLength() / DS) + 1), pts = curve.getSpacedPoints(n - 1);
    this.n = n; this.X = new Float32Array(n); this.Z = new Float32Array(n); this.Y = new Float32Array(n); this.S = new Float32Array(n);
    for(let i = 0; i < n; i++){ this.X[i] = pts[i].x; this.Z[i] = pts[i].z; if(i) this.S[i] = this.S[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); }
    this.len = this.S[n - 1];
    this.lanes = d.id === 'main' ? [-LANE, LANE] : [0];
    // the level: the ground, smoothed into grades; level through tunnels and over water
    const g = new Float32Array(n); for(let i = 0; i < n; i++) g[i] = heightAt(this.X[i], this.Z[i]);
    this.tunnels = tunnels.filter(t => t.line === d.id).map(t => { const a = this.nearestIndex(pxToWorld(...t.a)), b = this.nearestIndex(pxToWorld(...t.b)); return {name: t.name, i0: Math.min(a, b), i1: Math.max(a, b)}; });
    const fixed = new Uint8Array(n);
    this.tunnels.forEach(t => { for(let i = t.i0; i <= t.i1; i++) fixed[i] = 1; });
    let base = Float32Array.from(g, h => h + 0.6);
    // bridges: wherever the line is over water, it runs straight from one shore to the other
    this.bridges = [];
    for(let i = 0; i < n;){ if(g[i] > 0.5 || fixed[i]){ i++; continue; } let e = i; while(e < n - 1 && (g[e + 1] <= 0.5 || (e + 4 < n && g[e + 4] <= 0.5))) e++; const a = Math.max(0, i - 2), b = Math.min(n - 1, e + 2); this.bridges.push({i0: a, i1: b}); for(let k = a; k <= b; k++) fixed[k] = 2; i = e + 1; }
    const W = 14;                                               // about 70 m either way
    const sm = new Float32Array(n);
    for(let i = 0; i < n; i++){ let s = 0, c = 0; for(let k = -W; k <= W; k++){ const j = i + k; if(j >= 0 && j < n && !fixed[j]){ s += base[j]; c++; } } sm[i] = c ? s / c : base[i]; }
    for(let i = 0; i < n; i++) this.Y[i] = fixed[i] ? base[i] : Math.max(sm[i], g[i] + 0.35);
    [...this.tunnels.map(t => [t.i0, t.i1]), ...this.bridges.map(b => [b.i0, b.i1])].forEach(([a, b]) => { const ya = this.Y[Math.max(0, a - 1)] || this.Y[a], yb = this.Y[Math.min(n - 1, b + 1)] || this.Y[b];
      for(let i = a; i <= b; i++) this.Y[i] = lerp(ya, Math.max(yb, 0), (i - a) / Math.max(1, b - a)) + (fixed[i] === 2 ? 0 : 0); });
    this.bridges.forEach(b => { for(let i = b.i0; i <= b.i1; i++) this.Y[i] = Math.max(this.Y[i], 4); });
    this.stations = [];
  }
  nearestIndex(w){ let b = 0, bd = Infinity; for(let i = 0; i < this.n; i++){ const d = (this.X[i] - w.x) ** 2 + (this.Z[i] - w.z) ** 2; if(d < bd){ bd = d; b = i; } } return b; }
  // where the line is s metres along, offset lat metres to the left of the direction of travel
  at(s, lat = 0, out = {}){
    s = clamp(s, 0, this.len);
    let lo = 0, hi = this.n - 1; while(hi - lo > 1){ const m = (lo + hi) >> 1; if(this.S[m] <= s) lo = m; else hi = m; }
    const f = (s - this.S[lo]) / Math.max(1e-6, this.S[hi] - this.S[lo]);
    const tx = this.X[hi] - this.X[lo], tz = this.Z[hi] - this.Z[lo], tl = Math.hypot(tx, tz) || 1;
    out.tx = tx / tl; out.tz = tz / tl; out.nx = out.tz; out.nz = -out.tx;
    out.x = lerp(this.X[lo], this.X[hi], f) + out.nx * lat; out.z = lerp(this.Z[lo], this.Z[hi], f) + out.nz * lat; out.y = lerp(this.Y[lo], this.Y[hi], f);
    out.grade = (this.Y[hi] - this.Y[lo]) / Math.max(1e-6, this.S[hi] - this.S[lo]);
    return out;
  }
  inTunnel(s){ return this.tunnels.some(t => s > this.S[t.i0] && s < this.S[t.i1]); }
}

// ------------------------------------------------------------------ the track's look: ballast, sleepers and rails
const texCache = {};
function trackTex(kind){
  if(texCache[kind]) return texCache[kind];
  const gauge = GAUGE[kind], bed = BED[kind];
  const t = canvasTex(128, 256, (x, w, h) => {
    x.fillStyle = kind === 'closed' ? '#6f7a4a' : '#7d7466'; x.fillRect(0, 0, w, h);
    for(let k = 0; k < 1800; k++){ const v = 90 + Math.random() * 70 | 0; x.fillStyle = kind === 'closed' ? `rgb(${v - 20},${v + 10},${v - 40})` : `rgb(${v},${v - 6},${v - 14})`; x.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    if(kind === 'closed') return;
    const sl = (gauge + 0.9) / bed * w, x0 = (w - sl) / 2;
    for(let k = 0; k < 4; k++){ x.fillStyle = kind === 'standard' ? '#4a3a2c' : '#5a4632'; x.fillRect(x0, k * h / 4 + h / 16, sl, h / 9); }
    const r0 = (w - gauge / bed * w) / 2, r1 = w - r0;
    for(const rx of [r0, r1]){ x.fillStyle = '#5c5f63'; x.fillRect(rx - 3, 0, 6, h); x.fillStyle = '#c9ccd0'; x.fillRect(rx - 1, 0, 2, h); }
    if(kind === 'rack'){ x.fillStyle = '#3c3f43'; x.fillRect(w / 2 - 3, 0, 6, h); for(let k = 0; k < 16; k++){ x.fillStyle = '#8a8d91'; x.fillRect(w / 2 - 3, k * h / 16, 6, 3); } }
  });
  t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping;
  return texCache[kind] = new THREE.MeshStandardMaterial({map: t, roughness: 0.9});
}
function trackMesh(line, lat){
  const half = BED[line.kind] / 2, pos = [], uv = [], idx = [], rep = 2.6, o = {};
  let prev = -1;
  for(let i = 0; i < line.n; i++){
    const s = line.S[i]; if(line.inTunnel(s)){ prev = -1; continue; }
    line.at(s, lat, o);
    const b = pos.length / 3;
    pos.push(o.x + o.nx * half, o.y, o.z + o.nz * half, o.x - o.nx * half, o.y, o.z - o.nz * half);
    uv.push(0, s / rep, 1, s / rep);
    if(prev >= 0) idx.push(prev, prev + 1, b, prev + 1, b + 1, b);
    prev = b;
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, trackTex(line.kind)); m.receiveShadow = true; return m;
}
// the formation under the track: a bank where the line is above the ground, so it never floats
function formation(line, grp){
  const half = BED[line.kind] / 2 + (line.lanes.length > 1 ? LANE : 0) + 0.6, pos = [], idx = [], o = {};
  let prev = -1;
  for(let i = 0; i < line.n; i += 2){
    const s = line.S[i]; if(line.inTunnel(s) || line.bridges.some(b => i >= b.i0 && i <= b.i1)){ prev = -1; continue; }
    line.at(s, 0, o); const g = Math.min(heightAt(o.x + o.nx * half * 2, o.z + o.nz * half * 2), heightAt(o.x - o.nx * half * 2, o.z - o.nz * half * 2));
    const drop = Math.max(0.3, o.y - g + 0.3), b = pos.length / 3, top = o.y - 0.05, wide = half + drop * 1.2;
    pos.push(o.x + o.nx * half, top, o.z + o.nz * half, o.x - o.nx * half, top, o.z - o.nz * half, o.x + o.nx * wide, top - drop, o.z + o.nz * wide, o.x - o.nx * wide, top - drop, o.z - o.nz * wide);
    if(prev >= 0) idx.push(prev, prev + 1, b, prev + 1, b + 1, b, prev + 2, prev, b + 2, prev, b, b + 2, prev + 1, prev + 3, b + 1, prev + 3, b + 3, b + 1);
    prev = b;
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat(line.kind === 'closed' ? 0x6a7a4a : 0x6f6a5c, 0.95, 0, {side: THREE.DoubleSide})); m.receiveShadow = true; grp.add(m);
}
// bridges over water: a deck on stone piers; tunnel mouths in stone
function structures(line, grp){
  const o = {}, deckW = BED[line.kind] + (line.lanes.length > 1 ? 2 * LANE : 0) + 1.2;
  line.bridges.forEach(b => {
    for(let i = b.i0; i < b.i1; i++){ const s0 = line.S[i], s1 = line.S[i + 1], a = line.at(s0, 0, {}), c = line.at(s1, 0, {});
      const d = add(grp, new THREE.BoxGeometry(deckW, 1.2, Math.hypot(c.x - a.x, c.z - a.z) + 0.05), mat(0x5a5048, 0.7, 0.2), (a.x + c.x) / 2, (a.y + c.y) / 2 - 0.75, (a.z + c.z) / 2); d.rotation.y = Math.atan2(c.x - a.x, c.z - a.z);
      if((i - b.i0) % 8 === 0){ const sea = Math.min(-4, heightAt(a.x, a.z)), ph = a.y - 1.4 - sea; const p = add(grp, new THREE.BoxGeometry(deckW + 1.2, ph, 2.6), mat(0x8f8572, 0.9), a.x, sea + ph / 2, a.z); p.rotation.y = d.rotation.y; } }
  });
  line.tunnels.forEach(t => [t.i0, t.i1].forEach((i, e) => { line.at(line.S[i], 0, o); const face = new THREE.Group(); face.position.set(o.x, o.y, o.z); face.rotation.y = Math.atan2(o.tx, o.tz) + (e ? Math.PI : 0); grp.add(face);
    const w = deckW + 3; box(face, w, 8, 1.4, mat(0x8f8572, 0.9), 0, 3.6, 0); box(face, deckW - 0.6, 5.2, 1.5, mat(0x0a0a0a, 1), 0, 2.4, -0.05); }));
}

// ------------------------------------------------------------------ the overview: each line in its colour, seen from afar
function overview(line, grp){
  // three thicknesses, so the line reads as a few pixels wide at any distance (see update)
  const pts = []; for(let i = 0; i < line.n; i += 12) pts.push(new THREE.Vector3(line.X[i], Math.max(0, line.Y[i]) + 30, line.Z[i]));
  pts.push(new THREE.Vector3(line.X[line.n - 1], Math.max(0, line.Y[line.n - 1]) + 30, line.Z[line.n - 1]));
  if(pts.length < 2) return null;
  const curve = new THREE.CatmullRomCurve3(pts), w = line.id === 'main' ? 1.4 : line.kind === 'standard' ? 1 : 0.8;
  const m = new THREE.MeshBasicMaterial({color: line.color, transparent: true, opacity: line.kind === 'closed' ? 0.45 : 1, fog: false, depthWrite: true});
  const lods = [70, 220, 600].map(r => { const me = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(8, pts.length * 2), r * w, 5), m); me.visible = false; grp.add(me); return me; });
  return {lods, m};
}
// ------------------------------------------------------------------ stations: platforms, a building, the name
export const STATIONS = new Map();
function stationAt(st, line, grp, big){
  const sIdx = line.nearestIndex(pxToWorld(st.px[0], st.px[1])), s = line.S[sIdx];
  line.stations.push({name: st.name, s, closed: st.kind === 'closed'});
  if(st.kind === 'closed') return;
  const len = big ? 160 : line.kind === 'standard' ? 90 : line.kind === 'miniature' ? 26 : 45, plW = line.kind === 'standard' ? 4.5 : 3;
  const off = (line.lanes.length > 1 ? LANE : 0) + BED[line.kind] / 2 + 0.25 + plW / 2, o = {}, g = new THREE.Group(); grp.add(g);
  for(const side of line.lanes.length > 1 ? [1, -1] : [1]) for(let a = -len / 2; a < len / 2; a += 10){
    const sc = clamp(s + a + 5, 0, line.len); line.at(sc, side * off, o); const top = line.at(sc, 0, {}).y + (line.kind === 'standard' ? 0.9 : 0.55);
    const ground = heightAt(o.x, o.z), h = Math.max(0.6, top - ground + 0.4);
    const p = add(g, new THREE.BoxGeometry(plW, h, 10.05), mat(0xa8a49a, 0.85), o.x, top - h / 2, o.z); p.rotation.y = Math.atan2(o.tx, o.tz);
    const e = add(g, new THREE.BoxGeometry(0.4, 0.06, 10.05), mat(0xeeeeee, 0.6), o.x - o.nx * side * (plW / 2 - 0.2), top + 0.02, o.z - o.nz * side * (plW / 2 - 0.2)); e.rotation.y = p.rotation.y;
  }
  // a building behind the platform, larger at the big stations
  line.at(s, (off + plW / 2 + (big ? 9 : 5)), o); const top = line.at(s, 0, {}).y + 0.9, bw = big ? 30 : line.kind === 'standard' ? 12 : 6, bd = big ? 12 : 6, bh = big ? 8 : 4.5;
  const b = new THREE.Group(); b.position.set(o.x, Math.min(top, heightAt(o.x, o.z) + 2) - 0.3, o.z); b.rotation.y = Math.atan2(o.tx, o.tz) + Math.PI / 2; g.add(b);
  box(b, bd, bh, bw, mat(big ? 0x9a4a3a : 0xc9b28a, 0.85), 0, bh / 2, 0);
  for(const sd of [-1, 1]){ const r = box(b, bd / 2 / Math.cos(0.6) + 0.5, 0.25, bw + 0.8, mat(0x4a4d52, 0.75), sd * bd / 4, bh + Math.tan(0.6) * bd / 4, 0); r.rotation.z = -sd * 0.6; }
  STATIONS.set(st.name, {st, line, s, x: line.at(s).x, y: line.at(s).y, z: line.at(s).z});
}
const label = (text, major) => {
  const c = document.createElement('canvas'), x = c.getContext('2d'); x.font = '600 30px system-ui, sans-serif'; const w = Math.ceil(x.measureText(text).width) + 28;
  c.width = w; c.height = 46; x.font = '600 30px system-ui, sans-serif'; x.fillStyle = 'rgba(12,22,30,0.78)'; x.beginPath(); x.roundRect ? x.roundRect(0, 0, w, 46, 12) : x.rect(0, 0, w, 46); x.fill();
  x.fillStyle = '#f4f8fa'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, 24);
  const t = new THREE.CanvasTexture(c), s = new THREE.Sprite(new THREE.SpriteMaterial({map: t, depthTest: false, transparent: true, fog: false}));
  s.userData = {aspect: w / 46, major}; s.renderOrder = 10; return s;
};

export const LINES = new Map();
export function buildRailway(net){
  const grp = new THREE.Group(), over = new THREE.Group(), labels = new THREE.Group(); scene.add(grp); scene.add(over); scene.add(labels);
  const byName = new Map(net.stations.map(s => [s.name, s]));
  const BIG = new Set(['Tidmouth', 'Knapford', 'Vicarstown', 'Wellsworth', 'Crovan\'s Gate', 'Barrow-in-Furness', 'Kirk Ronan', 'Peel Godred', 'Brendam Docks', 'Arlesburgh', 'Maron']);
  net.lines.forEach(d => {
    const line = new Line(d, net.tunnels); LINES.set(d.id, line);
    line.lanes.forEach(l => grp.add(trackMesh(line, l)));
    formation(line, grp); structures(line, grp);
    line.overview = overview(line, over);
    d.stops.forEach(n => { const st = byName.get(n); if(st) stationAt(st, line, grp, BIG.has(n) && !STATIONS.has(n)); });
  });
  STATIONS.forEach((S, name) => { const sp = label(name, BIG.has(name)); sp.position.set(S.x, S.y + 30, S.z); sp.userData.station = name; labels.add(sp); });
  // the overview lines show from afar, the track up close; labels keep a steady size on screen
  const tmp = new THREE.Vector3();
  return {grp, over, labels, update(camera){
    const d = view.dist; over.visible = d > 5000; grp.visible = d < 60000;
    const lod = d < 22000 ? 0 : d < 75000 ? 1 : 2;
    LINES.forEach(l => { if(!l.overview) return; const show = canon.era === 'RWS' || l.canon !== 'RWS'; l.overview.lods.forEach((m, k) => m.visible = show && k === lod); });
    labels.children.forEach(s => { const cd = camera.position.distanceTo(s.position); s.visible = s.userData.major || cd < 25000; const h = cd * 0.032; s.scale.set(h * s.userData.aspect, h, 1); s.position.y = STATIONS.get(s.userData.station).y + Math.max(6, cd * 0.025); });
  }};
}
