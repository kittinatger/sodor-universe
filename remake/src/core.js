// core.js: the remake's ground rules. The world is in real metres: x east, z south, y up. Map positions are
// pixels on the island outline (Sam Wilkinson's TV map, traced): 10 miles to 183 px on its scale bar.
export const T = window.SODOR_TERRAIN;
export const PX_M = 10 * 1609.344 / 183;                       // metres per map pixel (about 88 m)
export const H_M = 0.0852 / (1 / (10 * 1609.344 / 183 * 6)) / T.hScale;   // metres per stored height unit
export const pxToWorld = (px, py) => ({x: (px - T.imgW / 2) * PX_M, z: (py - T.imgH / 2) * PX_M});
export const worldToPx = (x, z) => ({px: x / PX_M + T.imgW / 2, py: z / PX_M + T.imgH / 2});
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const rng = seed => { let s = (seed >>> 0) || 1; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; };
export const hash = str => { let h = 2166136261; for(let i = 0; i < str.length; i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
export const hex = c => '#' + (c >>> 0).toString(16).padStart(6, '0');

// the clock: simulated minutes since Monday 00:00
export const clock = {t: 7 * 60, speed: 1, paused: false};
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const tod = () => ((clock.t % 1440) + 1440) % 1440;
export const dayName = () => DAYS[Math.floor(clock.t / 1440) % 7];
export const fmt = m => { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(Math.floor(m % 60)).padStart(2, '0'); };

// the canon being shown: the TV series first, the Railway Series where it differs
export const canon = {era: 'T&F', listeners: []};
export function setEra(era){ canon.era = era; canon.listeners.forEach(f => f(era)); }

export async function loadData(){
  const [db, net] = await Promise.all([fetch('data/db.json').then(r => r.json()), fetch('data/network.json').then(r => r.json())]);
  return {db, net};
}

// shared materials, cached by colour and finish
const mats = new Map();
export function mat(color, rough = 0.6, metal = 0, opts = null){
  const key = color + '|' + rough + '|' + metal + (opts ? JSON.stringify(opts) : '');
  let m = mats.get(key);
  if(!m){ m = new THREE.MeshStandardMaterial(Object.assign({color, roughness: rough, metalness: metal}, opts || {})); mats.set(key, m); }
  return m;
}
export const glass = () => mat(0x1d2a33, 0.12, 0.5, {side: THREE.DoubleSide});
export function add(parent, geo, m, x = 0, y = 0, z = 0){ const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); parent.add(me); return me; }
export const box = (p, w, h, d, m, x, y, z) => add(p, new THREE.BoxGeometry(w, h, d), m, x, y, z);
export function cylX(p, r1, r2, len, m, x, y, z, seg = 16){ const g = new THREE.CylinderGeometry(r1, r2, len, seg); g.rotateZ(Math.PI / 2); return add(p, g, m, x, y, z); }
export function cylY(p, r1, r2, len, m, x, y, z, seg = 16){ return add(p, new THREE.CylinderGeometry(r1, r2, len, seg), m, x, y, z); }
export function cylZ(p, r1, r2, len, m, x, y, z, seg = 16){ const g = new THREE.CylinderGeometry(r1, r2, len, seg); g.rotateX(Math.PI / 2); return add(p, g, m, x, y, z); }
export function canvasTex(w, h, draw){ const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t; }

// merge every plain-coloured mesh of a group into one mesh per finish, with vertex colours (fast to draw)
const vcMats = new Map();
export function bake(group){
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert(), m4 = new THREE.Matrix4(), buckets = new Map();
  const keep = [];
  group.traverse(o => {
    if(!o.isMesh) return;
    const m = o.material;
    if(m.map || m.transparent || (m.emissive && m.emissive.getHex())){ keep.push(o); return; }
    const key = (m.roughness < 0.45 ? 'g' : m.roughness < 0.75 ? 's' : 'm') + (m.metalness > 0.3 ? 'M' : '') + (m.side === THREE.DoubleSide ? 'D' : '');
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(m4.multiplyMatrices(inv, o.matrixWorld));
    g.deleteAttribute('uv');
    const n = g.attributes.position.count, col = new Float32Array(n * 3);
    for(let i = 0; i < n; i++){ col[i * 3] = m.color.r; col[i * 3 + 1] = m.color.g; col[i * 3 + 2] = m.color.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if(!buckets.has(key)) buckets.set(key, {proto: m, geos: []});
    buckets.get(key).geos.push(g);
  });
  const kept = keep.map(o => { const c = o.clone(); c.matrix.multiplyMatrices(inv, o.matrixWorld); c.matrix.decompose(c.position, c.quaternion, c.scale); return c; });
  while(group.children.length) group.remove(group.children[0]);
  buckets.forEach(({proto, geos}, key) => {
    let n = 0; geos.forEach(g => n += g.attributes.position.count);
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
    geos.forEach(g => { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); col.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; });
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    let vm = vcMats.get(key);
    if(!vm){ vm = new THREE.MeshStandardMaterial({vertexColors: true, roughness: proto.roughness, metalness: proto.metalness, side: proto.side}); vcMats.set(key, vm); }
    const me = new THREE.Mesh(geo, vm); me.castShadow = true; me.receiveShadow = true; group.add(me);
  });
  kept.forEach(c => group.add(c));
  return group;
}
