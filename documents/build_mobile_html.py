#!/usr/bin/env python3
"""Phone readable version of the TOGAF document.

The PDF is set for A4 at 9.9px, which is correct on paper and unreadable on a
handset. This takes the HTML the PDF builder already writes and reflows it: one
column, body type at a size a thumb scrolls through, tables and diagrams in
their own horizontal scrollers so the page itself never scrolls sideways, and a
contents list at the top because thirty pages of A4 is a long thumb.

It is a projection of the same build. It reads beta_togaf.html rather than
restating anything, so it cannot say something the PDF does not.

    python3 build_beta_togaf_pdf.py && python3 build_mobile_html.py
"""
from __future__ import annotations

import pathlib
import re
import sys

HERE = pathlib.Path(__file__).parent
SRC = HERE / "beta_togaf.html"
OUT = HERE / "Beta_TOGAF_ADM_05Aug2026_phone.html"

if not SRC.exists():
    sys.exit("beta_togaf.html not found, run build_beta_togaf_pdf.py first")

raw = SRC.read_text(encoding="utf-8")
body = re.search(r"<body>(.*)</body>", raw, re.S)
if not body:
    sys.exit("no body in beta_togaf.html")
doc = body.group(1)

# Page breaks and fixed sheet heights are print mechanics with no meaning here.
doc = doc.replace('class="rule"', 'class="rule" style="height:3px;background:#8a6234;width:64mm"')

# Column widths are set in millimetres for A4 and mean nothing on a handset.
doc = re.sub(r'\s*style="width:[\d.]+mm"', "", doc)

# Tables and diagrams keep their native width and scroll inside themselves, so
# the page never scrolls sideways. A diagram squeezed to 390px is a picture of
# a diagram rather than a readable one.
doc = re.sub(r"<table>", '<div class="scroll"><table>', doc)
doc = re.sub(r"</table>", "</table></div>", doc)
doc = doc.replace('<div class="gviz">', '<div class="gviz"><div class="scroll">')
doc = re.sub(r'(<div class="gviz"><div class="scroll">.*?</svg>)', r"\1</div>", doc, flags=re.S)

# Contents, built from the phase headings that are already in the document.
toc = []
for i, m in enumerate(re.finditer(r'<h2[^>]*>(.*?)</h2>', doc, re.S)):
    label = re.sub(r"<[^>]+>", " ", m.group(1))
    label = " ".join(label.split())
    toc.append((f"s{i}", label))
n = -1


def anchor(m: re.Match[str]) -> str:
    global n
    n += 1
    return f'<h2 id="s{n}">{m.group(1)}</h2>'


doc = re.sub(r"<h2[^>]*>(.*?)</h2>", anchor, doc, flags=re.S)
nav = "".join(f'<a href="#{i}">{lab}</a>' for i, lab in toc)

