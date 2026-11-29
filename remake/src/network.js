// network.js: the railway as track. Every line is laid as tracks joined at nodes; a node where one side has two
// or more tracks is a set of points, which a train sets when it reserves its way through. Built from each line's
// centreline in (distance along, offset to the left) space:
//   - running lines: one track, or the Main Line's two (trains keep left: the +s line is on the left of +s)
//   - stations: platforms; passing loops on single lines; platform loops, island platforms and scissors crossovers
//     at the Main Line's big stations; at a terminus, buffer stops, a release crossing and a run-round loop
//   - junctions: a branch leaves its parent line beyond the junction station's points, on a curve of its own
//   - engine sheds and carriage sidings off a ladder of points, where the duties need them
import {clamp, lerp, mat, add, box, bake} from './core.js';
import {heightAt} from './terrain.js';
import {scene} from './world.js';
import {LINES, GAUGE, BED, trackMaterial, LANE} from './railway.js';

export const TRACKS = [], NODES = [], LANES = [];
export const ROADS = new Map();          // 'station|gauge' → platform roads a train can stop at
export const YARDS = new Map();          // 'station|gauge' → {shed: {name, roads}, sidings: roads}
export const LAYOUT = new Map();         // 'station|gauge' → where its layout is: {L, s, lo, hi, outer, side}
export const OUTER = 10.18, ISLAND = 5.98;
export const G = {
  standard:   {sp: 4.5, q: 1 / 7, head: 34, plat: 110, big: 170, plW: 4.5, clr: 10, gap: 0.6},
  narrow:     {sp: 3.2, q: 1 / 5, head: 20, plat: 60, big: 80, plW: 3, clr: 6, gap: 0.4},
  rack:       {sp: 3.2, q: 1 / 5, head: 14, plat: 30, big: 40, plW: 3, clr: 6, gap: 0.4},
  miniature:  {sp: 1.8, q: 1 / 4, head: 10, plat: 30, big: 45, plW: 2, clr: 3, gap: 0.25},
  industrial: {sp: 3.2, q: 1 / 5, head: 20, plat: 40, big: 40, plW: 3, clr: 6, gap: 0.4},
  closed:     {sp: 4.5, q: 1 / 7, head: 34, plat: 110, big: 110, plW: 4.5, clr: 10, gap: 0.6},
};
const tl = (kind, dl, q) => 1.5 * Math.abs(dl) / (q || G[kind].q);     // length of an S-bend that moves dl sideways
const R2 = s => Math.round(s * 100) / 100;
export const gkey = (name, kind) => name + '|' + (kind === 'closed' ? 'standard' : kind);

// ------------------------------------------------------------------ lanes: a path in (s, lat), or explicit points
class Lane {
  constructor(line, knots, o = {}){
    this.id = LANES.length; LANES.push(this);
    Object.assign(this, {line, kind: o.kind || line.kind, role: o.role || 'run', pref: o.pref || 0, lift: o.lift || 0, vmax: o.vmax || 0, cost: o.cost || 0, tag: o.tag || null});
    this.cuts = new Set(); this.buf = new Set();
    if(o.pts){ this.pts = o.pts; this.ps = [0]; for(let i = 1; i < o.pts.length; i++) this.ps.push(this.ps[i - 1] + Math.hypot(o.pts[i].x - o.pts[i - 1].x, o.pts[i].z - o.pts[i - 1].z)); this.s0 = 0; this.s1 = this.ps.at(-1); }
    else { this.k = knots.slice().sort((a, b) => a[0] - b[0]); this.s0 = this.k[0][0]; this.s1 = this.k.at(-1)[0]; }
  }
  lat(s){
    const k = this.k; if(!k) return 0;
    if(s <= k[0][0]) return k[0][1]; if(s >= k.at(-1)[0]) return k.at(-1)[1];
    let i = 0; while(i < k.length - 2 && s > k[i + 1][0]) i++;
    const [s0, p0, m0] = k[i], [s1, p1, m1] = k[i + 1], h = s1 - s0, t = (s - s0) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * p1 + (t3 - t2) * h * m1;
  }
  point(s, o = {}){
    if(this.pts){ const ps = this.ps; let lo = 0, hi = ps.length - 1; s = clamp(s, 0, this.s1); while(hi - lo > 1){ const m = (lo + hi) >> 1; if(ps[m] <= s) lo = m; else hi = m; }
      const f = (s - ps[lo]) / Math.max(1e-6, ps[hi] - ps[lo]), a = this.pts[lo], b = this.pts[hi]; o.x = lerp(a.x, b.x, f); o.y = lerp(a.y, b.y, f) + this.lift; o.z = lerp(a.z, b.z, f); o.tun = false; return o; }
    this.line.at(s, this.lat(s), o); o.y += this.lift; o.tun = this.line.inTunnel(s); return o;
  }
}
const JOINTS = [];
function joint(la, sa, lb, sb){ la.cuts.add(R2(sa)); lb.cuts.add(R2(sb)); JOINTS.push([la, R2(sa), lb, R2(sb)]); }

