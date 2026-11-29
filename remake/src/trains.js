// trains.js: who works where, and the trains themselves, on the track network.
// DUTIES follows each engine's job in the TV series as the Thomas wiki describes it (Railway Series-only lines
// and engines run when the Railway Series is shown). Each engine sleeps in its shed (its home in the wiki where
// that shed is on the map); in the morning it goes out, couples to its coaches or trucks in the sidings, works its
// service between its two termini all day, calling at the stations between, and in the evening puts its train
// back in the sidings and goes home to the shed.
// A train finds its way with a shortest-path search over the tracks (reversing where it may), and moves under a
// simple block system: it reserves the track ahead as far as it needs to brake, sets the points as it reserves
// them, and lets them go once its last vehicle has passed. A single line is taken a whole section at a time,
// through to the next passing place, so two trains never meet head on. At a terminus the engine uncouples, runs
// round its train by the loop or the other platform road, and couples on at the other end.
import {clock, tod, clamp, lerp, canon, rng, hash} from './core.js';
import {scene, onFrame} from './world.js';
import {LINES} from './railway.js';
import {TRACKS, ROADS, YARDS, LAYOUT, G, gkey, nextOf, exitsOf, flip, onLane, lineComponents} from './network.js';
import {buildEngine, coach, wagon, SCALE} from './models.js';

const GREEN_EXP = 0x2f6a3a, RED_COACH = 0x8a2a22, ANNIE = 0xc0702e, BROWN = 0x6b3a2a, TEAL = 0x2f6a6a, SR_RED = 0x9a2a22, AR_GREEN = 0x5a7a3a;
// [engine, line, from, to, consist, speed m/s, calls ('all' or a list), job]
export const DUTIES = [
  ['gordon', 'main', 'Tidmouth', 'Vicarstown', {coach: GREEN_EXP, n: 6}, 32, ['Tidmouth', 'Knapford', 'Wellsworth', 'Maron', "Crovan's Gate", 'Vicarstown'], 'the Express, Tidmouth to Vicarstown'],
  ['rebecca', 'main', 'Knapford', 'Barrow-in-Furness', {coach: RED_COACH, n: 5}, 30, ['Knapford', 'Wellsworth', 'Kellsthorpe Road', "Crovan's Gate", 'Vicarstown', 'Barrow-in-Furness'], 'express passenger trains to the Mainland'],
  ['henry', 'main', 'Vicarstown', 'Tidmouth', {coach: GREEN_EXP, n: 4}, 26, 'all', 'stopping passenger trains along the Main Line'],
  ['james', 'main', 'Knapford', 'Vicarstown', {wagons: 'truck', n: 10, van: true}, 20, [], 'mixed goods along the Main Line'],
  ['emily', 'main', 'Tidmouth', 'Maron', {coach: TEAL, n: 2}, 24, 'all', 'local passenger trains with her own coaches'],
  ['murdoch', 'main', 'Knapford', 'Barrow-in-Furness', {wagons: 'truck', n: 16, van: true}, 16, [], 'long, heavy goods trains'],
  ['douglas', 'main', 'Wellsworth', 'Vicarstown', {wagons: 'truck', n: 10, van: true}, 18, [], 'goods trains on the Main Line'],
  ['donald', 'main', 'Tidmouth', 'Kellsthorpe Road', {wagons: 'truck', n: 9, van: true}, 18, [], 'goods trains on the Main Line'],
  ['nia', 'main', 'Tidmouth', 'Wellsworth', {wagons: 'truck', n: 7, van: true}, 18, [], 'goods trains between Tidmouth and Wellsworth'],
  ['thomas', 'ffarquhar', 'Knapford', 'Ffarquhar', {coaches: [['Annie', ANNIE], ['Clarabel', ANNIE]]}, 15, 'all', 'his branch line with Annie and Clarabel'],
  ['edward', 'brendam', 'Wellsworth', 'Brendam Docks', {coach: RED_COACH, n: 2}, 14, 'all', 'the branch line to Brendam'],
  ['duck', 'littlewest', 'Tidmouth', 'Arlesburgh', {coach: BROWN, n: 2}, 15, 'all', 'the Little Western to Arlesburgh'],
  ['toby', 'toby', 'Ulfstead', 'Maron', {coach: 0x8a5a3a, n: 1}, 9, 'all', 'the tramway with Henrietta'],
  ['mavis', 'ffquarry', null, null, {wagons: 'truck', n: 6}, 6, [], 'stone from Ffarquhar Quarry down the tramroad'],
  ['percy', 'harbour', null, null, {wagons: 'van', n: 3}, 7, [], 'the mail and the harbour trucks at Knapford'],
  ['oliver', 'callandale', null, null, {wagons: 'truck', n: 6, van: true}, 12, [], 'goods trains'],
  ['daisy', 'harwick', null, null, null, 15, 'all', 'the railcar service'],
  ['stanley', 'greatwaterton', null, null, {wagons: 'truck', n: 5}, 10, [], 'trucks to Great Waterton'],
  ['stepney', 'bluebell', null, null, {coach: BROWN, n: 2}, 11, 'all', 'heritage trains on the Bluebell Railway'],
  ['arthur', 'norramby', null, null, {wagons: 'truck', n: 6}, 12, [], 'goods to Norramby'],
  ['belle', 'rescue', null, null, null, 12, [], 'the Search and Rescue Centre line'],
  ['paxton', 'bmq', null, null, {wagons: 'truck', n: 6}, 10, [], 'stone from Blue Mountain Quarry'],
  ['diesel-10', 'dieselworks', null, null, {wagons: 'truck', n: 5}, 12, [], 'the Dieselworks line'],
  ['bill', 'chinaclay', null, null, {wagons: 'truck', n: 4}, 8, [], 'china clay trucks to the docks'],
  ['bash', 'misty', 'Logging Station', 'Logging Camp', {wagons: 'log', n: 3}, 7, [], 'logs from the Logging Camp'],
  ['dash', 'misty', 'Misty Island Tunnel Sidings', 'Logging Station', {wagons: 'log', n: 3}, 9, [], 'Jobi logs through the Misty Island Tunnel'],
  ['ferdinand', 'misty', 'Logging Camp', 'Misty Island Harbour', {wagons: 'log', n: 2}, 6, [], 'logs down to the harbour'],
  // the Skarloey Railway: each engine works its own stretch of the line, so that no two turn at the same station
  ['sir-handel', 'skarloey', "Crovan's Gate", 'Glennock', {nCoach: SR_RED, n: 3}, 7, 'all', 'passenger trains from Crovan\'s Gate'],
  ['peter-sam', 'skarloey', 'Rheneas', 'Mountain Village', {nCoach: SR_RED, n: 3}, 7, 'all', 'passenger trains up the line'],
  ['rheneas', 'skarloey', 'Blue Mountain Quarry', 'Hawin Tea Room', {nWagon: 'slate', n: 5}, 5, [], 'slate trains from the quarry'],
  ['duke', 'skarloey', 'Elephant Park', 'Ulfstead Castle', {nCoach: SR_RED, n: 2}, 5, 'all', 'passenger trains to Ulfstead'],
  ['duncan', 'wharf', null, null, {nWagon: 'slate', n: 5}, 6, [], 'slate trucks to the Wharf'],
  ['freddie', 'rockyway', null, null, {nWagon: 'slate', n: 4}, 6, [], 'trains on the Rocky Way'],
  // the Arlesdale Railway
  ['rex', 'arlesdale', 'Arlesburgh West', 'Ffarquhar Road', {mCoach: AR_GREEN, n: 4}, 7, 'all', 'passenger trains on the Arlesdale Railway'],
  ['bert', 'arlesdale', 'Marthwaite', 'Arlesdale', {mCoach: AR_GREEN, n: 4}, 7, 'all', 'passenger trains up the dale'],
  // the Culdee Fell Railway (the Railway Series)
  ['ernest', 'culdeefell', 'Kirk Machan', 'Shiloh', {rCoach: 0x8a3a2a, n: 1}, 3.5, 'all', 'trains up the mountain'],
  ['wilfred', 'culdeefell', 'Skarloey Road', 'Culdee Fell Summit', {rCoach: 0x8a3a2a, n: 1}, 3.5, 'all', 'trains up to the summit'],
];
// where the wiki's sheds are on the map
// where the wiki's sheds are on the map: the station, and the line it lies on
const SHED_AT = {'Tidmouth Sheds': ['Tidmouth', 'main'], 'Knapford Sheds': ['Knapford', 'main'], 'Wellsworth Sheds': ['Wellsworth', 'main'], 'Vicarstown Sheds': ['Vicarstown', 'main'],
  'Arlesburgh Shed': ['Arlesburgh', 'littlewest'], 'Skarloey Engine Sheds': ["Crovan's Gate", 'skarloey'], 'The Depot': ["Crovan's Gate", 'skarloey'],
  'Culdee Fell Engine Sheds': ['Kirk Machan', 'culdeefell'], 'Vicarstown Diesel Sheds': ['Vicarstown Dieselworks', 'dieselworks']};

