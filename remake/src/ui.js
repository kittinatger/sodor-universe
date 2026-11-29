// ui.js: the top bar (clock, speed, which canon), the side panel (engines, lines, places, with search) and the
// info card, which shows what the research database knows about whatever is picked, with its wiki source.
import {clock, fmt, dayName, canon, setEra, hex} from './core.js';
import {camera, flyTo, followObject, stopFollow, view, onFrame, fitDist} from './world.js';
import {LINES, STATIONS} from './railway.js';
import {TRAINS} from './trains.js';

const $ = s => document.querySelector(s), el = (t, cls, html) => { const e = document.createElement(t); if(cls) e.className = cls; if(html !== undefined) e.innerHTML = html; return e; };
const esc = s => String(s || '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const wiki = page => 'https://ttte.fandom.com/wiki/' + encodeURIComponent(page.replace(/ /g, '_'));

export function buildUI(db){
  // ---- the top bar
  const speeds = [['⏸', 0], ['1×', 1], ['10×', 10], ['60×', 60], ['600×', 600]];
  const sp = $('#speed'); speeds.forEach(([t, v]) => { const b = el('button', v === 1 ? 'on' : '', t); b.onclick = () => { clock.paused = v === 0; if(v) clock.speed = v; sp.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); }; sp.appendChild(b); });
  const era = $('#era'); [['T&F', 'TV series'], ['RWS', 'Railway Series']].forEach(([k, t]) => { const b = el('button', k === canon.era ? 'on' : '', t); b.onclick = () => { setEra(k); era.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); refresh(); }; era.appendChild(b); });
  $('#home').onclick = () => { stopFollow(); flyTo(0, 0, 4000, fitDist(), 0.0, 0.62); };
  onFrame(() => { $('#clock').textContent = `${dayName().slice(0, 3)} ${fmt(clock.t)}`; });

  // ---- the side panel
  const tabs = {engines: $('#tab-engines'), lines: $('#tab-lines'), places: $('#tab-places')};
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => { document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b)); Object.entries(tabs).forEach(([k, v]) => v.hidden = k !== b.dataset.tab); });
  $('#panelToggle').onclick = () => document.body.classList.toggle('panel-closed');
  if(innerWidth < 760) document.body.classList.add('panel-closed');
  const search = $('#search');
  search.oninput = () => { const q = search.value.trim().toLowerCase(); document.querySelectorAll('.row').forEach(r => r.hidden = q && !r.dataset.q.includes(q)); document.querySelectorAll('.group').forEach(g => { let n = g.nextElementSibling, any = false; while(n && n.classList.contains('row')){ if(!n.hidden) any = true; n = n.nextElementSibling; } g.hidden = !any; }); };

  function refresh(){
    // engines, grouped by railway; the ones at work first
    const E = tabs.engines; E.innerHTML = '';
    const shown = db.engines.filter(e => canon.era === 'RWS' || e.era !== 'RWS');
    const groups = new Map(); shown.forEach(e => { const k = e.railway || 'Other railways'; if(!groups.has(k)) groups.set(k, []); groups.get(k).push(e); });
    const order = ['North Western Railway', 'Skarloey Railway', 'Arlesdale Railway', 'Culdee Fell Railway'];
    [...groups.keys()].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99) || a.localeCompare(b)).forEach(k => {
      const list = groups.get(k).sort((a, b) => (!!b.train - !!a.train) || a.name.localeCompare(b.name));
      E.appendChild(el('div', 'group', `${esc(k)} <span>${list.length}</span>`));
      list.forEach(e => { const r = el('div', 'row' + (e.train ? '' : ' idle'), `<i style="background:${hex(e.colours && e.colours.main != null ? e.colours.main : 0x888888)}"></i><b>${esc(e.name)}</b><small>${esc([e.number && e.number.n ? 'No. ' + e.number.n : '', e.config].filter(Boolean).join(' · '))}</small>`);
        r.dataset.q = (e.name + ' ' + e.railway + ' ' + (e.basis || '')).toLowerCase(); r.onclick = () => showEngine(e); E.appendChild(r); });
    });
    const L = tabs.lines; L.innerHTML = '';
    [...LINES.values()].filter(l => canon.era === 'RWS' || l.canon !== 'RWS').forEach(l => { const r = el('div', 'row', `<i style="background:${hex(l.color)}"></i><b>${esc(l.name)}</b><small>${l.canon === 'RWS' ? 'Railway Series · ' : ''}${(l.len / 1000).toFixed(1)} km</small>`);
      r.dataset.q = l.name.toLowerCase(); r.onclick = () => showLine(l); L.appendChild(r); });
    const P = tabs.places; P.innerHTML = '';
    [...STATIONS.keys()].sort().forEach(n => { const S = STATIONS.get(n); const r = el('div', 'row', `<i style="background:${hex(S.line.color)}"></i><b>${esc(n)}</b><small>${esc(S.line.name)}</small>`);
      r.dataset.q = n.toLowerCase(); r.onclick = () => showStation(n); P.appendChild(r); });
    search.oninput();
  }
  refresh();

  // ---- the info card
  const card = $('#card'), body = $('#cardBody'); $('#cardClose').onclick = () => card.hidden = true;
  let live = null;
  const open = (kind, title, html, page, actions = []) => {
    card.hidden = false; $('#cardKind').textContent = kind; $('#cardTitle').textContent = title; body.innerHTML = html;
    const a = $('#cardActions'); a.innerHTML = '';
    actions.forEach(([t, f]) => { const b = el('button', '', t); b.onclick = f; a.appendChild(b); });
    if(page){ const l = el('a', 'src', 'Source: Thomas wiki ↗'); l.href = wiki(page); l.target = '_blank'; l.rel = 'noopener'; a.appendChild(l); }
  };
  const sec = (h, t) => t ? `<h4>${esc(h)}</h4><p>${esc(t)}</p>` : '';
  function showEngine(e){
    const r = canon.era === 'RWS' && e.rws ? e.rws : null, t = e.train;
    const facts = [['Railway', (r && r.railway) || e.railway], ['Number', (r && r.number) || (e.number && e.number.raw)], ['Wheel arrangement', (r && r.config) || e.config], ['Type', e.type], ['Power', e.power], ['Gauge', e.gauge],
      ['Basis', (r && r.basis) || e.basis], ['Builder', e.builder], ['Top speed', e.topSpeed], ['Home', (e.residence || []).join('; ')], ['First seen', e.first]].filter(x => x[1]);
    let html = `<p class="lead">${esc(e.intro)}</p><dl>${facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
    html += sec('Livery', (r && r.livery) || e.livery) + sec('Basis', e.basisText);
    if(e.rws && canon.era !== 'RWS'){ const d = []; if(e.rws.number && e.rws.number !== (e.number && e.number.raw)) d.push(`number ${e.rws.number}`); if(e.rws.config && e.rws.config !== e.config) d.push(`wheel arrangement ${e.rws.config}`); if(e.rws.basis && e.rws.basis !== e.basis) d.push(`based on ${e.rws.basis}`);
      if(d.length) html += sec('In the Railway Series', `In the books: ${d.join('; ')}.`); }
    html += `<h4>Now</h4><p id="liveStatus">${t ? esc(t.status) + ' — ' + esc(t.job) + '.' : 'Not at work on the island in this build yet.'}</p>`;
    if(t && t.r) html += `<h4>Its day</h4><p>${esc(t.r.names[0])} to ${esc(t.r.names.at(-1))}${t.r.consist ? ', its train kept overnight in the sidings at ' + esc(t.r.A) : ''}; it sleeps in ${esc(t.r.shedName)}.</p>`;
    live = t || null;
    open(e.era === 'RWS' ? 'The Railway Series · Engine' : 'Engine', e.name, html, e.page, t ? [['Follow', () => { followObject(t.unit[0].g, Math.max(40, t.trainLen * 1.2)); }], ['Fly to', () => { const p = t.unit[0].g.position; flyTo(p.x, p.y, p.z, Math.max(60, t.trainLen * 1.4)); }]] : []);
  }
  function showLine(l){
    const st = l.stations.filter(s => !s.closed).map(s => s.name), closed = l.stations.filter(s => s.closed).map(s => s.name);
    const html = `<dl><dt>Length</dt><dd>${(l.len / 1000).toFixed(1)} km</dd><dt>Gauge</dt><dd>${esc(l.kind)}</dd><dt>Canon</dt><dd>${l.canon === 'RWS' ? 'The Railway Series' : l.canon === 'both' ? 'TV series and Railway Series' : 'TV series'}</dd><dt>Tunnels</dt><dd>${l.tunnels.length ? esc(l.tunnels.map(t => t.name).join(', ')) : 'none'}</dd></dl>` +
      sec('Stations', st.join(' · ')) + (closed.length ? sec('Closed stations', closed.join(' · ')) : '') + sec('Working it now', TRAINS.filter(t => t.line === l && t.visibleEra).map(t => t.e.name).join(', ') || 'No train in this build yet');
    live = null; open('Line', l.name, html, null, [['Show the line', () => { const m = l.at(l.len / 2); flyTo(m.x, m.y, m.z, Math.max(4000, l.len * 0.9)); }]]);
  }
  function showStation(n){
    const S = STATIONS.get(n), w = S.st.wiki, lines = [...new Set([...LINES.values()].filter(l => l.stations.some(s => s.name === n)).map(l => l.name))];
    const html = (w ? `<p class="lead">${esc(w.intro)}</p>` : '') + `<dl><dt>Lines</dt><dd>${esc(lines.join(' · '))}</dd>${w && w.platforms ? `<dt>Platforms</dt><dd>${esc(w.platforms)}</dd>` : ''}${w && w.managedBy ? `<dt>Managed by</dt><dd>${esc(w.managedBy)}</dd>` : ''}${w && w.location ? `<dt>Location</dt><dd>${esc(w.location)}</dd>` : ''}</dl>` +
      sec('Trains calling', TRAINS.filter(t => t.visibleEra && t.stops.some(s => s.name === n)).map(t => t.e.name).join(', '));
    live = null; open(S.st.kind === 'closed' ? 'Closed station' : 'Station', n, html, w && w.page, [['Fly to', () => flyTo(S.x, S.y, S.z, 600)]]);
    flyTo(S.x, S.y, S.z, 1500);
  }
  onFrame(() => { if(live){ const s = $('#liveStatus'); if(s) s.textContent = live.status + ' — ' + live.job + '.'; } });

  // ---- picking in the scene: an engine or a station's name
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  document.querySelector('#view canvas').addEventListener('pick', ev => {
    const r = ev.target.getBoundingClientRect(); ndc.set((ev.detail.x - r.left) / r.width * 2 - 1, -(ev.detail.y - r.top) / r.height * 2 + 1); ray.setFromCamera(ndc, camera);
    const objs = []; TRAINS.forEach(t => { if(t.visibleEra) t.unit.forEach(p => objs.push(p.g)); });
    const hit = ray.intersectObjects(objs, true)[0];
    if(hit){ const t = TRAINS.find(t => t.unit.some(p => { let o = hit.object; while(o){ if(o === p.g) return true; o = o.parent; } return false; })); if(t){ showEngine(t.e); return; } }
    const labels = window.SODOR_LABELS ? window.SODOR_LABELS.children.filter(s => s.visible) : [];
    const lh = ray.intersectObjects(labels, false)[0]; if(lh) showStation(lh.object.userData.station);
  });
  return {showEngine, showStation, showLine, refresh};
}
