// trains.js: who works where, and the trains themselves.
// DUTIES follows each engine's job in the TV series as the Thomas wiki describes it (Railway Series-only lines
// and engines run when the Railway Series is shown). A single-track stretch has one train on it; the double-
// track Main Line carries several, each keeping left and a safe distance behind the train ahead.
// A train runs between its two termini, calling at the stations between, and at each end the engine runs
// round its train on the loop and couples on at the other end (so tank engines often run bunker-first).
import {clock, tod, clamp, lerp, canon, rng, hash} from './core.js';
import {scene, onFrame, view} from './world.js';
import {LINES} from './railway.js';
import {buildEngine, coach, wagon, SCALE} from './models.js';

const GREEN_EXP = 0x2f6a3a, RED_COACH = 0x8a2a22, ANNIE = 0xc0702e, BROWN = 0x6b3a2a, TEAL = 0x2f6a6a, SR_RED = 0x9a2a22, AR_GREEN = 0x5a7a3a;
// [engine, line, from, to, consist, speed m/s, calls ('all' or a list), hours]
export const DUTIES = [
  ['gordon', 'main', 'Tidmouth', 'Vicarstown', {coach: GREEN_EXP, n: 6}, 32, ['Tidmouth', 'Knapford', 'Wellsworth', 'Maron', "Crovan's Gate", 'Vicarstown'], 'the Express, Tidmouth to Vicarstown'],
  ['rebecca', 'main', 'Knapford', 'Barrow-in-Furness', {coach: RED_COACH, n: 5}, 30, ['Knapford', 'Wellsworth', 'Kellsthorpe Road', "Crovan's Gate", 'Vicarstown', 'Barrow-in-Furness'], 'express passenger trains to the Mainland'],
  ['henry', 'main', 'Tidmouth', "Crovan's Gate", {coach: GREEN_EXP, n: 4}, 26, 'all', 'stopping passenger trains along the Main Line'],
  ['james', 'main', 'Knapford', 'Vicarstown', {wagons: 'truck', n: 10, van: true}, 20, [], 'mixed goods along the Main Line'],
  ['emily', 'main', 'Tidmouth', 'Maron', {coach: TEAL, n: 2}, 24, 'all', 'local passenger trains with her own coaches'],
  ['murdoch', 'main', 'Tidmouth', 'Barrow-in-Furness', {wagons: 'truck', n: 16, van: true}, 16, [], 'long, heavy goods trains'],
  ['douglas', 'main', 'Wellsworth', 'Vicarstown', {wagons: 'truck', n: 10, van: true}, 18, [], 'goods trains on the Main Line'],
  ['donald', 'main', 'Tidmouth', 'Kellsthorpe Road', {wagons: 'truck', n: 9, van: true}, 18, [], 'goods trains on the Main Line'],
  ['nia', 'main', 'Tidmouth', 'Wellsworth', {wagons: 'truck', n: 7, van: true}, 18, [], 'goods trains between Tidmouth and Wellsworth'],
  ['thomas', 'ffarquhar', 'Knapford', 'Ffarquhar', {coaches: [['Annie', ANNIE], ['Clarabel', ANNIE]]}, 15, 'all', "his branch line with Annie and Clarabel"],
  ['edward', 'brendam', 'Wellsworth', 'Brendam Docks', {coach: RED_COACH, n: 2}, 14, 'all', "the branch line to Brendam"],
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
  // the Skarloey Railway: each engine works its own stretch of the line
  ['sir-handel', 'skarloey', "Crovan's Gate", 'Glennock', {nCoach: SR_RED, n: 3}, 7, 'all', 'passenger trains from Crovan\'s Gate'],
  ['peter-sam', 'skarloey', 'Glennock', 'Rheneas', {nCoach: SR_RED, n: 3}, 7, 'all', 'passenger trains up the line'],
  ['skarloey', 'skarloeyloop', null, null, {nCoach: SR_RED, n: 2}, 6, 'all', 'trains round the lake'],
  ['rusty', 'skarloey', 'Lakeside', 'Mountain Village', {nWagon: 'slate', n: 4}, 5, [], 'works trains'],
  ['rheneas', 'skarloey', 'Mountain Village', 'Blue Mountain Quarry', {nWagon: 'slate', n: 5}, 5, [], 'slate trains from the quarry'],
  ['duncan', 'wharf', null, null, {nWagon: 'slate', n: 5}, 6, [], 'slate trucks to the Wharf'],
  ['freddie', 'rockyway', null, null, {nWagon: 'slate', n: 4}, 6, [], 'trains on the Rocky Way'],
  ['duke', 'skarloey', 'Cronk Abbey', 'Elephant Park', {nCoach: SR_RED, n: 2}, 5, 'all', 'passenger trains'],
  ['mighty-mac', 'skarloey', 'Elephant Park', 'Rumblin Bridge', {nCoach: SR_RED, n: 2}, 5, 'all', 'passenger trains'],
  ['luke', 'skarloey', 'Rumblin Bridge', 'Ulfstead Castle', {nWagon: 'slate', n: 4}, 5, [], 'trains to Ulfstead'],
  // the Arlesdale Railway
  ['rex', 'arlesdale', 'Arlesburgh West', 'Ffarquhar Road', {mCoach: AR_GREEN, n: 4}, 7, 'all', 'passenger trains on the Arlesdale Railway'],
  ['bert', 'arlesdale', 'Ffarquhar Road', 'Arlesdale', {mCoach: AR_GREEN, n: 4}, 7, 'all', 'passenger trains up the dale'],
  // the Culdee Fell Railway (the Railway Series)
  ['ernest', 'culdeefell', 'Kirk Machan', 'Shiloh', {rCoach: 0x8a3a2a, n: 1}, 3.5, 'all', 'trains up the mountain'],
  ['culdee', 'culdeefell', 'Shiloh', 'Skarloey Road', {rCoach: 0x8a3a2a, n: 1}, 3.5, 'all', 'trains up the mountain'],
  ['wilfred', 'culdeefell', 'Skarloey Road', "Devil's Back", {rCoach: 0x8a3a2a, n: 1}, 3.5, 'all', 'trains up the mountain'],
  ['patrick', 'culdeefell', "Devil's Back", 'Culdee Fell Summit', {rCoach: 0x8a3a2a, n: 1}, 3.5, 'all', 'trains to the summit'],
];