const ACC = {standard: 0.32, narrow: 0.25, rack: 0.15, miniature: 0.3, industrial: 0.25, closed: 0.3}, BRK = 0.45, REVC = 150;
export const TRAINS = [];
const RAKES = new Set();

// ------------------------------------------------------------------ what each duty needs: its termini, stops, shed and sidings
function resolve(d, byId){
  const [id, lineId, from, to, consist, speed, calls, job] = d, e = byId.get(id), line = LINES.get(lineId);
  if(!e || !line) return null;
  const kind = line.kind === 'closed' ? 'standard' : line.kind;
  const st = line.stations.filter(s => !s.closed);
  const A = from || (st[0] && st[0].name);
  let B = to && to !== from ? to : (st.length > 1 ? st.at(-1).name : null);
  const sA = st.find(s => s.name === A); if(!sA) return null;
  let sB = st.find(s => s.name === B);
  if(!sB){
    // a line with one station of its own (a quarry tramroad): its other end is the nearest station on the line it joins
    const sEnd = sA.s < line.len / 2 ? line.len : 0, p = line.at(sEnd); let best = null;
    LINES.forEach(l => { if(l === line || l.kind !== line.kind) return; l.stations.forEach(x => { if(x.closed) return; const q = l.at(x.s), d = Math.hypot(q.x - p.x, q.z - p.z); if(d < 2500 && (!best || d < best.d)) best = {d, name: x.name}; }); });
    if(!best) return null;
    B = best.name; sB = {name: B, s: sEnd};
  }
  const lo = Math.min(sA.s, sB.s), hi = Math.max(sA.s, sB.s), fw = sB.s >= sA.s;
  let names = [...st, sB].filter(s => s.s >= lo - 1 && s.s <= hi + 1 && (s.name === A || s.name === B || calls === 'all' || (Array.isArray(calls) && calls.includes(s.name)))).sort((a, b) => fw ? a.s - b.s : b.s - a.s).map(s => s.name);
  names = names.filter((n, i) => names.indexOf(n) === i);
  const home = (e.residence || []).map(r => r.replace(/\s*\(.*\)/, '')).find(r => SHED_AT[r] && line.stations.length) || null;
  return {id, e, line, kind, A, B, names, consist, speed, calls, job, home, era: line.canon === 'RWS' || e.era === 'RWS' ? 'RWS' : 'T&F'};
}
const consistLen = (c, kind) => { if(!c) return 0; const sc = SCALE[kind] || 1, gap = G[kind].gap; let n = 0, L = 0;
  const addN = (k, len) => { n += k; L += k * len; };
  if(c.coaches) addN(c.coaches.length, 16 * sc); if(c.coach) addN(c.n, 16 * sc); if(c.nCoach) addN(c.n, 16 * 0.64); if(c.mCoach) addN(c.n, 16 * 0.34); if(c.rCoach) addN(c.n, 16 * 0.7);
  if(c.wagons) addN(c.n, (c.wagons === 'log' ? 9 : 6) * sc); if(c.nWagon) addN(c.n, 6 * 0.64); if(c.van) addN(1, 6 * sc); return L + n * gap; };
