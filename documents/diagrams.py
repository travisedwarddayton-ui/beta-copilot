#!/usr/bin/env python3
"""Diagram builders shared by the architecture document and the design.

Lifted out of build_beta_togaf_pdf.py rather than copied, so the two
documents cannot drift into drawing the same system differently.
"""

import pathlib

def gnode(x, y, w, h, title, ref, kind="step", dash=False):
    fill = {"step": "#ffffff", "gate": "#f1f6f3", "io": "#f6f7f9",
            "fail": "#fdf8ef", "out": "#11243a"}[kind]
    stroke = {"step": "#11243a", "gate": "#2f6b4f", "io": "#6b7280",
              "fail": "#7a4a2f", "out": "#11243a"}[kind]
    tcol = "#ffffff" if kind == "out" else "#11243a"
    rcol = "#7fd6f0" if kind == "out" else "#0179a1"
    edge = ' stroke-dasharray="4 2.5"' if dash else ""
    out = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="4" fill="{fill}" '
           f'stroke="{stroke}" stroke-width="1.1"{edge}/>']
    lines = title.split("|")
    ty = y + h / 2 - (len(lines) - 1) * 4.6 - (3 if ref else 0)
    for i, ln in enumerate(lines):
        out.append(f'<text x="{x + w / 2}" y="{ty + i * 9.2}" text-anchor="middle" '
                   f'font-family="Helvetica,Arial" font-size="7.4" fill="{tcol}">{ln}</text>')
    if ref:
        out.append(f'<text x="{x + w / 2}" y="{y + h - 5}" text-anchor="middle" '
                   f'font-family="monospace" font-size="6" fill="{rcol}">{ref}</text>')
    return "".join(out)

def arrow(x1, y1, x2, y2, label="", dashed=False, curve=0):
    d = (f"M {x1} {y1} L {x2} {y2}" if not curve else
         f"M {x1} {y1} Q {(x1 + x2) / 2} {y1 + curve} {x2} {y2}")
    dash = ' stroke-dasharray="3 2"' if dashed else ""
    out = [f'<path d="{d}" fill="none" stroke="#6b7280" stroke-width="1"{dash} '
           f'marker-end="url(#ah)"/>']
    if label:
        mx, my = (x1 + x2) / 2, (y1 + y2) / 2 + (curve / 2 if curve else -3)
        out.append(f'<text x="{mx}" y="{my}" text-anchor="middle" font-family="Helvetica,Arial" '
                   f'font-size="6" fill="#6b7280">{label}</text>')
    return "".join(out)

DEFS = ('<defs><marker id="ah" markerWidth="7" markerHeight="7" refX="6.5" refY="2.6" '
        'orient="auto"><path d="M0,0 L6,2.6 L0,5.2 z" fill="#6b7280"/></marker></defs>')