// ------------------------------------------------------------------ tracks and nodes
export class Track {
  constructor(lane, a, b){
    this.id = TRACKS.length; TRACKS.push(this);
    Object.assign(this, {lane, kind: lane.kind, role: lane.role, pref: lane.pref, vmax: lane.vmax, cost: lane.cost, s0: a, s1: b, len: b - a});
    const n = Math.max(2, Math.ceil(this.len / 4) + 1), o = {};
    this.P = new Float32Array(n * 3); this.S = new Float32Array(n); this.tun = new Uint8Array(n);
    for(let i = 0; i < n; i++){ const s = a + this.len * i / (n - 1); lane.point(s, o); this.P.set([o.x, o.y, o.z], i * 3); this.S[i] = s - a; this.tun[i] = o.tun ? 1 : 0; }
    this.a = this.b = null; this.res = null; this.occ = new Set(); this.conflict = null;
  }
  at(d, o = {}){
    const S = this.S, n = S.length; d = clamp(d, 0, this.len);
    let lo = 0, hi = n - 1; while(hi - lo > 1){ const m = (lo + hi) >> 1; if(S[m] <= d) lo = m; else hi = m; }
    const f = (d - S[lo]) / Math.max(1e-6, S[hi] - S[lo]), P = this.P, i = lo * 3, j = hi * 3;
    const tx = P[j] - P[i], ty = P[j + 1] - P[i + 1], tz = P[j + 2] - P[i + 2], h = Math.hypot(tx, tz) || 1;
    o.x = lerp(P[i], P[j], f); o.y = lerp(P[i + 1], P[j + 1], f); o.z = lerp(P[i + 2], P[j + 2], f); o.tx = tx / h; o.tz = tz / h; o.grade = ty / h;
    o.tun = this.tun[f < 0.5 ? lo : hi] === 1; return o;
  }
  // the point a distance s along the lane, as a distance along this track
  dOf(s){ return s - this.s0; }
}
export class Node {
  constructor(){ this.id = NODES.length; NODES.push(this); this.A = []; this.B = []; this.sel = {A: 0, B: 0}; this.lock = null; }
  get points(){ return this.A.length > 1 || this.B.length > 1; }
}
// where a train goes next from the end of track t, travelling dir (+1 towards end b): through the node, by the points
export function nextOf(t, dir){
  const n = dir > 0 ? t.b : t.a; if(!n) return null;
  const o = (dir > 0 ? t.bSide : t.aSide) === 'A' ? 'B' : 'A', list = n[o]; if(!list.length) return null;
  const k = list.length > 1 ? n.sel[o] : 0, e = list[k];
  return {t: e.t, dir: e.end === 'a' ? 1 : -1, n, side: o, k};
}
export function exitsOf(t, dir){
  const n = dir > 0 ? t.b : t.a; if(!n) return [];
  const o = (dir > 0 ? t.bSide : t.aSide) === 'A' ? 'B' : 'A';
  return n[o].map((e, k) => ({t: e.t, dir: e.end === 'a' ? 1 : -1, n, side: o, k}));
}
// move a position {t, d, dir} forward x metres, through the points as they are set
export function advance(p, x){
  let t = p.t, d = p.d, dir = p.dir;
  for(let guard = 0; guard < 400; guard++){
    const rem = dir > 0 ? t.len - d : d;
    if(x <= rem + 1e-9){ return {t, d: d + dir * x, dir}; }
    x -= rem; const nx = nextOf(t, dir);
    if(!nx) return {t, d: dir > 0 ? t.len : 0, dir, end: true, over: x};
    t = nx.t; dir = nx.dir; d = dir > 0 ? 0 : t.len;
  }
  return {t, d, dir};
}
export const flip = p => ({t: p.t, d: p.d, dir: -p.dir});
// a point on a lane (s) as a position on the track that holds it
export function onLane(lane, s, dir){ const t = lane.tracks.find(t => s >= t.s0 - 1e-6 && s <= t.s1 + 1e-6); return t ? {t, d: clamp(s - t.s0, 0, t.len), dir} : null; }

// ------------------------------------------------------------------ building the layout
const PLATS = [], BUILDS = [], SHEDS = [], STCLAIM = [];
let ctx;
const free = (L, a, b, ends) => (ends || (a >= 20 && b <= L.len - 20)) && a >= -1 && b <= L.len + 1 && !L.claims.some(([x, y]) => a < y && b > x);
const claim = (L, a, b) => L.claims.push([Math.min(a, b), Math.max(a, b)]);

function endInfo(L, sE, lines, idx){
  const io = sE === 0 ? 1 : -1, p = L.at(sE), q = L.at(clamp(sE + io * 60, 0, L.len));
  const u = {x: q.x - p.x, z: q.z - p.z}, ul = Math.hypot(u.x, u.z) || 1; u.x /= ul; u.z /= ul;
  if(L.kind === 'closed') return {type: 'open', sE, io};
  let best = null;
  for(const P of lines){
    if(P === L || P.kind !== L.kind) continue;
    const i = P.nearestIndex(p), d = Math.hypot(P.X[i] - p.x, P.Z[i] - p.z); if(d > 90) continue;
    const sP = P.S[i], atEnd = sP < 200 || sP > P.len - 200;
    if(atEnd && idx.get(P) > idx.get(L)) continue;              // where two lines end together, the later joins the earlier
    if(!best || (!atEnd && best.atEnd) || (atEnd === best.atEnd && d < best.d)) best = {P, sP, d, atEnd};
  }
  if(!best) return {type: 'term', sE, io};
  // a line that sets off from another's terminus on the far side of its buffer stops has a terminus of its own there,
  // back to back with the other's
  if(best.atEnd){ const P = best.P, sPE = best.sP < P.len / 2 ? 0 : P.len, tP = P.at(sPE), out = sPE === 0 ? -1 : 1;
    if((u.x * tP.tx + u.z * tP.tz) * out > 0) return {type: 'term', sE, io, shared: P}; }
  return {type: 'junction', sE, io, u, ...best};
}

function road(name, kind, lane, s0, s1, o = {}){ const r = {name, kind, lane, s0: Math.min(s0, s1), s1: Math.max(s0, s1), ...o}; const k = gkey(name, kind); if(!ROADS.has(k)) ROADS.set(k, []); ROADS.get(k).push(r); return r; }
function plat(L, s0, s1, lat, w){ PLATS.push({L, s0: Math.min(s0, s1), s1: Math.max(s0, s1), lat, w}); }
function crossover(L, A, B, s1, s2, conflictWith){
  const x = new Lane(L, [[s1, A.lat(s1), 0], [s2, B.lat(s2), 0]], {role: 'xover', lift: 0.05, vmax: 9, cost: 12}); joint(x, s1, A, s1); joint(x, s2, B, s2); return x;
}
function scissors(L, A, B, s1, s2){ const x1 = crossover(L, A, B, s1, s2), x2 = crossover(L, B, A, s1, s2); x1.conflict = x2; x2.conflict = x1; }

