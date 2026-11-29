"""Build the remake's runtime data from the research database and the map research.

  remake/data/characters.json, places.json   (research.py, from the Thomas wiki)
  railways.js, terrain.js                    (the map research: station positions and line routes traced
                                              from Sam Wilkinson's TV-series map, and the island's heights)
->
  remake/data/db.json        engines (TV series first, Railway Series differences alongside), places
  remake/data/network.json   stations, lines and tunnels, each station with its wiki facts
  remake/data/terrain.js     the height map

Run from the repo root:  python remake/tools/build_data.py
"""
import json
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "remake" / "data"

# ---------------------------------------------------------------- livery colours named in the wiki's text
COLOURS = [
    ("cerulean blue", 0x2a6fc9), ("nwr blue", 0x2a6fc9), ("royal blue", 0x2a4fb0), ("navy blue", 0x1f2f5a), ("navy", 0x1f2f5a), ("dark blue", 0x1f3a7a),
    ("light blue", 0x6aaee0), ("sky blue", 0x7ac0ea), ("teal", 0x1f7a7a), ("turquoise", 0x2aa0a8), ("blue", 0x2a6fc9),
    ("apple green", 0x5aa83a), ("emerald green", 0x1f8a4a), ("emerald", 0x1f8a4a), ("lime green", 0x8ac83a), ("pea green", 0x7aa83a), ("sea green", 0x3a9a7a),
    ("dark green", 0x1f4a2a), ("olive green", 0x6b7a2a), ("dark olive", 0x4f5a2a), ("olive", 0x6b7a2a), ("khaki", 0x7a7a4a), ("nwr green", 0x2a7a3a), ("green", 0x2e8b3a),
    ("crimson", 0xa01e2a), ("vermilion", 0xd23a1e), ("scarlet", 0xc8201e), ("maroon", 0x6a1a22), ("burgundy", 0x6a1a2a), ("cranberry", 0x8a1c2e), ("red", 0xc8262b),
    ("orange-brown", 0xa0562a), ("orange", 0xe8731e), ("amber", 0xd89a2a), ("golden yellow", 0xe8b81e), ("yellow ochre", 0xd8a93a), ("ochre", 0xd8a93a), ("dandelion", 0xf2c419), ("mustard", 0xc8a02a), ("yellow", 0xf2c419), ("gold", 0xd4af37),
    ("purple", 0x6a3a8a), ("lilac", 0xa88ac8), ("pink", 0xe89ab0), ("magenta", 0xb02a7a),
    ("chocolate brown", 0x4a2a1a), ("dark brown", 0x3a2418), ("light brown", 0x9a6a3a), ("brown", 0x6b4a2e), ("tan", 0xb08a5a), ("cream", 0xe9e1c4), ("beige", 0xd8c8a8),
    ("silver", 0xb8bcc0), ("dark grey", 0x4a4d52), ("light grey", 0xa8acb0), ("slate grey", 0x6b737a), ("grey", 0x8a8d91), ("gray", 0x8a8d91),
    ("black", 0x18191b), ("white", 0xf0efe8),
]


def colours_in(text):
    t = text.lower()
    found = []
    for word, hexv in COLOURS:
        for m in re.finditer(r"\b" + re.escape(word) + r"\b", t):
            if not any(a <= m.start() < b for a, b, _ in found):
                found.append((m.start(), m.end(), hexv))
    found.sort()
    return found


def livery_colours(text):
    """main body colour, a second colour, and the lining colour, as the wiki's livery text gives them"""
    first = re.split(r"(?<=\.)\s", text, maxsplit=2)
    s = " ".join(first[:2]) if first else text
    cols = colours_in(s)
    main = cols[0][2] if cols else None
    lining = None
    m = re.search(r"(\w+(?: \w+)?) lining", s.lower())
    if m:
        c = colours_in(m.group(1))
        if c:
            lining = c[-1][2]
    second = next((c[2] for c in cols[1:] if c[2] not in (main, lining)), None)
    return {"main": main, "second": second, "lining": lining}


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def first(v):
    return (v or "").split(";")[0].strip()


def gauge_of(f):
    rw = f.get("railway", "")
    if "Arlesdale" in rw:
        return "miniature"
    if "Culdee Fell" in rw:
        return "rack"
    if any(n in rw for n in ("Skarloey", "Mid Sodor", "Talyllyn")):
        return "narrow"
    g = (f.get("gauge", "") + " " + f.get("type", "")).lower()
    if "narrow" in g:
        return "narrow"
    if "rack" in g:
        return "rack"
    if "15" in g and ("in" in g or "inch" in g) or "minimum" in g:
        return "miniature"
    return "standard"


def kind_of(f):
    t = (f.get("type", "") + " " + f.get("power_type", "") + " " + f.get("vehicle", "")).lower()
    for k, words in [("railcar", ["railcar", "railbus", "multiple unit"]), ("diesel", ["diesel"]), ("electric", ["electric"]),
                     ("tram", ["tram"]), ("tender", ["tender"]), ("saddle", ["saddle"]), ("pannier", ["pannier"]), ("well", ["well tank"]),
                     ("side", ["side tank"]), ("tank", ["tank"]), ("other", [""])]:
        if any(w in t for w in words):
            return k
    return "other"


def number_of(f):
    raw = first(f.get("number"))
    m = re.search(r"(\d+)", raw)
    return {"raw": raw, "n": m.group(1) if m else ""}


def about(text, name):
    """the sentences of a shared page (twins) that are about this one"""
    if not name:
        return text
    ss = [s for s in re.split(r"(?<=\.)\s+", text) if name in s]
    return " ".join(ss) if ss else text


