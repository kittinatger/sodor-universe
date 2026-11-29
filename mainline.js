// mainline.js: the Main Line's landmarks, after the Thomas wiki's route (The Main Line, Sam Wilkinson's map).
// The ground is shaped in index.html (MAINLINE: Gordon's Hill, the river valleys, Crosby Lake) and the deck
// of each bridge levelled there; this file builds the bridges themselves and everything beside the line:
//   Bertie's Bus Yard and Crosby Washdown beyond Knapford; Crosby Lake; the shed that once caught fire and
//   Jem Cole's Yard; the Sodor Suspension Bridge over the gorge of the Reagh (after Brunel's Clifton bridge);
//   Wellsworth Mail Depot and the Suddery Junction signal box; the summit board on Gordon's Hill; the Viaduct
//   over the Hawin Ab west of Cronk; the Sodor Ice Cream Factory; the bridge where Henry and Gordon met a
//   stray cow; the Sodor Refinery (sugar mill); Sodor Museum; the Big Dipper; the Difficult Bend boards;
//   Neville's Bridge; the Whispering Woods and Henry's Forest; the Timber Mill, an abandoned mine and Sodor
//   Flour Mills, north of Crovan's Gate. Each has a name on the map and a card when clicked.
// Loaded after crew.js and before world.js, so its buildings claim their ground before the towns.
(function(){
'use strict';
const K = window.SODOR_KIT, S = window.SODOR_STD, ML = typeof MAINLINE !== 'undefined' ? MAINLINE : null, line = LINES.main, VEH = window.SODOR_VEH;
if(!K || !S || !ML || !line || !line.real) return;
const t0 = performance.now();
const {mat, add, box, cylX, cylY, cylZ, glassMat} = K;
const M = METRE, V3 = THREE.Vector3, PI = Math.PI, TAU = PI * 2, R_ = line.real;
const H = (x, z) => heightAt(x, z);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
let seed = 5521; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const grp = new THREE.Group(); scene.add(grp);
const STEP = R_.len / (R_.n - 1);                                         // world units between samples

// ------------------------------------------------------------------ along the line
const jOf = km => clamp(Math.round(km * 1000 * M / STEP), 0, R_.n - 1), kmOf = j => j * STEP / M / 1000;
function frame(j, lat = 0){
  const a = Math.max(0, j - 1), b = Math.min(R_.n - 1, j + 1); let tx = R_.x[b] - R_.x[a], tz = R_.z[b] - R_.z[a]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
  const nx = tz, nz = -tx, p = new V3(R_.x[j] + nx * lat * M, 0, R_.z[j] + nz * lat * M);
  return {p, t: new V3(tx, 0, tz), n: new V3(nx, 0, nz), yaw: Math.atan2(tx, tz), y: R_.y[j], j};
}
// clear of the Main Line's own roads and sidings (track.js) and every other line
const SEGPTS = []; { const T = window.SODOR_TRACK; if(T) T.SEGS.forEach(s => s.pts && s.pts.forEach((p, i) => { if(i % 2 === 0) SEGPTS.push(p); })); }
const clearOfTrack = (x, z, r) => !K.nearTrack(x, z, r) && !SEGPTS.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < r * r);
const nearRiver = (x, z, r) => ML.RIVERS.some(rv => rv.path.some(q => { const w = mapToWorld(q[0], q[1]); return (w.x - x) ** 2 + (w.z - z) ** 2 < r * r; })) || (ML.lake && Math.hypot(ML.lake.x - x, ML.lake.z - z) < ML.lake.r + r);
// a place beside the line for a building w x d metres: the clearer, flatter side
function site(km, lat, w, d){
  const j = jOf(km); let best = null;
  for(const side of [1, -1]) for(const extra of [0, 15, 30, 50]){
    const f = frame(j, side * (lat + extra)), cs = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2], [0, 0]];
    let lo = Infinity, hi = -Infinity, ok = true;
    for(const [a, b] of cs){ const x = f.p.x + f.t.x * a * M + f.n.x * side * b * M, z = f.p.z + f.t.z * a * M + f.n.z * side * b * M, h = H(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); if(h < 1 * M) ok = false; }
    if(!ok || !clearOfTrack(f.p.x, f.p.z, (Math.max(w, d) / 2 + 6) * M) || nearRiver(f.p.x, f.p.z, Math.max(w, d) * 0.6 * M)) continue;
    const sc = (hi - lo) / M + extra * 0.05;
    if(!best || sc < best.sc) best = {sc, p: f.p, yaw: f.yaw - side * PI / 2, side, base: hi, j, t: f.t, n: f.n.clone().multiplyScalar(side)};
  }
  if(!best){ const f = frame(j, lat); best = {sc: 0, p: f.p, yaw: f.yaw - PI / 2, side: 1, base: H(f.p.x, f.p.z), j, t: f.t, n: f.n}; }
  K.clearArea(best.p.x, best.p.z, (Math.max(w, d) / 2 + 12) * M);
  return best;
}
// put a model (metres, its front +z towards the line) at a site
function place(g, s, bake = true, rot = 0){ if(bake) S.bakeVC(g); g.scale.setScalar(M); g.position.set(s.p.x, s.base - 0.2 * M, s.p.z); g.rotation.y = s.yaw + rot; grp.add(g); g.traverse(o => { if(o.isMesh){ o.castShadow = true; o.receiveShadow = true; } }); return g; }
// names on the map, and a card when clicked
const MARKS = [];
function landmark(name, kind, desc, obj, pos, km){
  const show = () => { const p = pos || new V3(); if(!pos) obj.getWorldPosition(p); openPanel(`The Main Line · ${kind}`, name, desc, `The Main Line · ${Math.round(km)} km from Tidmouth`); flyTo(p.x, p.y, p.z, 0.12, undefined, 1.05); };
  if(obj) obj.traverse(m => { if(m.isMesh){ m.userData.onPick = show; clickable.push(m); } });
  const p = pos || (() => { const q = new V3(); obj.getWorldPosition(q); return q; })(), y = Math.max(0, H(p.x, p.z));
  const label = makeLabelSprite(name); label.position.set(p.x, y + 2.8, p.z);
  label.userData = {type: 'landmark', aspect: label.scale.x / label.scale.y, major: false, baseY: Math.max(y, p.y || 0)}; scene.add(label); labels.push(label);
  MARKS.push({name, kind, km, show, p});
  return show;
}
const BRICK = () => mat(0x9a4a3a, 0.85), BRICK2 = () => mat(0x7e3a2e, 0.85), STONE = () => mat(0xb9a684, 0.85), DSTONE = () => mat(0x8f8068, 0.85), SLATE = () => mat(0x4a4d52, 0.75);
const STEEL = () => mat(0x5f6468, 0.55, 0.4), WOOD = () => mat(0x7a5a3a, 0.85), WHITE = () => mat(0xeeece4, 0.6), BLK = () => mat(0x161616, 0.8);
const signTex = (text, bg = '#1f3f6a', fg = '#f4f1e6', font = 'bold 48px Georgia') => K.canvasTex(512, 128, x => { x.fillStyle = bg; x.fillRect(0, 0, 512, 128); x.fillStyle = fg; x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 256, 66); });
const board = (g, text, w, h, x, y, z, ry = 0, bg, fg) => { const m = add(g, new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({map: signTex(text, bg, fg), roughness: 0.6, side: THREE.DoubleSide}), x, y, z); m.rotation.y = ry; return m; };
// a pitched roof over a w x d box whose walls are h high
function roofOn(g, w, d, h, m, pitch = 0.5){ for(const s of [-1, 1]){ const r = box(g, w + 0.8, 0.25, d / 2 / Math.cos(pitch) + 0.4, m, 0, h + Math.tan(pitch) * d / 4, s * d / 4); r.rotation.x = s * pitch; } }
function windows(g, w, d, rows, y0, dy, cols){ for(let r = 0; r < rows; r++) for(let k = 0; k < cols; k++){ const x = -w / 2 + (k + 0.5) * w / cols; add(g, new THREE.PlaneGeometry(1.2, 1.5), glassMat(), x, y0 + r * dy, d / 2 + 0.02); add(g, new THREE.PlaneGeometry(1.2, 1.5), glassMat(), x, y0 + r * dy, -d / 2 - 0.02).rotation.y = PI; } }

