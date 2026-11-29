// misty.js: Misty Island, a couple of miles off Sodor's south coast (the island itself is raised in
// index.html; region 4). After the Thomas wiki: the Misty Island Logging Railway runs from sidings on the
// Brendam peninsula through the Misty Island Tunnel under the sea, to the Logging Station with its sawmill,
// Ol' Wheezy the log loader and Hee-Haw the steam donkey; across Echo Valley's little bridge below its
// waterfall, through the Hollow Tree Tunnel, over the Shake Shake Bridge across the Logging Pond to the
// Logging Camp, and on to Misty Island Harbour with its small wooden lighthouse and the log barge. The
// island is thick with tall Jobi trees and, as its name says, often wrapped in mist.
// Bash, Dash and Ferdinand, the Logging Locos, work the line: Dash takes Jobi logs through the tunnel to
// Sodor, Bash brings them down from the Logging Camp to the Logging Station, Ferdinand runs between the
// Camp and the Harbour. Loaded after nwr.js and cfr.js.
(function(){
'use strict';
const K = window.SODOR_KIT, S = window.SODOR_STD, NWR = window.SODOR_NWR, line = LINES.misty;
if(!K || !S || !NWR || !line || !line.real) return;
const t0 = performance.now();
const {mat, add, box, cylX, cylY, cylZ, glassMat} = K;
const M = METRE, V3 = THREE.Vector3, PI = Math.PI, TAU = PI * 2, R_ = line.real;
const H = (x, z) => heightAt(x, z);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
let seed = 9731; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const stn = n => STATIONS.find(s => s.name === n);
const hm = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const tod = () => ((simTime % 1440) + 1440) % 1440, dayIdx = () => ((Math.floor(simTime / 1440) % 7) + 7) % 7;

// ------------------------------------------------------------------ the line's own frame
const _p = new V3(), _d = new V3();
function onLine(u, along = 0, lat = 0){
  const uu = clamp(u + along * M / R_.len, 0, 1); realAt(line, uu, _p); realDir(line, uu, _d); _d.y = 0; _d.normalize();
  const n = new V3(_d.z, 0, -_d.x), p = _p.clone().addScaledVector(n, lat * M);
  return {p, t: _d.clone(), n, yaw: Math.atan2(_d.x, _d.z), ty: _p.y, u: uu};
}
function uNear(x, z){ let b = 0, bd = Infinity; for(let j = 0; j < R_.n; j++){ const d = (R_.x[j] - x) ** 2 + (R_.z[j] - z) ** 2; if(d < bd){ bd = d; b = j; } } return b / (R_.n - 1); }
const pxW = (u, v) => { const cr = Math.cos(MISTY.rot), sr = Math.sin(MISTY.rot); return mapToWorld(MISTY.cx + u * cr - v * sr, MISTY.cy + u * sr + v * cr); };
const isle = new THREE.Group(); scene.add(isle);
// put a model (metres) at a place beside the line, on the ground, turned with the line
function put(g, at, rot = 0, sink = 0.15, bake = true){ if(bake) S.bakeVC(g); g.scale.setScalar(M); g.position.set(at.p.x, H(at.p.x, at.p.z) - sink * M, at.p.z); g.rotation.y = at.yaw + rot; isle.add(g); return g; }
const at = (x, z, yaw = 0) => ({p: new V3(x, 0, z), yaw});
const face = (g, r, f, x, y, z, ry = 0) => { const me = add(g, new THREE.CircleGeometry(r, 26), K.faceMat(f), x, y, z); me.rotation.y = ry; return me; };
const WOOD = () => mat(0x7a5a3a, 0.85), DWOOD = () => mat(0x5a4030, 0.9), LWOOD = () => mat(0x9a7a52, 0.85), BLK = () => mat(0x161616, 0.8), ROOFM = () => mat(0x4a4038, 0.85);
const uOf = n => { const s = stn(n); return s ? s.trackU : 0; };
const clearings = [];
const clear = (p, r) => { clearings.push({x: p.x, z: p.z, r: r * M}); K.clearArea(p.x, p.z, r * M); };

// a log cabin: walls of logs, a shingle roof, a door and a window or two
function cabin(w, d, hgt, roofCol){
  const g = new THREE.Group();
  for(let k = 0; k < Math.round(hgt / 0.45); k++){ const y = 0.25 + k * 0.45; for(const s of [-1, 1]){ cylZ(g, 0.24, 0.24, d + 0.5, k % 2 ? WOOD() : DWOOD(), s * w / 2, y, 0, 7); } cylX(g, 0.24, 0.24, w + 0.5, k % 2 ? DWOOD() : WOOD(), 0, y + 0.22, d / 2); cylX(g, 0.24, 0.24, w + 0.5, k % 2 ? DWOOD() : WOOD(), 0, y + 0.22, -d / 2); }
  for(const s of [-1, 1]){ const r = box(g, w + 1.2, 0.18, d * 0.62, mat(roofCol || 0x4a4038, 0.85), 0, hgt + d * 0.2, s * d * 0.26); r.rotation.x = s * 0.62; }
  box(g, 1.0, 1.9, 0.1, DWOOD(), 0, 0.95, d / 2 + 0.25); add(g, new THREE.PlaneGeometry(0.8, 0.7), glassMat(), w / 2 + 0.26, 1.6, 0).rotation.y = PI / 2;
  cylY(g, 0.35, 0.4, 2.2, mat(0x6a6460, 0.9), -w / 2 + 0.6, hgt + 1.4, -d / 4, 8);
  return g;
}

// ================================================================== the Logging Station
const LS = onLine(uOf('Logging Station'));
clear(LS.p, 150);
{ // the sawmill: an open-fronted timber shed, the saw, a log deck and a slab pile
  const g = new THREE.Group();
  for(let k = 0; k <= 5; k++) for(const s of [-1, 1]) box(g, 0.45, 7, 0.45, DWOOD(), -15 + k * 6, 3.5, s * 6);
  for(const s of [-1, 1]){ const r = box(g, 32, 0.25, 7.4, mat(0x5a524a, 0.85), 0, 8.3, s * 3.2); r.rotation.x = s * 0.32; }
  box(g, 31, 3.0, 0.3, LWOOD(), 0, 1.6, -6); box(g, 0.3, 7, 12, LWOOD(), -15.2, 3.5, 0); box(g, 0.3, 7, 12, LWOOD(), 15.2, 3.5, 0);
  box(g, 26, 1.0, 2.2, WOOD(), 0, 1.0, 1); for(let k = 0; k < 3; k++) cylX(g, 0.5, 0.5, 6, mat(0x8a6a44, 0.85), -8 + k * 7, 1.9, 1, 10);
  cylZ(g, 1.4, 1.4, 0.06, mat(0xc0c4c8, 0.3, 0.7), 2, 1.8, 1, 24);
  for(let k = 0; k < 10; k++) box(g, 6, 0.12, 0.5, mat(0xc8a878, 0.85), 22, 0.2 + k * 0.13, -3 + (k % 4) * 0.6);
  cylY(g, 0.5, 0.6, 12, BLK(), 13, 6, -4, 10);
  put(g, onLine(LS.u, -10, 26), PI / 2);
}
{ // log piles and Jobi logs waiting for the trucks
  for(const [al, lt] of [[-55, -16], [-30, -18], [25, -18], [50, -17]]){ const g = new THREE.Group();
    for(let k = 0; k < 10; k++){ const row = k < 4 ? 0 : k < 7 ? 1 : k < 9 ? 2 : 3, i = k - [0, 4, 7, 9][row]; cylZ(g, 0.55, 0.55, 9 + rnd() * 2, mat([0x7a5a38, 0x6a4a2e, 0x8a6a44][k % 3], 0.85), -1.65 + row * 0.55 + i * 1.1, 0.55 + row * 0.95, 0, 10); }
    put(g, onLine(LS.u, al, lt), 0); }
}
{ // the water tower by the line, for the Logging Locos
  const g = new THREE.Group(); for(const [x, z] of [[-1.4, -1.4], [1.4, -1.4], [1.4, 1.4], [-1.4, 1.4]]) box(g, 0.3, 6, 0.3, DWOOD(), x, 3, z);
  cylY(g, 2.2, 2.2, 3.2, WOOD(), 0, 7.6, 0, 16); add(g, new THREE.ConeGeometry(2.4, 1.2, 16), ROOFM(), 0, 9.8, 0); box(g, 0.3, 0.3, 2.6, BLK(), 0, 7, 2.6);
  put(g, onLine(LS.u, 42, 7.5), 0);
}
put(cabin(6, 5, 2.8), onLine(LS.u, 48, 22), 0.2);
// Ol' Wheezy, the steam log loader who sneezes the logs onto the trucks, and Hee-Haw the steam donkey
const wheezy = (() => {
  const g = new THREE.Group(); box(g, 6, 0.6, 6, DWOOD(), 0, 0.3, 0); for(const s of [-1, 1]) cylX(g, 0.35, 0.35, 6.6, WOOD(), 0, 0.35, s * 2.6, 8);
  const top = new THREE.Group(); top.position.y = 0.7; g.add(top);
  box(top, 3.4, 2.6, 3.0, mat(0x8a3a2a, 0.6), 0, 1.4, -0.6); box(top, 3.6, 0.2, 3.2, mat(0x3a3430, 0.8), 0, 2.8, -0.6);
  cylY(top, 0.7, 0.7, 2.6, BLK(), 0, 1.6, -2.4, 12); cylY(top, 0.22, 0.26, 1.8, BLK(), 0, 3.6, -2.4, 8);
  face(top, 0.75, {smile: 0.55, brow: 0.5, skin: '#c9c0b4'}, 0, 1.3, 0.91);
  const boom = new THREE.Group(); boom.position.set(0, 1.2, 0.9); boom.rotation.x = -0.75; top.add(boom);
  for(const s of [-1, 1]) box(boom, 0.3, 0.3, 11, WOOD(), s * 0.5, 0, 5.5);
  for(let k = 1; k < 6; k++) box(boom, 1.1, 0.12, 0.12, WOOD(), 0, 0, k * 1.8);
  const tip = new V3(0, 1.2 + Math.sin(0.75) * 11, 0.9 + Math.cos(0.75) * 11);
  const hang = new THREE.Group(); hang.position.copy(tip); top.add(hang);
  cylY(hang, 0.04, 0.04, 4, BLK(), 0, -2, 0, 4); cylX(hang, 0.5, 0.5, 6, mat(0x7a5a38, 0.85), 0, -4.3, 0, 10);
  S.bakeVC(boom); S.bakeVC(hang); top.remove(boom); top.remove(hang); S.bakeVC(top); top.add(boom); top.add(hang); g.remove(top); S.bakeVC(g); g.add(top);
  g.userData.top = top; g.userData.hang = hang;
  return put(g, onLine(LS.u, -42, -9), PI, 0.1, false);
})();
const heehaw = (() => {
  const g = new THREE.Group(); for(const s of [-1, 1]) box(g, 0.4, 0.4, 5, DWOOD(), s * 1.1, 0.2, 0); box(g, 2.6, 0.2, 4.6, WOOD(), 0, 0.5, 0);
  cylY(g, 0.7, 0.75, 3.2, BLK(), 0, 2.2, -1.2, 12); cylY(g, 0.18, 0.2, 1.4, BLK(), 0, 4.4, -1.2, 8); cylY(g, 0.08, 0.08, 0.5, mat(0xc9a23a, 0.3, 0.6), 0.4, 3.9, -1.2, 6);
  for(const z of [0.4, 1.5]) cylX(g, 0.55, 0.55, 1.8, mat(0x5a5d61, 0.5, 0.4), 0, 1.3, z, 14);
  face(g, 0.5, {smile: 0.9, wide: true, skin: '#c9c0b4'}, 0, 2.2, -0.48);
  return put(g, onLine(LS.u, -18, 20), PI / 2);
})();

// ================================================================== Echo Valley: a little wooden bridge below a waterfall
{
  const w = pxW(-10, 8), u = uNear(w.x, w.z), E = onLine(u);
  const g = new THREE.Group(); for(let k = -3; k <= 3; k++){ for(const s of [-1, 1]) box(g, 0.35, 4, 0.35, DWOOD(), s * 1.6, -1.6, k * 3); }
  box(g, 4.2, 0.4, 20, WOOD(), 0, 0.15, 0); for(const s of [-1, 1]){ box(g, 0.12, 0.12, 20, LWOOD(), s * 2.0, 1.2, 0); for(let k = -3; k <= 3; k++) box(g, 0.12, 1.1, 0.12, LWOOD(), s * 2.0, 0.65, k * 3); }
  S.bakeVC(g); g.scale.setScalar(M); g.position.set(E.p.x, E.ty - 0.75 * M, E.p.z); g.rotation.y = E.yaw; isle.add(g);
  // the waterfall up the valley side, its pool, and the stream under the bridge
  let side = 1; { const a = onLine(u, 0, 40), b = onLine(u, 0, -40); side = H(a.p.x, a.p.z) > H(b.p.x, b.p.z) ? 1 : -1; }
  const fallAt = onLine(u, 0, side * 38), fy = H(fallAt.p.x, fallAt.p.z);
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256; const x = cv.getContext('2d'); x.fillStyle = '#cfe6f0'; x.fillRect(0, 0, 64, 256);
  for(let k = 0; k < 220; k++){ x.fillStyle = `rgba(255,255,255,${0.3 + Math.random() * 0.6})`; x.fillRect(Math.random() * 64, Math.random() * 256, 1 + Math.random() * 2, 6 + Math.random() * 30); }
  const tex = new THREE.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const fall = new THREE.Mesh(new THREE.PlaneGeometry(7 * M, 14 * M), new THREE.MeshStandardMaterial({map: tex, transparent: true, opacity: 0.85, roughness: 0.2, side: THREE.DoubleSide}));
  fall.position.set(fallAt.p.x, fy + 5.5 * M, fallAt.p.z); fall.rotation.y = E.yaw + PI / 2; isle.add(fall);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(7 * M, 20), new THREE.MeshStandardMaterial({color: 0x3f7a86, roughness: 0.15, transparent: true, opacity: 0.9}));
  pool.rotation.x = -PI / 2; pool.position.set(fallAt.p.x, fy - 1.2 * M, fallAt.p.z); isle.add(pool);
  const sp = []; for(let k = 0; k <= 12; k++){ const q = onLine(u, Math.sin(k * 0.7) * 3, side * (38 - k * 7)); sp.push(new V3(q.p.x, H(q.p.x, q.p.z) + 0.25 * M, q.p.z)); }
  { const pos = [], idx = []; sp.forEach((p, i) => { const a = sp[Math.max(0, i - 1)], b = sp[Math.min(sp.length - 1, i + 1)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, nx = dz / l * 1.6 * M, nz = -dx / l * 1.6 * M;
      pos.push(p.x + nx, p.y, p.z + nz, p.x - nx, p.y, p.z - nz); if(i){ const k = (i - 1) * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } });
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.setIndex(idx); sg.computeVertexNormals();
    isle.add(new THREE.Mesh(sg, new THREE.MeshStandardMaterial({color: 0x4f8a96, roughness: 0.2, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2}))); }
  window.__mistyFall = tex;
}

// ================================================================== the Hollow Tree Tunnel
{
  const w = pxW(2, 9), u = uNear(w.x, w.z), T0 = onLine(u);
  const g = new THREE.Group(), BARK = mat(0x5a4030, 0.95, 0, 'double'), MOSS = mat(0x4a6a32, 0.95, 0, 'double');
  const trunk = add(g, new THREE.CylinderGeometry(4.6, 4.9, 36, 20, 1, true), BARK, 0, 3.1, 0); trunk.rotation.x = PI / 2;
  const moss = add(g, new THREE.CylinderGeometry(4.75, 5.0, 30, 20, 1, true, -0.9, 1.8), MOSS, 0, 3.1, 0); moss.rotation.x = PI / 2;
  for(const e of [-1, 1]){ const ring = add(g, new THREE.TorusGeometry(4.75, 0.45, 8, 22), mat(0x8a6a44, 0.9), 0, 3.1, e * 18); }
  for(let k = 0; k < 7; k++){ const a = k * 0.9, b = add(g, new THREE.CylinderGeometry(0.4, 0.9, 6, 7), DWOOD(), Math.cos(a) * 5.4, 3.1 + Math.sin(a) * 5.4, -12 + k * 4); b.rotation.set(0.3, 0, a - PI / 2); }
  for(let k = 0; k < 9; k++) add(g, new THREE.SphereGeometry(0.4 + rnd() * 0.3, 8, 6, 0, TAU, 0, PI / 2), mat([0xd9c27a, 0xc8622e, 0xeeeae0][k % 3], 0.7), (rnd() - 0.5) * 6, 7.6 + rnd() * 0.3, -14 + k * 3.4);
  S.bakeVC(g); g.scale.setScalar(M); g.position.set(T0.p.x, T0.ty - 0.7 * M, T0.p.z); g.rotation.y = T0.yaw; isle.add(g);
  clear(T0.p, 26);
}

// ================================================================== the Shake Shake Bridge and the Logging Pond
const bridge = (() => {
  const V = R_.viaduct; if(!V) return null;
  const j0 = Math.max(0, V.j0 - 2), j1 = Math.min(R_.n - 1, V.j1 + 2), mid = Math.round((j0 + j1) / 2);
  let gMin = Infinity, dMin = Infinity; for(let j = j0; j <= j1; j++){ gMin = Math.min(gMin, H(R_.x[j], R_.z[j])); dMin = Math.min(dMin, R_.y[j]); }
  const pondY = Math.min(gMin + 6 * M, dMin - 4.5 * M), c = new V3(R_.x[mid], pondY, R_.z[mid]);
  const water = new THREE.Mesh(new THREE.CircleGeometry(170 * M, 40), new THREE.MeshStandardMaterial({color: 0x2f5a5a, roughness: 0.12, metalness: 0.1}));
  water.rotation.x = -PI / 2; water.position.copy(c); isle.add(water);
  for(let k = 0; k < 14; k++){ const a = rnd() * TAU, r = (40 + rnd() * 90) * M, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r; if(H(x, z) > pondY) continue;
    const lg = add(isle, new THREE.CylinderGeometry(0.5 * M, 0.5 * M, (8 + rnd() * 4) * M, 8), mat(0x6a4a2e, 0.85), x, pondY + 0.15 * M, z); lg.rotation.set(PI / 2, 0, a); }
  // the trestle: timber bents every 5 m from the deck down into the pond, braced, with a plank deck and rails
  const g = new THREE.Group();
  for(let j = V.j0; j <= V.j1; j++){
    const q = onLine(j / (R_.n - 1)), deck = R_.y[j] - 0.55 * M, foot = Math.min(H(q.p.x, q.p.z), pondY) - 1.5 * M, hgt = (deck - foot) / M;
    if((j - V.j0) % 1 === 0 && hgt > 0.5){
      const b = new THREE.Group();
      for(const s of [-1.6, -0.55, 0.55, 1.6]) box(b, 0.32, hgt, 0.32, DWOOD(), s, -hgt / 2, 0);
      for(let y = 2; y < hgt - 1; y += 3.2){ const xb = box(b, 3.6, 0.18, 0.18, WOOD(), 0, -y, 0); const d1 = box(b, 0.14, Math.hypot(3.2, 3.2) * 0.75, 0.14, WOOD(), 0, -y - 1.5, 0); d1.rotation.z = 0.8; }
      box(b, 4.4, 0.4, 0.5, WOOD(), 0, -0.1, 0);
      b.position.set(q.p.x, deck, q.p.z); b.rotation.y = q.yaw; b.scale.setScalar(M); g.add(b);
    }
  }
  const dk = []; for(let j = V.j0; j <= V.j1; j++){ const q = onLine(j / (R_.n - 1)); dk.push(new V3(q.p.x, R_.y[j] - 0.45 * M, q.p.z)); }
  for(let i = 0; i + 1 < dk.length; i++){ const a = dk[i], b = dk[i + 1], m = a.clone().lerp(b, 0.5), L = a.distanceTo(b);
    const pl = add(g, new THREE.BoxGeometry(4.6 * M, 0.3 * M, L + 0.05 * M), WOOD(), m.x, m.y, m.z); pl.lookAt(b.x, b.y, b.z);
    for(const s of [-1, 1]){ const q = onLine(((V.j0 + i) + 0.5) / (R_.n - 1)), off = q.n.clone().multiplyScalar(s * 2.3 * M); const rl = add(g, new THREE.BoxGeometry(0.12 * M, 0.12 * M, L), LWOOD(), m.x + off.x, m.y + 1.1 * M, m.z + off.z); rl.lookAt(b.x + off.x, b.y + 1.1 * M, b.z + off.z); } }
  isle.add(g);
  clear(c, 120);
  return {g, j0: V.j0, j1: V.j1, c};
})();

// ================================================================== the Logging Camp
const LC = onLine(uOf('Logging Camp'));
clear(LC.p, 120);
put(cabin(7, 6, 3), onLine(LC.u, -20, 22), 0.3); put(cabin(6, 5, 2.8), onLine(LC.u, 0, 26), -0.2); put(cabin(9, 6, 3.2, 0x3a4a3a), onLine(LC.u, 22, 23), 0.1);
{ // the Logging Locos' shed: two timber roads under one roof
  const g = new THREE.Group(); for(let k = 0; k <= 5; k++) for(const s of [-1, 0, 1]) box(g, 0.4, 6, 0.4, DWOOD(), s * 5, 3, -14 + k * 5.6);
  for(const s of [-1, 1]){ const r = box(g, 6.4, 0.25, 30, mat(0x4a4038, 0.85), s * 2.9, 7.1, 0); r.rotation.z = -s * 0.3; }
  for(const s of [-1, 1]) box(g, 0.3, 5, 28, LWOOD(), s * 5.2, 2.6, 0);
  put(g, onLine(LC.u, -40, -16), 0);
}
{ const g = new THREE.Group(); for(let k = 0; k < 8; k++) cylZ(g, 0.5, 0.5, 9, mat(0x7a5a38, 0.85), -1.5 + (k % 4) * 1.0, 0.5 + Math.floor(k / 4) * 0.9, 0, 10); put(g, onLine(LC.u, 30, -14), 0); }

// ================================================================== Misty Island Harbour
const HB = onLine(uOf('Misty Island Harbour'));
clear(HB.p, 100);
{
  let sea = null; for(let k = 0; k < 36 && !sea; k++){ const a = k / 36 * TAU; for(let r = 40; r <= 260; r += 20){ const x = HB.p.x + Math.sin(a) * r * M, z = HB.p.z + Math.cos(a) * r * M; if(H(x, z) < -1.5 * M){ sea = {a, r}; break; } } }
  if(sea){
    const dx = Math.sin(sea.a), dz = Math.cos(sea.a), shore = (() => { let s = 0; for(let r = 0; r <= sea.r; r += 4) if(H(HB.p.x + dx * r * M, HB.p.z + dz * r * M) > 0.5 * M) s = r; return s; })();
    const base = new V3(HB.p.x + dx * shore * M, 0, HB.p.z + dz * shore * M), yaw = Math.atan2(dx, dz), L = 70;
    const jt = new THREE.Group(); box(jt, 4, 0.4, L, mat(0x8a6a4a, 0.85), 0, 1.6, L / 2);
    for(let k = 0; k <= L / 6; k++) for(const s of [-1, 1]) cylY(jt, 0.22, 0.22, 6, DWOOD(), s * 1.8, -1.4, k * 6, 6);
    for(const s of [-1, 1]) box(jt, 0.12, 0.12, L, LWOOD(), s * 1.9, 2.6, L / 2);
    S.bakeVC(jt); jt.scale.setScalar(M); jt.position.set(base.x, 0, base.z); jt.rotation.y = yaw; isle.add(jt);
    // the small wooden lighthouse at the end of the jetty, its lamp lit at night
    const lh = new THREE.Group(); add(lh, new THREE.CylinderGeometry(1.4, 2.0, 9, 8), mat(0xe9e4d8, 0.7), 0, 4.5, 0);
    for(let k = 0; k < 4; k++) add(lh, new THREE.CylinderGeometry(1.45 + 0.07 * (3 - k), 1.5 + 0.07 * (3 - k), 0.6, 8), mat(0x8a3a2a, 0.7), 0, 1.4 + k * 2.2, 0);
    box(lh, 3.2, 0.3, 3.2, DWOOD(), 0, 9.15, 0); for(const [x, z] of [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]]) box(lh, 0.08, 1, 0.08, DWOOD(), x, 9.8, z);
    add(lh, new THREE.ConeGeometry(1.3, 1.4, 8), mat(0x8a3a2a, 0.7), 0, 11.9, 0);
    S.bakeVC(lh);
    const lamp = add(lh, new THREE.CylinderGeometry(0.9, 0.9, 1.6, 10), new THREE.MeshStandardMaterial({color: 0xfff2c0, emissive: 0xffd060, emissiveIntensity: 0.2, transparent: true, opacity: 0.85}), 0, 10.4, 0);
    lh.scale.setScalar(M); const le = base.clone().addScaledVector(new V3(dx, 0, dz), (L - 2) * M); lh.position.set(le.x, 1.8 * M, le.z); isle.add(lh);
    window.__mistyLamp = lamp;
    // the Misty Island Barge alongside, loaded with Jobi logs
    const bg = new THREE.Group(); box(bg, 6, 1.6, 22, mat(0x3a3a38, 0.7), 0, 0.3, 0); box(bg, 5.6, 0.1, 21, mat(0x6a5a44, 0.85), 0, 1.15, 0);
    for(let k = 0; k < 9; k++) cylZ(bg, 0.55, 0.55, 18, mat([0x7a5a38, 0x6a4a2e, 0x8a6a44][k % 3], 0.85), -2.2 + (k % 5) * 1.1 + (k > 4 ? 0.55 : 0), 1.8 + (k > 4 ? 0.95 : 0), 0, 10);
    S.bakeVC(bg); bg.scale.setScalar(M); const bp = base.clone().addScaledVector(new V3(dx, 0, dz), (L * 0.55) * M).addScaledVector(new V3(dz, 0, -dx), 6 * M); bg.position.set(bp.x, 0, bp.z); bg.rotation.y = yaw; isle.add(bg);
    window.__mistyBarge = bg;
  }
  put(cabin(5, 4, 2.6, 0x3a4a5a), onLine(HB.u, -16, 16), 0);
}

// ================================================================== the Sodor end: buffer stop and a sign by the tunnel
{
  const A = onLine(0, 4), g = new THREE.Group();
  box(g, 3.2, 1.2, 0.8, mat(0x6a6d70, 0.6), 0, 0.9, 0); for(const s of [-1, 1]) box(g, 0.3, 0.3, 0.5, mat(0xc8262b, 0.5), s * 0.9, 1.1, 0.6);
  S.bakeVC(g); g.scale.setScalar(M); g.position.set(A.p.x, A.ty - 0.5 * M, A.p.z); g.rotation.y = A.yaw + PI; isle.add(g);
  const sg = K.canvasTex(512, 128, x => { x.fillStyle = '#2f4a2f'; x.fillRect(0, 0, 512, 128); x.fillStyle = '#f2efe4'; x.font = 'bold 44px Georgia'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('MISTY ISLAND TUNNEL', 256, 66); });
  const B = onLine(0, 30, 5), p = new THREE.Group(); for(const s of [-1, 1]) cylY(p, 0.08, 0.08, 3, mat(0x5a4030, 0.9), s * 1.8, 1.5, 0, 6); S.bakeVC(p); p.scale.setScalar(M); p.position.set(B.p.x, H(B.p.x, B.p.z), B.p.z); p.rotation.y = B.yaw + PI / 2; isle.add(p);
  const m = add(isle, new THREE.PlaneGeometry(4 * M, 1 * M), new THREE.MeshStandardMaterial({map: sg, roughness: 0.6, side: THREE.DoubleSide}), B.p.x, H(B.p.x, B.p.z) + 2.6 * M, B.p.z); m.rotation.y = B.yaw + PI / 2;
}

// ================================================================== the Jobi forest
const forest = (() => {
  const trees = [], step = 0.48;
  for(let v = -22; v <= 22; v += step) for(let u = -40; u <= 40; u += step){
    const w = pxW(u + (rnd() - 0.5) * step, v + (rnd() - 0.5) * step), h = H(w.x, w.z);
    if(h < 6 * M) continue;
    const c = Math.floor((w.x / MAP_SCALE + T.imgW / 2) / T.step + 0.5), r = Math.floor((w.z / MAP_SCALE + T.imgH / 2) / T.step + 0.5);
    if(REGION[r * T.cols + c] !== 4) continue;
    if(K.nearTrack(w.x, w.z, 16 * M) || clearings.some(q => (q.x - w.x) ** 2 + (q.z - w.z) ** 2 < q.r * q.r)) continue;
    trees.push({x: w.x, y: h, z: w.z, s: 20 + rnd() * 20, c: rnd()});
  }
  const trunk = new THREE.CylinderGeometry(0.03, 0.045, 1, 6).translate(0, 0.5, 0);
  const low = new THREE.ConeGeometry(0.26, 0.55, 8).translate(0, 0.5, 0), up = new THREE.ConeGeometry(0.18, 0.45, 8).translate(0, 0.78, 0);
  const meshes = [[trunk, 0x4a3426], [low, 0x2a4a2e], [up, 0x335a36]].map(([geo, col]) => { const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({color: 0xffffff, roughness: 0.9, flatShading: true}), trees.length); im.castShadow = true; im.userData.col = col; isle.add(im); return im; });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new V3(), cc = new THREE.Color();
  trees.forEach((t, k) => { m4.compose(new V3(t.x, t.y - 0.5 * M, t.z), q.setFromAxisAngle(new V3(0, 1, 0), t.c * 6), sc.setScalar(t.s * M));
    meshes.forEach((im, i) => { im.setMatrixAt(k, m4); cc.setHex(im.userData.col).multiplyScalar(0.8 + t.c * 0.4); im.setColorAt(k, cc); }); });
  meshes.forEach(im => { im.instanceMatrix.needsUpdate = true; if(im.instanceColor) im.instanceColor.needsUpdate = true; });
  return {meshes, n: trees.length};
})();

