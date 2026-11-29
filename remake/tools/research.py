"""Research: build the remake's canonical database from the Thomas the Tank Engine Wiki (ttte.fandom.com).

Thomas & Friends (TV series) first; for every character the matching Railway Series page is read too and its
differences kept alongside. Every record carries the wiki page it came from.

Writes remake/data/characters.json and remake/data/places.json.
Run from the repo root:  python remake/tools/research.py
"""
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

API = "https://ttte.fandom.com/api.php"
UA = "SodorResearch/1.0 (educational fan project)"
OUT = Path(__file__).resolve().parent.parent / "research"


def api(params):
    params = dict(params, format="json")
    url = API + "?" + urllib.parse.urlencode(params)
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=40) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception as e:  # network hiccup: back off and retry
            time.sleep(2 + attempt * 3)
            last = e
    raise last


def members(cat):
    out, cont = [], {}
    while True:
        d = api(dict({"action": "query", "list": "categorymembers", "cmtitle": "Category:" + cat, "cmlimit": 500, "cmnamespace": 0}, **cont))
        out += [m["title"] for m in d["query"]["categorymembers"]]
        if "continue" not in d:
            return out
        cont = {"cmcontinue": d["continue"]["cmcontinue"]}


def contents(titles):
    """Wikitext for many pages, 50 per request, following redirects."""
    got = {}
    for i in range(0, len(titles), 50):
        chunk = titles[i:i + 50]
        d = api({"action": "query", "prop": "revisions", "rvprop": "content", "rvslots": "main", "redirects": 1, "titles": "|".join(chunk)})
        q = d.get("query", {})
        redir = {r["from"]: r["to"] for r in q.get("redirects", [])}
        pages = {p["title"]: p for p in q.get("pages", {}).values()}
        for t in chunk:
            p = pages.get(redir.get(t, t))
            if p and "revisions" in p:
                got[t] = {"title": p["title"], "text": p["revisions"][0]["slots"]["main"]["*"]}
        time.sleep(0.4)
    return got


# ---------------------------------------------------------------- wikitext to plain text
def strip(s):
    s = re.sub(r"<ref[^>]*/>|<ref[^>]*>.*?</ref>", "", s, flags=re.S)
    s = re.sub(r"\{\{Ref\|[^{}]*(\{\{[^{}]*\}\}[^{}]*)*\}\}", "", s, flags=re.I)
    s = re.sub(r"\{\{Note\|([^{}|]*)\}\}", r" (\1)", s)
    for _ in range(6):
        s = re.sub(r"\{\{(?:Flag|Standard gauge|Narrow gauge)[^{}]*\}\}", lambda m: "standard gauge" if "Standard" in m.group(0) else ("narrow gauge" if "Narrow" in m.group(0) else ""), s)
        s = re.sub(r"\{\{[^{}]*\}\}", "", s)
    s = re.sub(r"\[\[(?:File|Image):[^\]]*\]\]", "", s)
    s = re.sub(r"\[\[(?:Wikipedia:)?(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", s)
    s = re.sub(r"\[https?://\S+ ([^\]]*)\]", r"\1", s)
    s = re.sub(r"<[^>]+>", " ", s)
    s = s.replace("'''", "").replace("''", "")
    s = re.sub(r"[ \t]+", " ", s)
    return s.strip()


def infobox(text):
    i = text.find("{{Infobox")
    if i < 0:
        return {}, ""
    depth, j = 0, i
    while j < len(text):
        if text.startswith("{{", j):
            depth += 1; j += 2; continue
        if text.startswith("}}", j):
            depth -= 1; j += 2
            if depth == 0:
                break
            continue
        j += 1
    body = text[i:j]
    kind = re.match(r"\{\{Infobox[ _]([^\n|]*)", body)
    fields, key = {}, None
    for line in body.split("\n")[1:]:
        m = re.match(r"^\|\s*([a-z_/()0-9]+)\s*=\s*(.*)$", line)
        if m:
            key = m.group(1); fields[key] = m.group(2)
        elif key and line.strip() and not line.startswith("}}"):
            fields[key] += "\n" + line
    clean = {k: strip(v).replace("\n* ", "; ").replace("* ", "").strip("; \n") for k, v in fields.items()}
    return {k: v for k, v in clean.items() if v}, (kind.group(1).strip() if kind else "")


