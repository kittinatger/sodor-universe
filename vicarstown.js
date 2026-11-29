// vicarstown.js: Vicarstown station, as it has been since The Great Race (the Thomas wiki): a grand Victorian
// station of eight platforms under a glazed roof, with clock towers and signal gantries at each end, built on
// a brick viaduct with shops in its arches; the line stays high across the Walney Channel to the Mainland
// (index.html levels it), and the town's cathedral stands nearby.
// The station covers the four roads track.js lays here (the up and down Main Line, the scissors between them),
// with bay roads beside them; the platforms keep to the side away from the Dieselworks branch, which leaves
// from the station's east end. Loaded after mainline.js and before world.js.
(function(){
'use strict';
const K = window.SODOR_KIT, S = window.SODOR_STD, line = LINES.main, R_ = line && line.real, st = STATIONS.find(s => s.name === 'Vicarstown');
if(!K || !S || !R_ || !st) return;
const t0 = performance.now();
const {mat, add, box, cylX, cylY, cylZ, glassMat} = K;
const M = METRE, V3 = THREE.Vector3, PI = Math.PI, STEP = R_.len / (R_.n - 1);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const H = (x, z) => heightAt(x, z);
const js = st.trackU * (R_.n - 1);
const J = x => clamp(Math.round(js + x * M / STEP), 1, R_.n - 2);
function F(x){ const j = J(x); let tx = R_.x[j + 1] - R_.x[j - 1], tz = R_.z[j + 1] - R_.z[j - 1]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl; return {j, x: R_.x[j], z: R_.z[j], y: R_.y[j], t: new V3(tx, 0, tz), n: new V3(tz, 0, -tx), yaw: Math.atan2(tx, tz)}; }
// which side the Dieselworks branch leaves on: the platforms go on the other
const sB = (() => { const T = window.SODOR_TRACK, s = T && T.SEGS.find(q => q.name === 'j_dieselworks_start'); if(!s) return 1; const f = F(0), p = s.pts[0]; return ((p.x - f.x) * f.n.x + (p.z - f.z) * f.n.z) >= 0 ? 1 : -1; })();
const sP = -sB;
// a point beside the line: x along it (m), l across it towards the platforms (m), dy above the rails (m)
const P = (x, l, dy = 0) => { const f = F(x); return new V3(f.x + f.n.x * l * sP * M, f.y + dy * M, f.z + f.n.z * l * sP * M); };
const RY = F(0).y;                                                 // the level of the rails through the station
const g = new THREE.Group(); scene.add(g);
const glassG = new THREE.Group(); scene.add(glassG);
// a box w (across) x h x d (along) metres, centred at x, l, dy, turned with the line
function wbox(grp, w, h, d, m, x, l, dy, yawOff = 0){ const f = F(x), p = P(x, l, dy); const me = add(grp, new THREE.BoxGeometry(w * M, h * M, d * M), m, p.x, p.y, p.z); me.rotation.y = f.yaw + yawOff; return me; }
const BRICK = mat(0x9a3a2e, 0.85), BRICK2 = mat(0x7e2e26, 0.85), CREAM = mat(0xe8dcc0, 0.7), STONE = mat(0xc8b89a, 0.8), SLATE = mat(0x4a4d52, 0.75);
const IRON = mat(0x2f4a44, 0.5, 0.35), COPPER = mat(0x5aa08a, 0.55, 0.3), PLAT = mat(0xa8a49a, 0.85), EDGE = mat(0xeeeeee, 0.6), GOLD = mat(0xd4af37, 0.35, 0.6);
const GLASS = new THREE.MeshStandardMaterial({color: 0xa8c4cc, transparent: true, opacity: 0.42, roughness: 0.08, metalness: 0.35, side: THREE.DoubleSide, depthWrite: false});
const signTex = (text, bg, fg, font) => K.canvasTex(1024, 160, x => { x.fillStyle = bg; x.fillRect(0, 0, 1024, 160); x.fillStyle = fg; x.font = font || 'bold 104px Georgia'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 512, 86); });

// ------------------------------------------------------------------ the layout (metres; l positive towards the platforms)
const xW = -182, xE = 26;                                         // the trainshed, west and east ends
const L0 = -10.5, L1 = 46.5;                                      // its width, from the branch side to the outer wall
const PLATS = [{l0: -9.0, l1: -3.35, x0: xW + 4, x1: -10}, {l0: 3.35, l1: 11.35}, {l0: 14.85, l1: 22.85}, {l0: 26.35, l1: 34.35}, {l0: 37.85, l1: 44.5}];
const BAYS = [13.1, 24.6, 36.1];
const VALLEYS = [7.35, 30.35];                                     // the roof's valleys, over platform middles
const deckTop = -0.5, platTop = 0.95;                             // relative to the rails
// claim the ground before the town is laid out
for(let x = xW - 40; x <= xE + 40; x += 30){ const c = P(x, 18); K.clearArea(c.x, c.z, 52 * M); }

// ------------------------------------------------------------------ the viaduct under the station, shops in its arches
const townSide = (() => { const tw = SODOR_TOWN_CENTRE(); if(!tw) return 1; const f = F(-80); return ((tw.x - f.x) * f.n.x + (tw.z - f.z) * f.n.z) * sP >= 0 ? 1 : -1; })();
function SODOR_TOWN_CENTRE(){ const s = st; return {x: s.x, z: s.z - 220 * M}; }        // the town centre lies south of the station
const viaG = new THREE.Group(); g.add(viaG);
function archedWall(grp, x0, x1, l, thick, open, shopFronts){
  // a brick wall along the line from x0 to x1 at l, from the ground to the deck, arched where it stands tall
  for(let x = x0; x < x1 - 0.5; x += 12){
    const xb = Math.min(x1, x + 12), xm = (x + xb) / 2, f = F(xm), top = f.y + deckTop * M;
    let gmin = Infinity; for(let q = x; q <= xb; q += 3){ const p = P(q, l); gmin = Math.min(gmin, H(p.x, p.z)); }
    const hh = (top - gmin) / M + 2, Lb = xb - x + 0.05;
    const sh = new THREE.Shape(); sh.moveTo(-Lb / 2, -hh); sh.lineTo(Lb / 2, -hh); sh.lineTo(Lb / 2, 0); sh.lineTo(-Lb / 2, 0); sh.closePath();
    const r = Lb / 2 - 1.5, spring = -Math.max(2.5, Math.min(hh - 3, 2.5 + r));
    const tall = open && hh - 3 > r + 4.5;
    if(tall){ const hole = new THREE.Path(); hole.moveTo(-r, -hh + 1.2); hole.lineTo(r, -hh + 1.2); hole.lineTo(r, spring); hole.absarc(0, spring, r, 0, PI, false); hole.lineTo(-r, -hh + 1.2); sh.holes.push(hole); }
    const geo = new THREE.ExtrudeGeometry(sh, {depth: thick, bevelEnabled: false, curveSegments: 10}); geo.translate(0, 0, -thick / 2);
    const p = P(xm, l), me = new THREE.Mesh(geo, BRICK); me.scale.setScalar(M); me.position.set(p.x, top, p.z); me.rotation.y = f.yaw - PI / 2; grp.add(me);
    // a shop set back in the arch: a lit window, a door and a painted fascia
    if(tall && shopFronts){ const inner = P(xm, l - Math.sign(l) * 1.4, 0), wy = gmin + 0.2 * M;
      const sf = new THREE.Group(); sf.position.set(inner.x, wy, inner.z); sf.rotation.y = f.yaw + (Math.sign(l) * sP > 0 ? PI / 2 : -PI / 2); sf.scale.setScalar(M); grp.add(sf);
      const fc = [0x2a5a3a, 0x7a2a2a, 0x2a3a6a, 0x5a3a2a, 0x3a5a6a][Math.abs(Math.round(xm)) % 5];
      box(sf, Lb - 4, 3.2, 0.2, mat(0x1d2a33, 0.15, 0.4), 0, 1.8, 0); box(sf, Lb - 4, 1.0, 0.3, mat(fc, 0.5), 0, 3.9, 0.05); box(sf, 1.2, 2.3, 0.25, mat(0x3a2a1e, 0.6), (Lb - 4) / 2 - 1.2, 1.15, 0.05);
      box(sf, Lb - 3.6, 0.12, 1.6, mat(fc, 0.6), 0, 4.6, 0.8).rotation.x = 0.25; }
  }
}
// the station floor: a slab across the whole width, carried by arched walls each side and cross walls between
for(let x = xW - 1; x < xE + 1; x += 12){ const xb = Math.min(xE + 1, x + 12), xm = (x + xb) / 2; wbox(viaG, L1 - L0 + 3, 1.6, xb - x + 0.05, BRICK2, xm, (L0 + L1) / 2, deckTop - 0.8); }
archedWall(viaG, xW - 1, xE + 1, L1 + 1, 2.2, true, townSide > 0);
archedWall(viaG, xW - 1, -12, L0 - 1.5, 2.2, true, townSide < 0);
for(let x = xW; x <= xE; x += 24){ const f = F(x), top = f.y + deckTop * M; let gmin = Infinity; for(let l = L0; l <= L1; l += 6){ const p = P(x, l); gmin = Math.min(gmin, H(p.x, p.z)); }
  const hh = (top - gmin) / M; if(hh > 1) wbox(viaG, L1 - L0, hh, 1.6, BRICK2, x, (L0 + L1) / 2, deckTop - hh / 2 - 0.5); }

// ------------------------------------------------------------------ the platforms, their edges, and the bay roads
const platG = new THREE.Group(); g.add(platG);
PLATS.forEach(pl => { const x0 = pl.x0 || xW + 4, x1 = pl.x1 || xE - 4;
  for(let x = x0; x < x1 - 0.5; x += 12){ const xb = Math.min(x1, x + 12), xm = (x + xb) / 2, w = pl.l1 - pl.l0;
    wbox(platG, w, platTop - deckTop, xb - x + 0.05, PLAT, xm, (pl.l0 + pl.l1) / 2, (platTop + deckTop) / 2);
    for(const e of [pl.l0, pl.l1]) wbox(platG, 0.45, 0.05, xb - x + 0.05, EDGE, xm, e + (e === pl.l0 ? 0.25 : -0.25), platTop + 0.03); } });
BAYS.forEach(l => { const pts = []; for(let x = xW - 60; x <= xE - 8; x += 6){ const p = P(x, l, 0); pts.push(p); } K.ribbon && K.ribbon(line, pts, 3.6);
  for(const x of [xW - 60, xE - 8]){ const b = wbox(platG, 3.2, 1.1, 0.8, mat(0x6a6d70, 0.6), x, l, 0.6); for(const s of [-0.9, 0.9]) wbox(platG, 0.35, 0.35, 0.5, mat(0xc8262b, 0.5), x + (x > 0 ? -0.6 : 0.6), l + s, 0.8); } });
// the end walls of the bays beyond the trainshed, at platform level
// ------------------------------------------------------------------ the trainshed: three glazed ridges on cast-iron columns
const roofG = new THREE.Group(); g.add(roofG);
const BAYS_ROOF = [[L0, VALLEYS[0]], [VALLEYS[0], VALLEYS[1]], [VALLEYS[1], L1]], EAVES = 11.5;
const ridgeOf = ([a, b]) => EAVES + (b - a) * 0.28;
for(let x = xW; x < xE - 0.5; x += 6){
  const xb = Math.min(xE, x + 6), xm = (x + xb) / 2, f = F(xm), len = xb - x + 0.04;
  BAYS_ROOF.forEach(bay => { const [a, b] = bay, mid = (a + b) / 2, rise = ridgeOf(bay) - EAVES, half = (b - a) / 2, slope = Math.hypot(half, rise), ang = Math.atan2(rise, half);
    for(const s of [-1, 1]){ const cl = mid + s * half / 2, p = P(xm, cl, EAVES + rise / 2);
      const pane = add(glassG, new THREE.BoxGeometry(slope * M, 0.08 * M, len * M), GLASS, p.x, p.y, p.z); pane.quaternion.setFromEuler(new THREE.Euler(0, f.yaw, 0)); pane.rotateZ(-s * ang * sP); }
    // the iron ribs over each pane, and the ridge
    for(const s of [-1, 1]){ const cl = mid + s * half / 2, p = P(x, cl, EAVES + rise / 2); const rib = add(roofG, new THREE.BoxGeometry(slope * M, 0.3 * M, 0.25 * M), IRON, p.x, p.y + 0.1 * M, p.z); rib.quaternion.setFromEuler(new THREE.Euler(0, f.yaw, 0)); rib.rotateZ(-s * ang * sP); }
    wbox(roofG, 0.5, 0.5, len, IRON, xm, mid, ridgeOf(bay) + 0.1);
    // a lantern along the ridge
    wbox(roofG, 2.6, 0.9, len, IRON, xm, mid, ridgeOf(bay) + 0.6);
  });
  for(const v of VALLEYS) wbox(roofG, 1.0, 0.6, len, IRON, xm, v, EAVES - 0.1);
  wbox(roofG, 0.8, 0.8, len, IRON, xm, L0, EAVES - 0.2);
}
// columns along the valleys (on the platforms) and down the branch side, with arched spandrels between
for(let x = xW + 3; x <= xE - 3; x += 12){
  const cols = [...VALLEYS]; if(x < -12) cols.push(L0 + 1.2);
  cols.forEach(l => { const p = P(x, l, platTop); cylY(roofG, 0.32 * M, 0.42 * M, (EAVES - platTop) * M, IRON, p.x, p.y + (EAVES - platTop) / 2 * M, p.z, 10);
    const cap = P(x, l, EAVES - 0.6); add(roofG, new THREE.CylinderGeometry(0.7 * M, 0.35 * M, 0.8 * M, 10), IRON, cap.x, cap.y, cap.z); });
  for(const l of VALLEYS) for(const s of [-1, 1]){ const a = P(x, l, EAVES - 1.6), b = P(x + s * 5.5, l, EAVES - 0.4); const d = b.clone().sub(a), Lx = d.length(); const br = add(roofG, new THREE.BoxGeometry(0.18 * M, 0.18 * M, Lx), IRON, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); br.lookAt(b); }
}
// the outer wall: brick, arched windows, a cream band, up to the eaves
for(let x = xW; x < xE - 0.5; x += 6){
  const xb = Math.min(xE, x + 6), xm = (x + xb) / 2, len = xb - x + 0.04;
  wbox(roofG, 1.4, EAVES - deckTop, len, BRICK, xm, L1 + 0.7, (EAVES + deckTop) / 2);
  wbox(roofG, 1.6, 0.6, len, CREAM, xm, L1 + 0.7, 4.2); wbox(roofG, 1.7, 0.7, len, CREAM, xm, L1 + 0.7, EAVES - 0.3);
  const wp = P(xm, L1 - 0.02, 7.5), f = F(xm); const win = add(roofG, new THREE.PlaneGeometry(2.6 * M, 4.4 * M), glassMat(), wp.x, wp.y, wp.z); win.rotation.y = f.yaw + (sP > 0 ? -PI / 2 : PI / 2);
  const ap = P(xm, L1 - 0.04, 9.7); const arc = add(roofG, new THREE.CircleGeometry(1.3 * M, 14, 0, PI), glassMat(), ap.x, ap.y, ap.z); arc.rotation.y = win.rotation.y;
  const wo = P(xm, L1 + 1.42, 7.5); const wo2 = add(roofG, new THREE.PlaneGeometry(2.6 * M, 4.4 * M), glassMat(), wo.x, wo.y, wo.z); wo2.rotation.y = f.yaw + (sP > 0 ? PI / 2 : -PI / 2);
}

// ------------------------------------------------------------------ the end screens, lettered, with a clock tower each side
const endG = new THREE.Group(); g.add(endG);
const nameTex = signTex('VICARSTOWN', '#7a2a22', '#f2e6c8', 'bold 112px Georgia');
[xW, xE].forEach((x, e) => {
  const f = F(x), out = e ? 1 : -1, y7 = 7.2;
  // the screen across all three ridges: gables above a band, open below for the trains
  BAYS_ROOF.forEach(bay => { const [a, b] = bay, top = ridgeOf(bay), w = b - a;
    const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, EAVES - y7); sh.lineTo(0, top - y7 + 1.2); sh.lineTo(-w / 2, EAVES - y7); sh.closePath();
    const hole = new THREE.Path(); const r = w / 2 - 1.6; hole.moveTo(-r, 0.01 + 0.6); hole.lineTo(r, 0.6); hole.absarc(0, 0.6, r, 0, PI, false); hole.lineTo(-r, 0.6);
    if(r * 1.05 < top - y7 - 1) sh.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(sh, {depth: 1.2, bevelEnabled: false, curveSegments: 14}); geo.translate(0, 0, -0.6);
    const p = P(x, (a + b) / 2, y7), me = new THREE.Mesh(geo, BRICK); me.scale.setScalar(M); me.position.set(p.x, p.y, p.z); me.rotation.y = f.yaw; endG.add(me);
    if(r * 1.05 < top - y7 - 1){ const gl = new THREE.Mesh(new THREE.CircleGeometry(r * M, 24, 0, PI), GLASS); gl.position.set(p.x, p.y + 0.6 * M, p.z); gl.rotation.y = f.yaw; glassG.add(gl); }
  });
  wbox(endG, L1 - L0 + 2, 1.0, 1.6, CREAM, x, (L0 + L1) / 2, y7 + 0.4);
  // the name across the middle ridge
  const np = P(x + out * 0.9, (VALLEYS[0] + VALLEYS[1]) / 2, y7 + 2.4), nm = add(endG, new THREE.PlaneGeometry(20 * M, 3.1 * M), new THREE.MeshStandardMaterial({map: nameTex, roughness: 0.6}), np.x, np.y, np.z); nm.rotation.y = f.yaw + (out > 0 ? 0 : PI);
  // clock towers at the corners: brick shafts, a clock stage, a green copper cupola and lantern
  [L1 + 4.5, L0 - 4].forEach((l, k) => { const base = P(x + out * 3, l), gnd = H(base.x, base.z), top = RY + 24 * M, hh = (top - gnd) / M, tw = new THREE.Group();
    box(tw, 7, hh, 7, BRICK, 0, hh / 2, 0); for(const yy of [hh * 0.35, hh - 9.5, hh - 0.6]) box(tw, 7.6, 0.7, 7.6, CREAM, 0, yy, 0);
    for(let q = 0; q < 4; q++){ const a = q * PI / 2, cx = Math.sin(a) * 3.52, cz = Math.cos(a) * 3.52; const fc = add(tw, new THREE.CircleGeometry(1.9, 28), mat(0xf6f2e6, 0.5), cx, hh - 5, cz); fc.rotation.y = a; add(tw, new THREE.TorusGeometry(1.95, 0.14, 6, 28), GOLD, cx * 1.005, hh - 5, cz * 1.005).rotation.y = a;
      const hand = box(tw, 0.12, 1.4, 0.05, mat(0x1a1a1a, 0.5), cx * 1.01, hh - 4.5, cz * 1.01); hand.rotation.y = a; const h2 = box(tw, 0.9, 0.12, 0.05, mat(0x1a1a1a, 0.5), cx * 1.01 + Math.cos(a) * 0.4, hh - 5, cz * 1.01 - Math.sin(a) * 0.4); h2.rotation.y = a;
      add(tw, new THREE.PlaneGeometry(1.4, 3.2), glassMat(), Math.sin(a) * 3.53, hh * 0.5, Math.cos(a) * 3.53).rotation.y = a; }
    add(tw, new THREE.SphereGeometry(3.6, 18, 10, 0, PI * 2, 0, PI / 2), COPPER, 0, hh, 0);
    cylY(tw, 1.1, 1.1, 2.6, CREAM, 0, hh + 4.2, 0, 10); add(tw, new THREE.SphereGeometry(1.2, 12, 8, 0, PI * 2, 0, PI / 2), COPPER, 0, hh + 5.5, 0); cylY(tw, 0.08, 0.08, 2.4, GOLD, 0, hh + 7.4, 0, 6);
    S.bakeVC(tw); tw.scale.setScalar(M); tw.position.set(base.x, gnd - 0.5 * M, base.z); tw.rotation.y = f.yaw; endG.add(tw); K.clearArea(base.x, base.z, 8 * M); });
  // the signal gantry over the throat beyond the end
  const gx = x + out * 34, gf = F(gx); const gl0 = -12, gl1 = 14;
  for(const l of [gl0, gl1]){ const p = P(gx, l, 0), foot = Math.min(H(p.x, p.z), p.y), ht = p.y + 9 * M - foot; cylY(endG, 0.3 * M, 0.38 * M, ht, IRON, p.x, foot + ht / 2, p.z, 8); }
  wbox(endG, gl1 - gl0, 1.2, 1.0, IRON, gx, (gl0 + gl1) / 2, 8.4);
  [-1.75, 1.75].forEach(l => { const lw = l * sP; const p = P(gx, l, 9); cylY(endG, 0.12 * M, 0.12 * M, 4 * M, mat(0xeeeeee, 0.5), p.x, p.y + 2 * M, p.z, 6);
    const arm = wbox(endG, 0.12, 0.35, 1.6, mat(0xc8262b, 0.5), gx, l, 12.2, PI / 2); arm.rotation.z = (l > 0 ? -0.1 : 0.1); });
});