// ================================================================== the mist that gives the island its name
const mist = (() => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
  const gr = x.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.5, 'rgba(240,244,246,0.45)'); gr.addColorStop(1, 'rgba(240,244,246,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv), list = [];
  for(let k = 0; k < 22; k++){
    const w = pxW((rnd() - 0.5) * 70, (rnd() - 0.5) * 36), s = new THREE.Sprite(new THREE.SpriteMaterial({map: tex, transparent: true, depthWrite: false, opacity: 0.4, fog: true}));
    const sz = (500 + rnd() * 700) * M; s.scale.set(sz * 1.6, sz * 0.55, 1);
    const y = Math.max(0, H(w.x, w.z)) + (25 + rnd() * 90) * M; s.position.set(w.x, y, w.z); s.renderOrder = 5; isle.add(s);
    list.push({s, x: w.x, z: w.z, y, ph: rnd() * TAU, sp: 0.02 + rnd() * 0.03});
  }
  return list;
})();

// ================================================================== the Logging Locos at work
const RUNS = [
  {id: 'dash', from: 'Logging Station', to: 'Misty Island Tunnel Sidings', consist: ['logs', 'logs', 'logs'], speed: 9, shift: ['07:00', '19:00', '1111110'],
   job: 'taking Jobi logs through the Misty Island Tunnel to Sodor'},
  {id: 'bash', from: 'Logging Camp', to: 'Logging Station', consist: ['logs', 'logs'], speed: 7, shift: ['07:30', '19:00', '1111110'],
   job: 'bringing logs down from the Logging Camp to the Logging Station, over the Shake Shake Bridge'},
  {id: 'ferdinand', from: 'Logging Camp', to: 'Misty Island Harbour', consist: ['logs', 'logs'], speed: 5, shift: ['08:00', '17:30', '1111110'],
   job: 'taking logs from the Logging Camp to the barge at Misty Island Harbour'},
];
const MR = [];
RUNS.forEach(run => {
  const rec = NWR.byId[run.id]; if(!rec) return;
  const unit = NWR.engineUnit(rec);
  const cars = run.consist.map(k => { const v = NWR.makeStock(k); v.group.scale.setScalar(M); scene.add(v.group); return v; });
  const uA = K.lineU(line, run.from), uB = K.lineU(line, run.to);
  const R = K.makeRunner({line, uA, uB, unit, cars, scale: M, gap: 0.12 * M, vmax: run.speed * M, passenger: false, loopW: 4.6 * M, lane: 0, bedM: 3.6, diesel: false});
  R.rec = rec; rec.runner = R; rec.run = {line: 'misty', from: run.from, to: run.to, job: run.job, consist: run.consist};
  rec.home = {label: 'Misty Island'};
  K.drawLoops(R); K.addMarker(R, rec.dot, () => NWR.show(rec)); K.RUNNERS.push(R); NWR.tagEngine(rec);
  cars.forEach(v => K.tagPick(v.group, () => NWR.show({stockKey: v.key || 'logs', veh: v, ctx: {rec, run: rec.run}})));
  const [on, off, days] = run.shift; R.mShift = {on: hm(on), off: hm(off), days};
  MR.push(R);
});
const info = (name, kind, desc, obj) => { const show = () => { openPanel(kind, name, desc, 'Misty Island'); const p = new V3(); obj.getWorldPosition(p); flyTo(p.x, p.y, p.z, 0.05, undefined, 1.1); };
  obj.traverse(m => { if(m.isMesh){ m.userData.onPick = show; clickable.push(m); } }); return show; };