// the Main Line's big stations: through lines, platform loops, island platforms, scissors crossovers at each end
const bayOn = (L, name, side) => (L.bays || []).some(b => b.name === name && b.side === side);
const bldg = (L, st, lat) => bayOn(L, st.name, 1) ? lat + (L.lanes.length > 1 ? 24 : 17) * (L.kind === 'standard' ? 1 : 0.65) + 4 : lat;
function dblBig(L, st){
  const K = G.standard, P = K.big, TL = tl('standard', OUTER - LANE), TX = tl('standard', 2 * LANE);
  const sa = st.s - P / 2 - TL, sb = st.s + P / 2 + TL, lo = sa - 25 - TX, hi = sb + 25 + TX;
  if(!free(L, lo, hi)) return null;
  const [Dp, Dm] = L.run;
  for(const sg of [1, -1]){
    const D = sg > 0 ? Dp : Dm, lp = new Lane(L, [[sa, sg * LANE, 0], [sa + TL, sg * OUTER, 0], [sb - TL, sg * OUTER, 0], [sb, sg * LANE, 0]], {role: 'loop', lift: 0.03, vmax: 11, cost: 20});
    joint(lp, sa, D, sa); joint(lp, sb, D, sb);
    road(st.name, L.kind, lp, st.s - P / 2, st.s + P / 2); road(st.name, L.kind, D, st.s - P / 2, st.s + P / 2, {through: true});
    plat(L, st.s - P / 2, st.s + P / 2, sg * ISLAND, K.plW);
  }
  scissors(L, Dp, Dm, sa - 20 - TX, sa - 20); scissors(L, Dp, Dm, sb + 20, sb + 20 + TX);
  BUILDS.push({L, s: st.s, lat: bldg(L, st, OUTER + 1.7 + 9), big: true});
  claim(L, lo, hi); return {lo, hi, outer: OUTER, side: 1};
}
// a wayside station on the Main Line: platforms on both lines, and a signal at each end
function dblHalt(L, st){
  const K = G.standard, P = 100, lo = st.s - P / 2 - 14, hi = st.s + P / 2 + 14;
  if(!free(L, lo, hi)) return null;
  L.run.forEach((D, k) => { D.cuts.add(R2(lo + 2)); D.cuts.add(R2(hi - 2)); road(st.name, L.kind, D, st.s - P / 2, st.s + P / 2); plat(L, st.s - P / 2, st.s + P / 2, (k ? -1 : 1) * ISLAND, K.plW); });
  BUILDS.push({L, s: st.s, lat: bldg(L, st, ISLAND + K.plW / 2 + 6), big: false});
  claim(L, lo, hi); return {lo, hi, outer: LANE, side: 1};
}
// a Main Line terminus: both lines end at buffer stops between island platforms with bays outside them; a scissors
// crossing near the buffers lets an engine out from either platform, and another one outside the throat
function dblTerm(L, st, sE, io){
  const K = G.standard, P = K.big, TL = tl('standard', OUTER - LANE), TX = tl('standard', 2 * LANE), HS = 32;
  const s1 = sE + io * HS, s2 = s1 + io * TX, H = HS + TX + 6, sth = sE + io * (H + P + TL + 5), sx = sth + io * 20, far = sx + io * (TX + 8);
  if(!free(L, Math.min(sE, far), Math.max(sE, far), true)) return null;
  const [Dp, Dm] = L.run;
  L.run.forEach(D => { if(io > 0) D.s0 = sE; else D.s1 = sE; D.buf.add(R2(sE)); });
  const a = (u, lat, m = 0) => [sE + io * u, lat, m * io];
  for(const sg of [1, -1]){
    const D = sg > 0 ? Dp : Dm, bay = new Lane(L, [a(0, sg * OUTER), a(H + P + 5, sg * OUTER), a(H + P + 5 + TL, sg * LANE)], {role: 'bay', lift: 0.03, vmax: 9, cost: 25});
    joint(bay, sth, D, sth); bay.buf.add(R2(sE));
    const pa = sE + io * H, pb = sE + io * (H + P);
    road(st.name, L.kind, D, pa, pb, {term: {rel: s1, buf: sE, io}}); road(st.name, L.kind, bay, pa, pb, {bay: true});
    plat(L, pa, pb, sg * ISLAND, K.plW);
  }
  scissors(L, Dp, Dm, Math.min(s1, s2), Math.max(s1, s2));
  scissors(L, Dp, Dm, Math.min(sx, sx + io * TX), Math.max(sx, sx + io * TX));
  BUILDS.push({L, s: sE + io * (H + P / 2), lat: OUTER + 1.7 + 9, big: true});
  BUILDS.push({L, s: sE + io * (H - 10), lat: 0, big: true, concourse: true});
  claim(L, sE, far); return {lo: Math.min(sE, far), hi: Math.max(sE, far), outer: OUTER, side: 1, io, sE};
}
// a single-line station: a passing loop, with a platform on each road
function sglLoop(L, st){
  const K = G[L.kind], P = K.plat, g = K.sp, T = tl(L.kind, g), half = P / 2 + T + 5;
  const c = clamp(st.s, half + 25, L.len - half - 25), sa = c - half, sb = c + half, R = L.run[0], pl = BED[L.kind] / 2 + 0.25 + K.plW / 2;
  if(L.len > 2 * half + 60 && free(L, sa - 5, sb + 5)){
    const lp = new Lane(L, [[sa, 0, 0], [sa + T, -g, 0], [sb - T, -g, 0], [sb, 0, 0]], {role: 'loop', lift: 0.03, vmax: 8, cost: 15});
    joint(lp, sa, R, sa); joint(lp, sb, R, sb);
    road(st.name, L.kind, R, c - P / 2, c + P / 2); road(st.name, L.kind, lp, c - P / 2, c + P / 2);
    plat(L, c - P / 2, c + P / 2, pl, K.plW); plat(L, c - P / 2, c + P / 2, -(g + pl), K.plW);
    BUILDS.push({L, s: c, lat: bldg(L, st, pl + K.plW / 2 + 5), big: false, kind: L.kind});
    claim(L, sa - 5, sb + 5); return {lo: sa - 5, hi: sb + 5, outer: g, side: 1};
  }
  // no room for a loop: a halt on the running line
  const lo = st.s - P / 2 - 5, hi = st.s + P / 2 + 5;
  if(!free(L, lo, hi, true)) return null;
  R.cuts.add(R2(clamp(lo, R.s0 + 1, R.s1 - 1))); R.cuts.add(R2(clamp(hi, R.s0 + 1, R.s1 - 1)));
  road(st.name, L.kind, R, st.s - P / 2 + 3, st.s + P / 2 - 3); plat(L, st.s - P / 2 + 3, st.s + P / 2 - 3, pl, K.plW);
  BUILDS.push({L, s: st.s, lat: pl + K.plW / 2 + 5, big: false, kind: L.kind});
  claim(L, lo, hi); return {lo, hi, outer: 0, side: 1};
}
// a single-line terminus: buffer stops, the platform road, and a run-round loop with its release points near the buffers
function sglTerm(L, st, sE, io){
  const K = G[L.kind], H = K.head, P = K.plat, g = K.sp, T = tl(L.kind, g), ub = H + 3 + P + T + 3, far = sE + io * (ub + 6), R = L.run[0], pl = BED[L.kind] / 2 + 0.25 + K.plW / 2;
  if(L.len < ub + 60 || !free(L, Math.min(sE, far), Math.max(sE, far), true)) return null;
  const a = u => sE + io * u, lp = new Lane(L, [[a(H), 0, 0], [a(H + T), -g, 0], [a(ub - T), -g, 0], [a(ub), 0, 0]], {role: 'loop', lift: 0.03, vmax: 6, cost: 15});
  joint(lp, a(H), R, a(H)); joint(lp, a(ub), R, a(ub)); R.buf.add(R2(sE));
  road(st.name, L.kind, R, a(H + 3), a(H + 3 + P), {term: {rel: a(H), buf: sE, io}});
  plat(L, a(H + 3), a(H + 3 + P), pl, K.plW);
  BUILDS.push({L, s: a(H + 3 + P / 2), lat: pl + K.plW / 2 + 5, big: P > 80, kind: L.kind});
  claim(L, sE, far); return {lo: Math.min(sE, far), hi: Math.max(sE, far), outer: g, side: 1, io, sE};
}