def dataflow():
    """System level data flows. Direction and posture are the point."""
    p = [f'<svg viewBox="0 0 716 268" width="100%">{DEFS}']
    p.append('<rect x="2" y="2" width="150" height="264" rx="5" fill="#f6f7f9" stroke="#dfe2e8"/>')
    p.append('<text x="77" y="16" text-anchor="middle" font-family="Helvetica,Arial" '
             'font-size="7" fill="#6b7280">BETA SYSTEMS OF RECORD</text>')
    p.append('<rect x="560" y="2" width="154" height="264" rx="5" fill="#f6f7f9" stroke="#dfe2e8"/>')
    p.append('<text x="637" y="16" text-anchor="middle" font-family="Helvetica,Arial" '
             'font-size="7" fill="#6b7280">MICROSOFT 365, DELEGATED</text>')
    srcs = [("SAP", "R19.1", 24), ("ProClient", "R6.2 R15.1", 68),
            ("Power BI", "R17.1", 112), ("client book|files", "X2.a", 156),
            ("COFAQ and|the registry", "R3.5", 204)]
    for t, r, yy in srcs:
        p.append(gnode(12, yy, 130, 36, t, r, "io"))
    p.append(gnode(186, 92, 108, 52, "adapters|read only", "X5.a", "step"))
    for _, _, yy in srcs:
        p.append(arrow(142, yy + 18, 184, 118))
    p.append(gnode(330, 92, 96, 52, "BFF|planner", "R2.4", "step"))
    p.append(arrow(294, 118, 328, 118))
    p.append(gnode(330, 12, 96, 40, "reasoning|graphs", "R4 R7 R14", "step"))
    p.append(arrow(378, 92, 378, 54, "context"))
    p.append(arrow(390, 54, 390, 90, "note, action"))
    p.append(gnode(330, 186, 96, 40, "OSRM|self hosted", "R2.2", "step"))
    p.append(arrow(378, 144, 378, 184, "geo"))
    p.append(gnode(462, 92, 84, 52, "approval|and audit", "R5.2.a X7.a", "gate"))
    p.append(arrow(426, 118, 460, 118))
    outs = [("Outlook|calendar", "R10.2.a", 24), ("mail drafts", "R5.1.a", 76),
            ("tasks and|appointments", "R9.2 R10.1.a", 124), ("SharePoint|notes", "R4.7.a", 180)]
    for t, r, yy in outs:
        p.append(gnode(570, yy, 134, 40, t, r, "out"))
        p.append(arrow(546, 118, 568, yy + 20))
    p.append(arrow(570, 44, 548, 108, "deltas back", dashed=True))
    p.append(gnode(570, 226, 134, 34, "customer service|vian outbound service", "R7.3", "out"))
    p.append(arrow(546, 130, 568, 240, "approved memo"))
    p.append(arrow(426, 130, 460, 130))
    p.append('<defs><marker id="ahr" markerWidth="7" markerHeight="7" refX="6.5" refY="2.6" '
             'orient="auto"><path d="M0,0 L6,2.6 L0,5.2 z" fill="#8c3b32"/></marker></defs>')
    p.append('<path d="M 330 104 Q 236 40 146 78" fill="none" stroke="#8c3b32" stroke-width="1.3" '
             'stroke-dasharray="4 3" marker-end="url(#ahr)"/>')
    p.append('<text x="238" y="52" text-anchor="middle" font-family="Helvetica,Arial" '
             'font-size="6.2" fill="#8c3b32">write back, only once the connector is accepted</text>')
    p.append("</svg>")
    return "".join(p)