const showWheezy = info("Ol' Wheezy", 'Steam log loader', "Ol' Wheezy is the steam log loader at the Logging Station on Misty Island. He loads the Jobi logs onto the Logging Locos' trucks — and when his boiler makes him sneeze, the logs go flying.", wheezy);
const showHeehaw = info('Hee-Haw', 'Steam donkey', "Hee-Haw is the steam donkey at the Logging Station on Misty Island, a winch engine who hauls logs out of the forest. He is named for the noise his whistle makes.", heehaw);
if(S.rosterGroup && S.rosterRow){ S.rosterGroup('Misty Island');
  MR.forEach(R => S.rosterRow(R.rec.name, 'Logging Loco', R.rec.dot, () => NWR.show(R.rec)));
  S.rosterRow("Ol' Wheezy", 'Steam log loader', 0x8a3a2a, showWheezy); S.rosterRow('Hee-Haw', 'Steam donkey', 0x5a5d61, showHeehaw);
}

// ================================================================== every frame
let ph = 0;
frameHooks.push(dt => {
  const near = camDist < 14;
  isle.visible = camDist < 16; forest.meshes.forEach(m => m.visible = near);
  // the Logging Locos work their shifts, and stand at the end of the line out of hours
  const t = tod(), d = dayIdx();
  MR.forEach(R => { const on = R.mShift.days[d] === '1' && t >= R.mShift.on && t < R.mShift.off; if(on) R.hold = false; else if(R.phase === 'dwell' || R.v === 0) R.hold = true; });
  if(!isle.visible) return;
  ph += dt;
  // mist drifts and thickens in the morning
  const morning = t < hm('10:30') ? 1 : t > hm('18:30') ? 0.7 : 0.45;
  mist.forEach(m => { m.ph += dt * m.sp; m.s.position.set(m.x + Math.sin(m.ph) * 120 * M, m.y + Math.sin(m.ph * 1.7) * 8 * M, m.z + Math.cos(m.ph * 0.8) * 90 * M); m.s.material.opacity = 0.45 * morning; });
  if(window.__mistyFall) window.__mistyFall.offset.y -= dt * 0.6;
  if(window.__mistyLamp){ const night = t < hm('06:30') || t > hm('19:30'); window.__mistyLamp.material.emissiveIntensity = night ? 1.6 : 0.15; }
  if(window.__mistyBarge){ window.__mistyBarge.rotation.z = Math.sin(ph * 0.7) * 0.02; }
  // Ol' Wheezy swings his logs round; Hee-Haw puffs
  if(wheezy.userData.top){ wheezy.userData.top.rotation.y = Math.sin(ph * 0.35) * 1.1; wheezy.userData.hang.rotation.z = Math.sin(ph * 1.3) * 0.08; }
  // the Shake Shake Bridge shakes while a train is on it
  if(bridge){ let busy = false; MR.forEach(R => { const u = R.unit[0] && R.unit[0].v.group.position; if(!u) return; const j = Math.round(uNearFast(u) * (R_.n - 1)); if(j >= bridge.j0 - 2 && j <= bridge.j1 + 2 && R.v > 0.1 * M) busy = true; });
    bridge.g.position.set(busy ? Math.sin(ph * 31) * 0.08 * M : 0, busy ? Math.sin(ph * 23) * 0.06 * M : 0, busy ? Math.cos(ph * 27) * 0.08 * M : 0); bridge.g.rotation.z = busy ? Math.sin(ph * 19) * 0.0012 : 0; }
});
// a quick nearest-sample search that remembers where it last was
let _last = 0;
function uNearFast(p){ let b = _last, bd = Infinity; for(let k = -60; k <= 60; k++){ const j = clamp(_last + k, 0, R_.n - 1), dd = (R_.x[j] - p.x) ** 2 + (R_.z[j] - p.z) ** 2; if(dd < bd){ bd = dd; b = j; } }
  if(bd > (30 * M) ** 2){ b = Math.round(uNear(p.x, p.z) * (R_.n - 1)); } _last = b; return b / (R_.n - 1); }
window.SODOR_MISTY = {line, RUNS: MR, forest, bridge, wheezy, heehaw};
console.log(`Misty Island: ${forest.n} Jobi trees, ${MR.length} Logging Locos, built in ${Math.round(performance.now() - t0)} ms`);
})();
