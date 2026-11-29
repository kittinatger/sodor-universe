// world.js: renderer, sky and sun through the day, the sea, and the camera (orbit, pan, zoom, fly to).
import {clock, tod, clamp, smooth, lerp} from './core.js';
import {heightAt} from './terrain.js';

export const scene = new THREE.Scene();
export const renderer = new THREE.WebGLRenderer({antialias: true, logarithmicDepthBuffer: true});
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputEncoding = THREE.sRGBEncoding;
document.getElementById('view').appendChild(renderer.domElement);
export const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 400000);

// ------------------------------------------------------------------ sky and sun
const hemi = new THREE.HemisphereLight(0xcfe3f2, 0x6a7a4a, 0.55); scene.add(hemi);
export const sun = new THREE.DirectionalLight(0xfff4e0, 1.1); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; scene.add(sun); scene.add(sun.target);
scene.fog = new THREE.Fog(0xbfd6e6, 20000, 160000);
const DAY = new THREE.Color(0x9cc7e8), DUSK = new THREE.Color(0xe8a070), NIGHT = new THREE.Color(0x0b1424), sky = new THREE.Color();
export const daylight = {day: 1};
function updateSky(){
  const h = tod() / 60, el = Math.sin((h - 6) / 12 * Math.PI);                 // the sun rises at six and sets at six
  const day = smooth(-0.12, 0.2, el), dusk = Math.max(0, 1 - Math.abs(el) / 0.25) * smooth(-0.3, 0, el);
  sky.copy(NIGHT).lerp(DAY, day).lerp(DUSK, dusk * 0.6);
  renderer.setClearColor(sky); scene.fog.color.copy(sky); scene.fog.near = Math.max(4000, dist * 1.6); scene.fog.far = Math.max(30000, dist * 7);
  sun.intensity = 1.15 * day; hemi.intensity = 0.18 + 0.45 * day;
  sun.color.setHSL(0.1, 0.5, 0.75 + 0.2 * day);
  daylight.day = day; daylight.el = el;
  const az = (h - 6) / 12 * Math.PI, d = 3000;
  sun.position.set(target.x + Math.cos(az) * d, target.y + Math.max(0.15, el) * d, target.z - Math.sin(az) * d * 0.6 + d * 0.4);
  sun.target.position.copy(target);
  const span = clamp(dist * 0.8, 60, 2500), sc = sun.shadow.camera; sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span; sc.near = 10; sc.far = 8000; sc.updateProjectionMatrix();
}

// ------------------------------------------------------------------ the sea: a gently moving surface at y = 0
const seaGeo = new THREE.PlaneGeometry(600000, 600000, 1, 1); seaGeo.rotateX(-Math.PI / 2);
export const seaMat = new THREE.MeshStandardMaterial({color: 0x2f6f8f, roughness: 0.25, metalness: 0.15});
const sea = new THREE.Mesh(seaGeo, seaMat); sea.position.y = 0; sea.receiveShadow = true; scene.add(sea);

// ------------------------------------------------------------------ the camera: orbit round a target on the ground
export const target = new THREE.Vector3(0, 0, 0);
let theta = 0.35, phi = 0.95, dist = 150000;
let flight = null, follow = null;
export const view = {get dist(){ return dist; }, get following(){ return follow; }};
function place(){
  dist = clamp(dist, 25, 260000); phi = clamp(phi, 0.08, 1.48);
  const g = heightAt(target.x, target.z);
  if(!follow) target.y = lerp(target.y, Math.max(0, g), 0.2);
  camera.position.set(target.x + dist * Math.sin(phi) * Math.sin(theta), target.y + dist * Math.cos(phi), target.z + dist * Math.sin(phi) * Math.cos(theta));
  const floor = Math.max(0, heightAt(camera.position.x, camera.position.z)) + 6;
  if(camera.position.y < floor) camera.position.y = floor;
  camera.lookAt(target);
  camera.near = clamp(dist / 400, 0.3, 50); camera.far = 400000; camera.updateProjectionMatrix();
}
// the distance at which the whole island fits the screen, whatever its shape
export function fitDist(){ const hfov = 2 * Math.atan(Math.tan(25 * Math.PI / 180) * camera.aspect); return Math.max(110000, 56000 / Math.tan(hfov / 2) * 1.05, 40000 / Math.tan(25 * Math.PI / 180)); }
export function flyTo(x, y, z, d, th = theta, ph = phi){ follow = null; flight = {from: target.clone(), to: new THREE.Vector3(x, y, z), d0: dist, d1: d, t0: theta, t1: th, p0: phi, p1: ph, k: 0}; }
export function followObject(obj, d){ follow = obj; if(d) dist = d; }
export function stopFollow(){ follow = null; }
const el = renderer.domElement;
let drag = null;
el.addEventListener('contextmenu', e => e.preventDefault());
el.addEventListener('pointerdown', e => { drag = {x: e.clientX, y: e.clientY, b: e.button, moved: 0}; el.setPointerCapture(e.pointerId); });
el.addEventListener('pointerup', e => { if(drag && drag.moved < 4) el.dispatchEvent(new CustomEvent('pick', {detail: {x: e.clientX, y: e.clientY}})); drag = null; });
el.addEventListener('pointermove', e => {
  if(!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
  flight = null;
  if(drag.b === 0 && !e.shiftKey){ theta -= dx * 0.005; phi -= dy * 0.005; }
  else { follow = null; const s = dist * 0.0016, cx = Math.cos(theta), sx = Math.sin(theta); target.x -= (dx * cx + dy * sx) * s; target.z -= (-dx * sx + dy * cx) * s; }
});
el.addEventListener('wheel', e => { e.preventDefault(); flight = null; dist *= Math.exp(e.deltaY * 0.0012); }, {passive: false});
// two-finger pinch on touch screens
const touches = new Map(); let pinch = 0;
el.addEventListener('touchstart', e => { for(const t of e.changedTouches) touches.set(t.identifier, t); if(touches.size === 2){ const [a, b] = [...touches.values()]; pinch = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); } }, {passive: true});
el.addEventListener('touchmove', e => { for(const t of e.changedTouches) touches.set(t.identifier, t); if(touches.size === 2){ const [a, b] = [...touches.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if(pinch) dist *= pinch / d; pinch = d; } }, {passive: true});
el.addEventListener('touchend', e => { for(const t of e.changedTouches) touches.delete(t.identifier); pinch = 0; }, {passive: true});

function resize(){ const w = el.parentElement.clientWidth, h = el.parentElement.clientHeight; renderer.setSize(w, h); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const hooks = [];
export const onFrame = f => hooks.push(f);
let last = performance.now();
function frame(now){
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const simDt = clock.paused ? 0 : dt * clock.speed;                 // simulated seconds this frame
  clock.t += simDt / 60;
  if(flight){ flight.k = Math.min(1, flight.k + dt / 1.6); const k = flight.k < 0.5 ? 4 * flight.k ** 3 : 1 - (-2 * flight.k + 2) ** 3 / 2;
    target.lerpVectors(flight.from, flight.to, k); dist = Math.exp(lerp(Math.log(flight.d0), Math.log(flight.d1), k)); theta = lerp(flight.t0, flight.t1, k); phi = lerp(flight.p0, flight.p1, k); if(flight.k >= 1) flight = null; }
  if(follow){ const p = new THREE.Vector3(); follow.getWorldPosition(p); target.lerp(p, 0.25); }
  place(); updateSky();
  hooks.forEach(f => f(dt, simDt));
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