// a branch leaves its parent beyond the junction station's points, on a curve of its own
function connect(L, e){
  const P = e.P, R = L.run[0], io = e.io, sE = e.sE;
  const tP = P.at(e.sP), sg = Math.sign(e.u.x * tP.tx + e.u.z * tP.tz) || 1;
  // the parent's layout at the junction station, if there is one
  const near = STCLAIM.filter(c => c.L === P && e.sP > c.lo - 250 && e.sP < c.hi + 250).sort((x, y) => Math.abs((x.lo + x.hi) / 2 - e.sP) - Math.abs((y.lo + y.hi) / 2 - e.sP))[0];
  let sJ = near ? (sg > 0 ? Math.max(e.sP, near.hi) + 15 : Math.min(e.sP, near.lo) - 15) : e.sP + sg * 20;
  const used = P.junctions || (P.junctions = []);
  for(let k = 0; k < 60 && (used.some(j => Math.abs(j - sJ) < 40) || P.claims.some(([x, y]) => sJ > x - 5 && sJ < y + 5 && !(near && x === near.lo && y === near.hi))); k++) sJ += sg * 20;
  sJ = clamp(sJ, 25, P.len - 25); used.push(sJ);
  // the first point on the branch clear of the parent and beyond the junction
  const pJ = P.at(sJ), mine = L.claims.filter(c => c.station), lim = io > 0 ? Math.min(L.len * 0.45, 1500, ...mine.map(c => c[0] - 5)) : Math.max(L.len * 0.55, L.len - 1500, ...mine.map(c => c[1] + 5));
  let sB = lim;
  if(e.type === 'bay'){
    // beyond the bay's own throat, at a place free on the branch
    const own = mine.find(c => c[0] <= sE + 1 && c[1] >= sE - 1); let b = own ? (io > 0 ? own[1] + 25 : own[0] - 25) : sE + io * 250;
    for(let k = 0; k < 40 && L.claims.some(([x, y]) => b > x - 5 && b < y + 5); k++) b += io * 20;
    sB = clamp(b, 30, L.len - 30);
  }
  else for(let k = 1; k < 400; k++){
    const s = sE + io * k * 10; if((s - lim) * io >= 0) break;
    const c = L.at(s), ahead = (c.x - pJ.x) * pJ.tx * sg + (c.z - pJ.z) * pJ.tz * sg, i = P.nearestIndex(c), d = Math.hypot(P.X[i] - c.x, P.Z[i] - c.z);
    if(d > (P.lanes.length > 1 ? 34 : 24) && ahead > 30){ sB = s; break; }
  }
  const pB = L.at(sB), side = Math.sign((pB.x - pJ.x) * pJ.nx + (pB.z - pJ.z) * pJ.nz) || 1;
  const PL = P.lanes.length > 1 ? P.run[side > 0 ? 0 : 1] : P.run[0], p0 = P.at(sJ, PL.lat(sJ));
  const t3 = {x: pB.tx * io, z: pB.tz * io}, D = Math.hypot(pB.x - p0.x, pB.z - p0.z), k0 = D * 0.42;
  const c1 = {x: p0.x + pJ.tx * sg * k0, z: p0.z + pJ.tz * sg * k0}, c2 = {x: pB.x - t3.x * k0, z: pB.z - t3.z * k0};
  const raw = [];
  for(let i = 0; i <= 300; i++){ const t = i / 300, u = 1 - t; raw.push({x: u * u * u * p0.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * pB.x, z: u * u * u * p0.z + 3 * u * u * t * c1.z + 3 * u * t * t * c2.z + t * t * t * pB.z}); }
  let acc = 0; raw[0].s = 0; for(let i = 1; i < raw.length; i++){ acc += Math.hypot(raw[i].x - raw[i - 1].x, raw[i].z - raw[i - 1].z); raw[i].s = acc; }
  const n = Math.max(3, Math.ceil(acc / 4)), pts = [];
  for(let i = 0, j = 0; i <= n; i++){ const s = acc * i / n; while(j < raw.length - 2 && raw[j + 1].s < s) j++; const f = (s - raw[j].s) / Math.max(1e-6, raw[j + 1].s - raw[j].s);
    const x = lerp(raw[j].x, raw[j + 1].x, f), z = lerp(raw[j].z, raw[j + 1].z, f); pts.push({x, z, y: lerp(p0.y, pB.y, s / acc), g: heightAt(x, z)}); }
  // follow the ground a little, without leaving the levels at either end
  const ys = pts.map(p => Math.max(p.y, p.g + 0.35));
  for(let pass = 0; pass < 3; pass++) for(let i = 1; i < pts.length - 1; i++) ys[i] = (ys[i - 1] + ys[i] * 2 + ys[i + 1]) / 4;
  pts.forEach((p, i) => p.y = i === 0 ? p0.y : i === pts.length - 1 ? pB.y : Math.max(ys[i], p.g + 0.3));
  const cn = new Lane(null, null, {pts, kind: L.kind, role: 'conn', vmax: 13, cost: 5});
  joint(cn, 0, PL, sJ); joint(cn, cn.s1, R, sB);
  if(e.type !== 'bay'){ if(io > 0) L.run.forEach(l => l.s0 = sB); else L.run.forEach(l => l.s1 = sB); }
  return {sJ, sB};
}

