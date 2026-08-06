#!/usr/bin/env python3
"""The execution order, as a document you can read on a phone.

Rooted in the graph rather than described beside it: the order is the trace the
LangGraph actually produced on its last run, and every other field is read from
coverage.json. Nothing here is authored, which is why it cannot drift from the
build. Re run the gate and re run this, and the document follows.

Page geometry is phone shaped rather than A4 reduced. An A4 page zoomed to fit a
handset is unreadable at arm's length in a car, which is the situation this is
for.
"""
import html
import json
import pathlib
import re
import subprocess
import sys

HERE = pathlib.Path(__file__).parent
COV = json.loads((HERE.parent / "requirements-graph" / "coverage.json").read_text())
TRACE = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "trace.txt"
OUT = HERE / "Beta_Execution_Order_mobile.pdf"

BY = {n["id"]: n for n in COV["inventory"]}
PHASE_TITLE = {
    "boot": "Boot", "morning": "Morning", "visit": "Visit",
    "followup": "Follow up", "cross": "Cross cutting",
}

rows = []
for line in TRACE.read_text().splitlines():
    if not re.match(r"^\d+\s", line):
        continue
    rows.append({
        "order": line[:4].strip(),
        "id": line[4:50].strip(),
        "kind": line[50:62].strip(),
        "evidence": line[62:79].strip(),
        "impl": line[79:119].strip(),
        "test": line[119:132].strip(),
        "gate": line[132:141].strip(),
    })

CSS = """
:root{--navy:#11243a;--ink:#1d2436;--grey:#6b7280;--hair:#dfe2e8;--accent:#0179a1;
      --off:#f6f7f9;--green:#2f6b4f;--amber:#7a4a2f;
      --sans:"Instrument Sans","Helvetica Neue",Arial,sans-serif;
      --mono:"JetBrains Mono","DejaVu Sans Mono",monospace;
      --serif:"Instrument Serif",Georgia,serif}
*{box-sizing:border-box}
html,body{margin:0}
@page{size:96mm 170mm;margin:7mm 6mm}
body{font-family:var(--sans);font-size:10.5px;line-height:1.45;color:var(--ink)}
h1{font-family:var(--serif);font-size:27px;line-height:1.1;margin:0 0 3mm;color:var(--navy)}
.kick{font-size:7.4px;letter-spacing:.2em;text-transform:uppercase;color:var(--accent);
      font-weight:700;margin-bottom:2mm}
.cover{height:150mm;display:flex;flex-direction:column;justify-content:center}
.cover p{font-size:11px;color:var(--grey);margin:0 0 3mm}
.stat{display:flex;gap:4mm;margin-top:4mm;padding-top:3mm;border-top:1px solid var(--hair)}
.stat div{flex:1}
.stat b{display:block;font-size:19px;color:var(--navy);font-family:var(--serif)}
.stat span{font-size:8px;letter-spacing:.1em;text-transform:uppercase;color:var(--grey)}
h2{break-before:page;font-size:8px;letter-spacing:.2em;text-transform:uppercase;
   color:var(--accent);margin:0 0 3mm;padding-bottom:1.5mm;border-bottom:1.5px solid var(--accent)}
.card{border-left:2.5px solid var(--hair);padding:2mm 0 2mm 3mm;margin:0 0 2.5mm;
      break-inside:avoid}
.card.req{border-left-color:var(--navy);background:var(--off);padding-right:2mm}
.card .top{display:flex;align-items:baseline;gap:2mm;margin-bottom:0.8mm}
.card .n{font-family:var(--mono);font-size:8px;color:var(--grey);flex:0 0 auto}
.card .id{font-family:var(--mono);font-size:10px;font-weight:700;color:var(--accent)}
.card.req .id{color:var(--navy)}
.card .t{font-size:10.5px;color:var(--ink);margin:0 0 1mm}
.card .meta{font-family:var(--mono);font-size:8px;color:var(--grey);line-height:1.5}
.card .meta b{color:var(--green);font-weight:700}
.chip{display:inline-block;font-size:7px;letter-spacing:.08em;text-transform:uppercase;
      background:var(--navy);color:#fff;padding:0.4mm 1.2mm;border-radius:2px;margin-left:1mm}
.chip.d{background:var(--amber)}
.lead{font-size:10px;color:var(--grey);margin:0 0 3mm}
"""

def card(r):
    n = BY.get(r["id"])
    if n is None:
        return ""
    is_req = r["kind"] == "requirement"
    title = html.escape(n["title"])
    uc = n.get("useCase", "")
    chip = f'<span class="chip d">deferred</span>' if uc == "DEFERRED" else ""
    meta = []
    if r["impl"] and "child node" not in r["impl"]:
        meta.append(html.escape(r["impl"]))
    ev = r["evidence"] if r["evidence"] != "derivation only" else "derived, no source key"
    meta.append(html.escape(ev))
    if r["gate"] and r["gate"] != "":
        meta.append(f'<b>{html.escape(r["gate"])} checks</b>')
    return (f'<div class="card {"req" if is_req else ""}">'
            f'<div class="top"><span class="n">{r["order"]}</span>'
            f'<span class="id">{html.escape(r["id"])}</span>{chip}</div>'
            f'<p class="t">{title}</p>'
            f'<div class="meta">{" &middot; ".join(meta)}</div></div>')

parts = [f'''<div class="cover">
  <div class="kick">Bartholdi Labs, Beta France</div>
  <h1>What the build<br>actually executes</h1>
  <p>Every node in the requirement graph, in the order the graph runs it. Read top to bottom and you
  have followed the system from identity through to the last write.</p>
  <p>Generated from the gate run. Nothing on these pages was written by hand.</p>
  <div class="stat">
    <div><b>{len(rows)}</b><span>nodes</span></div>
    <div><b>{COV["leaves"]}</b><span>leaves</span></div>
    <div><b>{COV["assertions"]}</b><span>checks</span></div>
  </div>
</div>''']

parts.append('<h2>How to read this</h2>'
             '<p class="lead">A shaded card with a navy bar is a <b>requirement</b>: it reports only '
             'once every node beneath it has. A plain card is a <b>function</b>, the leaf that does the '
             'work, and it carries the module that implements it, the evidence that authorises it, and '
             'the number of checks that prove it.</p>'
             '<p class="lead">The number on the left is the execution order. A node cannot run before '
             'anything it depends on, so reading in order is reading the system boot itself.</p>')

step = 0
for i, r in enumerate(rows):
    if i % 7 == 0:
        step += 1
        lo, hi = r["order"], rows[min(i + 6, len(rows) - 1)]["order"]
        parts.append(f'<h2>Execution {lo} to {hi}</h2>')
    parts.append(card(r))

html_doc = ('<!doctype html><html lang="en"><head><meta charset="utf-8">'
            '<title>Beta, execution order</title>'
            f'<style>{CSS}</style></head><body>{"".join(parts)}</body></html>')
tmp = HERE / "_exec_mobile.html"
tmp.write_text(html_doc, encoding="utf-8")
subprocess.run(["google-chrome", "--headless", "--disable-gpu", "--no-sandbox",
                "--no-pdf-header-footer", f"--print-to-pdf={OUT}", tmp.as_uri()],
               check=True, capture_output=True)
pages = subprocess.run(["pdftotext", str(OUT), "-"], check=True, capture_output=True,
                       text=True).stdout.count("\f")
print(f"{OUT}  {OUT.stat().st_size/1024:.0f} KB, {pages} pages, {len(rows)} nodes")