CSS = """
:root{
  --navy:#16233f; --ink:#232b3d; --grey:#66707f; --hair:#dfe2e8;
  --bronze:#8a6234; --green:#2f6b4f; --amber:#8a6a2f; --red:#8c3b32;
  --off:#f6f7f9; --bg:#ffffff; --card:#ffffff;
  --serif:Georgia,"Times New Roman",serif;
  --sans:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;
  --mono:ui-monospace,SFMono-Regular,Menlo,monospace;
}
@media (prefers-color-scheme:dark){
  :root{
    --navy:#dce4f2; --ink:#c8cfdb; --grey:#8d97a6; --hair:#2b3344;
    --bronze:#c79a5f; --green:#6fbb92; --amber:#d3a961; --red:#d98177;
    --off:#161b26; --bg:#0f131b; --card:#161b26;
  }
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--sans);
  font-size:16px;line-height:1.62;padding:0 18px 64px;
  max-width:760px;margin:0 auto;overflow-x:hidden}
p{margin:0 0 12px}
b{color:var(--navy);font-weight:600}

.cover{border-bottom:3px solid var(--bronze);padding:26px 0 16px;margin-bottom:20px}
.kick{font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:var(--bronze);
  font-weight:700;margin:0}
h1{font-family:var(--serif);font-weight:400;font-size:34px;line-height:1.1;
  margin:8px 0 6px;color:var(--navy)}
.sub{font-size:15px;color:var(--grey);margin:0}

h2{font-size:13px;letter-spacing:.16em;text-transform:uppercase;color:var(--bronze);
  font-weight:700;margin:34px 0 12px;padding-top:14px;border-top:1px solid var(--hair);
  scroll-margin-top:12px}
h2 .ph{display:block;font-family:var(--serif);font-size:26px;letter-spacing:0;
  color:var(--navy);text-transform:none;margin-bottom:2px}
h3{font-size:18px;color:var(--navy);margin:26px 0 8px;font-weight:700;line-height:1.3}
h3 .ref{display:block;font-weight:400;font-size:14px;color:var(--grey)}
.lead{font-size:17.5px;line-height:1.6}

/* One column. Every grid in the print sheet is a phone reading hazard. */
.grid2,.grid3,.wheelwrap{display:block}
.grid2>*,.grid3>*{margin-bottom:10px}

.box{border:1px solid var(--hair);padding:12px 14px;background:var(--card);
  margin-bottom:10px;border-radius:6px}
.box.on{border-left:4px solid var(--green)}
.box.off{border-left:4px solid var(--red);background:var(--off)}
.box.watch{border-left:4px solid var(--amber)}
.box .t{font-size:16px;font-weight:700;color:var(--navy);margin-bottom:4px}
.box p{margin:0;font-size:15px}
.box .tag{font-size:11px;letter-spacing:.12em;text-transform:uppercase;font-weight:700;
  color:var(--grey);display:block;margin-bottom:3px}

.seam,.gate{padding:13px 15px;margin:16px 0;font-size:15.5px;border-radius:6px}
.seam{background:var(--off);border:1px solid var(--hair);border-left:4px solid var(--amber)}
.gate{background:var(--off);border:1px solid var(--hair);border-left:4px solid var(--green)}
.seam .t,.gate .t{font-size:11.5px;letter-spacing:.14em;text-transform:uppercase;
  font-weight:700;margin-bottom:5px}
.seam .t{color:var(--amber)} .gate .t{color:var(--green)}

/* The two things that must never widen the page. */
.scroll{overflow-x:auto;-webkit-overflow-scrolling:touch;margin:0 0 16px}
.scroll table{margin-bottom:0}
table{width:100%;min-width:520px;border-collapse:collapse;font-size:14.5px}
th{text-align:left;font-size:11px;letter-spacing:.12em;text-transform:uppercase;
  color:var(--grey);font-weight:700;border-bottom:1.5px solid var(--navy);
  padding:0 12px 6px 0;vertical-align:bottom}
td{padding:8px 12px 8px 0;border-bottom:1px solid var(--hair);vertical-align:top;
  line-height:1.5}
td.n{font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--navy);font-weight:700}
td.r,th.r{text-align:right}
.mono{font-family:var(--mono);font-size:13.5px;color:var(--navy)}

.gviz{border:1px solid var(--hair);padding:12px;margin:18px 0;background:var(--card);
  border-radius:6px}
.gviz .scroll{margin:0}
.gviz svg{min-width:660px;height:auto;display:block}
.gviz .scroll:after{content:"";display:block}
.gt{font-size:14px;font-weight:700;color:var(--navy);font-family:var(--mono);
  margin-bottom:8px;line-height:1.4}
.gt span{font-family:var(--sans);font-weight:400;color:var(--grey);font-size:13.5px}
.gc{font-size:15px;margin:10px 0 0}
.io{border:1px solid var(--hair);background:var(--off);padding:12px 14px;margin:14px 0;
  border-radius:6px}
.io .r{display:block;font-size:15px;padding:7px 0;border-top:1px solid var(--hair)}
.io .r:first-child{border-top:none;padding-top:0}
.io .r .k{display:block;font-size:11px;letter-spacing:.12em;text-transform:uppercase;
  font-weight:700;color:var(--bronze);margin-bottom:2px}

ul{margin:0 0 14px;padding-left:20px}
li{margin-bottom:7px}
.foot{border-top:1px solid var(--navy);padding-top:14px;margin-top:34px;font-size:14px;
  color:var(--grey)}

.meta{font-size:13.5px;color:var(--grey);margin:18px 0 0;border-top:1px solid var(--hair);
  padding-top:12px}
.meta b{display:block;color:var(--navy);font-size:11px;letter-spacing:.12em;text-transform:uppercase}
.meta p{margin:0 0 8px}
.cls{font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:var(--bronze);font-weight:700}
.toc{display:block}
.toc .k{font-family:var(--mono);font-size:12px;color:var(--bronze);font-weight:700;display:block}
.toc .w{display:none}
nav{margin:0 0 8px;padding:14px 0 4px;border-bottom:1px solid var(--hair)}
nav .nt{font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:var(--grey);
  font-weight:700;margin-bottom:9px}
nav a{display:block;padding:9px 0;color:var(--navy);text-decoration:none;font-size:16px;
  border-top:1px solid var(--hair)}
nav a:first-of-type{border-top:none}
.note{font-size:13.5px;color:var(--grey);margin:14px 0 0;font-style:italic}
"""

TOC = (f'<nav><div class="nt">Contents</div>{nav}</nav>'
       '<p class="note">Confidential. Beta France and Bartholdi Labs under mutual NDA. '
       'Wide tables and diagrams scroll sideways inside their own frame.</p>')

# Contents goes directly under the masthead, where a thumb reaches it. The print
# title page is a full A4 sheet with metadata at its foot; on a handset it is a
# masthead, so it keeps the title and drops the sheet.
doc = doc.replace('<div class="titlepage">', '<div class="cover">', 1)
doc = doc.replace('<div class="mid">', "", 1)
cover_end = doc.index('<div class="meta">')
doc = doc[:cover_end] + TOC + doc[cover_end:]

OUT.write_text(
    '<!doctype html><html lang="en"><head><meta charset="utf-8">'
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
    '<meta name="color-scheme" content="light dark">'
    "<title>Beta France field sales copilot, TOGAF ADM</title>"
    f"<style>{CSS}</style></head><body>{doc}</body></html>",
    encoding="utf-8")

print(f"{OUT}  {OUT.stat().st_size / 1024:.0f} KB, {len(toc)} sections")