// a fan of sidings or shed roads off a ladder of points, beside the line just outside a station
function yard(rec, roadLens, kind, shedName){
  const L = rec.L, K = G[L.kind], q = K.q * 1.25, sp = K.sp, N = roadLens.length, h = 12;
  const side = bayOn(L, rec.name, -rec.side) && !bayOn(L, rec.name, rec.side) ? rec.side : -rec.side, lane = L.lanes.length > 1 ? L.run[side > 0 ? 0 : 1] : L.run[0];
  const base = side * (rec.outer + sp + BED[L.kind] / 2 + 2 + (side === rec.side ? 22 : 0)), T1 = Math.max(20, tl(L.kind, base - lane.lat(rec.s), q));
  const u1 = T1 + 4, uk = k => u1 + k * sp / q, Lmax = Math.max(...roadLens), uEnd = (N > 1 ? uk(N - 1) : u1) + h + Lmax;
  const tries = rec.io ? [rec.io] : [1, -1];
  for(let shift = 0; shift <= 1600; shift += 80) for(const dl of tries){
    const s0 = (dl > 0 ? rec.hi + 8 : rec.lo - 8) + dl * shift, s1 = s0 + dl * (uEnd + 6);
    if(!free(L, Math.min(s0, s1), Math.max(s0, s1))) continue;
    const S = u => s0 + dl * u, ll = lane.lat(s0);
    const lead = new Lane(L, [[S(0), ll, 0], [S(T1), base, 0], [S(uEnd), base, 0]], {role: kind, lift: 0.03, vmax: 5, cost: 10, tag: shedName});
    joint(lead, S(0), lane, S(0)); lead.buf.add(R2(S(uEnd)));
    const roads = [{lane: lead, sEnd: S(uEnd), dl}];
    if(N > 1){
      const lad = new Lane(L, [[S(u1), base, 0], [S(u1 + h), base + side * q * h / 2, side * q * dl], [S(uk(N - 1)), base + side * (q * h / 2 + q * (uk(N - 1) - u1 - h)), side * q * dl]], {role: kind, lift: 0.03, vmax: 5, cost: 10});
      joint(lad, S(u1), lead, S(u1));
      const ladLat = u => lad.lat(S(u));
      for(let k = 1; k < N; k++){
        const l0 = ladLat(uk(k)), rl = new Lane(L, [[S(uk(k)), l0, side * q * dl], [S(uk(k) + h), l0 + side * q * h / 2, 0], [S(uEnd), l0 + side * q * h / 2, 0]], {role: kind, lift: 0.03, vmax: 4, cost: 10, tag: shedName});
        joint(rl, S(uk(k)), lad, S(uk(k))); rl.buf.add(R2(S(uEnd))); roads.push({lane: rl, sEnd: S(uEnd), dl});
      }
    }
    if(kind === 'shed'){ const len = Math.min(Lmax, G[L.kind].sp * 12); SHEDS.push({L, s0: S(uEnd - len), s1: S(uEnd + 1.5), lat0: base - side * sp * 0.6, lat1: base + side * ((N - 1) * sp + sp * 0.6), kind: L.kind, name: shedName}); }
    claim(L, s0, s1); return roads;
  }
  return null;
}