def target_conceptual():
    """The conceptual target architecture, four layers, scope marked on the face.

    Asked for by name in the group thread, W1. It is the one picture an executive
    reads without a walkthrough, so it carries no protocols and no sequencing:
    what the representative does, what the copilot does for each step, what data
    it stands on, and what it all runs on. Scope is drawn rather than footnoted,
    because the commercial question underneath it is which boxes are being bought.
    """
    X, W, G = 94, 96, 8
    col = [X + i * (W + G) for i in range(6)]
    p = [f'<svg viewBox="0 0 716 306" width="100%">{DEFS}']

    def band(y, h, name, phase):
        p.append(f'<rect x="2" y="{y}" width="86" height="{h}" rx="4" fill="#f6f7f9" '
                 f'stroke="#dfe2e8"/>')
        p.append(f'<text x="45" y="{y + h / 2 - 2}" text-anchor="middle" '
                 f'font-family="Helvetica,Arial" font-size="7.2" fill="#11243a">{name}</text>')
        p.append(f'<text x="45" y="{y + h / 2 + 8}" text-anchor="middle" '
                 f'font-family="monospace" font-size="6" fill="#0179a1">{phase}</text>')

    def row(y, h, cells):
        for i, (t, r, k, d) in enumerate(cells):
            p.append(gnode(col[i], y, W, h, t, r, k, d))

    band(20, 42, "the day", "Phase B")
    row(22, 38, [("morning|plan", "R2.4", "step", False),
                 ("route|on the map", "R2.1", "step", False),
                 ("the visit", "R4.1", "step", False),
                 ("debrief|by voice", "R4.2", "step", False),
                 ("follow up|actions", "R7", "step", False),
                 ("evening|send", "R5.3", "step", False)])
    for i in range(5):
        p.append(arrow(col[i] + W, 41, col[i + 1] - 2, 41))

    band(70, 84, "the copilot", "Phase C app")
    row(74, 36, [("cadence|engine", "R1", "step", False),
                 ("route|optimiser", "R2", "step", False),
                 ("prospect|injection", "R3", "step", False),
                 ("voice|capture", "C7", "step", False),
                 ("note, locked|field order", "R4.3", "step", False),
                 ("grounding|gate", "R4.4", "gate", False)])
    row(116, 36, [("recap email|draft", "R5.1", "step", False),
                  ("voice|actions", "R9 R10", "step", False),
                  ("approval|and audit", "R5.2", "gate", False),
                  ("catalogue and|equivalence", "R13", "fail", False),
                  ("pre visit|brief", "R14", "fail", False),
                  ("voice|receptionist", "option P14", "io", True)])

    band(162, 42, "the data", "Phase C data")
    row(164, 38, [("SAP", "R19.1", "io", False),
                  ("ProClient", "R6.2 R15.1", "io", False),
                  ("Power BI", "R17.1", "io", False),
                  ("client book", "X2.a", "io", False),
                  ("COFAQ and|the registry", "R3.5", "io", False),
                  ("SharePoint|and Outlook", "R4.7.a R10.2.a", "io", False)])

    band(212, 42, "the platform", "Phase D")
    row(214, 38, [("Azure France|Central", "R20.1", "step", False),
                  ("test and|production", "R21.1", "step", False),
                  ("Entra ID|with MFA", "X1", "step", False),
                  ("adapters,|read only", "X5.a", "step", False),
                  ("OSRM|self hosted", "R2.2", "step", False),
                  ("penetration|test gate", "R23.1", "gate", False)])

    p.append('<rect x="2" y="204" width="710" height="0.6" fill="#dfe2e8"/>')
    leg = [("#ffffff", "#11243a", False, "version one, the two use cases and what serves them"),
           ("#fdf8ef", "#7a4a2f", False, "deferred by E2, sold on P6 and P7, built and gated"),
           ("#f6f7f9", "#6b7280", True, "option on P14, not built")]
    lx = 94
    for fill, stroke, d, label in leg:
        dd = ' stroke-dasharray="4 2.5"' if d else ""
        p.append(f'<rect x="{lx}" y="272" width="14" height="9" rx="2" fill="{fill}" '
                 f'stroke="{stroke}" stroke-width="1.1"{dd}/>')
        p.append(f'<text x="{lx + 19}" y="279.5" font-family="Helvetica,Arial" '
                 f'font-size="6.6" fill="#4b5563">{label}</text>')
        lx += 218
    p.append('<text x="94" y="295" font-family="Helvetica,Arial" font-size="6.6" '
             'fill="#6b7280">Every box carries the requirement node that owns it, so the picture '
             'and the gate cannot drift apart.</text>')
    p.append("</svg>")
    return "".join(p)