// ------------------------------------------------------------------ a footbridge over all the platforms
{ const xb = -70, f = F(xb), y = 7.2;
  for(let l = -9; l < 44; l += 6){ wbox(platG, Math.min(6, 44 - l) + 0.05, 0.4, 3, IRON, xb, l + Math.min(6, 44 - l) / 2, y); for(const s of [-1.4, 1.4]) wbox(platG, Math.min(6, 44 - l) + 0.05, 1.3, 0.12, mat(0x3a5a54, 0.5, 0.3), xb + s, l + Math.min(6, 44 - l) / 2, y + 0.85); }
  roofG && wbox(roofG, 54, 0.3, 3.6, mat(0x5a5d61, 0.6), xb, 17.5, y + 3.0);
  PLATS.forEach(pl => { const mid = (pl.l0 + pl.l1) / 2; for(let k = 0; k < 6; k++) wbox(platG, 2.0, 0.25, 1.0, PLAT, xb + 2.5 + k * 1.1, mid, platTop + 0.6 + k * 1.05); });
}
// ------------------------------------------------------------------ lamps, benches, nameboards and hanging clocks on the platforms
const furnG = new THREE.Group(); g.add(furnG);
PLATS.forEach((pl, i) => { const x0 = pl.x0 || xW + 4, x1 = pl.x1 || xE - 4, mid = (pl.l0 + pl.l1) / 2;
  for(let x = x0 + 8; x < x1 - 4; x += 18){ const p = P(x, mid, platTop); cylY(furnG, 0.08 * M, 0.1 * M, 3.4 * M, IRON, p.x, p.y + 1.7 * M, p.z, 6); add(furnG, new THREE.SphereGeometry(0.3 * M, 8, 6), new THREE.MeshStandardMaterial({color: 0xfff2c8, emissive: 0xffd88a, emissiveIntensity: 0.6}), p.x, p.y + 3.5 * M, p.z);
    if((x / 18 | 0) % 2){ wbox(furnG, 0.6, 0.45, 2.2, mat(0x6a4a2a, 0.8), x + 4, mid, platTop + 0.45); wbox(furnG, 0.1, 0.6, 2.2, mat(0x6a4a2a, 0.8), x + 4, mid + 0.3, platTop + 0.9); } }
  if(i > 0){ const nb = P((x0 + x1) / 2 + 25, mid, platTop + 2.6), f = F((x0 + x1) / 2 + 25); const m = add(furnG, new THREE.PlaneGeometry(4.2 * M, 0.7 * M), new THREE.MeshStandardMaterial({map: signTex('VICARSTOWN', '#1f3f2f', '#f2e6c8', 'bold 100px Georgia'), roughness: 0.6, side: THREE.DoubleSide}), nb.x, nb.y, nb.z); m.rotation.y = f.yaw + PI / 2;
    for(const s of [-1.9, 1.9]){ const pp = P((x0 + x1) / 2 + 25 + s, mid, platTop); cylY(furnG, 0.06 * M, 0.06 * M, 3 * M, IRON, pp.x, pp.y + 1.5 * M, pp.z, 6); } }
});
for(const v of VALLEYS){ const p = P(-20, v, EAVES - 2.2), f = F(-20); const ck = new THREE.Group(); cylX(ck, 0.9, 0.9, 0.5, IRON, 0, 0, 0, 20); for(const s of [-1, 1]){ const fc = add(ck, new THREE.CircleGeometry(0.8, 20), mat(0xf6f2e6, 0.5), s * 0.26, 0, 0); fc.rotation.y = s * PI / 2; } cylY(ck, 0.05, 0.05, 1.8, IRON, 0, 1.3, 0, 6);
  S.bakeVC(ck); ck.scale.setScalar(M); ck.position.copy(p); ck.rotation.y = f.yaw; furnG.add(ck); }