// which lines are joined to which (by their junctions), so a duty knows which sheds it can reach
function lineEnds(net){
  const lines = net.lines.map(d => LINES.get(d.id)).filter(Boolean), idx = new Map(lines.map((l, i) => [l, i]));
  lines.forEach(L => { if(!L.ends) L.ends = [endInfo(L, 0, lines, idx), endInfo(L, L.len, lines, idx)]; });
  return lines;
}
export function lineComponents(net){
  const lines = lineEnds(net), par = new Map(lines.map(l => [l, l])), find = l => { while(par.get(l) !== l) l = par.get(l); return l; };
  lines.forEach(L => L.ends.forEach(e => { if(e.P && (e.type === 'junction' || e.type === 'bay')){ const a = find(L), b = find(e.P); if(a !== b) par.set(a, b); } }));
  return l => par.has(l) ? find(l) : null;
}
export function buildNetwork(net, needs){
  ctx = {needs};
  // 1. what happens at each end of every line
  const lines = lineEnds(net);
  // 1b. a branch that starts at a station on its parent line has its own bay there, beside the parent's platforms,
  // with its own run-round loop; its first few hundred metres are moved over to make room
  lines.forEach(L => L.ends.forEach(e => {
    if(e.type !== 'junction') return;
    const st = L.stations.find(x => !x.closed && Math.abs(x.s - e.sE) < 400 && e.P.stations.some(p => p.name === x.name)); if(!st) return;
    const P = e.P, pP = P.at(e.sP), q = L.at(clamp(e.sE + e.io * 300, 0, L.len)), side = Math.sign((q.x - pP.x) * pP.nx + (q.z - pP.z) * pP.nz) || 1;
    const sc = L.kind === 'standard' ? 1 : L.kind === 'miniature' ? 0.35 : 0.65, already = (P.bays || []).filter(b => b.name === st.name && b.side === side).length;
    const off = ((P.lanes.length > 1 ? 24 : 17) + already * 26) * sc, D = (600 + already * 300) * sc;
    const sE = e.sE, len = L.len, io = e.io;
    L.shift(s => { const u = io > 0 ? s : len - s, w = 1 - (u >= D ? 1 : (u / D) * (u / D) * (3 - 2 * u / D)); return {x: pP.nx * side * off * w, z: pP.nz * side * off * w}; });
    L.ends.forEach(x => { if(x.sE > 0) x.sE = L.len; });
    e.type = 'bay'; e.side = side; e.station = st.name;
    (P.bays || (P.bays = [])).push({name: st.name, side});
  }));
  // 2. running lines, and the stations each line lays out itself
  lines.forEach(L => {
    L.claims = [...L.tunnels.map(t => [L.S[t.i0] - 30, L.S[t.i1] + 30]), ...L.bridges.map(b => [L.S[b.i0] - 15, L.S[b.i1] + 15])];
    L.run = L.lanes.length > 1 ? [new Lane(L, [[0, LANE, 0], [L.len, LANE, 0]], {pref: 1}), new Lane(L, [[0, -LANE, 0], [L.len, -LANE, 0]], {pref: -1})] : [new Lane(L, [[0, 0, 0], [L.len, 0, 0]])];
  });
  lines.forEach(L => {
    if(L.kind === 'closed') return;
    const dbl = L.lanes.length > 1, owned = L.stations.filter(st => !st.closed && !L.ends.some(e => e.type === 'junction' && Math.abs(st.s - e.sE) < 400 && e.P.stations.some(p => p.name === st.name)));
    // termini first (they need the ends of the line), then the big stations, then the rest
    const order = owned.map(st => { const end = L.ends.find(e => (e.type === 'term' || e.type === 'bay') && Math.abs(st.s - e.sE) < 400); return {st, end, big: needs.big.has(st.name)}; })
      .sort((a, b) => (!!b.end - !!a.end) || (b.big - a.big));
    order.forEach(({st, end, big}) => {
      let rec = null;
      if(end) rec = dbl ? dblTerm(L, st, end.sE, end.io) : sglTerm(L, st, end.sE, end.io);
      if(!rec) rec = dbl ? (big ? dblBig(L, st) || dblHalt(L, st) : dblHalt(L, st)) : sglLoop(L, st);
      if(rec){ rec.L = L; rec.s = st.s; rec.name = st.name; STCLAIM.push(rec); L.claims.at(-1).station = true; if(!LAYOUT.has(gkey(st.name, L.kind))) LAYOUT.set(gkey(st.name, L.kind), rec); LAYOUT.set(gkey(st.name, L.kind) + '@' + L.id, rec); }
    });
    // a line that ends at no station still ends at buffer stops
    L.ends.forEach(e => { if((e.type === 'term' || e.type === 'bay') && !L.claims.some(c => c.station && (c[0] <= e.sE + 1 && c[1] >= e.sE - 1))) L.run.forEach(l => l.buf.add(R2(e.sE))); });
  });
  // 3. junctions
  lines.forEach(L => L.ends.forEach(e => { if(e.type === 'junction' || e.type === 'bay') e.join = connect(L, e); }));
  // 4. engine sheds and carriage sidings where the duties need them
  needs.yards.forEach((y, key) => {
    const rec = LAYOUT.get(key) || LAYOUT.get(key.split('@')[0]); if(!rec){ console.warn('no station layout for a yard at', key); return; }
    const out = {shed: null, sidings: null};
    if(y.shed) out.shed = {name: y.shed.name, roads: yard(rec, new Array(y.shed.n).fill(G[rec.L.kind].sp * 6), 'shed', y.shed.name) || []};
    if(y.sidings && y.sidings.length) out.sidings = yard(rec, y.sidings, 'siding', null) || [];
    YARDS.set(key, out);
  });
  buildTracks();
  // platform roads and yard roads as tracks
  ROADS.forEach(list => list.forEach(r => { const t = r.lane.tracks.find(t => (r.s0 + r.s1) / 2 >= t.s0 && (r.s0 + r.s1) / 2 <= t.s1); r.t = t; }));
  YARDS.forEach(y => [...(y.shed ? y.shed.roads : []), ...(y.sidings || [])].forEach(r => { r.t = r.lane.tracks.at(r.dl > 0 ? -1 : 0); }));
  draw();
  return {TRACKS, NODES, ROADS, YARDS};
}

