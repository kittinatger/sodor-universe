// terrain.js: the island's ground, from the height map (in metres), and the shape of the land under it.
// Region codes: 1 Sodor, 4 Misty Island (raised here, a couple of miles off the south coast below Brendam,
// as the Thomas wiki and Sam Wilkinson's 2018 map place it); everything else is the Mainland or the Isle of Man.
import {T, H_M, PX_M, pxToWorld, smooth, clamp, canvasTex} from './core.js';

export const COLS = T.cols, ROWS = T.rows, STEP = T.step;
export const HEIGHTS = (() => {
  const bin = atob(T.heights), bytes = new Uint8Array(bin.length);
  for(let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const i16 = new Int16Array(bytes.buffer), out = new Float32Array(i16.length);
  for(let i = 0; i < i16.length; i++) out[i] = i16[i] * H_M;
  return out;
})();
export const REGION = (() => { const bin = atob(T.region), out = new Uint8Array(bin.length); for(let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; })();

// Misty Island: steep, wooded, about 6 km across, its hills a little over 100 m
export const MISTY = {cx: 480, cy: 838, a: 34, b: 18, rot: 0.12};
(function raiseMisty(){
  const {cx, cy, a, b, rot} = MISTY, cr = Math.cos(rot), sr = Math.sin(rot);
  const n2 = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };
  const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
    return (n2(i, j) * (1 - u) + n2(i + 1, j) * u) * (1 - v) + (n2(i, j + 1) * (1 - u) + n2(i + 1, j + 1) * u) * v; };
  for(let r = 0; r < ROWS; r++) for(let c = 0; c < COLS; c++){
    const px = c * STEP, py = r * STEP, dx = px - cx, dy = py - cy;
    if(Math.abs(dx) > a * 1.6 || Math.abs(dy) > a * 1.6) continue;
    const u = dx * cr + dy * sr, v = -dx * sr + dy * cr, th = Math.atan2(v / b, u / a);
    const e = Math.hypot(u / a, v / b) * (1 + 0.1 * Math.sin(3 * th + 1.3) + 0.07 * Math.sin(5 * th + 0.4) + 0.04 * Math.sin(9 * th + 2.1));
    let h;
    if(e < 1) h = Math.max(2, 3 + 110 * Math.pow(1 - e * e, 0.75) * (0.7 + 0.6 * vn(px / 8, py / 8)) - 28 * Math.exp(-((u + 10) ** 2 / 30 + (v - 8) ** 2 / 40)));
    else if(e < 1.45) h = -2 - 28 * (e - 1) / 0.45;
    else continue;
    const i = r * COLS + c;
    HEIGHTS[i] = e < 1 ? h : Math.max(HEIGHTS[i], h);
    if(e < 1.02) REGION[i] = 4;
  }
})();

// the height of the drawn ground itself (the same triangles as the mesh), in metres
export function heightAt(x, z){
  const c = clamp(x / PX_M / STEP + T.imgW / 2 / STEP, 0, COLS - 1.001), r = clamp(z / PX_M / STEP + T.imgH / 2 / STEP, 0, ROWS - 1.001);
  const c0 = Math.floor(c), r0 = Math.floor(r), fc = c - c0, fr = r - r0, i = r0 * COLS + c0;
  const a = HEIGHTS[i], b = HEIGHTS[i + 1], d = HEIGHTS[i + COLS], e = HEIGHTS[i + COLS + 1];
  return fc + fr <= 1 ? a + (b - a) * fc + (d - a) * fr : e + (d - e) * (1 - fc) + (b - e) * (1 - fr);
}
export function regionAt(x, z){
  const c = clamp(Math.round(x / PX_M / STEP + T.imgW / 2 / STEP), 0, COLS - 1), r = clamp(Math.round(z / PX_M / STEP + T.imgH / 2 / STEP), 0, ROWS - 1);
  return REGION[r * COLS + c];
}

export function buildTerrain(scene){
  const n = COLS * ROWS, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for(let r = 0; r < ROWS; r++) for(let c = 0; c < COLS; c++){
    const i = r * COLS + c, w = pxToWorld(c * STEP, r * STEP);
    pos[i * 3] = w.x; pos[i * 3 + 1] = HEIGHTS[i]; pos[i * 3 + 2] = w.z; uv[i * 2] = w.x / 30; uv[i * 2 + 1] = w.z / 30;
  }
  const idx = new Uint32Array((COLS - 1) * (ROWS - 1) * 6); let k = 0;
  for(let r = 0; r < ROWS - 1; r++) for(let c = 0; c < COLS - 1; c++){ const a = r * COLS + c, b = a + 1, d = a + COLS, e = d + 1; idx[k++] = a; idx[k++] = d; idx[k++] = b; idx[k++] = b; idx[k++] = d; idx[k++] = e; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.computeVertexNormals();
  // colour: sand at the shore, meadow, rough grazing and moor higher up, rock on the steep and the tops; Misty
  // Island dark with conifers; the Mainland and the Isle of Man muted so Sodor reads first
  const nor = geo.attributes.normal.array, col = new Float32Array(n * 3), C = h => new THREE.Color(h), t = new THREE.Color();
  const SAND = C(0xd8c898), MEAD = C(0x6fae4a), GRASS = C(0x5a9a3e), MOOR = C(0x7f8a52), ROCK = C(0x8c867a), PEAK = C(0xb8b4aa), SEA1 = C(0xc9b98a), SEA2 = C(0x1d3f52), MISTY_G = C(0x34583a);
  for(let i = 0; i < n; i++){
    const h = HEIGHTS[i], slope = 1 - nor[i * 3 + 1], jit = (Math.sin(i * 12.9898) * 43758.5453 % 1) * 0.04;
    if(h < 0) t.copy(SEA1).lerp(SEA2, Math.min(1, -h / 30));
    else if(h < 3) t.copy(SAND).lerp(MEAD, h / 3);
    else if(h < 90) t.copy(MEAD).lerp(GRASS, h / 90);
    else if(h < 250) t.copy(GRASS).lerp(MOOR, (h - 90) / 160);
    else if(h < 420) t.copy(MOOR).lerp(ROCK, (h - 250) / 170);
    else t.copy(ROCK).lerp(PEAK, Math.min(1, (h - 420) / 150));
    if(h > 3) t.lerp(ROCK, smooth(0.08, 0.3, slope));
    if(REGION[i] === 4 && h > 6) t.lerp(MISTY_G, 0.65);
    else if(h > 0 && REGION[i] !== 1 && REGION[i] !== 4){ const g = (t.r + t.g + t.b) / 3; t.setRGB(t.r * 0.55 + g * 0.45, t.g * 0.55 + g * 0.45, t.b * 0.55 + g * 0.45).multiplyScalar(0.85); }
    col[i * 3] = t.r + jit; col[i * 3 + 1] = t.g + jit; col[i * 3 + 2] = t.b + jit * 0.5;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const detail = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#f0f0f0'; x.fillRect(0, 0, w, h); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for(let k = 0; k < 6000; k++){ const v = 196 + r() * 59 | 0; x.fillStyle = `rgb(${v - 8},${v},${v - 14})`; x.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 4); }
    for(let k = 0; k < 30; k++){ x.fillStyle = `rgba(150,140,110,${0.08 + r() * 0.12})`; x.beginPath(); x.arc(r() * w, r() * h, 6 + r() * 20, 0, 7); x.fill(); } });
  detail.wrapS = detail.wrapT = THREE.RepeatWrapping;
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({vertexColors: true, map: detail, roughness: 0.95}));
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}