// ================================================================== Bertie's Bus Yard, beyond Knapford
{ const s = site(6.3, 55, 40, 30), g = new THREE.Group();
  box(g, 40, 0.2, 30, mat(0x55585c, 0.9), 0, 0.1, 0);
  box(g, 26, 8, 16, BRICK(), -4, 4, -6); roofOn(g, 26, 16, 8, SLATE(), 0.35);
  for(let k = 0; k < 3; k++){ box(g, 6, 5.5, 0.15, mat(0xc8c4b8, 0.6, 0.2), -12 + k * 8, 2.8, 2.05); for(let q = 0; q < 8; q++) box(g, 6, 0.06, 0.18, mat(0x9a968c, 0.6), -12 + k * 8, 0.6 + q * 0.65, 2.1); }
  board(g, "BERTIE'S BUS YARD", 12, 1.6, -4, 7, 2.15);
  cylY(g, 0.4, 0.4, 1.8, mat(0xc8262b, 0.5), 12, 0.9, 6, 10); box(g, 4, 0.3, 4, mat(0xeeeeee, 0.6), 12, 3.6, 6); for(const x of [10.5, 13.5]) cylY(g, 0.12, 0.12, 3.5, WHITE(), x, 1.75, 6, 6);
  place(g, s);
  if(VEH) [[0xc8262b, 4, 8], [0x2a6a4a, 12, -2]].forEach(([c, x, z]) => { const b = VEH.bus(c); b.scale.setScalar(M); const p = s.p.clone().addScaledVector(s.t, x * M * (s.side > 0 ? -1 : 1)).addScaledVector(s.n, -z * M); b.position.set(p.x, s.base, p.z); b.rotation.y = s.yaw + PI / 2; grp.add(b); });
  landmark("Bertie's Bus Yard", 'Bus garage', "Bertie's Bus Yard, beside the Main Line just beyond Knapford: the garage where Bertie and the island's buses are kept, cleaned and refuelled.", g, null, 6.3); }

// ================================================================== Crosby Washdown, on a siding off the Main Line
{ const km = 9.0, s = site(km, 26, 60, 18), j = jOf(km), side = s.side, pts = [];
  for(let k = -9; k <= 9; k++){ const f = frame(j + k * Math.round(6 * M / STEP), side * 8.5); pts.push(new V3(f.p.x, f.y, f.p.z)); }
  K.ribbon && K.ribbon(line, pts, 3.6);
  const g = new THREE.Group();
  for(let k = 0; k <= 6; k++) for(const x of [-3.2, 3.2]) box(g, 0.35, 6.5, 0.35, STEEL(), x, 3.25, -27 + k * 9);
  box(g, 7.6, 0.3, 56, mat(0x6a7078, 0.6, 0.3), 0, 6.7, 0); for(const x of [-3.3, 3.3]) box(g, 0.1, 2.5, 54, mat(0xa8b4bc, 0.4, 0.2), x, 5.2, 0);
  for(let k = 0; k < 6; k++){ cylZ(g, 0.12, 0.12, 52, mat(0x2a6ad8, 0.4), (k % 2 ? 2.9 : -2.9), 3 + Math.floor(k / 2) * 1.2, 0, 8); }
  for(let k = 0; k < 4; k++) for(const x of [-2.4, 2.4]) cylY(g, 0.55, 0.55, 3.2, mat(k % 2 ? 0x2a6ad8 : 0xc8262b, 0.7), x, 2.2, -12 + k * 8, 12);
  board(g, 'CROSBY WASHDOWN', 7, 1.0, 0, 7.6, 28.3);
  const f = frame(j, side * 8.5); s.p = f.p; s.base = f.y - 0.55 * M; s.yaw = f.yaw + PI;
  const gg = place(g, s); gg.position.y = f.y - 0.55 * M; gg.rotation.y = f.yaw;
  landmark('Crosby Washdown', 'Washdown', "Crosby Washdown, Sodor's main washdown, where the engines are cleaned and polished on a siding off the Main Line between Knapford and Crosby.", g, null, km); }

// ================================================================== Crosby Lake
{ const L = ML.lake;
  const water = new THREE.Mesh(new THREE.CircleGeometry(L.r, 40), new THREE.MeshStandardMaterial({color: 0x3f6f82, roughness: 0.12, metalness: 0.1}));
  water.rotation.x = -PI / 2; water.position.set(L.x, L.y, L.z); grp.add(water);
  for(let k = 0; k < 18; k++){ const a = rnd() * TAU, r = L.r * (0.75 + rnd() * 0.3), x = L.x + Math.cos(a) * r, z = L.z + Math.sin(a) * r; if(H(x, z) < L.y - 0.5 * M || H(x, z) > L.y + 2 * M) continue;
    for(let q = 0; q < 5; q++) add(grp, new THREE.CylinderGeometry(0.03 * M, 0.05 * M, 1.6 * M, 4), mat(0x6a7a3a, 0.9), x + (rnd() - 0.5) * 3 * M, L.y + 0.8 * M, z + (rnd() - 0.5) * 3 * M); }
  landmark('Crosby Lake', 'Lake', 'Crosby Lake lies beside the Main Line just beyond Crosby; Gordon once ran dry here and had to be refilled with buckets from the lake.', water, new V3(L.x, L.y, L.z), L.km); }