const MAIN_LANE = 1.78, GAP = 0.6;
export const TRAINS = [];
class Train {
  constructor(e, line, sA, sB, consist, vmax, calls, job){
    Object.assign(this, {e, line, sA, sB, vmax, job, calls});
    const sc = SCALE[e.gauge] || 1;
    this.unit = buildEngine(e); this.unit.forEach(p => scene.add(p.g));
    this.cars = makeConsist(consist, sc); this.cars.forEach(p => scene.add(p.g));
    this.sc = sc; this.double = line.lanes.length > 1;
    this.unitLen = this.unit.reduce((a, p) => a + p.len + GAP * sc, 0);
    this.trainLen = this.unitLen + this.cars.reduce((a, p) => a + p.len + GAP * sc, 0);
    this.dir = sB > sA ? 1 : -1; this.facing = this.dir; this.v = 0; this.rr = null; this.latFrom = null; this.blend = 0;
    this.lo = Math.min(sA, sB); this.hi = Math.max(sA, sB);
    this.s = this.dir > 0 ? Math.min(this.lo + this.trainLen + 5, this.hi) : Math.max(this.hi - this.trainLen - 5, this.lo);
    this.phase = 'dwell'; this.timer = 20 + Math.random() * 200; this.stops = this.stopList(); this.lastStop = null; this.status = 'Waiting to start';
  }
  stopList(){
    return this.line.stations.filter(st => !st.closed && st.s > this.lo + 30 && st.s < this.hi - 30 && (this.calls === 'all' || (Array.isArray(this.calls) && this.calls.includes(st.name))));
  }
  lane(){ return this.double ? MAIN_LANE * this.dir : 0; }
  lat(){ if(this.latFrom === null) return this.lane(); const k = Math.min(1, this.blend / 90); if(k >= 1){ this.latFrom = null; return this.lane(); } return lerp(this.latFrom, this.lane(), k * k * (3 - 2 * k)); }
  // lay out the train from its front (at s) back along the line; the engine leads unless it is running round
  place(ds){
    const L = this.line, o = {}, lat = this.lat(), sc = this.sc;
    const placeOne = (p, c, la, face, spin) => { L.at(c, la, o); p.g.position.set(o.x, o.y, o.z); p.g.rotation.order = 'YXZ';
      p.g.rotation.set(-Math.atan(o.grade) * face, Math.atan2(o.tx, o.tz) + (face > 0 ? 0 : Math.PI), 0); p.g.visible = this.visibleEra && !L.inTunnel(c);
      if(spin) (p.g.userData.axles || []).forEach(a => a.g.rotation.x += spin / (a.r * p.scale)); };
    let s = this.rr ? this.s - this.dir * this.unitLen : this.s;
    if(!this.rr){ const order = this.facing === this.dir ? this.unit : [...this.unit].reverse();
      order.forEach(p => { const c = s - this.dir * p.len / 2; placeOne(p, c, lat, this.facing, ds * this.dir * this.facing); s = c - this.dir * (p.len / 2 + GAP * sc); }); }
    this.cars.forEach(p => { const c = s - this.dir * p.len / 2; placeOne(p, c, lat, this.dir, ds); s = c - this.dir * (p.len / 2 + GAP * sc); });
    if(this.rr){                                               // the engine running round its train on the loop, or on the other track
      const R = this.rr, k = R.k, out = this.double ? -this.lane() : this.lane() + 4.4 * sc, w = Math.min(1, k * 5, (1 - k) * 5), la = lerp(this.lane(), out, w * w * (3 - 2 * w));
      let se = lerp(R.s0, R.s1, k);
      this.unit.forEach(p => { const c = se - this.facing * p.len / 2; placeOne(p, c, la, this.facing, -R.ds * this.dir * this.facing); se = c - this.facing * (p.len / 2 + GAP * sc); });
    }
  }
  // the gap from our front to the back of the train ahead on the same track
  ahead(){
    let gap = Infinity;
    for(const t of TRAINS){ if(t === this || t.line !== this.line || !t.visibleEra || t.lane() !== this.lane()) continue;
      const rear = t.s - t.dir * t.trainLen, d = Math.min(rear * this.dir, t.s * this.dir) - this.s * this.dir; if(d > 0 && d < gap) gap = d; }
    return gap;
  }
  step(dt){
    let ds = 0;
    const end = this.dir > 0 ? this.hi : this.lo;
    if(this.phase === 'run'){
      let target = end, name = null;
      for(const st of this.stops){ const tgt = st.s + this.dir * 20, d = (tgt - this.s) * this.dir; if(st !== this.lastStop && d > 1 && d < (target - this.s) * this.dir){ target = tgt; name = st.name; } }
      const dist = Math.max(0, (target - this.s) * this.dir), acc = this.line.kind === 'standard' ? 0.35 : 0.25;
      let vmax = Math.min(this.vmax, Math.sqrt(2 * acc * 1.4 * dist) + 0.3);
      if(this.double){ const g = this.ahead(); if(g < Infinity) vmax = Math.min(vmax, Math.sqrt(2 * acc * Math.max(0, g - 220))); }
      this.v += clamp(vmax - this.v, -acc * 2 * dt, acc * dt);
      ds = Math.min(dist, Math.max(0, this.v) * dt); this.s += this.dir * ds; this.blend += ds;
      if(dist - ds < 0.3){ this.v = 0;
        if(name){ this.phase = 'stop'; this.timer = 40 + Math.random() * 30; this.lastStop = this.stops.find(s => s.name === name); this.status = 'Calling at ' + name; }
        else { this.phase = 'term'; this.timer = 150 + Math.random() * 150; this.status = 'At ' + this.endName(this.dir); } }
      else this.status = 'Running to ' + (name || this.endName(this.dir));
    } else if(this.phase === 'stop'){ if((this.timer -= dt) <= 0) this.phase = 'run'; }
    else if(this.phase === 'term'){
      if((this.timer -= dt) <= 0){
        if(this.double && TRAINS.some(t => t !== this && t.visibleEra && t.line === this.line && t.lane() === -this.lane() && Math.abs(t.s - this.s) < this.trainLen + 700)){ this.timer = 20; this.status = 'Waiting at ' + this.endName(this.dir) + ' for the other line to clear'; }
        else { this.rr = {s0: this.s, s1: this.s - this.dir * (this.trainLen + 14), k: 0, ds: 0}; this.phase = 'rr'; this.status = 'Running round at ' + this.endName(this.dir); }
      }
    } else if(this.phase === 'rr'){
      const len = Math.abs(this.rr.s1 - this.rr.s0) + 30, step = Math.min(dt * 3.5, (1 - this.rr.k) * len);
      this.rr.k = Math.min(1, this.rr.k + step / len); this.rr.ds = step;
      if(this.rr.k >= 1){
        const rear = this.s - this.dir * this.trainLen;          // the back of the train, where the engine now couples on
        this.rr = null; this.latFrom = this.lane(); this.blend = 0;
        this.dir = -this.dir; this.cars.reverse(); this.s = rear + this.dir * this.unitLen; this.stops = this.stopList(); this.lastStop = null;
        this.phase = 'dwell'; this.timer = 90 + Math.random() * 60;
      }
    } else if(this.phase === 'dwell'){
      if((this.timer -= dt) <= 0){ if(this.onDuty()){ this.phase = 'run'; this.lastStop = null; } else { this.timer = 300; this.status = 'Resting at ' + this.endName(-this.dir); } }
      else if(!/Resting/.test(this.status)) this.status = 'Waiting to leave ' + this.endName(-this.dir);
    }
    this.place(ds);
  }
  onDuty(){ const h = tod() / 60; return h >= 6 && h < 22.5; }
  endName(dir){ const s = dir > 0 ? this.hi : this.lo; const st = this.line.stations.reduce((m, x) => !m || Math.abs(x.s - s) < Math.abs(m.s - s) ? x : m, null); return st ? st.name : this.line.name; }
}
function makeConsist(c, sc){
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

export function startTrains(db){
  const byId = new Map(db.engines.map(e => [e.id, e]));
  DUTIES.forEach(d => {
    const [id, lineId, from, to, consist, speed, calls, job] = d; if(!lineId) return;
    const e = byId.get(id), line = LINES.get(lineId); if(!e || !line) return;
    const stA = from ? line.stations.find(s => s.name === from) : null, stB = to ? line.stations.find(s => s.name === to) : null;
    let sA = stA ? stA.s : 30, sB = stB ? stB.s : line.len - 30;
    // where two stretches meet at a station, each train turns back short of it, on its own side
    if(stA && stA.s > 40) sA = stA.s + 25 * Math.sign(sB - sA); if(stB && stB.s < line.len - 40) sB = stB.s - 25 * Math.sign(sB - sA);
    const t = new Train(e, line, clamp(sA, 20, line.len - 20), clamp(sB, 20, line.len - 20), consist, speed, calls, job);
    t.era = line.canon === 'RWS' || e.era === 'RWS' ? 'RWS' : 'T&F';
    if(t.double){ const r = rng(hash(id)); for(let k = 0; k < 30; k++){ const dir = r() < 0.5 ? 1 : -1, s = lerp(t.lo + t.trainLen + 50, t.hi - 50, r());
        if(!TRAINS.some(o => o.line === line && o.dir === dir && Math.abs(o.s - s) < 900)){ t.dir = dir; t.facing = dir; t.s = s; t.stops = t.stopList(); t.phase = 'run'; break; } } }
    TRAINS.push(t);
    e.train = t;
  });
  const vis = () => TRAINS.forEach(t => { t.visibleEra = t.era === 'T&F' || canon.era === 'RWS'; [...t.unit, ...t.cars].forEach(p => p.g.visible = t.visibleEra); t.place(0); });
  canon.listeners.push(vis); vis();
  onFrame((dt, simDt) => {
    // long simulated steps are taken in pieces so trains never jump past their stops
    const n = Math.min(40, Math.ceil(simDt / 1.0));
    for(let k = 0; k < n; k++) TRAINS.forEach(t => { if(t.visibleEra) t.step(simDt / n); });
  });
  return TRAINS;
}