def decision_plain():
    """The reasoning graphs in plain language, for a reader who is not an engineer.

    graph_debrief and graph_action already draw the same two flows with the node
    that implements each step on its face, which is what an engineer needs and
    what a sponsor cannot read. This draws the decisions instead of the steps,
    and the only things it names are the three refusals: it will not invent, it
    will not send without you, and it will not drop anything quietly.
    """
    W, H, G = 88, 34, 12
    x = [10 + i * (W + G) for i in range(7)]
    p = [f'<svg viewBox="0 0 716 300" width="100%">{DEFS}']

    def row(y, label, cells):
        p.append(f'<text x="10" y="{y - 8}" font-family="Helvetica,Arial" font-size="7.4" '
                 f'font-weight="700" fill="#0179a1">{label}</text>')
        for i, (t, kind) in enumerate(cells):
            p.append(gnode(x[i], y, W, H, t, "", kind))
            if i:
                p.append(arrow(x[i - 1] + W, y + H / 2, x[i] - 2, y + H / 2))

    row(28, "YOU DICTATE THE VISIT", [
        ("you talk", "step"), ("we capture", "step"), ("we pull out|the facts", "step"),
        ("is every fact|in real data?", "gate"), ("we write the|French draft", "step"),
        ("you read it|and approve", "gate"), ("written back|to ProClient", "out")])
    p.append(gnode(x[3], 92, W * 2 + G, 30, "no: we try twice, then say what is missing", "", "fail"))
    p.append(arrow(x[3] + W / 2, 62, x[3] + W / 2, 90, "no"))

    row(168, "YOU ASK FOR SOMETHING", [
        ("you ask", "step"), ("we work out|what you meant", "step"),
        ("did we|understand?", "gate"), ("does it promise|price or stock?", "gate"),
        ("we prepare|the action", "step"), ("you read it|and approve", "gate"),
        ("written via Graph|in your scope", "out")])
    p.append(gnode(x[2], 232, W * 2 + G, 30, "no: it becomes a task, so nothing is lost", "", "fail"))
    p.append(arrow(x[2] + W / 2, 202, x[2] + W / 2, 230, "no"))
    p.append(gnode(x[5], 232, W * 2 + G - 10, 30, "yes: refused before it is spoken", "", "fail"))
    p.append(arrow(x[3] + W / 2, 202, x[5] + 20, 230, "yes", curve=18))

    p.append('<rect x="10" y="276" width="696" height="0.6" fill="#dfe2e8"/>')
    p.append('<text x="10" y="292" font-family="Helvetica,Arial" font-size="7.2" fill="#4b5563">'
             'Three things it will not do: invent a product code, a price or an equivalence. '
             'Send anything in your name without your approval. Drop a request quietly.</text>')
    p.append("</svg>")
    return "".join(p)


# --------------------------------------------------------------- Zachman view
# The two use cases read through the Zachman interrogatives. Every cell names a
# requirement node from the graph rather than a concept, so the picture and the
# database cannot drift: the ids below are UC1 and UC2 nodes and nothing else.
# Rows are the four perspectives an architecture proposal argues at. Columns are
# the six interrogatives. A cell with no node under it is left empty rather than
# filled, because an invented cell is worse than an admitted hole.

ZACH_COLS = [("What", "data"), ("How", "function"), ("Where", "network"),
             ("Who", "people"), ("When", "time"), ("Why", "motivation")]

ZACH_UC1 = [
    ("Contextual", "the scope", [
        ("the client book|and the prospect|universe", "R3.5"),
        ("plan, route|and inject", "R1 R2 R3"),
        ("the sector,|on the road", "R2.2"),
        ("the|representative", "R3.3"),
        ("the week,|planned once", "R2.4"),
        ("no account owed|a visit is missed", "R1"),
    ]),
    ("Conceptual", "the business", [
        ("visit debt|per account", "R1.1"),
        ("late accounts|before merely due", "R1.2"),
        ("travel duration|between stops", "R2.2"),
        ("one tap accept|or decline", "R3.3"),
        ("the day taken at|the qualified floor", "R1.3"),
        ("cadence compliance|by class", "R1.4"),
    ]),
    ("Logical", "the system", [
        ("prospect universe,|deduplicated", "R3.5"),
        ("exact tour order|over the matrix", "R2.1"),
        ("slack left after|travel and dwell", "R2.3"),
        ("each stop carries|its reason", "R3.6"),
        ("assembled under an|idempotency key", "R2.4"),
        ("segment priority|and distance", "R3.1 R3.2"),
    ]),
    ("Physical", "the build", [
        ("prospection engine,|COFAQ and registry", "R3.5"),
        ("the planner|sequencer", "R2.1"),
        ("OSRM self hosted,|day cached offline", "R2.2 X4.a"),
        ("the application|in the hand", "R3.6"),
        ("Outlook, calendar|of record", "R10.2.a"),
        ("acceptance rate|logged", "R3.4"),
    ]),
]