// ================================================================== the shed that once caught fire
{ const s = site(22.8, 38, 14, 9), g = new THREE.Group(), CH = mat(0x2a2420, 0.95), CH2 = mat(0x3a302a, 0.95);
  for(let k = 0; k <= 3; k++) for(const z of [-4, 4]) box(g, 0.4, 4.5 - (k === 2 ? 1.6 : 0), 0.4, CH, -6 + k * 4, (4.5 - (k === 2 ? 1.6 : 0)) / 2, z);
  box(g, 6, 0.2, 9, CH2, -3, 4.6, 0).rotation.z = 0.15; for(let k = 0; k < 5; k++) box(g, 0.25, 0.25, 9, CH, -6 + k * 1.6, 4.4 - k * 0.2, 0).rotation.z = 0.3 * (k % 2 ? 1 : -1);
  box(g, 12, 1.2, 0.3, CH2, 0, 0.6, -4); box(g, 0.3, 2.2, 9, CH2, -6, 1.1, 0); for(let k = 0; k < 6; k++) cylX(g, 0.2, 0.2, 2 + rnd() * 2, CH, (rnd() - 0.5) * 8, 0.2, (rnd() - 0.5) * 6, 6);
  place(g, s);
  landmark('The burnt shed', 'Ruin', 'The blackened remains of a lineside shed on the Main Line between Crosby and Wellsworth, which once caught fire.', g, null, 22.8); }

// ================================================================== Jem Cole's Yard
{ const s = site(24.4, 45, 36, 26), g = new THREE.Group();
  box(g, 36, 0.15, 26, mat(0x6a6458, 0.95), 0, 0.08, 0);
  box(g, 16, 6, 12, mat(0x6a7a6a, 0.6, 0.2), -8, 3, -5); roofOn(g, 16, 12, 6, mat(0x5a5d61, 0.6, 0.3), 0.25); box(g, 7, 4.5, 0.15, mat(0x3a3f44, 0.6), -8, 2.3, 1.1);
  board(g, "JEM COLE'S YARD", 9, 1.3, -8, 7.2, 1.2, 0, '#2f4a2f');
  for(let k = 0; k < 8; k++) box(g, 1 + rnd() * 2, 0.6 + rnd(), 1 + rnd() * 2, mat([0x6a4a3a, 0x5a5d61, 0x7a5a3a][k % 3], 0.8, 0.3), 8 + (rnd() - 0.5) * 8, 0.6, -6 + (rnd() - 0.5) * 6).rotation.y = rnd() * 3;
  for(let k = 0; k < 4; k++) cylY(g, 0.4, 0.4, 1.1, mat(0x2a4a7a, 0.6), 12 + k * 1.0, 0.55, 8, 10);
  box(g, 1.2, 9, 1.2, mat(0xe8a020, 0.5), 15, 4.5, -9); const jb = box(g, 0.6, 0.6, 9, mat(0xe8a020, 0.5), 15, 9.3, -5); jb.rotation.x = 0.25;
  for(const x of [-17.8, 17.8]) box(g, 0.08, 1.8, 26, mat(0x6a6d70, 0.5, 0.5), x, 0.9, 0); box(g, 36, 1.8, 0.08, mat(0x6a6d70, 0.5, 0.5), 0, 0.9, -12.9);
  place(g, s);
  landmark("Jem Cole's Yard", 'Repair yard', "Jem Cole's Yard, the repair yard run by Jem Cole just west of Wellsworth, where Elizabeth the vintage lorry was restored to perfect working order.", g, null, 24.4); }

