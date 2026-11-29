# Island of Sodor — the remake

A from-scratch rewrite of the Sodor simulation, built on a research database rather than hand-typed facts.
Canon: **the TV series (Thomas & Friends) first**, with **The Railway Series** shown where it differs
(the *Railway Series* switch in the top bar swaps liveries and numbers and brings in the book-only lines and engines).

## Sources

| What | Where it comes from |
| --- | --- |
| Engines, their wheel arrangement, number, basis, builder, livery, home, railway | The Thomas the Tank Engine Wiki infoboxes and *Basis*/*Livery* sections: every page in *Thomas & Friends characters*, with each one's *(RWS)* page read alongside, plus the *Railway Series characters* who never appeared on TV (`tools/research.py`) |
| Stations and landmarks: description, lines, platforms, managing railway | The wiki's *Stations* and *Landmarks* categories (`tools/research.py`) |
| Station positions and line routes | Traced from Sam Wilkinson's TV-series map of Sodor (Mk11, 2016) onto the island outline (the map research from the original app, carried over as data) |
| The ground | The island height map (carried over as data); Misty Island raised where the wiki and the 2018 map place it |

`tools/build_data.py` distils the research into `data/db.json` (engines, other vehicles, places) and
`data/network.json` (stations with their wiki facts, lines, tunnels). Re-run both scripts to refresh from the wiki:

```
python remake/tools/research.py
python remake/tools/build_data.py
```

Livery colours are read from the wiki's own livery descriptions (191 of 202 engines); the rest fall back to their
railway's colours.

## Architecture

The world is in real metres (x east, z south, y up). ES modules, no build step, three.js r128.

- `src/core.js` — units and map projection, the clock, the canon switch, materials, mesh baking
- `src/terrain.js` — the ground from the height map, Misty Island, exact `heightAt`
- `src/world.js` — renderer, sky and sun through the day, the sea, the camera (orbit, pan, zoom, follow, fly to)
- `src/railway.js` — every line as a 5 m-sampled centreline: graded, level through tunnels, bridged over water;
  piers, tunnel mouths, station names and the coloured overview
- `src/network.js` — the track itself: tracks joined at nodes, points wherever a node has two roads on one side.
  Laid on the centrelines in (distance along, offset) space: the Main Line's two tracks (trains keep left);
  platform loops, island platforms and scissors crossovers at its big stations; termini with buffer stops, a
  release crossing and a run-round loop; passing loops on single lines; a bay with its own run-round for each
  branch beside its junction station, linked to the parent line beyond it; engine sheds and carriage sidings off
  ladders of points. Draws the track for its gauge, the banks, buffer stops, platforms, buildings and sheds
- `src/models.js` — engines built from the database (wheel arrangement and type decide the shape, the livery text
  the colours, the infobox the number), coaches and wagons
- `src/trains.js` — the duty table (each engine's job in the series) and the trains. A train finds its way with a
  shortest-path search over the tracks (reversing where it may), reserves the track ahead block by block and sets
  the points as it goes; a single line, or a wrong-road move in a station, is taken all at once, and a train never
  stops foul of points. Engines run round, couple and uncouple. Each engine's day: out of its shed (its home in the
  wiki where that is on its own or a joined line, else a shed at the start of its run), its train from the
  sidings, its service all day, the train back to the sidings and the engine back to the shed
- `src/ui.js` — top bar, engines / lines / places panel with search, the info card with each fact's wiki source

## Built so far

- The island and Misty Island, sea, sky and day/night
- All 29 lines and 94 stations, in both canons; the Main Line double track
- The track network: about 660 tracks and 350 sets of points, 18 branch bays, 24 yards of sheds and sidings
- 202 engines in the database; 37 at work, each working a full day from shed to shed (35 in TV mode, plus the
  Culdee Fell engines in Railway Series mode). A simulated week runs without a train stuck

## Next

1. Map: the Main Line's landscape (Gordon's Hill, the gorges), stations remade by size, town and village sites
2. Railway: Tidmouth Sheds' turntable and roundhouse; goods yards that trucks are shunted in and out of
3. Engines: hand-tuned models for every principal character from reference images, faces from the series
4. Operations: timetables and rosters by day of the week, goods traffic between real sources and destinations
5. Towns, roads, road vehicles, boats and aircraft; the landmarks