// ------------------------------------------------------------------ the frontage on the town side: booking hall and offices
{ const side = townSide > 0 ? L1 + 9 : L0 - 9, xm = -86, f = F(xm), base = P(xm, side), gnd = H(base.x, base.z), top = RY + 18 * M, hh = (top - gnd) / M, fr = new THREE.Group(), W = 15, D = 120;
  box(fr, W, hh, D, BRICK, 0, hh / 2, 0); for(const yy of [hh - 18 + 4.5, hh - 18 + 9.5, hh - 0.5]) box(fr, W + 0.6, 0.6, D + 0.6, CREAM, 0, yy, 0);
  for(let k = 0; k < 16; k++) for(const yy of [hh - 18 + 7, hh - 18 + 12.5, hh - 18 + 15.8]){ add(fr, new THREE.PlaneGeometry(1.6, 2.4), glassMat(), W / 2 + 0.02, yy, -D / 2 + 4 + k * 7.4).rotation.y = PI / 2; }
  // the entrance: a stone pediment over three arches, a canopy, the name
  box(fr, 1.2, 9, 24, STONE, W / 2 + 0.6, hh - 18 + 4.5, 0); for(const z of [-7, 0, 7]){ add(fr, new THREE.PlaneGeometry(4, 5), mat(0x1d2a33, 0.2, 0.4), W / 2 + 1.25, hh - 18 + 2.8, z).rotation.y = PI / 2; }
  { const tri = new THREE.Shape(); tri.moveTo(-13, 0); tri.lineTo(13, 0); tri.lineTo(0, 4.5); tri.closePath(); const pg = new THREE.ExtrudeGeometry(tri, {depth: 1.6, bevelEnabled: false}); pg.rotateY(PI / 2); add(fr, pg, STONE, W / 2 - 0.4, hh, 0); }
  box(fr, 4, 0.3, 26, IRON, W / 2 + 2.6, hh - 18 + 6, 0);
  const nm = add(fr, new THREE.PlaneGeometry(20, 2.4), new THREE.MeshStandardMaterial({map: signTex('VICARSTOWN STATION', '#e8dcc0', '#5a2a1a', 'bold 86px Georgia'), roughness: 0.6}), W / 2 + 1.25, hh - 18 + 7.6, 0); nm.rotation.y = PI / 2;
  roofOn(fr, W, D, hh);
  S.bakeVC(fr); fr.scale.setScalar(M); fr.position.set(base.x, gnd - 0.4 * M, base.z); fr.rotation.y = f.yaw + ((townSide > 0 ? sP : -sP) > 0 ? 0 : PI); g.add(fr); K.clearArea(base.x, base.z, 64 * M);
}
function roofOn(grp, w, d, h){ for(const s of [-1, 1]){ const r = box(grp, w / 2 / Math.cos(0.55) + 0.6, 0.3, d + 0.6, SLATE, s * w / 4, h + Math.tan(0.55) * w / 4, 0); r.rotation.z = -s * 0.55; } }