ZACH_UC2 = [
    ("Contextual", "the scope", [
        ("the spoken visit,|and the note", "R4.3"),
        ("record, structure|and write back", "R4.1 R15"),
        ("at the visit,|or after it", "R4.1"),
        ("the|representative", "R5.2"),
        ("once, when the|visit ends", "R4.1"),
        ("no field note|is ever retyped", "R15"),
    ]),
    ("Conceptual", "the business", [
        ("the locked|ProClient|field order", "R4.3.a"),
        ("structure the|transcript", "R4.3"),
        ("where the manager|keeps visibility", "R4.7"),
        ("nothing leaves|without one tap", "R5.2"),
        ("transcription|streams", "R4.2"),
        ("nothing is invented,|gaps are stated", "R4.4"),
    ]),
    ("Logical", "the system", [
        ("product codes and|account fields|resolved", "R4.5 R4.6"),
        ("five state|turn machine", "C7"),
        ("SharePoint until|the connector", "R15.2"),
        ("approval bound to|the payload hash", "R5.2.a"),
        ("partial, then the|ended event", "R4.2.a"),
        ("every field checked,|fail closed", "R4.4.a"),
    ]),
    ("Physical", "the build", [
        ("catalogue and|book adapters", "R4.5.a R4.6.a"),
        ("the debrief|graph", "R4.3.a"),
        ("ProClient write,|behind the gate", "R15.1"),
        ("drafted through|delegated Graph,|never sent", "R5.1.a"),
        ("streaming|transcription", "R4.2.a"),
        ("the French|copy rule", "R5.3.a"),
    ]),
]


def zachman(rows):
    """One use case as a Zachman grid, six interrogatives by four perspectives."""
    X, W, G, H, P = 94, 98, 6, 46, 52
    col = [X + i * (W + G) for i in range(6)]
    top = 30
    p = [f'<svg viewBox="0 0 716 {top + len(rows) * P + 4}" width="100%">{DEFS}']

    for i, (name, gloss) in enumerate(ZACH_COLS):
        p.append(f'<text x="{col[i] + W / 2}" y="13" text-anchor="middle" '
                 f'font-family="Helvetica,Arial" font-size="7.6" font-weight="700" '
                 f'fill="#0179a1">{name}</text>')
        p.append(f'<text x="{col[i] + W / 2}" y="22" text-anchor="middle" '
                 f'font-family="Helvetica,Arial" font-size="6.2" fill="#6b7280">{gloss}</text>')

    for r, (perspective, who, cells) in enumerate(rows):
        y = top + r * P
        p.append(f'<rect x="2" y="{y}" width="86" height="{H}" rx="4" fill="#f6f7f9" '
                 f'stroke="#dfe2e8"/>')
        p.append(f'<text x="45" y="{y + H / 2 - 1}" text-anchor="middle" '
                 f'font-family="Helvetica,Arial" font-size="7.2" fill="#11243a">{perspective}</text>')
        p.append(f'<text x="45" y="{y + H / 2 + 9}" text-anchor="middle" '
                 f'font-family="Helvetica,Arial" font-size="6.2" fill="#0179a1">{who}</text>')
        for i, (title, ref) in enumerate(cells):
            p.append(gnode(col[i], y, W, H, title, ref, "step"))

    p.append("</svg>")
    return "".join(p)


def _icon(name, x, y, size=13):
    """Inline a Microsoft product icon, used only where the thing is Microsoft.

    The icons ship as 48x48 SVGs. They are inlined rather than linked because
    the document build forbids external references, and they are applied only
    to Microsoft services: using them to stand in for a non Microsoft product
    would misrepresent it and fall outside what the set is licensed for.
    """
    body = (pathlib.Path(__file__).parent / "icons" / name).read_text()
    inner = body[body.index(">", body.index("<svg")) + 1:body.rindex("</svg>")]
    k = size / 48
    return f'<g transform="translate({x},{y}) scale({k:.4f})">{inner}</g>'


def _badge(x, y, n):
    """A numbered callout, keyed to the table that explains the diagram."""
    return (f'<circle cx="{x}" cy="{y}" r="6.4" fill="#11243a"/>'
            f'<text x="{x}" y="{y + 2.4}" text-anchor="middle" font-family="Helvetica,Arial" '
            f'font-size="7" font-weight="700" fill="#ffffff">{n}</text>')


