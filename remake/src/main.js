// main.js: load the research database and the map, build the island, its railways and trains, and the interface.
import {loadData, canon} from './core.js';
import {buildTerrain} from './terrain.js';
import {scene, camera, onFrame, flyTo, fitDist} from './world.js';
import {buildRailway} from './railway.js';
import {startTrains, planNeeds, TRAINS} from './trains.js';
import {buildNetwork} from './network.js';
import {buildUI} from './ui.js';

const status = document.getElementById('loading');
(async function(){
  try {
    status.textContent = 'Reading the research database…';
    const {db, net} = await loadData();
    status.textContent = 'Raising the island…';
    await new Promise(r => setTimeout(r, 20));
    buildTerrain(scene);
    status.textContent = 'Laying the railways…';
    await new Promise(r => setTimeout(r, 20));
    const rail = buildRailway(net);
    window.SODOR_LABELS = rail.labels;
    const needs = planNeeds(db, net);
    status.textContent = 'Laying the points, sidings and sheds…';
    await new Promise(r => setTimeout(r, 20));
    const nw = buildNetwork(net, needs);
    status.textContent = 'Lighting the engines…';
    await new Promise(r => setTimeout(r, 20));
    startTrains(db);
    const ui = buildUI(db);
    onFrame(() => rail.update(camera));
    canon.listeners.push(() => rail.update(camera));
    window.SODOR = {db, net, TRAINS, ui, nw, flyTo};
    status.remove();
    flyTo(0, 0, 4000, fitDist(), 0.0, 0.62);
  } catch(err){ status.textContent = 'Could not build the island: ' + err.message; console.error(err); }
})();