// ------------------------------------------------------------------ the approach viaducts, and the climb off the Mainland shore
const appG = new THREE.Group(); g.add(appG);
function lineViaduct(j0, j1, width){
  const wet = j => H(R_.x[j], R_.z[j]) < 0.4 * M;
  for(let j = j0; j < j1; j += 4){
    const jb = Math.min(j1, j + 4); if(wet(j) || wet(jb)) continue;
    const jm = Math.round((j + jb) / 2), xm = (jm - js) * STEP / M, f = F(xm), deck = R_.y[jm] - 0.55 * M;
    let gmin = Infinity; for(let q = j; q <= jb; q++) gmin = Math.min(gmin, H(R_.x[q], R_.z[q]));
    const hh = (deck - gmin) / M + 2.5, Lb = (jb - j) * STEP / M + 0.05; if(hh < 1.2) continue;
    const sh = new THREE.Shape(); sh.moveTo(-Lb / 2, -hh); sh.lineTo(Lb / 2, -hh); sh.lineTo(Lb / 2, 0); sh.lineTo(-Lb / 2, 0); sh.closePath();
    const r = Lb / 2 - 1.5, spring = -Math.max(2.5, Math.min(hh - 3, 2.5 + r));
    if(hh - 3 > r + 4.5){ const hole = new THREE.Path(); hole.moveTo(-r, -hh + 1.2); hole.lineTo(r, -hh + 1.2); hole.lineTo(r, spring); hole.absarc(0, spring, r, 0, PI, false); hole.lineTo(-r, -hh + 1.2); sh.holes.push(hole); }
    const geo = new THREE.ExtrudeGeometry(sh, {depth: width, bevelEnabled: false, curveSegments: 10}); geo.translate(0, 0, -width / 2);
    const me = new THREE.Mesh(geo, BRICK); me.scale.setScalar(M); me.position.set(R_.x[jm], deck - 0.3 * M, R_.z[jm]); me.rotation.y = f.yaw - PI / 2; appG.add(me);
    for(const s of [-1, 1]){ const pa = add(appG, new THREE.BoxGeometry(0.6 * M, 1.0 * M, Lb * M), CREAM, R_.x[jm] + f.n.x * s * (width / 2 - 0.3) * M, deck + 0.3 * M, R_.z[jm] + f.n.z * s * (width / 2 - 0.3) * M); pa.rotation.y = f.yaw; }
  }
}
const sp = (R_.spans || []).find(s => s.kind === 'vicarstown');
if(sp){ lineViaduct(sp.j0, J(xW - 1), 22); lineViaduct(J(xE + 1), sp.j1, 11); }