def section(text, name):
    m = re.search(r"^=+\s*" + re.escape(name) + r"\s*=+\s*$", text, re.M)
    if not m:
        return ""
    rest = text[m.end():]
    n = re.search(r"^=+[^=\n]+=+\s*$", rest, re.M)
    body = rest[:n.start()] if n else rest
    body = re.sub(r"<gallery.*?</gallery>", "", body, flags=re.S)
    return strip(body)[:900]


def intro(text):
    t = re.sub(r"\{\|.*?\|\}", "", text, flags=re.S)
    t = re.sub(r"<gallery.*?</gallery>", "", t, flags=re.S)
    i = t.find("{{Infobox")
    if i >= 0:
        _, _ = infobox(t)
        depth, j = 0, i
        while j < len(t):
            if t.startswith("{{", j): depth += 1; j += 2; continue
            if t.startswith("}}", j):
                depth -= 1; j += 2
                if depth == 0: break
                continue
            j += 1
        t = t[:i] + t[j:]
    para = [p for p in strip(t.split("\n==")[0]).split("\n") if len(p) > 40]
    return para[0][:600] if para else ""


def is_engine(f):
    v = (f.get("vehicle", "") + " " + f.get("type", "")).lower()
    return any(w in v for w in ["locomotive", "engine", "railcar", "railbus", "tram", "railboat", "shunter", "multiple unit", "inspection"]) and "lorry" not in v


def record(title, text):
    f, kind = infobox(text)
    return {
        "page": title, "infobox": kind, "name": re.sub(r" \((T&F|RWS)\)$", "", title), "fullName": f.get("name", ""),
        "fields": f, "intro": intro(text), "basis": section(text, "Basis"), "livery": section(text, "Livery"),
    }


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    print("listing characters ...")
    tf = sorted(set(members("Thomas & Friends characters")))
    print(len(tf), "TV-series character pages")
    pages = contents(tf)
    chars = []
    for t in tf:
        if t not in pages:
            continue
        r = record(pages[t]["title"], pages[t]["text"])
        r["era"] = "T&F"
        chars.append(r)
    # the Railway Series counterpart of each, where there is one
    rws_titles = []
    for c in chars:
        base = re.sub(r" \(T&F\)$", "", c["page"])
        rws_titles.append(base + " (RWS)")
    rws = contents(rws_titles)
    for c in chars:
        base = re.sub(r" \(T&F\)$", "", c["page"])
        p = rws.get(base + " (RWS)")
        if p:
            r = record(p["title"], p["text"])
            c["rws"] = {"page": r["page"], "fields": {k: v for k, v in r["fields"].items() if k in ("number", "configuration", "basis", "railway", "residence", "builder(s)", "affiliation", "gauge", "type", "power_type")},
                        "basis": r["basis"][:500], "livery": r["livery"][:500]}
    # characters of the books who never appeared in the TV series
    have = set(re.sub(r" \((T&F|RWS)\)$", "", c["page"]) for c in chars)
    rs = [t for t in sorted(set(members("The Railway Series characters"))) if re.sub(r" \((T&F|RWS)\)$", "", t) not in have]
    rp = contents(rs)
    for t in rs:
        if t in rp:
            r = record(rp[t]["title"], rp[t]["text"]); r["era"] = "RWS"; chars.append(r)
    print(len(rs), "Railway Series-only character pages")
    for c in chars:
        c["engine"] = is_engine(c["fields"])
    (OUT / "characters.json").write_text(json.dumps(chars, indent=1, ensure_ascii=False), encoding="utf-8")
    print("characters:", len(chars), "engines:", sum(c["engine"] for c in chars), "with RWS pages:", sum("rws" in c for c in chars))

    print("listing stations and landmarks ...")
    st = sorted(set(members("Stations")))
    lm = sorted(set(members("Landmarks")))
    want = sorted(set(t for t in st + lm if not t.endswith("(RWS)")))
    pages = contents(want)
    places = []
    for t in want:
        if t not in pages:
            continue
        r = record(pages[t]["title"], pages[t]["text"])
        r["station"] = t in st
        places.append(r)
    (OUT / "places.json").write_text(json.dumps(places, indent=1, ensure_ascii=False), encoding="utf-8")
    print("places:", len(places), "stations:", sum(p["station"] for p in places))


if __name__ == "__main__":
    main()