def engine_record(c, name=None):
    f = c["fields"]
    c = dict(c, livery=about(c["livery"], name), basis=c["basis"])
    r = {
        "id": slug(name or c["name"]), "name": name or c["name"], "fullName": c.get("fullName", ""), "era": c.get("era", "T&F"), "page": c["page"],
        "railway": first(f.get("railway")), "railways": [x.strip() for x in f.get("railway", "").split(";") if x.strip()],
        "number": number_of(f), "config": first(f.get("configuration")), "configs": [x.strip() for x in f.get("configuration", "").split(";") if x.strip()],
        "type": first(f.get("type")), "kind": kind_of(f), "power": first(f.get("power_type")), "fuel": first(f.get("fuel_type")),
        "gauge": gauge_of(f), "basis": first(f.get("basis")), "basisText": c["basis"][:420], "livery": c["livery"][:520],
        "colours": livery_colours(c["livery"]), "residence": [x.strip() for x in f.get("residence", "").split(";") if x.strip()][:4],
        "affiliation": [x.strip() for x in f.get("affiliation", "").split(";") if x.strip()][:6], "builder": first(f.get("builder(s)")),
        "topSpeed": first(f.get("top_speed")), "intro": c["intro"][:420], "first": first(f.get("first_appearance")), "last": first(f.get("last_appearance")),
    }
    rw = c.get("rws")
    if rw:
        rf = rw["fields"]
        r["rws"] = {"page": rw["page"], "number": first(rf.get("number")), "config": first(rf.get("configuration")), "basis": first(rf.get("basis")),
                    "railway": first(rf.get("railway")), "livery": rw["livery"][:400], "colours": livery_colours(rw["livery"])}
    return r


def main():
    RES = ROOT / "remake" / "research"
    chars = json.loads((RES / "characters.json").read_text(encoding="utf-8"))
    places = json.loads((RES / "places.json").read_text(encoding="utf-8"))
    engines = []
    for c in chars:
        if not c["engine"]:
            continue
        nm = c["name"]
        pair = re.match(r"^(.+?) and (.+)$", nm)
        if pair and (c["fields"].get("vehicle", "").lower().endswith("s") or c["fields"].get("type", "").lower().endswith("s")):
            for n in pair.groups():
                engines.append(engine_record(c, n.strip()))
        else:
            engines.append(engine_record(c))
    seen, uniq = set(), []
    for e in engines:
        if e["id"] in seen:
            continue
        seen.add(e["id"]); uniq.append(e)
    others = []
    for c in chars:
        if c["engine"]:
            continue
        f = c["fields"]
        v = (f.get("vehicle", "") + " " + f.get("type", "")).lower()
        if not v.strip():
            continue
        others.append({"id": slug(c["name"]), "name": c["name"], "era": c.get("era", "T&F"), "page": c["page"], "vehicle": first(f.get("vehicle")), "type": first(f.get("type")),
                       "residence": first(f.get("residence")), "affiliation": first(f.get("affiliation")), "basis": first(f.get("basis")),
                       "livery": c["livery"][:400], "colours": livery_colours(c["livery"]), "intro": c["intro"][:360]})
    # places by name, both canons (the TV page preferred)
    pl = {}
    for p in places:
        nm = re.sub(r" \((T&F|RWS)\)$", "", p["name"])
        f = p["fields"]
        rec = {"page": p["page"], "station": p["station"], "intro": p["intro"][:500], "lines": f.get("lines", ""), "location": f.get("location", ""),
               "managedBy": f.get("managed_by", ""), "platforms": f.get("no_of_platforms", "") or f.get("platforms", ""), "first": f.get("first_appearance", "")}
        if nm not in pl or "(T&F)" in p["page"]:
            pl[nm] = rec
    # the network: positions and routes from the map research
    s = (ROOT / "railways.js").read_text(encoding="utf-8")
    rail = json.loads(s[s.index("{"):s.rindex("}") + 1])
    CANON = {"main": "both", "littlewest": "both", "ffarquhar": "both", "brendam": "both", "kirkronan": "both", "skarloey": "both", "wharf": "both",
             "arlesdale": "both", "ffquarry": "both", "peelgodred": "RWS", "culdeefell": "RWS", "dukes": "RWS", "dukes_spur": "RWS", "crank": "RWS"}
    stations = []
    for i, st in enumerate(rail["stations"]):
        stations.append({"name": st["name"], "kind": st["kind"], "px": st["px"], "wiki": pl.get(st["name"])})
    lines = []
    for l in rail["lines"]:
        lines.append({"id": l["id"], "name": l["name"], "color": l["color"], "kind": l["kind"], "canon": CANON.get(l["id"], "T&F"),
                      "stops": [rail["stations"][k]["name"] for k in l["stops"]], "path": l["path"]})
    net = {"source": "Station positions and routes traced from Sam Wilkinson's TV-series map of Sodor (Mk11, 2016) on the island outline; facts from the Thomas the Tank Engine Wiki.",
           "stations": stations, "lines": lines, "tunnels": rail["tunnels"]}
    (DATA / "network.json").write_text(json.dumps(net, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    db = {"source": "The Thomas the Tank Engine Wiki (ttte.fandom.com): Thomas & Friends pages first, The Railway Series pages alongside.",
          "engines": uniq, "vehicles": others, "places": pl}
    (DATA / "db.json").write_text(json.dumps(db, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    shutil.copy(ROOT / "terrain.js", DATA / "terrain.js")
    print("engines", len(uniq), "other vehicles", len(others), "places", len(pl), "stations", len(stations), "lines", len(lines),
          "stations with wiki facts", sum(1 for s in stations if s["wiki"]))
    print("engines with a main livery colour:", sum(1 for e in uniq if e["colours"]["main"]), "/", len(uniq))


if __name__ == "__main__":
    main()