// ------------------------------------------------------------------ Vicarstown Cathedral, in the town near the station
const cathedral = (() => {
  let best = null;
  for(const x of [-60, -110, -20, -160]) for(const d of [130, 170, 210, 260]){ const c = P(x, townSide > 0 ? L1 + d : L0 - d), h = H(c.x, c.z);
    if(h < 2 * M || K.nearTrack(c.x, c.z, 70 * M)) continue; let lo = Infinity, hi = -Infinity; for(const [a, b] of [[-40, -16], [40, -16], [40, 16], [-40, 16]]){ const q = new V3(c.x + F(x).t.x * a * M + F(x).n.x * b * M, 0, c.z + F(x).t.z * a * M + F(x).n.z * b * M), hq = H(q.x, q.z); lo = Math.min(lo, hq); hi = Math.max(hi, hq); }
    const sc = (hi - lo) / M; if(!best || sc < best.sc) best = {c, sc, x, lo}; }
  if(!best) return null;
  const SG = mat(0xa8a294, 0.85), SG2 = mat(0x8f897c, 0.85), DR = mat(0x24282c, 0.5), cg = new THREE.Group();
  box(cg, 22, 24, 70, SG, 0, 12, 0); for(const s of [-1, 1]) box(cg, 10, 13, 66, SG2, s * 16, 6.5, 0);
  box(cg, 46, 22, 16, SG, 0, 11, 12);
  for(const [w, d, z, h] of [[22, 70, 0, 24], [46, 16, 12, 22]]) for(const s of [-1, 1]){ const r = box(cg, w / 2 / Math.cos(0.75) + 0.6, 0.4, d + 0.6, SLATE, s * w / 4, h + Math.tan(0.75) * w / 4, z); r.rotation.z = -s * 0.75; }
  for(const s of [-1, 1]){ const r = box(cg, 10 / Math.cos(0.4) + 0.5, 0.35, 66.5, SLATE, s * 16 + s * 0.5, 13 + Math.tan(0.4) * 5, 0); r.rotation.z = -s * 0.4; }
  for(let k = 0; k < 9; k++) for(const s of [-1, 1]){ const z = -30 + k * 7.4; add(cg, new THREE.PlaneGeometry(2.0, 7), DR, s * 11.03, 16.5, z).rotation.y = s * PI / 2; add(cg, new THREE.PlaneGeometry(1.6, 4), DR, s * 21.03, 6.5, z).rotation.y = s * PI / 2; }
  // the west front with its two towers, and the crossing tower and spire
  for(const s of [-1, 1]){ box(cg, 11, 46, 11, SG, s * 9, 23, -37); for(const [px, pz] of [[-5, -5], [5, -5], [5, 5], [-5, 5]]) add(cg, new THREE.ConeGeometry(0.9, 4, 6), SG2, s * 9 + px, 48, -37 + pz); }
  add(cg, new THREE.CircleGeometry(4.5, 24), DR, 0, 30, -35.02).rotation.y = PI; box(cg, 6, 11, 0.3, DR, 0, 5.5, -35.1);
  box(cg, 14, 40, 14, SG, 0, 20, 12); add(cg, new THREE.ConeGeometry(8, 34, 8), SG2, 0, 57, 12); add(cg, new THREE.SphereGeometry(0.6, 8, 6), GOLD, 0, 74.5, 12);
  S.bakeVC(cg); cg.scale.setScalar(M); cg.position.set(best.c.x, best.lo - 0.5 * M, best.c.z); cg.rotation.y = F(best.x).yaw; g.add(cg);
  K.clearArea(best.c.x, best.c.z, 62 * M);
  const label = makeLabelSprite('Vicarstown Cathedral'), y = H(best.c.x, best.c.z); label.position.set(best.c.x, y + 2.8, best.c.z); label.userData = {type: 'landmark', aspect: label.scale.x / label.scale.y, major: false, baseY: y}; scene.add(label); labels.push(label);
  const show = () => { openPanel('Vicarstown · Cathedral', 'Vicarstown Cathedral', 'The cathedral of Vicarstown, near the station in the heart of the town: a Gothic church of grey stone with twin west towers and a spire over the crossing.', 'Vicarstown'); flyTo(best.c.x, y, best.c.z, 0.15, undefined, 1.05); };
  cg.traverse(m => { if(m.isMesh){ m.userData.onPick = show; clickable.push(m); } });
  return cg;
})();

// ------------------------------------------------------------------ bake, and hand the station card to every part
S.bakeVC(glassG);
[viaG, platG, roofG, endG, furnG, appG].forEach(q => { S.bakeVC(q); q.traverse(o => { if(o.isMesh){ o.castShadow = true; o.receiveShadow = true; } }); });
glassG.traverse(o => { o.castShadow = false; });
const showStation = () => { const served = [...new Set(st.lines.map(id => LINES[id].name))].join(' · '); openPanel(stationKind(st), st.name, describe(st), served); flyTo(st.x, st.y, st.z, 0.35, undefined, 1.0); };
[viaG, platG, roofG, endG, furnG].forEach(q => q.traverse(m => { if(m.isMesh){ m.userData.onPick = showStation; clickable.push(m); } }));
frameHooks.push(() => { const v = camDist < 16; g.visible = v; glassG.visible = v; });
window.SODOR_VICARSTOWN = {g, sP, xW, xE, cathedral};
console.log(`Vicarstown station built in ${Math.round(performance.now() - t0)} ms`);
})();