let RESOLVED = [];
export function planNeeds(db, net){
  const byId = new Map(db.engines.map(e => [e.id, e])), comp = lineComponents(net);
  RESOLVED = DUTIES.map(d => resolve(d, byId)).filter(Boolean);
  const big = new Set(['Tidmouth', 'Knapford', 'Wellsworth', 'Maron', "Crovan's Gate", 'Vicarstown', 'Barrow-in-Furness', 'Kellsthorpe Road']);
  const yards = new Map(), Y = k => { if(!yards.has(k)) yards.set(k, {shed: null, sidings: []}); return yards.get(k); };
  RESOLVED.forEach(r => {
    if(r.line.id === 'main'){ big.add(r.A); big.add(r.B); }
    // the shed: the engine's home in the wiki if it is a shed on the map, else one at the start of its run
    // a home shed on another, unconnected railway, or a long way from its work, is no use to it day to day: then
    // it sleeps in a shed at the start of its run
    const at = r.home && SHED_AT[r.home], hl = at && LINES.get(at[1]), hs = hl && hl.stations.find(s => s.name === at[0]), as = r.line.stations.find(s => s.name === r.A);
    const far = hs && as ? Math.hypot(hl.at(hs.s).x - r.line.at(as.s).x, hl.at(hs.s).z - r.line.at(as.s).z) : Infinity;
    const joined = hl === r.line || (hl && (r.line.ends || []).some(e => e.P === hl)) || (hl && (hl.ends || []).some(e => e.P === r.line));
    if(!(hl && hl.kind === r.line.kind && comp(hl) === comp(r.line) && joined && far < 20000)) r.home = null;
    const shedName = r.home || (/'s? Shed$/.test((r.e.residence || [])[0] || '') ? r.e.residence[0] : r.A + ' shed');
    r.shedKey = r.home ? gkey(at[0], r.kind) + '@' + at[1] : gkey(r.A, r.kind) + '@' + r.line.id; r.shedName = shedName;
    const y = Y(r.shedKey); if(!y.shed) y.shed = {name: shedName, n: 0}; r.shedRoad = y.shed.n++;
    if(r.consist){ r.sidKey = gkey(r.A, r.kind) + '@' + r.line.id; const ys = Y(r.sidKey); r.sidRoad = ys.sidings.length; ys.sidings.push(Math.max(30, consistLen(r.consist, r.kind) + 25)); }
  });
  yards.forEach(y => { if(y.shed) y.shed.n = clamp(y.shed.n, 2, 8); });
  RESOLVED.forEach(r => { const y = yards.get(r.shedKey); if(y && y.shed && !r.home) r.shedName = y.shed.name; });
  return {big, yards};
}

// ------------------------------------------------------------------ rakes: vehicles coupled together on the track
// a walk along the track that notes the tracks and nodes it passes
function walk(p, x, T, N){
  let t = p.t, d = p.d, dir = p.dir;
  for(let g = 0; g < 300; g++){
    const rem = dir > 0 ? t.len - d : d;
    if(x <= rem + 1e-9) return {t, d: d + dir * x, dir};
    x -= rem; const nx = nextOf(t, dir);
    if(!nx) return {t, d: dir > 0 ? t.len : 0, dir, end: true};
    if(N) N.add(nx.n); t = nx.t; dir = nx.dir; d = dir > 0 ? 0 : t.len; if(T) T.add(t);
  }
  return {t, d, dir};
}
const remOn = p => p.dir > 0 ? p.t.len - p.d : p.d;
const endNode = p => p.dir > 0 ? p.t.b : p.t.a;
const behindNode = p => p.dir > 0 ? p.t.a : p.t.b;
const posWorld = (p, o = {}) => p.t.at(p.d, o);

class Rake {
  constructor(veh, front, kind){ this.veh = veh; this.front = front; this.kind = kind; this.gap = G[kind].gap; this.v = 0; this.T = new Set(); this.N = new Set(); this.visibleEra = true; RAKES.add(this); }
  get len(){ return this.veh.reduce((a, v) => a + v.p.len, 0) + Math.max(0, this.veh.length - 1) * this.gap; }
  rear(){ return flip(walk(flip(this.front), this.len)); }
  // lay the vehicles out from the front back; note the tracks and nodes the rake covers or fouls
  place(ds = 0){
    const T = new Set([this.front.t]), N = new Set(), o = {};
    let p = flip(this.front), first = true;
    for(const v of this.veh){
      p = walk(p, (first ? 0 : this.gap) + v.p.len / 2, T, N); first = false;
      posWorld(p, o);
      const tx = -p.dir * o.tx, tz = -p.dir * o.tz, gr = -p.dir * o.grade, g = v.p.g;
      g.position.set(o.x, o.y, o.z); g.rotation.order = 'YXZ'; g.rotation.set(-Math.atan(gr) * (v.rev ? -1 : 1), Math.atan2(tx, tz) + (v.rev ? Math.PI : 0), 0);
      g.visible = this.visibleEra && !o.tun;
      if(ds) (g.userData.axles || []).forEach(a => a.g.rotation.x += ds * (v.rev ? -1 : 1) / (a.r * v.p.scale));
      p = walk(p, v.p.len / 2, T, N);
    }
    const clr = this instanceof Cut ? 3 : G[this.kind].clr;
    if(remOn(this.front) < clr && endNode(this.front)) N.add(endNode(this.front));
    if(remOn(p) < clr && endNode(p)) N.add(endNode(p));
    this.T.forEach(t => { if(!T.has(t)) t.occ.delete(this); }); T.forEach(t => t.occ.add(this));
    this.T = T; this.N = N;
  }
}
// coaches or trucks standing on their own
class Cut extends Rake {
  constructor(veh, front, kind, owner){ super(veh, front, kind); this.owner = owner; this.visibleEra = owner.visibleEra; this.place(); this.N.forEach(n => { if(!n.lock || n.lock === owner) n.lock = this; }); }
  dissolve(to){ this.T.forEach(t => t.occ.delete(this)); this.N.forEach(n => { if(n.lock === this) n.lock = to; }); RAKES.delete(this); }
}

// ------------------------------------------------------------------ finding the way: Dijkstra over (track, direction)
class Heap { constructor(){ this.a = []; } push(x){ const a = this.a; a.push(x); let i = a.length - 1; while(i){ const j = (i - 1) >> 1; if(a[j].C <= a[i].C) break; [a[i], a[j]] = [a[j], a[i]]; i = j; } }
  pop(){ const a = this.a, top = a[0], x = a.pop(); if(a.length){ a[0] = x; let i = 0; for(;;){ const l = 2 * i + 1, r = l + 1; let m = i; if(l < a.length && a[l].C < a[m].C) m = l; if(r < a.length && a[r].C < a[m].C) m = r; if(m === i) break; [a[i], a[m]] = [a[m], a[i]]; i = m; } } return top; } get size(){ return this.a.length; } }
// mode: 'svc' a train in service (it may only reverse where it stands, by running round), 'any' a light engine or
// a shunting move (it may reverse wherever it fits)
// Standing coaches and trucks block the way; another train only delays it. A train in service never runs on the
// wrong line of a double track, except for a short way inside a station (crossing over, running round, shunting).
function plan(rk, goals, mode, target, o = {}){
  const L = rk.len, c = Math.max(2, G[rk.kind].clr * 0.4), heap = new Heap(), seen = new Set(), free = !!o.ignoreOcc;
  const other = t => { let w = 0; for(const x of t.occ) if(x !== rk && x !== target){ if(x instanceof Cut) return 2; w = 1; } return w; };
  const wrong = (t, dir) => t.pref && t.pref !== dir;
  const allowed = (t, dir) => !wrong(t, dir) || t.len < 700;
  const pen = (t, dir) => (wrong(t, dir) ? 5 : 1);
  const extra = t => t.cost + (free ? 0 : (t.res && t.res !== rk ? 400 : 0) + (other(t) === 1 ? 3000 : 0));
  goals = goals.filter(g => allowed(g.t, g.dir) && (free || other(g.t) !== 2 || g.t === rk.front.t));
  if(!goals.length) return null;
  const byT = new Map(); goals.forEach(g => { const k = g.t.id * 2 + (g.dir > 0); if(!byT.has(k)) byT.set(k, []); byT.get(k).push(g); });
  heap.push({t: rk.front.t, dir: rk.front.dir, d0: rk.front.d, C: 0, tag: 's'});
  if(mode){ const r = rk.rear(); heap.push({t: r.t, dir: -r.dir, d0: r.d, C: REVC * (mode === 'svc' ? 1 : 1), tag: 'sr', flip: true}); }
  let pops = 0;
  while(heap.size && pops++ < 40000){
    const X = heap.pop();
    if(X.goal) return route(X);
    const key = X.t.id + '|' + X.dir + '|' + X.tag + (X.tag === 'e' ? '' : '|' + Math.round(X.d0));
    if(seen.has(key)) continue; seen.add(key);
    const t = X.t, dir = X.dir, p = pen(t, dir);
    for(const g of byT.get(t.id * 2 + (dir > 0)) || []){ const ahead = dir > 0 ? g.d - X.d0 : X.d0 - g.d; if(ahead >= -0.05) heap.push({goal: g, C: X.C + Math.max(0, ahead) * p + (g.cost || 0) + (!free && g.t !== rk.front.t && other(g.t) === 1 ? 3000 : 0), prev: X}); }
    const rem = dir > 0 ? t.len - X.d0 : X.d0;
    for(const e of exitsOf(t, dir)){ if(e.t.kind !== t.kind || !allowed(e.t, e.dir) || (!free && other(e.t) === 2)) continue; heap.push({t: e.t, dir: e.dir, d0: e.dir > 0 ? 0 : e.t.len, C: X.C + rem * p + extra(e.t), tag: 'e', prev: X}); }
    // turning back on this track: the whole rake must stand clear of the node behind it
    if(mode === 'any' || (mode === 'svc' && false)){
      const dead = !exitsOf(t, dir).length, endM = dead ? 2 : c;
      const dr = dir > 0 ? Math.max(X.d0, L + c) : Math.min(X.d0, t.len - L - c);
      if((dir > 0 ? dr <= t.len - endM : dr >= endM) && allowed(t, -dir)) heap.push({t, dir: -dir, d0: dr - dir * L, C: X.C + Math.abs(dr - X.d0) * p + REVC, tag: 'r', dr, prev: X});
    }
  }
  return null;
}
function route(G0){
  const chain = []; for(let x = G0; x; x = x.prev) chain.unshift(x);
  const goal = chain.pop(), legs = []; let cur = {segs: []}, flipFirst = false;
  chain.forEach((x, i) => {
    if(x.tag === 'sr') flipFirst = true;
    if(x.tag === 'r'){ const pv = chain[i - 1]; cur.stop = {t: pv.t, d: x.dr, dir: pv.dir}; legs.push(cur); cur = {segs: []}; }
    cur.segs.push({t: x.t, dir: x.dir});
  });
  cur.stop = goal.goal; legs.push(cur);
  return {legs, flipFirst, goal: goal.goal};
}

// ------------------------------------------------------------------ an engine and its train
class Train extends Rake {
  constructor(r){
    const sc = SCALE[r.kind] || 1, unit = buildEngine(r.e), cars = makeConsist(r.consist, sc, r.kind);
    unit.forEach(p => scene.add(p.g)); cars.forEach(p => scene.add(p.g));
    super([...unit.map(p => ({p, rev: false, eng: true})), ...cars.map(p => ({p, rev: false}))], null, r.kind);
    Object.assign(this, {r, e: r.e, line: r.line, job: r.job, vmax: r.speed, era: r.era});
    this.unit = unit; this.engLen = unit.reduce((a, p) => a + p.len, 0) + (unit.length - 1) * this.gap;
    this.stops = r.names.map(name => ({name})); this.status = 'Waiting to start'; this.held = {T: new Set(), N: new Set()};
    const h = rng(hash(r.id)); this.startH = 5.4 + h() * 1.4; this.endH = 21.6 + h() * 1.2; this.jitter = h;
    this.cut = null; this.target = null; this.routeR = null; this.blockedFor = 0;
  }
  get trainLen(){ return this.len; }
  get cars(){ return this.veh.filter(v => !v.eng); }
  get leads(){ return this.veh[0].eng; }
  onDuty(){ const h = tod() / 60; return h >= this.startH && h < this.endH; }
  // hold the track under the train and the track it has reserved ahead; let the rest go
  hold(){
    const T = new Set(this.T), N = new Set(this.N), R = this.routeR;
    if(R){ const leg = R.legs[R.li]; for(let j = leg.i; j <= leg.r; j++){ T.add(leg.segs[j].t); if(j < leg.r) N.add(endNode({t: leg.segs[j].t, dir: leg.segs[j].dir})); } }
    this.held.T.forEach(t => { if(!T.has(t) && t.res === this) t.res = null; }); this.held.N.forEach(n => { if(!N.has(n) && n.lock === this) n.lock = null; });
    T.forEach(t => { if(!t.res) t.res = this; }); N.forEach(n => { if(!n.lock) n.lock = this; });
    this.held = {T, N};
  }
  place(ds){ super.place(ds); this.hold(); }
  // ---- reserving the way: a track at a time on double lines, a whole section through to the next passing place on single ones
  freeT(t){ if(t.res && t.res !== this) return false; for(const o of t.occ) if(o !== this && o !== this.target) return false;
    if(t.conflict) for(const c of t.conflict){ if(c.res && c.res !== this) return false; for(const o of c.occ) if(o !== this) return false; } return true; }
  reserve(leg){
    const k = leg.segs.length - 1, look = this.v * this.v / (2 * BRK) + 120;
    while(leg.r < k && this.distEnd(leg, leg.r) < look){
      // a single line, or a wrong-road move on a double line, is taken all at once, with the track beyond it
      const chain = [leg.r + 1], single = s => (s.t.role === 'run' && s.t.lane.line && s.t.lane.line.lanes.length === 1) || s.t.role === 'conn' || (s.t.pref && s.t.pref !== s.dir);
      while(single(leg.segs[chain.at(-1)]) && chain.at(-1) < k) chain.push(chain.at(-1) + 1);
      // never stop foul of points: go on until the train can stand wholly on the last track it takes
      const room = this.len + 2 * G[this.kind].clr;
      while(chain.at(-1) < k && leg.segs[chain.at(-1)].t.len < room) chain.push(chain.at(-1) + 1);
      if(this.distStop(leg) - this.distEnd(leg, leg.r) < 1200) while(chain.at(-1) < k) chain.push(chain.at(-1) + 1);
      let ok = true;
      for(const j of chain){ const pv = leg.segs[j - 1], s = leg.segs[j], n = endNode({t: pv.t, dir: pv.dir});
        if(!this.freeT(s.t) || (n.lock && n.lock !== this && !(n.lock === this.target && this.pointsSet(n, pv, s)))){ ok = false; break; } }
      if(!ok) return false;
      for(const j of chain){ const pv = leg.segs[j - 1], s = leg.segs[j], n = endNode({t: pv.t, dir: pv.dir});
        this.setPoints(n, pv, s); if(n.lock !== this.target) n.lock = this; s.t.res = this; this.held.T.add(s.t); this.held.N.add(n); }
      leg.r = chain.at(-1);
    }
    return true;
  }
  pointsSet(n, pv, s){ const nx = nextOf(pv.t, pv.dir); return nx && nx.t === s.t; }
  setPoints(n, pv, s){
    const inSide = (pv.dir > 0 ? pv.t.bSide : pv.t.aSide), out = inSide === 'A' ? 'B' : 'A';
    const ko = n[out].findIndex(e => e.t === s.t && (e.end === 'a') === (s.dir > 0)); if(ko >= 0) n.sel[out] = ko;
    const ki = n[inSide].findIndex(e => e.t === pv.t); if(ki >= 0) n.sel[inSide] = ki;
  }
  distEnd(leg, j){ let d = remOn(this.front); for(let q = leg.i + 1; q <= j; q++) d += leg.segs[q].t.len; return d; }
  distStop(leg){ const k = leg.segs.length - 1, s = leg.stop; if(k === leg.i) return (leg.segs[k].dir > 0 ? s.d - this.front.d : this.front.d - s.d);
    let d = remOn(this.front); for(let q = leg.i + 1; q < k; q++) d += leg.segs[q].t.len; return d + (leg.segs[k].dir > 0 ? s.d : leg.segs[k].t.len - s.d); }
  // ---- driving one leg of a route
  drive(dt){
    const R = this.routeR, leg = R.legs[R.li], k = leg.segs.length - 1;
    const clear = this.reserve(leg);
    let auth, toStop = false;
    if(leg.r === k){ auth = this.distStop(leg); toStop = true; } else auth = Math.max(0, this.distEnd(leg, leg.r) - G[this.kind].clr);
    // the speed: the line's limit, slower over points and in yards, and able to stop at the end of the authority
    let cap = this.vmax, dist = 0;
    for(let j = leg.i; j <= Math.min(k, leg.r + 1) && dist < 900; j++){ const t = leg.segs[j].t, lim = t.vmax ? Math.min(this.vmax, t.vmax) : this.vmax; cap = Math.min(cap, Math.sqrt(lim * lim + 2 * BRK * dist)); dist = j === leg.i ? remOn(this.front) : dist + t.len; }
    cap = Math.min(cap, Math.sqrt(2 * BRK * Math.max(0, auth)) + (auth > 0.3 ? 0.25 : 0));
    const acc = ACC[this.kind] || 0.3;
    this.v += clamp(cap - this.v, -2 * BRK * dt, acc * dt); this.v = Math.max(0, Math.min(this.v, cap));
    const ds = Math.min(Math.max(0, auth), this.v * dt);
    if(ds > 0){ this.front = walk(this.front, ds); for(let j = leg.i; j <= leg.r; j++) if(leg.segs[j].t === this.front.t && leg.segs[j].dir === this.front.dir){ leg.i = j; break; } }
    this.place(ds);
    if(toStop && auth - ds < 0.05){ this.v = 0; return 'arrived'; }
    if(this.v < 0.05 && !toStop && auth - ds < 0.3){ this.blockedFor += dt; return 'blocked'; }
    this.blockedFor = 0; return 'moving';
  }
  start(route){ this.routeR = route; route.li = 0; route.legs.forEach(l => { l.i = 0; l.r = 0; }); this.blockedFor = 0; }
  turn(){ const r = this.rear(); this.front = flip(r); this.veh.reverse(); this.veh.forEach(v => v.rev = !v.rev); this.place(0); }
  // ---- coupling and uncoupling
  uncouple(){
    const eng = this.veh.filter(v => v.eng), cars = this.veh.filter(v => !v.eng); if(!cars.length) return null;
    let cutFront, end; const total = this.len;
    this.saved = {veh: this.veh.slice(), front: this.front, rev: this.veh.map(v => v.rev)};
    if(this.veh[0].eng){ cutFront = flip(walk(flip(this.front), this.engLen + this.gap)); end = 'front'; }
    else { cutFront = this.front; end = 'rear'; this.front = flip(walk(flip(this.front), total - this.engLen)); }
    this.veh = eng;
    const cut = new Cut(cars, cutFront, this.kind, this); this.cut = cut; this.cutEnd = end;   // end: where the engine stood
    this.place(0); return cut;
  }
  couple(cut, end){
    // end: which end of the cut the engine has come up to
    if(end === 'rear') this.veh = [...cut.veh, ...this.veh], this.front = cut.front;
    else { this.front = flip(cut.rear()); this.veh = [...cut.veh.slice().reverse().map(v => (v.rev = !v.rev, v)), ...this.veh]; }
    cut.dissolve(this); this.cut = null; this.turn();     // the engine leads away
  }
  // put a train back together exactly as it was before uncoupling, nothing having moved
  recouple(cut){ const S = this.saved; cut.dissolve(this); this.cut = null; this.veh = S.veh; this.veh.forEach((v, i) => v.rev = S.rev[i]); this.front = S.front; this.place(0); }
}
function makeConsist(c, sc, kind){
  if(!c) return [];
  const out = [];
  if(c.coaches) c.coaches.forEach(([name, col]) => out.push(coach(col, sc, name)));
  if(c.coach) for(let k = 0; k < c.n; k++) out.push(coach(c.coach, sc));
  if(c.nCoach) for(let k = 0; k < c.n; k++) out.push(coach(c.nCoach, 0.64));
  if(c.mCoach) for(let k = 0; k < c.n; k++) out.push(coach(c.mCoach, 0.34));
  if(c.rCoach) for(let k = 0; k < c.n; k++) out.push(coach(c.rCoach, 0.7));
  if(c.wagons) for(let k = 0; k < c.n; k++) out.push(wagon(c.wagons, sc));
  if(c.nWagon) for(let k = 0; k < c.n; k++) out.push(wagon(c.nWagon, 0.64));
  if(c.van) out.push(wagon('van', sc));
  return out;
}

// ------------------------------------------------------------------ where to stop
function stationGoals(tr, name, needRR){
  const roads = ROADS.get(gkey(name, tr.kind)) || [], out = [], hasCars = tr.veh.some(v => !v.eng);
  roads.forEach(r => {
    if(!r.t || (needRR && r.bay)) return;
    if(r.term){
      const io = r.term.io, x = hasCars ? tr.engLen + tr.gap - 6 : -1e9;
      let sF = hasCars ? r.term.rel - io * x : r.term.buf + io * 3; sF = io > 0 ? Math.max(sF, r.term.buf + 3) : Math.min(sF, r.term.buf - 3);
      const p = onLane(r.lane, sF, -io); if(p) out.push({...p, road: r, name});
      return;
    }
    for(const dir of [1, -1]){ if(r.lane.pref && r.lane.pref !== dir) continue; const p = onLane(r.lane, dir > 0 ? r.s1 - 5 : r.s0 + 5, dir); if(p) out.push({...p, road: r, name, cost: r.through ? 40 : 0}); }
  });
  return out;
}
function cutGoals(tr, cut, which){
  const out = [];
  if(which !== 'rear'){ const g = walk(cut.front, tr.gap); if(!g.end) out.push({...flip(g), end: 'front'}); }
  if(which !== 'front'){ const g = walk(flip(cut.rear()), tr.gap); if(!g.end) out.push({...flip(g), end: 'rear'}); }
  return out;
}
function roadGoal(r, tr){ const p = onLane(r.lane, r.sEnd - r.dl * 3, r.dl); return p ? [p] : []; }

// ------------------------------------------------------------------ the day's work, as a script for each train
function* wait(tr, secs, status){ let t = secs; while(t > 0){ if(status) tr.status = status; t -= yield; } }
// go to one of the goals; returns the goal reached, or null if there is no way
function* go(tr, goalsFn, mode, what, target){
  for(let tries = 0; tries < 400; tries++){
    tr.target = target || null;
    const route = plan(tr, goalsFn(), mode, target);
    if(!route){ yield* wait(tr, 20 + tr.jitter() * 30, `Waiting for a way to ${what}`); continue; }
    if(route.flipFirst) tr.turn();
    tr.start(route); let stuck = 0;
    for(;;){
      const R = tr.routeR, leg = R.legs[R.li];
      const res = tr.drive(yield);
      tr.status = res === 'blocked' ? `Waiting for the line ahead (to ${what})` : `Running to ${what}`;
      if(res === 'arrived'){
        if(R.li < R.legs.length - 1){ R.li++; tr.turn(); const nl = R.legs[R.li]; nl.i = 0; nl.r = 0; tr.place(0); continue; }
        tr.routeR = null; tr.hold(); tr.target = null; return route.goal;
      }
      // held up a long time: give back the track reserved ahead and think again, so that no two trains wait on each other for ever
      if(res === 'blocked' && tr.blockedFor > 150 + tr.jitter() * 120){ tr.routeR = null; tr.hold(); stuck++; yield* wait(tr, 15 + tr.jitter() * 45); break; }
    }
  }
  tr.status = `Could not find a way to ${what}`; return null;
}
// run round the train: uncouple, take the engine round by another road, couple on at the other end
function* runRound(tr, where){
  for(let tries = 0; tries < 6; tries++){
    const cut = tr.uncouple(); if(!cut) return true;
    const end = tr.cutEnd === 'front' ? 'rear' : 'front';
    const route = plan(tr, cutGoals(tr, cut, end), 'any', cut);
    if(route){
      tr.status = `Running round its train at ${where}`;
      const g = yield* go(tr, () => cutGoals(tr, cut, end), 'any', `the other end of its train at ${where}`, cut);
      if(g){ yield* wait(tr, 25, `Coupling on at ${where}`); tr.couple(cut, g.end); return true; }
      // could not get round: back to the train by whichever end it can reach
      const g2 = yield* go(tr, () => cutGoals(tr, cut), 'any', `its train at ${where}`, cut); if(g2){ tr.couple(cut, g2.end); return g2.end !== tr.cutEnd; }
      return false;
    }
    tr.recouple(cut);     // put back as it was
    yield* wait(tr, 30, `Waiting at ${where} for a road to run round`);
  }
  return false;
}
function* serviceTo(tr, name, last){
  const hasCars = tr.veh.some(v => !v.eng);
  for(let tries = 0; tries < 50; tries++){
    const goals = () => stationGoals(tr, name, last && hasCars);
    const ahead = plan(tr, goals(), null, null, {ignoreOcc: true});
    if(!ahead){
      if(!plan(tr, goals(), 'svc', null, {ignoreOcc: true})){ yield* wait(tr, 30, `Waiting to leave for ${name}`); continue; }
      // the way on is behind it: run round, or (with no train, or the engine already at the back) just reverse
      if(hasCars && tr.leads){ const ok = yield* runRound(tr, tr.at || 'the station'); if(!ok) tr.turn(); }
      else tr.turn();
      continue;
    }
    const g = yield* go(tr, goals, null, name);
    if(g){ tr.at = name; return true; }
  }
  return false;
}
function* trip(tr){
  const names = tr.r.names, i = Math.max(0, names.indexOf(tr.at)), toB = tr.towardB;
  const list = toB ? names.slice(i + 1) : names.slice(0, i).reverse();
  for(let k = 0; k < list.length; k++){
    const last = k === list.length - 1;
    const ok = yield* serviceTo(tr, list[k], last); if(!ok) break;
    if(!last) yield* wait(tr, 35 + tr.jitter() * 30, `Calling at ${list[k]}`);
  }
  tr.towardB = !toB;
  yield* wait(tr, 240 + tr.jitter() * 300, `At ${tr.at}`);
}
function* life(tr, inService){
  if(inService) yield* wait(tr, 20 + tr.jitter() * 240, `Waiting at ${tr.at}`);
  for(;;){
    if(tr.onDuty()){ yield* trip(tr); continue; }
    // the end of the day: back to the start, the train into the sidings, the engine to the shed
    if(tr.at !== tr.r.A){ tr.towardB = false; yield* trip(tr); continue; }
    const Y = YARDS.get(tr.r.sidKey), sid = Y && Y.sidings && Y.sidings[tr.r.sidRoad];
    const hasCars = tr.veh.some(v => !v.eng);
    let stabled = !hasCars;
    if(sid && hasCars){
      const g = yield* go(tr, () => roadGoal(sid, tr), 'any', `the sidings at ${tr.r.A}`);
      if(g){ yield* wait(tr, 40, `Uncoupling in the sidings at ${tr.r.A}`); tr.uncouple(); stabled = true; }
    }
    const S = YARDS.get(tr.r.shedKey), road = stabled && S && S.shed && S.shed.roads.length ? S.shed.roads[tr.r.shedRoad % S.shed.roads.length] : null;
    let home = false;
    if(road) home = !!(yield* go(tr, () => roadGoal(road, tr), 'any', tr.r.shedName));
    while(!tr.onDuty()) yield* wait(tr, 60, home ? `Resting in ${tr.r.shedName}` : `Resting at ${tr.r.A}`);
    // the morning: out of the shed, couple to the train, into the platform
    if(tr.cut){ const cut = tr.cut; const g = yield* go(tr, () => cutGoals(tr, cut), 'any', `its train at ${tr.r.A}`, cut); if(g){ yield* wait(tr, 30, `Coupling up at ${tr.r.A}`); tr.couple(cut, g.end); } }
    const g = yield* go(tr, () => stationGoals(tr, tr.r.A, false), 'any', tr.r.A);
    if(g) tr.at = tr.r.A;
    tr.towardB = true;
    yield* wait(tr, 300 + tr.jitter() * 300, `Waiting at ${tr.r.A}`);
  }
}

// ------------------------------------------------------------------ setting the trains out
function placeAt(tr, goal){
  tr.front = {t: goal.t, d: goal.d, dir: goal.dir};
  // the body must lie on free track, and not run off the end
  const T = new Set([goal.t]), N = new Set(), back = walk(flip(tr.front), tr.len, T, N);
  if(back.end) return false;
  for(const t of T){ for(const o of t.occ) if(o !== tr) return false; if(t.res && t.res !== tr) return false; }
  for(const n of N) if(n.lock && n.lock !== tr) return false;
  tr.place(0); return true;
}
export function startTrains(db){
  RESOLVED.forEach(r => {
    const tr = new Train(r); TRAINS.push(tr); r.e.train = tr;
    tr.visibleEra = r.era === 'T&F' || canon.era === 'RWS';
    // into service at one of its stations, facing on along the line
    const h = rng(hash(r.id + 'start')), names = r.names, order = names.map((n, i) => i).sort(() => h() - 0.5);
    let placed = false;
    for(const i of order){
      const towardB = i === 0 ? true : i === names.length - 1 ? false : h() < 0.5;
      tr.towardB = towardB;
      const next = towardB ? names[i + 1] : names[i - 1]; if(!next) continue;
      const goals = stationGoals(tr, names[i], false);
      for(const pass of [null, 'svc']) for(const g of goals){
        if(placed || !placeAt(tr, g)) continue;
        const rt = plan(tr, stationGoals(tr, next, false), pass, null, {ignoreOcc: true});
        if(rt){ tr.at = names[i]; placed = true; break; }
        tr.T.forEach(t => t.occ.delete(tr)); tr.T = new Set(); tr.N = new Set(); tr.hold();
      }
      if(placed) break;
    }
    if(!placed){ console.warn('could not place', r.id); tr.veh.forEach(v => v.p.g.visible = false); tr.dead = true; return; }
    tr.gen = life(tr, true); tr.gen.next();
  });
  const vis = () => { TRAINS.forEach(t => { t.visibleEra = t.era === 'T&F' || canon.era === 'RWS'; if(!t.dead) t.place(0); }); RAKES.forEach(c => { if(c instanceof Cut){ c.visibleEra = c.owner.visibleEra; c.place(); } }); };
  canon.listeners.push(vis); vis();
  onFrame((dt, simDt) => {
    // long simulated steps are taken in pieces so trains never jump past their stops
    const n = Math.min(40, Math.ceil(simDt / 1.0));
    for(let k = 0; k < n; k++) TRAINS.forEach(t => { if(t.visibleEra && !t.dead){ try { t.gen.next(simDt / n); } catch(err){ console.error(t.e.id, err); t.dead = true; } } });
  });
  return TRAINS;
}