function buildTracks(){
  const par = new Map(), find = k => { let r = k; while(par.has(r) && par.get(r) !== r) r = par.get(r); par.set(k, r); return r; };
  const key = (l, s) => l.id + ':' + R2(s).toFixed(2);
  JOINTS.forEach(([la, sa, lb, sb]) => { const a = find(key(la, sa)), b = find(key(lb, sb)); if(a !== b) par.set(a, b); });
  const nodes = new Map(), nodeOf = k => { const r = find(k); if(!nodes.has(r)) nodes.set(r, new Node()); return nodes.get(r); };
  LANES.forEach(l => {
    const cuts = [...new Set([R2(l.s0), R2(l.s1), ...l.cuts])].filter(s => s >= l.s0 - 0.01 && s <= l.s1 + 0.01).sort((a, b) => a - b);
    l.tracks = [];
    for(let i = 0; i < cuts.length - 1; i++){
      const a = cuts[i], b = cuts[i + 1]; if(b - a < 0.5) continue;
      const t = new Track(l, a, b); l.tracks.push(t);
      t.a = nodeOf(key(l, a)); t.b = nodeOf(key(l, b));
      t.bufA = l.buf.has(R2(a)); t.bufB = l.buf.has(R2(b));
    }
    if(l.conflict) l.conflictLane = l.conflict;
  });
  LANES.forEach(l => { if(l.conflict) l.tracks.forEach(t => t.conflict = l.conflict.tracks); });
  // which side of its node each track end is on, by the direction it leaves the node
  const ent = new Map();
  TRACKS.forEach(t => [['a', t.a], ['b', t.b]].forEach(([end, n]) => { if(!ent.has(n)) ent.set(n, []); ent.get(n).push({t, end}); }));
  ent.forEach((list, n) => {
    const dirOf = e => { const P = e.t.P, m = P.length / 3; const [i, j] = e.end === 'a' ? [0, 1] : [m - 1, m - 2]; const dx = P[j * 3] - P[i * 3], dz = P[j * 3 + 2] - P[i * 3 + 2], h = Math.hypot(dx, dz) || 1; return {x: dx / h, z: dz / h}; };
    const ref = dirOf(list[0]); const e0 = list[0], P = e0.t.P, i0 = e0.end === 'a' ? 0 : P.length / 3 - 1;
    n.x = P[i0 * 3]; n.y = P[i0 * 3 + 1]; n.z = P[i0 * 3 + 2];
    list.forEach(e => { const d = dirOf(e), sd = d.x * ref.x + d.z * ref.z >= 0 ? 'B' : 'A'; n[sd].push(e); e.t[e.end + 'Side'] = sd; });
    // the points lie normally for the straight road: the track on the same lane as the one on the other side
    for(const [s, o] of [['A', 'B'], ['B', 'A']]) if(n[s].length > 1){ const same = n[o].length === 1 ? n[s].findIndex(e => e.t.lane === n[o][0].t.lane) : -1; n.sel[s] = same >= 0 ? same : n[s].findIndex(e => e.t.role === 'run' || e.t.role === 'conn') >= 0 ? n[s].findIndex(e => e.t.role === 'run' || e.t.role === 'conn') : 0; }
  });
  // a node with nothing on one side is a dead end
  NODES.forEach(n => { n.dead = !n.A.length || !n.B.length; });
}