// ================================================================== the bridges
const deckW = 10, spans = R_.spans || [];
const spanPt = (j, lat = 0, dy = 0) => { const f = frame(j, lat); return new V3(f.p.x, R_.y[j] - 0.55 * M + dy * M, f.p.z); };
function deckAlong(g, j0, j1, colDeck, girderH, colGirder){
  for(let j = j0; j < j1; j += 2){ const jb = Math.min(j1, j + 2), a = spanPt(j, 0, -0.9), b = spanPt(jb, 0, -0.9), m = a.clone().lerp(b, 0.5), L = a.distanceTo(b);
    const d = add(g, new THREE.BoxGeometry(deckW * M, 1.6 * M, L + 0.02 * M), colDeck, m.x, m.y, m.z); d.lookAt(b);
    for(const s of [-1, 1]){ const f = frame(j + 1, s * (deckW / 2 - 0.2)), o = new V3(f.p.x - R_.x[j + 1], 0, f.p.z - R_.z[j + 1]);
      const gd = add(g, new THREE.BoxGeometry(0.4 * M, girderH * M, L + 0.02 * M), colGirder, m.x + o.x, m.y + (girderH / 2 + 0.3) * M, m.z + o.z); gd.lookAt(b.x + o.x, b.y + (girderH / 2 + 0.3) * M, b.z + o.z); } }
}
const tube = (pts, r, m, g) => { const c = new THREE.CatmullRomCurve3(pts); const me = new THREE.Mesh(new THREE.TubeGeometry(c, pts.length * 3, r, 6, false), m); g.add(me); return me; };
const rodBetween = (g, a, b, r, m) => { const d = b.clone().sub(a), L = d.length(); const me = add(g, new THREE.CylinderGeometry(r, r, L, 5), m, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); me.quaternion.setFromUnitVectors(new V3(0, 1, 0), d.normalize()); return me; };
spans.forEach(sp => {
  if(sp.kind === 'vicarstown') return;                                   // built by vicarstown.js
  const g = new THREE.Group(); grp.add(g);
  const jc = sp.jc, hwJ = Math.round((sp.gorge || 200) * M / STEP);
  if(sp.kind === 'suspension'){
    // Clifton style: two tall stone pylons on the rims, chains slung between them and back to anchorages,
    // hangers down to a girder deck
    deckAlong(g, sp.j0, sp.j1, mat(0x4a4d52, 0.6, 0.3), 2.2, mat(0x2f3438, 0.5, 0.4));
    const jt = [jc - hwJ + 4, jc + hwJ - 4], topH = 36, chainY = j => R_.y[j] - 0.55 * M + 1.6 * M;
    jt.forEach(j => { const f = frame(j), base = Math.min(H(f.p.x, f.p.z), R_.y[j]) - 3 * M, deck = R_.y[j] - 0.55 * M, hh = (deck + topH * M - base) / M, tw = new THREE.Group();
      for(const s of [-1, 1]){ box(tw, 6.4, hh, 8, STONE(), s * (deckW / 2 + 3.4), hh / 2, 0); box(tw, 7.2, 1.2, 8.8, DSTONE(), s * (deckW / 2 + 3.4), hh - 0.6, 0); for(let k = 1; k < 5; k++) box(tw, 6.6, 0.4, 8.2, DSTONE(), s * (deckW / 2 + 3.4), hh * k / 5, 0); }
      box(tw, deckW + 13, 4.5, 8, STONE(), 0, hh - 4.8, 0); box(tw, deckW + 14, 1.0, 8.8, DSTONE(), 0, hh - 2.3, 0);
      const arch = add(tw, new THREE.TorusGeometry(deckW / 2 + 0.3, 0.9, 8, 18, PI), STONE(), 0, hh - 6, 0);
      S.bakeVC(tw); tw.scale.setScalar(M); tw.position.set(f.p.x, base, f.p.z); tw.rotation.y = f.yaw; g.add(tw); });
    for(const s of [-1, 1]) for(const off of [-0.35, 0.35]){
      const lat = s * (deckW / 2 + 3.4 + off), pts = [], tops = jt.map(j => { const f = frame(j, lat); return new V3(f.p.x, R_.y[j] - 0.55 * M + (topH - 1.2) * M, f.p.z); });
      const n = 24; for(let k = 0; k <= n; k++){ const f = k / n, j = Math.round(jt[0] + (jt[1] - jt[0]) * f), q = frame(j, lat); const sag = 1 - (2 * f - 1) ** 2; pts.push(new V3(q.p.x, tops[0].y + (tops[1].y - tops[0].y) * f - sag * (topH - 3) * M, q.p.z)); }
      tube(pts, 0.32 * M, mat(0x2a2e32, 0.5, 0.5), g);
      // back-stays down to the anchorages beyond each pylon
      [[jt[0], -1], [jt[1], 1]].forEach(([j, e]) => { const ja = j + e * Math.round(70 * M / STEP), fa = frame(clamp(ja, 0, R_.n - 1), lat), a = new V3(fa.p.x, H(fa.p.x, fa.p.z), fa.p.z), tp = tops[e < 0 ? 0 : 1];
        tube([tp, tp.clone().lerp(a, 0.5).add(new V3(0, -3 * M, 0)), a], 0.32 * M, mat(0x2a2e32, 0.5, 0.5), g); box(g, 4 * M, 2 * M, 4 * M, DSTONE(), a.x, a.y, a.z); });
      if(off < 0) for(let k = 1; k < n; k++){ const p = pts[k], f = k / n, j = Math.round(jt[0] + (jt[1] - jt[0]) * f), d = spanPt(j, lat, 0.4); if(p.y - d.y > 0.5 * M) rodBetween(g, p, d, 0.06 * M, mat(0x2a2e32, 0.5, 0.5)); }
    }
  } else if(sp.kind === 'viaduct'){
    // stone arches, two tracks wide, each pier down to the valley floor
    const bayJ = 4, bayL = bayJ * STEP / M;
    for(let j = sp.j0; j < sp.j1; j += bayJ){
      const jb = Math.min(sp.j1, j + bayJ), jm = Math.round((j + jb) / 2), f = frame(jm), deck = R_.y[jm] - 0.55 * M;
      let gmin = Infinity; for(let q = j; q <= jb; q++){ const ff = frame(q); gmin = Math.min(gmin, H(ff.p.x, ff.p.z)); }
      const hh = (deck - gmin) / M + 3, L = (jb - j) * STEP / M + 0.05;
      const sh = new THREE.Shape(); sh.moveTo(-L / 2, -hh); sh.lineTo(L / 2, -hh); sh.lineTo(L / 2, 0); sh.lineTo(-L / 2, 0); sh.closePath();
      const r = L / 2 - 1.6, spring = -Math.max(2.5, Math.min(hh - 3, 3 + r));
      if(hh - 3 > r + 4){ const hole = new THREE.Path(); hole.moveTo(-r, -hh + 1.2); hole.lineTo(r, -hh + 1.2); hole.lineTo(r, spring); hole.absarc(0, spring, r, 0, PI, false); hole.lineTo(-r, -hh + 1.2); sh.holes.push(hole); }
      const geo = new THREE.ExtrudeGeometry(sh, {depth: deckW, bevelEnabled: false, curveSegments: 10}); geo.translate(0, 0, -deckW / 2);
      const me = new THREE.Mesh(geo, STONE()); me.scale.setScalar(M); me.position.set(f.p.x, deck - 0.9 * M, f.p.z); me.rotation.y = f.yaw - PI / 2; me.castShadow = true; g.add(me);
      for(const s of [-1, 1]){ const pf = frame(jm, s * (deckW / 2 - 0.3)); const pa = add(g, new THREE.BoxGeometry(0.6 * M, 1.1 * M, (L + 0.1) * M), DSTONE(), pf.p.x, deck + 0.2 * M, pf.p.z); pa.rotation.y = f.yaw; }
    }
  } else if(sp.kind === 'girder'){
    deckAlong(g, sp.j0, sp.j1, mat(0x5a4a3a, 0.7), 1.8, mat(0x2a4a3a, 0.5, 0.3));
    [sp.j0, sp.j1].forEach(j => { const f = frame(j), deck = R_.y[j] - 0.55 * M, gb = H(f.p.x, f.p.z) - 4 * M, a = add(g, new THREE.BoxGeometry((deckW + 2) * M, deck - gb, 4 * M), STONE(), f.p.x, (deck + gb) / 2 - 0.8 * M, f.p.z); a.rotation.y = f.yaw; });
    // the stray cow, still grazing by the bridge
    const cf = frame(jc, 22), cow = new THREE.Group(), CW = mat(0xf2efe8, 0.8), CB = mat(0x1a1a1a, 0.8);
    box(cow, 0.9, 0.9, 1.9, CW, 0, 1.1, 0); box(cow, 0.92, 0.5, 0.7, CB, 0, 1.25, 0.2); box(cow, 0.5, 0.5, 0.6, CW, 0, 1.25, 1.2); box(cow, 0.42, 0.3, 0.3, mat(0xe8b0a0, 0.7), 0, 1.1, 1.5);
    for(const [x, z] of [[-0.3, 0.7], [0.3, 0.7], [-0.3, -0.7], [0.3, -0.7]]) box(cow, 0.18, 0.7, 0.18, CW, x, 0.35, z);
    S.bakeVC(cow); cow.scale.setScalar(M); cow.position.set(cf.p.x, H(cf.p.x, cf.p.z), cf.p.z); cow.rotation.y = cf.yaw + 2.2; grp.add(cow);
  } else if(sp.kind === 'dipper'){
    // a steel trestle under a deck that dips down into the valley and up again
    deckAlong(g, sp.j0, sp.j1, mat(0x4a4d52, 0.6, 0.3), 1.4, mat(0x6a2e22, 0.55, 0.3));
    for(let j = sp.j0 + 2; j < sp.j1 - 1; j += 2){
      const f = frame(j), deck = R_.y[j] - 0.55 * M - 1.7 * M, gb = H(f.p.x, f.p.z) - 1 * M; if(deck - gb < 2 * M) continue;
      const top = [-1, 1].map(s => { const q = frame(j, s * 3.6); return new V3(q.p.x, deck, q.p.z); }), bot = [-1, 1].map(s => { const q = frame(j, s * (3.6 + (deck - gb) / M * 0.12)); return new V3(q.p.x, gb, q.p.z); });
      const RO = mat(0x6a2e22, 0.55, 0.3);
      for(let s = 0; s < 2; s++) rodBetween(g, top[s], bot[s], 0.32 * M, RO);
      const nb = Math.max(1, Math.round((deck - gb) / M / 7));
      for(let k = 0; k < nb; k++){ const f0 = k / nb, f1 = (k + 1) / nb, a0 = top[0].clone().lerp(bot[0], f0), a1 = top[0].clone().lerp(bot[0], f1), b0 = top[1].clone().lerp(bot[1], f0), b1 = top[1].clone().lerp(bot[1], f1);
        rodBetween(g, a0, b1, 0.12 * M, RO); rodBetween(g, b0, a1, 0.12 * M, RO); rodBetween(g, a1, b1, 0.14 * M, RO); }
    }
  }
  sp.group = g;
  const mid = spanPt(jc, 0, 2);
  const DESC = {
    'Sodor Suspension Bridge': 'The Sodor Suspension Bridge proudly spans the gorge of the Reagh between Crosby and Wellsworth — one of the great landmarks of the island. It is based on Isambard Kingdom Brunel\'s Clifton Suspension Bridge: two tall stone pylons, the chains slung between them, and the deck hung beneath.',
    'The Viaduct': 'The Viaduct is the big two-track stone viaduct that carries the Main Line over the Hawin Ab, west of Cronk — where, the story goes, Gordon lost his dome in the wind.',
    'The Stray Cow Bridge': 'The little bridge over a stream beyond Balladrine where Henry and Gordon came across a stray cow on the line. A cow still grazes beside it.',
    'The Big Dipper': 'The Big Dipper: the steel viaduct beyond Kellsthorpe Road whose deck dips down into the valley and climbs out again.'};
  landmark(sp.name, sp.kind === 'suspension' ? 'Suspension bridge' : sp.kind === 'viaduct' ? 'Viaduct' : 'Bridge', DESC[sp.name] || sp.name, g, mid, sp.km);
});