def _cell(x, y, w, h, n, title, ref, icon=None):
    out = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="4" fill="#ffffff" '
           f'stroke="#11243a" stroke-width="1.1"/>']
    if icon:
        out.append(_icon(icon, x + w / 2 - 6.5, y + 7))
    lines = title.split("|")
    ty = y + (25 if icon else h / 2 - 5 - (len(lines) - 1) * 4.5)
    for i, ln in enumerate(lines):
        out.append(f'<text x="{x + w / 2}" y="{ty + i * 9}" text-anchor="middle" '
                   f'font-family="Helvetica,Arial" font-size="7.2" fill="#11243a">{ln}</text>')
    out.append(f'<text x="{x + w / 2}" y="{y + h - 5}" text-anchor="middle" '
               f'font-family="monospace" font-size="6" fill="#0179a1">{ref}</text>')
    out.append(_badge(x + 8, y + 8, n))
    return "".join(out)


def container_stack():
    """Version one as one self contained image, in reference architecture grammar.

    Grouped boundaries, a numbered callout on every component, and the numbers
    keyed to the table beneath rather than to a second legend, so the picture
    and the explanation cannot drift. Microsoft icons appear only on Microsoft
    services.
    """
    p = [f'<svg viewBox="0 0 716 192" width="100%">{DEFS}']

    def group(x, w, label):
        p.append(f'<rect x="{x}" y="6" width="{w}" height="178" rx="5" fill="#f6f7f9" '
                 f'stroke="#dfe2e8"/>')
        p.append(f'<text x="{x + 9}" y="19" font-family="Helvetica,Arial" font-size="6.6" '
                 f'font-weight="700" fill="#6b7280">{label}</text>')

    group(2, 140, "BETA, READ ONLY")
    for n, t, r, yy in [(1, "SAP", "R19.1", 22), (2, "ProClient", "R6.2 R15.1", 60),
                        (3, "client book", "X2.a", 98), (4, "COFAQ and|the registry", "R3.5", 136)]:
        p.append(_cell(10, yy, 124, 40, n, t, r))

    p.append('<rect x="158" y="6" width="396" height="178" rx="5" fill="#ffffff" '
             'stroke="#11243a" stroke-width="1.6"/>')
    p.append('<text x="167" y="19" font-family="Helvetica,Arial" font-size="6.8" '
             'font-weight="700" fill="#0179a1">ONE IMAGE, ONE PRODUCT</text>')

    p.append('<text x="167" y="33" font-family="Helvetica,Arial" font-size="6.2" '
             'fill="#6b7280">the service</text>')
    for i, (n, t, r) in enumerate([(5, "React", "R3.6 X4.a"), (6, "Node", "R2.4 R5.2.a"),
                                   (7, "LangGraph", "R4.3.a"), (8, "GLiNER", "R4.4.a")]):
        p.append(_cell(167 + i * 95, 37, 89, 46, n, t, r))

    p.append('<text x="167" y="99" font-family="Helvetica,Arial" font-size="6.2" '
             'fill="#6b7280">the stores, two of them</text>')
    for i, (n, t, r) in enumerate([(9, "the ledger|shared, tenant keyed, outside", "R53.1 X7.a"),
                                   (10, "DuckDB|the extracts, in the image", "R1.1 R3.5")]):
        p.append(_cell(167 + i * 190, 103, 184, 46, n, t, r))

    p.append('<text x="167" y="172" font-family="Helvetica,Arial" font-size="6.4" fill="#4b5563">'
             'One image, two stores. The ledger is a connection string, so one database serves the group.</text>')

    group(570, 144, "OUTSIDE THE IMAGE")
    for n, t, r, yy, ic in [(12, "Microsoft Graph", "R5.1.a", 22, "Mail.svg"),
                            (13, "Outlook", "R10.2.a", 60, "Calendar_Month.svg"),
                            (14, "SharePoint", "R4.7.a R15.1", 98, "Document.svg"),
                            (15, "inference, OSRM", "R29.1 R2.2", 136, None)]:
        p.append(_cell(578, yy, 128, 40, n, t, r, ic))

    for yy in (42, 80, 118, 156):
        p.append(arrow(136, yy, 156, 95))
    for yy in (42, 80, 118, 156):
        p.append(arrow(556, 95, 576, yy))
    p.append("</svg>")
    return "".join(p)