// ------------------------------------------------------------------ drawing the track, banks, buffers, platforms, buildings, sheds
function draw(){
  const grp = new THREE.Group(); scene.add(grp); ctx.grp = grp;
  const strips = new Map(), banks = {pos: [], idx: []};
  TRACKS.forEach(t => {
    if(t.kind === 'closed' && t.role !== 'run') return;
    const half = BED[t.kind] / 2, n = t.S.length, P = t.P;
    if(!strips.has(t.kind)) strips.set(t.kind, {pos: [], uv: [], idx: []});
    const st = strips.get(t.kind); let prev = -1, prevB = -1;
    const L = t.lane.line;
    for(let i = 0; i < n; i++){
      if(t.tun[i]){ prev = -1; prevB = -1; continue; }
      const j0 = Math.max(0, i - 1), j1 = Math.min(n - 1, i + 1), dx = P[j1 * 3] - P[j0 * 3], dz = P[j1 * 3 + 2] - P[j0 * 3 + 2], h = Math.hypot(dx, dz) || 1, nx = dz / h, nz = -dx / h;
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], b = st.pos.length / 3, s = t.s0 + t.S[i];
      st.pos.push(x + nx * half, y, z + nz * half, x - nx * half, y, z - nz * half); st.uv.push(0, s / 2.6, 1, s / 2.6);
      if(prev >= 0) st.idx.push(prev, prev + 1, b, prev + 1, b + 1, b);
      prev = b;
      // the bank under it, down to the ground
      const onBridge = L && L.bridges.some(br => s >= L.S[br.i0] && s <= L.S[br.i1]);
      if(onBridge){ prevB = -1; continue; }
      const w = half + 0.5, g = Math.min(heightAt(x + nx * w * 2, z + nz * w * 2), heightAt(x - nx * w * 2, z - nz * w * 2)), drop = Math.max(0.3, y - g + 0.3), top = y - 0.04, wide = w + drop * 1.3, bb = banks.pos.length / 3;
      banks.pos.push(x + nx * w, top, z + nz * w, x - nx * w, top, z - nz * w, x + nx * wide, top - drop, z + nz * wide, x - nx * wide, top - drop, z - nz * wide);
      if(prevB >= 0) banks.idx.push(prevB, prevB + 1, bb, prevB + 1, bb + 1, bb, prevB + 2, prevB, bb + 2, prevB, bb, bb + 2, prevB + 1, prevB + 3, bb + 1, prevB + 3, bb + 3, bb + 1);
      prevB = bb;
    }
  });
  strips.forEach((st, kind) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(st.pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(st.uv, 2)); geo.setIndex(st.idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, trackMaterial(kind)); m.receiveShadow = true; grp.add(m); });
  { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(banks.pos, 3)); geo.setIndex(banks.idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat(0x6f6a5c, 0.95, 0, {side: THREE.DoubleSide})); m.receiveShadow = true; grp.add(m); }
  // buffer stops
  const fx = new THREE.Group(); grp.add(fx);
  const red = mat(0xb8302a, 0.6), white = mat(0xeeeeee, 0.6), dark = mat(0x3a3a3a, 0.7), o = {};
  TRACKS.forEach(t => [[t.bufA, 0, -1], [t.bufB, t.len, 1]].forEach(([b, d, sg]) => { if(!b) return; t.at(d, o); const sc = BED[t.kind] / BED.standard, g = new THREE.Group(); g.position.set(o.x, o.y, o.z); g.rotation.y = Math.atan2(o.tx * sg, o.tz * sg); g.scale.setScalar(Math.max(0.35, sc)); fx.add(g);
    box(g, 2.9, 0.5, 0.35, red, 0, 1.05, 0); box(g, 0.5, 0.12, 0.37, white, 0, 1.05, 0); for(const x of [-0.8, 0.8]){ box(g, 0.25, 1.0, 0.25, dark, x, 0.55, -0.1); const st = box(g, 0.2, 1.3, 0.2, dark, x, 0.55, -0.9); st.rotation.x = 0.9; } }));
  // platforms
  PLATS.forEach(p => {
    const L = p.L, top0 = L.kind === 'standard' ? 0.9 : L.kind === 'miniature' ? 0.3 : 0.55;
    for(let s = p.s0; s < p.s1 - 0.1; s += 10){
      const len = Math.min(10, p.s1 - s), sc = s + len / 2; L.at(sc, p.lat, o); const top = L.at(sc, 0, {}).y + top0, gr = heightAt(o.x, o.z), h = Math.max(0.6, top - gr + 0.4);
      const m = add(fx, new THREE.BoxGeometry(p.w, h, len + 0.05), mat(0xa8a49a, 0.85), o.x, top - h / 2, o.z); m.rotation.y = Math.atan2(o.tx, o.tz);
      for(const e of [-1, 1]){ const ed = add(fx, new THREE.BoxGeometry(0.35, 0.05, len + 0.05), mat(0xeeeeee, 0.6), o.x + o.nx * e * (p.w / 2 - 0.18), top + 0.02, o.z + o.nz * e * (p.w / 2 - 0.18)); ed.rotation.y = m.rotation.y; }
    }
  });
  // station buildings
  BUILDS.forEach(b => {
    const L = b.L, sc = L.kind === 'standard' || L.kind === 'closed' ? 1 : L.kind === 'miniature' ? 0.45 : 0.7;
    L.at(b.s, b.lat, o); const top = L.at(b.s, 0, {}).y + 0.9 * sc;
    const g = new THREE.Group(); g.position.set(o.x, Math.min(top, heightAt(o.x, o.z) + 2) - 0.3, o.z); g.rotation.y = Math.atan2(o.tx, o.tz) + Math.PI / 2; g.scale.setScalar(sc); fx.add(g);
    if(b.concourse){ box(g, 6, 7, 2 * OUTER + 12, mat(0x9a4a3a, 0.85), 0, 3.5, 0); box(g, 7, 0.4, 2 * OUTER + 13, mat(0x4a4d52, 0.75), 0, 7.2, 0); return; }
    const bw = b.big ? 34 : 12, bd = b.big ? 12 : 6, bh = b.big ? 8 : 4.5;
    box(g, bd, bh, bw, mat(b.big ? 0x9a4a3a : 0xc9b28a, 0.85), 0, bh / 2, 0);
    for(const sd of [-1, 1]){ const r = box(g, bd / 2 / Math.cos(0.6) + 0.5, 0.25, bw + 0.8, mat(0x4a4d52, 0.75), sd * bd / 4, bh + Math.tan(0.6) * bd / 4, 0); r.rotation.z = -sd * 0.6; }
  });
  // engine sheds: a long shed over the ends of the roads, open at the front
  SHEDS.forEach(sh => {
    const L = sh.L, sc = sh.kind === 'standard' ? 1 : sh.kind === 'miniature' ? 0.45 : 0.7, hgt = 6.5 * sc, n = Math.ceil(Math.abs(sh.s1 - sh.s0) / 6);
    const w = Math.abs(sh.lat1 - sh.lat0), mid = (sh.lat0 + sh.lat1) / 2, wall = mat(0x8a4a36, 0.85), roof = mat(0x3c3f44, 0.8);
    for(let k = 0; k < n; k++){
      const s = lerp(sh.s0, sh.s1, (k + 0.5) / n), len = Math.abs(sh.s1 - sh.s0) / n; L.at(s, mid, o); const y = L.at(s, 0, {}).y, ry = Math.atan2(o.tx, o.tz);
      for(const e of [-1, 1]){ const m = add(fx, new THREE.BoxGeometry(0.5, hgt, len + 0.05), wall, o.x + o.nx * e * w / 2, y + hgt / 2, o.z + o.nz * e * w / 2); m.rotation.y = ry; }
      const r = add(fx, new THREE.BoxGeometry(w + 1.2, 0.35, len + 0.05), roof, o.x, y + hgt + 0.2, o.z); r.rotation.y = ry;
      const r2 = add(fx, new THREE.BoxGeometry(w * 0.3, 1.2, len + 0.05), roof, o.x, y + hgt + 0.9, o.z); r2.rotation.y = ry;
    }
    const sEnd = Math.abs(sh.s1 - sh.s0) > 0 ? sh.s1 : sh.s0; L.at(sEnd, mid, o); const y = L.at(sEnd, 0, {}).y; const bw = add(fx, new THREE.BoxGeometry(w, hgt, 0.5), wall, o.x, y + hgt / 2, o.z); bw.rotation.y = Math.atan2(o.tx, o.tz);
  });
  bake(fx);
}