// ================================================================== the rivers in their valleys
ML.RIVERS.forEach(rv => {
  const pos = [], idx = []; let n = 0;
  rv.path.forEach((q, i) => { const w = mapToWorld(q[0], q[1]); const y = Math.max(rv.bed[i] + 1.4 * M, 0.2 * M);
    const a = rv.path[Math.max(0, i - 1)], b = rv.path[Math.min(rv.path.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    const half = rv.wid * (i >= rv.ic ? 1 + (i - rv.ic) * 0.01 : Math.max(0.3, 1 - (rv.ic - i) / rv.ic * 0.7)) / 2 * M;
    pos.push(w.x + dy / l * half, y, w.z - dx / l * half, w.x - dy / l * half, y, w.z + dx / l * half); if(i){ const k = (i - 1) * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } n++; });
  const gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gm.setIndex(idx); gm.computeVertexNormals();
  grp.add(new THREE.Mesh(gm, new THREE.MeshStandardMaterial({color: 0x3f7086, roughness: 0.15, metalness: 0.1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2})));
});

// ================================================================== Wellsworth Mail Depot and the Suddery Junction signal box
{ const s = site(30.9, 45, 44, 22), g = new THREE.Group();
  box(g, 44, 0.2, 22, mat(0x55585c, 0.9), 0, 0.1, 0); box(g, 34, 8, 14, BRICK(), -2, 4, -3); roofOn(g, 34, 14, 8, SLATE(), 0.3); windows(g, 34, 14, 2, 2.5, 3.2, 8);
  box(g, 34, 1.2, 4, mat(0x8a857c, 0.85), -2, 0.6, 6); for(let k = 0; k < 4; k++) box(g, 4, 3.6, 0.15, mat(0xc8262b, 0.6), -14 + k * 8, 2.6, 4.05);
  board(g, 'WELLSWORTH MAIL DEPOT', 14, 1.5, -2, 6.4, 4.1, 0, '#a01e22', '#f6d860');
  place(g, s);
  if(VEH) for(let k = 0; k < 3; k++){ const v = VEH.van(0xc8262b); v.scale.setScalar(M); const p = s.p.clone().addScaledVector(s.t, (-8 + k * 6) * M).addScaledVector(s.n, 8 * M); v.position.set(p.x, s.base, p.z); v.rotation.y = s.yaw; grp.add(v); }
  landmark('Wellsworth Mail Depot', 'Mail depot', "Wellsworth Mail Depot, beside the Main Line at Wellsworth, where the mail is sorted and loaded onto the trains — Percy's night mail among them.", g, null, 30.9); }
{ const B = LINES.brendam && LINES.brendam.real;
  if(B){ let k = 0; for(; k < B.n; k++){ let dm = Infinity; for(let j = 0; j < R_.n; j += 3) dm = Math.min(dm, (R_.x[j] - B.x[k]) ** 2 + (R_.z[j] - B.z[k]) ** 2); if(Math.sqrt(dm) > 22 * M) break; }
    k = Math.min(B.n - 2, k); const tx = B.x[k + 1] - B.x[k], tz = B.z[k + 1] - B.z[k], tl = Math.hypot(tx, tz) || 1, nx = tz / tl, nz = -tx / tl;
    const g = new THREE.Group(); box(g, 6, 3.5, 4, BRICK(), 0, 1.75, 0); box(g, 6.4, 3.0, 4.4, mat(0x2f4a2f, 0.6), 0, 5, 0); add(g, new THREE.PlaneGeometry(5.6, 1.6), glassMat(), 0, 5.2, 2.22); add(g, new THREE.PlaneGeometry(5.6, 1.6), glassMat(), 0, 5.2, -2.22).rotation.y = PI;
    roofOn(g, 6.4, 4.4, 6.5, SLATE(), 0.55); board(g, 'SUDDERY JUNCTION', 5.5, 0.7, 0, 3.9, 2.25, 0, '#f4f1e6', '#1a1a1a');
    for(let q = 0; q < 6; q++) box(g, 1.6, 0.18, 0.45, WOOD(), 4, 0.3 + q * 0.6, -1.2 + q * 0.42);
    S.bakeVC(g); g.scale.setScalar(M); const p = new V3(B.x[k] + nx * 14 * M, 0, B.z[k] + nz * 14 * M); g.position.set(p.x, H(p.x, p.z), p.z); g.rotation.y = Math.atan2(-nx, -nz); grp.add(g); K.clearArea(p.x, p.z, 10 * M);
    landmark('Suddery Junction', 'Junction', "Suddery Junction — Edward's Junction — near Wellsworth, where the Brendam Branch Line leaves the Main Line for Suddery and Brendam. The signalbox here controls the way on and off the branch.", g, null, 30.6); } }

// ================================================================== Gordon's Hill
{ const top = frame(jOf(ML.hill.kP), -7), foot = frame(jOf(ML.hill.kW + 0.4), 6), g = new THREE.Group();
  cylY(g, 0.12, 0.12, 4, WHITE(), 0, 2, 0, 6); board(g, "GORDON'S HILL — SUMMIT", 6, 1.2, 0, 4.2, 0.1, 0, '#1a1a1a', '#f4f1e6');
  S.bakeVC(g); g.scale.setScalar(M); g.position.set(top.p.x, H(top.p.x, top.p.z), top.p.z); g.rotation.y = top.yaw + PI / 2; grp.add(g);
  const gp = new THREE.Group(); cylY(gp, 0.1, 0.1, 2, WHITE(), 0, 1, 0, 6); const arm = box(gp, 1.4, 0.25, 0.08, WHITE(), 0.6, 1.9, 0); arm.rotation.z = 0.5; board(gp, '1 in 40', 1.4, 0.4, 0.5, 1.5, 0.06, 0, '#f4f1e6', '#1a1a1a');
  S.bakeVC(gp); gp.scale.setScalar(M); gp.position.set(foot.p.x, H(foot.p.x, foot.p.z), foot.p.z); gp.rotation.y = foot.yaw - PI / 2; grp.add(gp);
  landmark("Gordon's Hill", 'Steep grade', "Gordon's Hill is the steep climb on the Main Line out of Wellsworth towards Maron — 1 in 40 up from Wellsworth, easing gently down the far side. It got its name after Gordon stalled on it with a goods train, and Edward had to come and push.", g, null, ML.hill.kP); }

// ================================================================== the Sodor Ice Cream Factory
{ const km = 57.2, s = site(km, 50, 48, 26), g = new THREE.Group(), PK = mat(0xf2b8c8, 0.6), CR = mat(0xf6ecd8, 0.6);
  box(g, 40, 10, 18, CR, 0, 5, -3); box(g, 40, 1.2, 18.4, PK, 0, 10.4, -3); windows(g, 40, 18, 2, 3, 3.6, 10);
  box(g, 40, 1.1, 5, mat(0x9a948a, 0.85), 0, 0.55, 8.5); for(let k = 0; k < 3; k++) box(g, 4.5, 4, 0.2, PK, -12 + k * 12, 2.6, 6.1);
  // the giant ice cream on the roof
  add(g, new THREE.ConeGeometry(2.2, 6, 16), mat(0xd8a050, 0.7), 10, 14.2, -3).rotation.x = PI;
  for(const [c, y] of [[0xf6d8e0, 17.6], [0x8a5030, 19.2], [0xfff2d8, 20.6]]) add(g, new THREE.SphereGeometry(2.3 - (y - 17.6) * 0.3, 16, 12), mat(c, 0.6), 10, y, -3);
  add(g, new THREE.SphereGeometry(0.5, 10, 8), mat(0xc8262b, 0.5), 10, 22, -3);
  board(g, 'SODOR ICE CREAM FACTORY', 16, 2, -6, 8, 6.05, 0, '#f2b8c8', '#6a2a3a');
  place(g, s);
  landmark('Sodor Ice Cream Factory', 'Factory', "The Sodor Ice Cream Factory, beside the Main Line south-east of Killdane, where all the island's ice cream is made — strawberry, chocolate and vanilla among them. Its platform by the line takes in supplies and loads the special vans the engines deliver round Sodor.", g, null, km); }

// ================================================================== the Sodor Refinery (sugar mill)
{ const km = 67.6, s = site(km, 55, 50, 30), g = new THREE.Group();
  box(g, 30, 16, 18, BRICK2(), -6, 8, -4); roofOn(g, 30, 18, 16, SLATE(), 0.3); windows(g, 30, 18, 3, 3, 4.5, 8);
  for(let k = 0; k < 3; k++){ cylY(g, 3.4, 3.4, 18, mat(0xdcd8cc, 0.6, 0.2), 14 + (k % 2) * 7, 9, -10 + k * 7, 18); add(g, new THREE.ConeGeometry(3.5, 2.5, 18), mat(0xb8b4aa, 0.6), 14 + (k % 2) * 7, 19.2, -10 + k * 7); }
  cylY(g, 1.6, 2.2, 34, BRICK2(), -20, 17, -10, 14); cylY(g, 1.7, 1.7, 1.2, mat(0x3a3a3a, 0.8), -20, 34, -10, 14);
  for(let k = 0; k < 3; k++){ cylZ(g, 1.5, 1.5, 9, mat(0xeeeeee, 0.5, 0.2), -10 + k * 10, 2.2, 10, 16); box(g, 2.2, 0.5, 9.5, BLK(), -10 + k * 10, 0.6, 10); }
  board(g, 'SODOR REFINERY', 12, 1.6, -6, 13, 5.05, 0, '#3a2a1a', '#f6e8c8');
  place(g, s);
  landmark('Sodor Refinery', 'Sugar mill', 'The Sodor Refinery — the Sodor Sugar Mill — beside the Main Line south-east of Kellaby, whose sugar goes out in tank wagons.', g, null, km); }

// ================================================================== Sodor Museum, with a dinosaur outside
{ const km = 79.4, s = site(km, 60, 46, 34), g = new THREE.Group(), PS = mat(0xe2dccc, 0.7);
  box(g, 36, 12, 20, PS, 0, 6, -6); box(g, 37, 1.2, 21, mat(0xc8c2b2, 0.7), 0, 12.6, -6);
  for(let k = 0; k < 6; k++) cylY(g, 0.7, 0.8, 10, PS, -10 + k * 4, 5.6, 6, 14);
  box(g, 24, 0.8, 7, PS, 0, 11, 6); { const tri = new THREE.Shape(); tri.moveTo(-12.5, 0); tri.lineTo(12.5, 0); tri.lineTo(0, 3.4); tri.closePath(); const pg = new THREE.ExtrudeGeometry(tri, {depth: 6.6, bevelEnabled: false}); pg.translate(0, 0, -3.3); add(g, pg, PS, 0, 11.4, 6); }
  for(let k = 0; k < 4; k++) box(g, 26 - k * 2, 0.4, 2, PS, 0, 0.2 + k * 0.4, 10 - k * 0.6);
  windows(g, 36, 20, 2, 3.5, 4.5, 7);
  board(g, 'SODOR MUSEUM', 10, 1.4, 0, 11.6, 9.55, 0, '#e2dccc', '#3a3020');
  // the dinosaur skeleton on the lawn
  const BN = mat(0xf2ecd8, 0.7), dx = 12, dz = 16;
  for(let k = 0; k < 14; k++){ const x = dx - 6 + k * 0.9, y = 4.2 + Math.sin(k / 13 * PI) * 1.4 - (k > 10 ? (k - 10) * 0.6 : 0); add(g, new THREE.SphereGeometry(0.35, 8, 6), BN, x, y, dz); if(k > 2 && k < 10) add(g, new THREE.TorusGeometry(0.9, 0.08, 4, 10, PI), BN, x, y - 0.8, dz).rotation.y = PI / 2; }
  box(g, 1.4, 0.8, 0.7, BN, dx + 7, 4.6, dz); for(const x of [dx - 3, dx + 2]) for(const z of [-0.5, 0.5]) box(g, 0.25, 3.8, 0.25, BN, x, 1.9, dz + z);
  for(let k = 0; k < 8; k++) add(g, new THREE.SphereGeometry(0.25 - k * 0.02, 6, 5), BN, dx - 6.5 - k * 0.8, 4.0 - k * 0.35, dz);
  place(g, s);
  landmark('Sodor Museum', 'Museum', "Sodor Museum, beside the Main Line west of Kellsthorpe Road, full of Sudrian treasures — including the dinosaur skeleton that Rheneas once helped to bring in.", g, null, km); }

// ================================================================== the Difficult Bend
{ let best = null; const j0 = jOf(85), j1 = jOf(96), w = Math.round(300 * M / STEP);
  for(let j = j0 + w; j < j1 - w; j += 4){ const a = frame(j - w), b = frame(j + w), turn = Math.abs(Math.atan2(a.t.x * b.t.z - a.t.z * b.t.x, a.t.x * b.t.x + a.t.z * b.t.z)); if(!best || turn > best.turn) best = {j, turn}; }
  if(best){ [-1, 1].forEach(e => { const f = frame(clamp(best.j + e * Math.round(450 * M / STEP), 0, R_.n - 1), e * 7), g = new THREE.Group();
      cylY(g, 0.1, 0.1, 3, WHITE(), 0, 1.5, 0, 6); board(g, 'DIFFICULT BEND — GO SLOWLY', 4.6, 1.1, 0, 3.4, 0.08, 0, '#f2c419', '#1a1a1a');
      S.bakeVC(g); g.scale.setScalar(M); g.position.set(f.p.x, H(f.p.x, f.p.z), f.p.z); g.rotation.y = f.yaw + (e > 0 ? PI : 0); grp.add(g); if(e < 0) best.g = g; });
    landmark('The Difficult Bend', 'Curves', "The Difficult Bend: a stretch of particularly winding track near Kellsthorpe Road, with a sign warning engines to go slowly. Thomas once took it too fast without Annie and Clarabel to remind him, and came off the rails.", best.g, null, kmOf(best.j)); } }

// ================================================================== north of Crovan's Gate: the Timber Mill, an old mine, Sodor Flour Mills
{ const km = 104.8, s = site(km, 55, 44, 30), g = new THREE.Group();
  box(g, 30, 7, 14, WOOD(), -4, 3.5, -4); roofOn(g, 30, 14, 7, mat(0x5a524a, 0.85), 0.35); box(g, 30, 3, 0.2, mat(0x5a4030, 0.9), -4, 1.5, 3.1);
  cylY(g, 0.6, 0.8, 14, BLK(), 8, 7, -8, 10);
  for(let k = 0; k < 4; k++) for(let q = 0; q < 6 - k; q++) cylZ(g, 0.5, 0.5, 9, mat([0x7a5a38, 0x6a4a2e][q % 2], 0.85), 12 + q * 1.0 + k * 0.5, 0.5 + k * 0.9, 8, 10);
  for(let k = 0; k < 6; k++) box(g, 5, 0.15, 0.6, mat(0xc8a878, 0.85), -12, 0.2 + k * 0.16, 8 + (k % 3) * 0.7);
  board(g, 'TIMBER MILL', 7, 1.1, -4, 6.2, 3.25, 0, '#3a2a1a', '#f6e8c8');
  place(g, s);
  landmark('The Timber Mill', 'Sawmill', 'The Timber Mill on the Main Line north of Crovan\'s Gate, sawing the logs from Henry\'s Forest and the Whispering Woods.', g, null, km); }
{ const km = 108.6, s = site(km, 90, 40, 34), g = new THREE.Group(), RU = mat(0x6a4a32, 0.8, 0.3), ST = mat(0x8a8274, 0.9);
  // the headframe, its wheel, the ruined engine house and its chimney, the spoil heap
  for(const [x, z] of [[-2, -2], [2, -2], [2, 2], [-2, 2]]) box(g, 0.5, 16, 0.5, RU, x * 0.7, 8, z * 0.7);
  for(let k = 1; k < 5; k++) box(g, 3.4, 0.25, 3.4, RU, 0, k * 3.6, 0); for(const s2 of [-1, 1]) box(g, 0.4, 0.4, 9, RU, s2 * 1.4, 10, -4).rotation.x = 0.9;
  add(g, new THREE.TorusGeometry(1.6, 0.18, 6, 18), RU, 0, 16.4, 0).rotation.y = PI / 2;
  box(g, 9, 9, 7, ST, -9, 4.5, 0); box(g, 9.4, 0.8, 1, ST, -9, 9.2, -3.2); for(const x of [-11.5, -6.5]) add(g, new THREE.PlaneGeometry(1.4, 3), BLK(), x, 5, 3.52);
  cylY(g, 1.0, 1.3, 18, ST, -14, 9, 2, 12);
  add(g, new THREE.ConeGeometry(11, 7, 12), mat(0x4a4038, 0.95), 10, 3, 6);
  place(g, s);
  landmark('The abandoned mine', 'Disused mine', 'An abandoned mine beside the Main Line north of Crovan\'s Gate: the rusting headframe, the roofless engine house and the old spoil heap.', g, null, km); }
{ const km = 112.0, s = site(km, 30, 56, 34), g = new THREE.Group(), FL = mat(0xe8e2d4, 0.85);
  box(g, 26, 22, 18, BRICK(), -10, 11, -8); roofOn(g, 26, 18, 22, SLATE(), 0.25); windows(g, 26, 18, 5, 3, 4, 7);
  for(let k = 0; k < 4; k++){ cylY(g, 3.0, 3.0, 20, FL, 8 + (k % 2) * 6.6, 10, -14 + Math.floor(k / 2) * 6.6, 18); add(g, new THREE.ConeGeometry(3.1, 2.4, 18), mat(0xc8c2b4, 0.7), 8 + (k % 2) * 6.6, 21.2, -14 + Math.floor(k / 2) * 6.6); }
  // the overhead chutes reaching out over the siding by the line
  for(let k = 0; k < 3; k++){ box(g, 2.2, 2.2, 13, FL, -18 + k * 8, 13, 4).rotation.x = -0.3; cylY(g, 0.5, 0.35, 3, mat(0xb8b2a4, 0.7), -18 + k * 8, 9.2, 10.3, 10); box(g, 0.4, 13, 0.4, STEEL(), -18 + k * 8 + 1.4, 6.5, 9); }
  for(let k = 0; k < 8; k++) add(g, new THREE.SphereGeometry(1.2 + rnd(), 8, 6), mat(0xf4f0e6, 0.95), -25 + rnd() * 30, 0.3, 6 + rnd() * 4);
  board(g, 'SODOR FLOUR MILLS', 14, 1.8, -10, 19, 1.05, 0, '#e8e2d4', '#5a3a2a');
  const gg = place(g, s);
  // the siding under the chutes
  { const j = s.j, pts = []; for(let k = -8; k <= 8; k++){ const f = frame(j + k * Math.round(6 * M / STEP), s.side * 11.5); pts.push(new V3(f.p.x, f.y, f.p.z)); } K.ribbon && K.ribbon(line, pts, 3.6); }
  landmark('Sodor Flour Mills', 'Flour mill', 'Sodor Flour Mills, run by "Dusty" Dave, beside the Main Line north of Crovan\'s Gate. Overhead chutes from the mill fill the trucks on the siding with flour — Thomas once covered himself in it to scare Diesel.', g, null, km); }

// ================================================================== after the towns are built: Neville's Bridge and the woods
let READY = false;
function later(){
  READY = true;
  const W = window.SODOR_WORLD;
  // Neville's Bridge: the road bridge over the Main Line about three miles north-east of Crovan's Gate
  const want = 102.6;
  let nb = null; (W.crossings || []).forEach(c => { if(c.line !== line || c.kind !== 'over') return; const km = c.u * R_.len / M / 1000; if(Math.abs(km - want) < 4 && (!nb || Math.abs(km - want) < Math.abs(nb.km - want))) nb = {c, km}; });
  if(nb){ landmark("Neville's Bridge", 'Bridge', "Neville's Bridge carries the way over the Main Line about three miles north-east of Crovan's Gate. It got its name after Neville crashed through the barriers when it was broken and almost fell off the end.", null, new V3(nb.c.x, nb.c.ty + 6 * M, nb.c.z), nb.km); }
  else {
    // no road crosses here: an overbridge of its own, stone abutments and a girder span
    const j = jOf(want), f = frame(j), deck = R_.y[j] + 6.5 * M, g = new THREE.Group();
    const a = add(g, new THREE.BoxGeometry(12 * M, 1.2 * M, 26 * M), mat(0x5a5d61, 0.6, 0.3), f.p.x, deck, f.p.z); a.rotation.y = f.yaw + PI / 2;
    for(const s of [-1, 1]){ const q = frame(j, s * 9), ab = add(g, new THREE.BoxGeometry(12 * M, deck - H(q.p.x, q.p.z) + 2 * M, 4 * M), STONE(), q.p.x, (deck + H(q.p.x, q.p.z)) / 2 - 1 * M, q.p.z); ab.rotation.y = f.yaw + PI / 2;
      const rl = add(g, new THREE.BoxGeometry(0.3 * M, 1.2 * M, 26 * M), STONE(), f.p.x + f.t.x * s * 5.8 * M, deck + 1.1 * M, f.p.z + f.t.z * s * 5.8 * M); rl.rotation.y = f.yaw + PI / 2; }
    grp.add(g); landmark("Neville's Bridge", 'Bridge', "Neville's Bridge, over the Main Line about three miles north-east of Crovan's Gate. It got its name after Neville crashed through the barriers when it was broken and almost fell off the end.", g, new V3(f.p.x, deck, f.p.z), want);
  }
  // the Whispering Woods and Henry's Forest on either side of the line
  const woods = [{name: 'The Whispering Woods', km0: 99.8, km1: 104.2, desc: "The Whispering Woods, beside the Main Line north of Crovan's Gate, where the schoolchildren have their summer picnic and country shows are held. Lady Hatt once admired the bluebells here."},
                 {name: "Henry's Forest", km0: 105.6, km1: 111.2, desc: "Henry's Forest: the wooded hillside by the Main Line that Henry loves best, having helped to plant many of its trees. When a storm brought trees down, Henry helped to clear and replant it."}];
  const trees = [];
  woods.forEach(wd => {
    for(let j = jOf(wd.km0); j < jOf(wd.km1); j += 3) for(const s of [-1, 1]) for(let q = 0; q < 4; q++){
      const lat = s * (28 + rnd() * 420), f = frame(j, lat), x = f.p.x + (rnd() - 0.5) * 14 * M, z = f.p.z + (rnd() - 0.5) * 14 * M, h = H(x, z);
      if(h < 2 * M || !clearOfTrack(x, z, 18 * M) || (W.roadClear && W.roadClear(x, z) < 10 * M) || K.inClearZone(x, z)) continue;
      if((W.towns || []).some(t => Math.hypot(t.x - x, t.z - z) < t.R)) continue;
      trees.push({x, y: h, z, s: 12 + rnd() * 12, c: rnd(), conifer: rnd() < 0.45});
    }
    const mid = frame(jOf((wd.km0 + wd.km1) / 2), 120);
    landmark(wd.name, 'Woodland', wd.desc, null, new V3(mid.p.x, H(mid.p.x, mid.p.z) + 15 * M, mid.p.z), (wd.km0 + wd.km1) / 2);
  });
  const make = (geo, col, list) => { const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({color: 0xffffff, roughness: 0.9, flatShading: true}), Math.max(1, list.length)); im.count = list.length; im.castShadow = true; grp.add(im); return [im, col]; };
  const dec = trees.filter(t => !t.conifer), con = trees.filter(t => t.conifer);
  const parts = [[make(new THREE.CylinderGeometry(0.04, 0.06, 0.5, 6).translate(0, 0.25, 0), 0x5a4030, trees), trees, 1],
                 [make(new THREE.IcosahedronGeometry(0.32, 1).translate(0, 0.66, 0), 0x3f6a2e, dec), dec, 1],
                 [make(new THREE.ConeGeometry(0.24, 0.8, 8).translate(0, 0.62, 0), 0x2a4a2e, con), con, 1]];
  const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), sc = new V3(), cc = new THREE.Color();
  parts.forEach(([[im, col], list]) => { list.forEach((t, k) => { m4.compose(new V3(t.x, t.y - 0.3 * M, t.z), qq.setFromAxisAngle(new V3(0, 1, 0), t.c * 6), sc.setScalar(t.s * M)); im.setMatrixAt(k, m4); im.setColorAt(k, cc.setHex(col).multiplyScalar(0.75 + t.c * 0.5)); });
    im.instanceMatrix.needsUpdate = true; if(im.instanceColor) im.instanceColor.needsUpdate = true; });
  console.log(`Main Line: ${MARKS.length} landmarks, ${trees.length} trees in the Whispering Woods and Henry's Forest`);
}
frameHooks.push(() => {
  if(!READY && window.SODOR_WORLD && window.SODOR_LIFE) later();
  grp.visible = camDist < 16;
});
window.SODOR_MAINLINE = {MARKS, spans, show: name => { const m = MARKS.find(x => x.name === name); if(m) m.show(); }};
console.log(`Main Line landmarks built in ${Math.round(performance.now() - t0)} ms`);
})();
