#!/usr/bin/env python3
"""TOGAF ADM walkthrough for the Beta France field sales copilot.

One pass through every phase of the Architecture Development Method, tailored to
this engagement rather than recited: Preliminary, A to H, and Requirements
Management at the centre, which for once is not a document but the executable
requirement tree in beta/requirements-graph.

Primary sources, in order of authority, matching the evidence keys the tree uses:

    P n     Bartholdi_Labs_Beta_France_Proposal_Build_Run_EN_V2.pptx, slide n.
            PROP BETA 2026 001, 5 August 2026, Yves Cabanac. Arrived by Taildrop
            at 17:27 on 5 August 2026. THE CLIENT FACING PROPOSAL, and therefore
            the authority. Where it and any other source disagree, it wins.
    E1..E4  Rafael Zamora Riesco, email of 5 August 2026 16:13 CEST.
    S n.n   Complete project specification v2.0 of 3 August 2026, Yves Cabanac.
    T:line  conversation of 5 August 2026 13:16 to 13:29 CEST.
    W n     Beta Proposal group thread, 5 August 2026, captured at 23:24 CEST.
            Yves Cabanac, Francois Hoehlinger and Rafael Zamora. The requests
            this revision answers: the conceptual target architecture, the
            number and the pricing, the profit and loss position, and the value
            created counter checked against the price. Intent and instruction,
            not a source of requirements.
    SP      Best practices for product development in startups, Gabriel Cruz,
            28 July 2026, received by Taildrop on 5 August at 19:34. Used as a
            standard for how the vision and the measurement are shaped, not as
            a source of requirements.
    G       beta/requirements-graph, run of 5 August 2026. Every count, coverage
            figure and node list below is generated from coverage.json, which that
            run writes; this build refuses to proceed if the gate is red or if
            node, phase or source coverage is below one hundred percent.

Copy rule: no em dashes, no en dashes, no pipes and no hyphens in my own prose.
The checker at the bottom strips code and mono spans and fails the build on a
stray character.
"""
from __future__ import annotations

import html as htmllib
import json
import math
import pathlib
import re
import subprocess

from diagrams import (DEFS, ZACH_UC1, ZACH_UC2, arrow, container_stack, dataflow,
                      decision_plain, gnode, zachman)
import sys

HERE = pathlib.Path(__file__).parent
HTML = HERE / "beta_togaf.html"
PDF = HERE / "Beta_TOGAF_ADM_05Aug2026.pdf"
COVERAGE = HERE.parent / "requirements-graph" / "coverage.json"

# The document is a projection of the database, so it refuses to build from a red
# one. Run `npm run gate` in requirements-graph first; that writes the file.
if not COVERAGE.exists():
    sys.exit("coverage.json is missing. Run the requirement gate before building this document.")
COV = json.loads(COVERAGE.read_text())
for key in ("nodeCoveragePct", "phaseCoveragePct", "sourceCoveragePct"):
    if COV[key] != 100:
        sys.exit(f"{key} is {COV[key]} percent. The document may not claim coverage the gate denies.")
if COV["verdict"].startswith("FAIL"):
    sys.exit("the requirement gate is red; refusing to build an architecture document over it.")

# The coverage gate proves the requirements are grounded and says nothing about
# the prose. The claims audit closes that hole: every falsifiable token in the
# authored text must resolve to a source before this document can be produced.
_claims = subprocess.run([sys.executable, str(HERE / "claims.py")], capture_output=True, text=True)
if _claims.returncode != 0:
    print(_claims.stdout)
    sys.exit("claims audit failed; the prose states something no source authorises.")

# Registered is not the same as true. The verifier resolves every citation to the
# actual slide, section, mail item or transcript line and looks for the value
# there, recomputes every derived figure, re adds the effort tables, and refuses
# any sentence that names deferred scope without marking it deferred.
_verify = subprocess.run([sys.executable, str(HERE / "verify_claims.py")],
                         capture_output=True, text=True)
if _verify.returncode != 0:
    print(_verify.stdout)
    sys.exit("claim verification failed; a claim is not in the source it cites.")




# ------------------------------------------ generated from the node inventory
INV = COV["inventory"]
BY_ID = {n["id"]: n for n in INV}
mono = lambda t: f'<span class="mono">{t}</span>'


def nodes_in(phase, kind=None, exclude_universal=True):
    rows = [n for n in INV if phase in n["adm"]]
    if kind:
        rows = [n for n in rows if n["kind"] == kind]
    return rows


# ---------------------------------------------- the work packages, reconciled
KIDS: dict = {}
for _n in INV:
    KIDS.setdefault(_n.get("parent"), []).append(_n["id"])


def _descend(ref: str) -> set:
    """A package names a node, or a family that is not itself a node.

    The distinction matters and cost an hour to find. R4 is not a node, so it
    means the R4.n family. R6 IS a node, so it means R6 and its real children,
    which does NOT include R6.3: that identifier shares the prefix but its
    parent is P.boot, and it belongs to the connector package. Resolving by
    prefix alone silently drags it into whichever package names R6.
    """
    seed = [ref] if ref in BY_ID else [i for i in BY_ID if i.startswith(ref + ".")]
    out, stack = set(), list(seed)
    while stack:
        i = stack.pop()
        if i in out:
            continue
        out.add(i)
        stack += KIDS.get(i, [])
    return out


# Effort ranges and descriptions are the estimate. The node lists are the scope
# that estimate is against, and until this was generated they were neither
# exhaustive nor disjoint: R5.1 sat in two packages and twenty five nodes sat in
# none, including the whole supporting voice action family that E1 scopes into
# version one. No effort figure was changed when they were reconciled.
PACKAGES = [
    ("Identity and adapter foundation", ["X1", "X5", "X2", "R16", "R17", "R19"], "18 to 26",
     "None, starts first. Entra with MFA, on behalf of exchange, and the adapters this package owns, "
     "each with sample data and a real wiring stub: the client book, the business registry, Power BI "
     "and the SAP extract study. ProClient, OSRM, the catalogue and the equivalence set are built "
     "inside the packages that need them and are costed there."),
    ("Planner: cadence, route, injection", ["R1", "R2", "R3"], "15 to 22",
     "Adapters. Cadence debt and ranking, exact tour ordering, a self hosted OSRM instance, slack, "
     "injection with both guards, the deterministic plan key and its store."),
    ("Voice loop and the note contract", ["R4", "C7", "R5.2", "R5.3", "X3", "X4"], "20 to 30",
     "None, runs in parallel from day one. <b>The widest range in the table</b>, because the turn "
     "machine on the representatives' actual handset is the largest technical unknown. Carries the "
     "approval gate, the French copy rule, the French locale and the offline cache and queue."),
    ("ProClient write back connector", ["R15", "R6.3"], "10 to 15",
     "<b>The decisive one, and the anchored one.</b> Timeboxed against the SharePoint fallback so the "
     "pilot date is never hostage to it. Owns the read only guard until the connector is accepted."),
    ("Microsoft 365 and the voice actions", ["R5.1", "R8.1", "R9", "R10.1", "R10.2", "R6", "R7", "R12.1"],
     "12 to 18",
     "Identity. Graph drafts, tasks, appointments and the two way calendar reconciliation, which is the "
     "part that always costs more than it looks. Also the supporting actions of E1 bullets three and "
     "four: order status, the customer service memo, the client email draft and the fallback that "
     "stops an unresolvable request dead ending."),
    ("Security and compliance", ["R20", "R21", "R23", "R24", "X7"], "10 to 14",
     "Before production data. Encryption posture, environment separation, the append only audit of "
     "every external action, impact assessment support and penetration test coordination. <b>The test "
     "itself is a third party cost, not person days.</b>"),
    ("Measurement and Run obligations", ["R25", "R29", "R30", "R31", "R11.1"], "10 to 14",
     "Before pilot day one. Baseline capture, five indicators, inference metering, the monthly cap, "
     "the quarterly report, per subsidiary sizing and the concurrency harness."),
    ("Reversibility and acceptance", ["R26", "R28"], "4 to 6",
     "Contractual and continuous. Open format export and acceptance against named criteria."),
    ("Delivery, governance, training", ["X6"], "22 to 33",
     "Roughly a fifth of the build. Project management, committees, formal acceptance, representative "
     "and management training, the one page onboarding sheet, guides and process documentation. "
     "Commitments at P5 and P13."),
]

DEFERRED_PACKAGES = [
    ("Catalogue and equivalence", ["R13"], "10 to 15",
     "Promotions, family filtering, the equivalence dataset as one source of truth, and the coverage "
     "report that names its gaps. Excluded by the scope email, sold at P6 and P7."),
    ("Pre visit brief", ["R14"], "8 to 12",
     "Four generators fanned out, assembled under the one minute budget. Excluded by the scope email "
     "inside the cockpit bullet and sold at P7. Named on the call at 13:23 as something the sponsor "
     "would like, and described there as delivered out loud while the representative drives, which is "
     "a wish recorded rather than an approval given."),
]


def _reconcile():
    """Exhaustive and disjoint, or the document does not build.

    A node in no package is work that is not priced. A node in two is work
    priced twice. Both are quiet until someone reconciles the quote against the
    tree, which is late.
    """
    owner: dict = {}
    for title, refs, _, _ in PACKAGES + DEFERRED_PACKAGES:
        for r in refs:
            hit = _descend(r)
            if not hit:
                sys.exit(f"work package '{title}' names {r}, which is not in the tree")
            for i in hit:
                owner.setdefault(i, []).append(title)
    dupes = {i: v for i, v in owner.items() if len(set(v)) > 1}
    real = {n["id"] for n in INV if n["kind"] in ("requirement", "function")}
    orphans = sorted(real - set(owner))
    if dupes:
        for i, v in sorted(dupes.items()):
            print(f"  {i} is claimed by {sorted(set(v))}")
        sys.exit("work packages overlap; effort would be counted twice")
    if orphans:
        print(f"  unpriced nodes: {orphans}")
        sys.exit("work packages do not cover the tree; effort would be missing")
    return owner


PKG_OWNER = _reconcile()


# The same work seen by role. Every version one package belongs to exactly one
# role, so this table is an allocation and not a second estimate, and the check
# below is what makes that sentence true rather than merely written down.
ROLES = [
    ("Front end, React and the PWA", ["Voice loop and the note contract"],
     "The turn machine outside render state, offline cache and queue, the French interface and "
     "locale."),
    ("Back end and integration",
     ["Identity and adapter foundation", "ProClient write back connector",
      "Microsoft 365 and the voice actions"],
     "The BFF, adapters, Graph, the connector, the outbound service, the voice actions, the approval ledger and "
     "audit."),
    ("Reasoning, LangGraph", ["Planner: cadence, route, injection"],
     "The two graphs that carry version one, grounding verification, the French date and copy rules."),
    ("Security and compliance", ["Security and compliance"],
     "Encryption posture, environment separation, the assessment with the DPO, the IT meeting."),
    ("Delivery and governance",
     ["Delivery, governance, training", "Measurement and Run obligations",
      "Reversibility and acceptance"],
     "Committees, acceptance, training, documentation, the weekly indicator note."),
]

WINDOW_DAYS = 60  # the days 16 to 60 production window of P11, the shape the plan supports


def _half_up(x: float) -> float:
    """0.25 of a person reads as 0.3, not 0.2. Bankers rounding hides a third."""
    return math.floor(x * 10 + 0.5) / 10


def _role_rows():
    days = {t: d for t, _, d, _ in PACKAGES}
    claimed: dict = {}
    rows = []
    for role, pkgs, note in ROLES:
        lo = hi = 0
        for name in pkgs:
            if name not in days:
                sys.exit(f"role '{role}' allocates '{name}', which is not a work package")
            claimed.setdefault(name, []).append(role)
            a, b = (int(x) for x in days[name].split(" to "))
            lo, hi = lo + a, hi + b
        rows.append((role, pkgs, lo, hi, _half_up(lo / WINDOW_DAYS),
                     _half_up(hi / WINDOW_DAYS), note))
    twice = {k: v for k, v in claimed.items() if len(v) > 1}
    if twice:
        sys.exit(f"packages allocated to more than one role: {twice}")
    unclaimed = [t for t, _, _, _ in PACKAGES if t not in claimed]
    if unclaimed:
        sys.exit(f"work packages allocated to no role: {unclaimed}")
    tl, th = sum(r[2] for r in rows), sum(r[3] for r in rows)
    pl = sum(int(d.split(" to ")[0]) for _, _, d, _ in PACKAGES)
    ph = sum(int(d.split(" to ")[1]) for _, _, d, _ in PACKAGES)
    if (tl, th) != (pl, ph):
        sys.exit(f"the role view totals {tl} to {th}, the package view totals {pl} to {ph}")
    return rows, (tl, th)


def role_table():
    rows, (tl, th) = _role_rows()
    out = ['<table><tr><th style="width:38mm">Role</th><th style="width:44mm">Packages allocated</th>'
           '<th class="r" style="width:20mm">Person days</th>'
           '<th class="r" style="width:16mm">Share</th><th>What sits with them</th></tr>']
    sl = sh = 0.0
    for role, pkgs, lo, hi, a, b, note in rows:
        sl, sh = sl + a, sh + b
        share = f"{a:.1f}" if a == b else f"{a:.1f} to {b:.1f}"
        out.append(f'<tr><td>{role}</td><td>{", ".join(pkgs)}</td>'
                   f'<td class="r">{lo} to {hi}</td><td class="r">{share}</td>'
                   f"<td>{note}</td></tr>")
    out.append(f'<tr><td><b>Version one total</b></td><td></td>'
               f'<td class="r"><b>{tl} to {th}</b></td>'
               f'<td class="r"><b>{sl:.1f} to {sh:.1f}</b></td>'
               "<td><b>The same total as the package table, re added by role.</b></td></tr></table>")
    return "".join(out)


def pkg_table(packages, total_label=None, total_days=None, total_note=""):
    out = ['<table><tr><th style="width:40mm">Package</th><th style="width:38mm">Nodes</th>'
           '<th class="r" style="width:20mm">Person days</th>'
           "<th>Dependency and the shape of the work</th></tr>"]
    for title, refs, days, note in packages:
        out.append(f'<tr><td>{title}</td><td>{mono(", ".join(refs))}</td>'
                   f'<td class="r">{days}</td><td>{note}</td></tr>')
    if total_label:
        out.append(f'<tr><td><b>{total_label}</b></td><td></td>'
                   f'<td class="r"><b>{total_days}</b></td><td><b>{total_note}</b></td></tr>')
    out.append("</table>")
    return "".join(out)


def ev(n):
    return ", ".join(n["evidence"]) if n["evidence"] else "derivation only"


def req_table(phase, caption_cols=("Requirement", "Evidence", "Implemented by")):
    """Requirement level view of one ADM phase, generated."""
    reqs = [n for n in nodes_in(phase, "requirement")]
    out = ['<table><tr><th style="width:13mm">Node</th><th>' + caption_cols[0] +
           '</th><th style="width:26mm">' + caption_cols[1] +
           '</th><th style="width:52mm">' + caption_cols[2] + "</th></tr>"]
    for r in reqs:
        kids = [n for n in INV if n["parent"] == r["id"] and n["kind"] == "function"]
        impl = ", ".join(mono(f'{k["module"]}.{k["fn"]}') for k in kids) or "composite"
        out.append(f'<tr><td class="n">{mono(r["id"])}</td><td>{r["title"]}</td>'
                   f'<td>{mono(ev(r))}</td><td>{impl}</td></tr>')
    out.append("</table>")
    return "".join(out)


def fn_table(phase, limit=None):
    """Leaf level view of one ADM phase, generated."""
    fns = nodes_in(phase, "function")
    if limit:
        fns = fns[:limit]
    out = ['<table><tr><th style="width:15mm">Node</th><th>Function</th>'
           '<th style="width:44mm">Implemented by</th><th style="width:20mm">Evidence</th>'
           '<th class="r" style="width:14mm">Checks</th></tr>']
    for f in fns:
        out.append(f'<tr><td class="n">{mono(f["id"])}</td><td>{f["title"]}</td>'
                   f'<td>{mono(f["module"] + "." + f["fn"])}</td><td>{mono(ev(f))}</td>'
                   f'<td class="r">{f["assertions"]}</td></tr>')
    out.append("</table>")
    return "".join(out)


def derivation_register():
    rows = [n for n in INV if n["derivationOnly"]]
    out = ['<table><tr><th style="width:15mm">Node</th><th style="width:44mm">Implemented by</th>'
           "<th>Why it exists with no source, and the question it raises</th></tr>"]
    for n in rows:
        impl = mono(f'{n["module"]}.{n["fn"]}') if n["module"] else "composite"
        out.append(f'<tr><td class="n">{mono(n["id"])}</td><td>{impl}</td>'
                   f'<td>{n["derivation"]}</td></tr>')
    out.append("</table>")
    return "".join(out)


# Grouped by use case rather than by tree order, because version one IS two use
# cases and a reader wants to see what each one costs in requirements. The
# grouping is the database's own classification, not a second opinion about it:
# useCase comes from the gate run, and the gate refuses to let a deferred node
# sit inside a version one group.
UC_ORDER = ["UC1", "UC2", "SUPPORTING", "FOUNDATION", "ASSURANCE", "DEFERRED"]
UC_HEADING = {
    "UC1": ("Use case one, plan and route the day",
            "E1 bullet one. The week built from the client book against the class cadence, "
            "ordered to minimise travel, with prospect stops injected into the capacity the "
            "cadence leaves free."),
    "UC2": ("Use case two, debrief the visit by voice",
            "E1 bullet two. The visit dictated once and returned as a structured note in the "
            "locked ProClient field order, with a recap email drafted beside it."),
    "SUPPORTING": ("Supporting, the voice actions that hang off use case two",
                   "E1 bullets three and four. Order status, the memo to customer service, the "
                   "client email draft, tasks and appointments. Actions in the same loop rather "
                   "than use cases of their own."),
    "FOUNDATION": ("Foundation, needed by both and owned by neither",
                   "Identity, the adapters, the client book and the data both use cases stand on."),
    "ASSURANCE": ("Assurance, security, measurement and delivery",
                  "The obligations that are not features: encryption, environment separation, "
                  "the audit, the indicator basket and acceptance."),
    "DEFERRED": ("Deferred, excluded from version one by E2 and sold by the proposal",
                 "Built and gated in the database so they are estimable, and kept outside the "
                 "version one total so a quote does not silently include them."),
}


def appendix():
    out = []
    for uc in UC_ORDER:
        rows = [n for n in INV
                if n["kind"] not in ("root", "phase") and n.get("useCase") == uc]
        if not rows:
            continue
        title, blurb = UC_HEADING[uc]
        checks = sum(n["assertions"] or 0 for n in rows)
        out.append(f'<h3>{title}</h3><p>{blurb} <b>{len(rows)} requirements, '
                   f'{checks} checks.</b></p>')
        out.append('<table><tr><th style="width:14mm">Node</th><th>Requirement</th>'
                   '<th style="width:19mm">Evidence</th><th style="width:40mm">Implemented by</th>'
                   '<th style="width:16mm">ADM</th><th class="r" style="width:11mm">Checks</th></tr>')
        for n in rows:
            impl = mono(f'{n["module"]}.{n["fn"]}') if n["module"] else "composite"
            adm = mono(", ".join(a for a in n["adm"] if a not in ("E", "RM")) or "E")
            out.append(f'<tr><td class="n">{mono(n["id"])}</td><td>{n["title"]}</td>'
                       f'<td>{mono(ev(n))}</td><td>{impl}</td><td>{adm}</td>'
                       f'<td class="r">{n["assertions"] or ""}</td></tr>')
        out.append("</table>")
    return "".join(out)


UC = COV["useCases"]


def uc_table(*keys: str) -> str:
    out = ['<table><tr><th style="width:22mm">Use case</th><th>Covers</th>'
           '<th class="r" style="width:16mm">Nodes</th></tr>']
    for k in keys:
        v = UC[k]
        out.append(f'<tr><td class="n">{mono(k)}</td><td>{v["title"]}</td>'
                   f'<td class="r">{v["count"]}</td></tr>')
    out.append("</table>")
    return "".join(out)


def cov(phase: str, show_nodes: bool = False) -> str:
    """Coverage row for a phase, generated from the gate run rather than typed."""
    c = COV["byPhase"][phase]
    body = f'<b>{c["count"]} of {COV["nodes"]} nodes</b>, {c["share"]} percent of the tree'
    if show_nodes:
        ids = ", ".join(c["nodes"])
        body += f'. <span class="mono">{ids}</span>'
    return body

CSS = """
:root{
  --navy:#16233f; --ink:#232b3d; --grey:#6b7280; --hair:#dfe2e8;
  --bronze:#8a6234; --green:#2f6b4f; --amber:#8a6a2f; --red:#8c3b32;
  --off:#f6f7f9;
  --serif:"Instrument Serif",Georgia,serif;
  --sans:"Instrument Sans","Helvetica Neue",Arial,sans-serif;
  --mono:"JetBrains Mono","DejaVu Sans Mono",monospace;
}
*{box-sizing:border-box}
html,body{margin:0}
@page{size:A4;margin:11mm 11mm 11mm 11mm}

/* One phase, one page. The body carries the argument and the annex carries the
   evidence, so a phase that will not fit is a signal to move a table back
   rather than to let the phase run on. */
h2{break-before:page}
.first h2,h2.first{break-before:auto}
.titlepage{height:270mm;display:flex;flex-direction:column;justify-content:space-between;
  break-after:page}
.titlepage .mid h1{font-size:46px;margin:0 0 8px}
.titlepage .rule{height:3px;background:var(--bronze);margin:0 0 12px;width:64mm}
.titlepage .meta{font-size:9.4px;color:var(--grey);line-height:1.6}
.titlepage .meta b{display:inline-block;min-width:26mm;color:var(--navy)}
.titlepage .cls{font-size:7.6px;letter-spacing:.18em;text-transform:uppercase;color:var(--bronze);
  font-weight:700}
.toc{display:grid;grid-template-columns:17mm 1fr 12mm;gap:0 7px;font-size:9.4px}
.toc a,.toc span{display:block;padding:3.4px 0;border-top:1px solid var(--hair);
  color:var(--ink);text-decoration:none}
.toc .k{font-family:var(--mono);font-size:8.4px;color:var(--bronze);font-weight:700}
.toc .w{color:var(--grey);font-size:8.6px;text-align:right}
.toc b{color:var(--navy)}
body{font-family:var(--sans);color:var(--ink);font-size:9.6px;line-height:1.45;
  -webkit-font-smoothing:antialiased}
p{margin:0 0 5px}

.cover{border-bottom:2.5px solid var(--bronze);padding-bottom:10px;margin-bottom:12px}
.kick{font-size:7.4px;letter-spacing:.24em;text-transform:uppercase;color:var(--bronze);
  font-weight:700;margin:0}
h1{font-family:var(--serif);font-weight:400;font-size:32px;line-height:1.03;
  margin:5px 0 4px;color:var(--navy);letter-spacing:-.2px}
.sub{font-size:9.2px;color:var(--grey);margin:0;line-height:1.48}

h2{font-size:8.4px;letter-spacing:.2em;text-transform:uppercase;color:var(--bronze);
  font-weight:700;margin:11px 0 6px;display:flex;align-items:center;gap:9px;break-after:avoid}
h2:after{content:"";flex:1;height:1px;background:var(--hair)}
h2 .ph{font-family:var(--serif);font-size:15px;letter-spacing:0;color:var(--navy);
  text-transform:none}
h3{font-size:10.2px;color:var(--navy);margin:9px 0 4px;font-weight:700;break-after:avoid}
h3 .ref{font-weight:400;font-size:8px;color:var(--grey);letter-spacing:.03em}

.lead{font-size:10.8px;line-height:1.52}
b{color:var(--navy)}

.grid2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}

.box{border:1px solid var(--hair);padding:7px 9px 8px;background:#fff;break-inside:avoid}
.box.on{border-left:3px solid var(--green)}
.box.off{border-left:3px solid var(--red);background:var(--off)}
.box.watch{border-left:3px solid var(--amber)}
.box .t{font-size:9.3px;font-weight:700;color:var(--navy);margin-bottom:2px}
.box p{margin:0;font-size:8.9px;line-height:1.42}
.box .tag{font-size:6.6px;letter-spacing:.12em;text-transform:uppercase;font-weight:700;
  color:var(--grey);display:block;margin-bottom:2px}

table{width:100%;border-collapse:collapse;margin:3px 0 7px;font-size:8.9px}
th{text-align:left;font-size:6.9px;letter-spacing:.14em;text-transform:uppercase;
  color:var(--grey);font-weight:700;border-bottom:1px solid var(--navy);padding:0 7px 3px 0;
  vertical-align:bottom}
td{padding:3.6px 7px 3.6px 0;border-bottom:1px solid var(--hair);vertical-align:top;line-height:1.4}
td.n{font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--navy);font-weight:700}
td.r,th.r{text-align:right}
tr{break-inside:avoid}
.mono{font-family:var(--mono);font-size:8.2px;color:var(--navy)}

ul{margin:0 0 7px;padding-left:14px}
li{margin-bottom:2px;line-height:1.4}

.foot{border-top:1px solid var(--navy);padding-top:6px;margin-top:11px;font-size:8px;
  color:var(--grey);line-height:1.44;break-inside:avoid}
.foot b{color:var(--navy)}

.seam{background:#fdf8ef;border:1px solid #e8d9bd;border-left:3px solid var(--amber);
  padding:7px 9px;margin:7px 0;font-size:8.9px;line-height:1.44;break-inside:avoid}
.seam .t{font-size:7px;letter-spacing:.14em;text-transform:uppercase;font-weight:700;
  color:var(--amber);margin-bottom:2px}
.gate{background:#f1f6f3;border:1px solid #cfe0d6;border-left:3px solid var(--green);
  padding:7px 9px;margin:7px 0;font-size:8.9px;line-height:1.44;break-inside:avoid}
.gate .t{font-size:7px;letter-spacing:.14em;text-transform:uppercase;font-weight:700;
  color:var(--green);margin-bottom:2px}

.wheelwrap{display:grid;grid-template-columns:92mm 1fr;gap:10px;align-items:start;
  break-inside:avoid;margin:4px 0 8px}
.io{border:1px solid var(--hair);background:var(--off);padding:7px 9px;break-inside:avoid;
  margin:4px 0 7px}
.io .r{display:grid;grid-template-columns:20mm 1fr;gap:8px;font-size:8.7px;padding:3px 0;
  border-top:1px solid var(--hair);line-height:1.4}
.io .r:first-child{border-top:none}
.gviz{border:1px solid var(--hair);padding:8px 9px 6px;margin:6px 0 9px;break-inside:avoid;
  background:#fff}
.gt{font-size:8.6px;font-weight:700;color:var(--navy);font-family:var(--mono);margin-bottom:4px}
.gt span{font-family:var(--sans);font-weight:400;color:var(--grey);font-size:8.2px}
.gc{font-size:8.7px;line-height:1.44;margin:5px 0 0}
.keep{break-inside:avoid}
.io .r .k{font-size:6.8px;letter-spacing:.12em;text-transform:uppercase;font-weight:700;
  color:var(--bronze);padding-top:2px}
"""

# ---------------------------------------------------------------- ADM wheel

PHASES = [
    ("A", "Architecture Vision"),
    ("B", "Business Architecture"),
    ("C", "Information Systems"),
    ("D", "Technology Architecture"),
    ("E", "Opportunities and Solutions"),
    ("F", "Migration Planning"),
    ("G", "Implementation Governance"),
    ("H", "Change Management"),
]


def wheel() -> str:
    cx, cy, r = 168, 168, 108
    parts = [
        '<svg viewBox="0 0 336 336" width="100%" role="img" '
        'aria-label="The Architecture Development Method cycle">',
        f'<circle cx="{cx}" cy="{cy}" r="150" fill="none" stroke="#dfe2e8" stroke-width="1"/>',
    ]
    for i, (letter, name) in enumerate(PHASES):
        ang = -math.pi / 2 + i * (2 * math.pi / len(PHASES))
        x, y = cx + r * math.cos(ang), cy + r * math.sin(ang)
        nxt = -math.pi / 2 + ((i + 1) % len(PHASES)) * (2 * math.pi / len(PHASES))
        mid = (ang + nxt) / 2 if nxt > ang else (ang + nxt + 2 * math.pi) / 2
        ax, ay = cx + 150 * math.cos(mid), cy + 150 * math.sin(mid)
        parts.append(
            f'<circle cx="{x:.1f}" cy="{y:.1f}" r="30" fill="#fff" stroke="#16233f" '
            f'stroke-width="1.2"/>'
        )
        parts.append(
            f'<text x="{x:.1f}" y="{y - 5:.1f}" text-anchor="middle" '
            f'font-family="Georgia,serif" font-size="17" fill="#8a6234">{letter}</text>'
        )
        words = name.split()
        half = (len(words) + 1) // 2
        l1, l2 = " ".join(words[:half]), " ".join(words[half:])
        parts.append(
            f'<text x="{x:.1f}" y="{y + 7:.1f}" text-anchor="middle" '
            f'font-family="Helvetica,Arial" font-size="6.2" fill="#232b3d">{l1}</text>'
        )
        if l2:
            parts.append(
                f'<text x="{x:.1f}" y="{y + 15:.1f}" text-anchor="middle" '
                f'font-family="Helvetica,Arial" font-size="6.2" fill="#232b3d">{l2}</text>'
            )
        parts.append(
            f'<circle cx="{ax:.1f}" cy="{ay:.1f}" r="2.6" fill="#8a6234"/>'
        )
    parts.append(
        f'<circle cx="{cx}" cy="{cy}" r="46" fill="#16233f"/>'
        f'<text x="{cx}" y="{cy - 8}" text-anchor="middle" font-family="Georgia,serif" '
        f'font-size="12" fill="#ffffff">Requirements</text>'
        f'<text x="{cx}" y="{cy + 5}" text-anchor="middle" font-family="Georgia,serif" '
        f'font-size="12" fill="#ffffff">Management</text>'
        f'<text x="{cx}" y="{cy + 19}" text-anchor="middle" font-family="Helvetica,Arial" '
        f'font-size="6.4" fill="#c9b79c">{COV["nodes"]} nodes, {COV["assertions"]} assertions</text>'
    )
    parts.append("</svg>")
    return "".join(parts)


def io(rows: list[tuple[str, str]]) -> str:
    # The input, output, node and coverage strip is build scaffolding, not
    # client copy. The call sites stay so each phase still declares what it
    # consumes and produces, and so cov() still runs and still feeds the gate,
    # but nothing renders onto the page. Restore by returning the strip again.
    return ""




# ------------------------------------------------- LangGraph visual renderer
# Every box carries the requirement node and the function that implements it,
# so the picture is traceable to the gate rather than decorative.



def graph_debrief():
    w, h, y = 92, 34, 30
    xs = [4, 104, 204, 304, 404, 512, 616]
    n = [("transcribe", "R4.2.a", "step"), ("extract|note", "R4.3.a", "step"),
         ("resolve|refs", "R4.5.a", "step"), ("ground on|the book", "R4.6.a", "step"),
         ("verify|grounding", "R4.4.a", "gate"), ("draft in|French", "R5.1.a", "step"),
         ("approval", "R5.2.a", "gate")]
    p = [f'<svg viewBox="0 0 716 168" width="100%">{DEFS}']
    for i, (t, r, k) in enumerate(n):
        p.append(gnode(xs[i], y, w, h, t, r, k))
        if i:
            p.append(arrow(xs[i - 1] + w, y + h / 2, xs[i] - 2, y + h / 2))
    p.append(arrow(xs[4] + w / 2, y + h, xs[1] + w / 2, y + h + 2,
                   "ungrounded, retry twice, then state the gap", dashed=True, curve=64))
    p.append(gnode(512, 126, w, 32, "SharePoint", "R4.7.a", "io"))
    p.append(gnode(616, 126, w, 32, "ProClient", "R15.1", "out"))
    p.append(arrow(xs[6] + 16, y + h, 566, 124, "note"))
    p.append(arrow(xs[6] + w - 10, y + h, 664, 124, "once accepted"))
    p.append("</svg>")
    return "".join(p)


def graph_action():
    p = [f'<svg viewBox="0 0 716 226" width="100%">{DEFS}']
    p.append(gnode(4, 96, 86, 34, "classify|intent", "R7.2", "step"))
    rows = [("order status", "R6.1 R6.2", 4), ("no commitment", "R6.4", 40),
            ("service memo", "R7.1", 76), ("client email", "R8.1.a", 112),
            ("task, French date", "R9.1 R9.2", 148), ("appointment", "R10.1.a", 184)]
    for t, r, yy in rows:
        p.append(gnode(126, yy, 132, 30, t, r, "step"))
        p.append(arrow(90, 113, 124, yy + 15))
        p.append(arrow(258, yy + 15, 292, 113))
    p.append(gnode(294, 96, 86, 34, "approval", "R5.2.a", "gate"))
    p.append(gnode(412, 58, 100, 32, "the outbound service outbound", "R7.3", "out"))
    p.append(gnode(412, 134, 100, 32, "fallback task", "R12.1.a", "fail"))
    p.append(gnode(556, 96, 100, 34, "audit row", "X7.a", "gate"))
    p.append(arrow(380, 106, 410, 76, "approved"))
    p.append(arrow(380, 124, 410, 148, "unresolved"))
    p.append(arrow(512, 76, 554, 106))
    p.append(arrow(512, 148, 554, 124))
    p.append("</svg>")
    return "".join(p)


def graph_brief():
    p = [f'<svg viewBox="0 0 716 176" width="100%">{DEFS}']
    p.append(gnode(4, 66, 92, 34, "account|context", "R14", "io"))
    rows = [("challenges", "R14.1", 4), ("three questions", "R14.2", 44),
            ("two upsells", "R14.3", 84), ("differentiation", "R14.4", 124)]
    for t, r, yy in rows:
        p.append(gnode(146, yy, 130, 30, t, r, "step"))
        p.append(arrow(96, 83, 144, yy + 15))
        p.append(arrow(276, yy + 15, 330, 83))
    p.append(gnode(332, 66, 116, 34, "assemble under|one minute", "R14.5", "gate"))
    p.append(gnode(494, 66, 110, 34, "brief to the|Plan tab", "R14", "out"))
    p.append(arrow(448, 83, 492, 83))
    p.append("</svg>")
    return "".join(p)


# ---------------------------------------------------------------- document

COVER = f"""
<div class="titlepage">
  <p class="kick">Bartholdi Labs, enterprise architecture</p>
  <div class="mid">
    <h1>Beta France<br>field sales copilot</h1>
    <div class="rule"></div>
    <p class="sub" style="font-size:20px;line-height:1.4;max-width:116mm;color:var(--navy);
    margin-top:2mm">Two hours a day back to every representative, proved rather than asserted.</p>
  </div>
  <div class="meta">
    <p class="cls">Confidential. Beta France and Bartholdi Labs under mutual
    non disclosure</p>
  </div>
</div>
"""

# The vision is written once and rendered wherever it is needed. Phase A points
# at this block rather than restating it, so the two cannot drift apart.
VISION = """
<div class="gate"><div class="t">The vision</div>
  <b>A representative in Rhone Alpes or Sud Est dictates a visit once, from the car, and it reaches
  ProClient without anyone retyping it. Their week is planned from the client book rather than from
  memory, and the capacity that frees up fills with qualified prospect stops the system proposed and
  they accepted.</b> That is live inside the pilot rather than waiting at the end of it. The voice loop
  and the planner arrive at T2 and the write back at T3, so what day ninety adds is not the capability
  but the proof of it: five indicators against a baseline captured before they started, not an
  impression gathered afterwards. The architecture behind it runs in Beta's own European tenant,
  requests no permission to send anything in a representative's name, and ships as containers, so it
  installs in the next subsidiary, and on any infrastructure that runs them, without a rebuild.</div>
"""

SECTIONS = [
    ("Phase A", "Architecture Vision", "The vision, falsified clause by clause. Scope in and out, the "
     "conditional day ninety, and the two conflicts between the sources."),
    ("A.6b", "The two use cases, in the Zachman frame", "Six interrogatives by four perspectives, "
     "for UC1 and UC2. Every cell names a requirement node."),
    ("Phase B", "Business Architecture", "The two use cases, the decision logic drawn for a non "
     "technical reader, and the rules that bind the build."),
    ("Phase C", "Information Systems", "Systems of record, the data flows, and why the reasoning layer "
     "is a state machine rather than a chain of prompts."),
    ("Phase D", "Technology Architecture", "The platform, containers and portability, and what the "
     "sovereignty argument does and does not buy."),
    ("Phase E", "Opportunities and Solutions", "Transition architectures and the work packages in "
     "person days, with the coherence check that makes the range credible."),
    ("Price", "From effort to price", "The rate grid, and the single input that turns it into a "
     "quote."),
    ("Phase F", "Migration Planning", "The dates, and the profit and loss by stream. Two businesses "
     "with opposite economics."),
    ("Value", "What version one delivers of the two hours", "The counter check the thread asked for, "
     "decomposed by lever, with the euro figures and whose they are."),
    ("Benchmark", "Normalising a second quote", "Six rows to settle before comparing a single figure "
     "with anyone else's number."),
    ("Phase G", "Implementation Governance", "The gate as the compliance mechanism, and what it "
     "refuses."),
    ("Phase H", "Change Management", "How a change of scope reaches the architecture, and what already "
     "changed once."),
    ("Central", "Requirements Management", "The database at the centre, its coverage, and the evidence "
     "hierarchy the type system enforces."),
    ("Open", "Everything still open", "Collected from every page. The agenda for the pricing "
     "conversation and for the meeting of 27 or 28 August."),
    ("Preliminary", "Framework and principles", "Who may make an architecture decision here, against "
     "what, and how each principle is enforced."),
    ("Annex", "The evidence behind each page", "Everything a page above refers to and does not print, "
     "under the phase that owned it."),
    ("Appendix", "Full requirement traceability", "Every requirement in the database, grouped by the "
     "use case it serves."),
]


def contents() -> str:
    rows = []
    for label, title, blurb in SECTIONS:
        rows.append(f'<span class="k">{label}</span>'
                    f'<span><b>{title}</b>. {blurb}</span>'
                    f'<span class="w">@@PG:{label}@@</span>')
    return '<div class="toc">' + "".join(rows) + "</div>"


INTRO = f"""
<h2 class="first"><span class="ph">Contents</span> and the frame this follows</h2>
{contents()}
<div class="wheelwrap" style="margin-top:9px">
  <div>{wheel()}</div>
  <div>
    <h3>How the method is tailored</h3>
    <p>The plan in this document was derived by running one pass through the Architecture Development
    Method. Each phase produced a part of it: the scope, the work packages, the firm quote, the ninety
    day pilot, then the group rollout.</p>
  </div>
</div>
"""

OPEN = """
<h2><span class="ph">Open</span> Everything still open, in one place</h2>
<p class="lead">Scattered through the phases these read as footnotes. Collected, they are the agenda
for the pricing conversation and for the meeting of 27 or 28 August. Each says where it is argued in
full. The bold ones are scope that is promised in a source and priced in no package.</p>
<table>
  <tr><th style="width:52mm">Open item</th><th style="width:26mm">Owner</th><th>Where, and why it is open</th></tr>
  <tr><td><b>Cost per person day</b></td><td>Bartholdi Tech</td>
      <td>Phase E. The one input that turns the rate grid into a quote. Everything else in the price is
      computed.</td></tr>
  <tr><td>The market rate the at cost Build is discounted from</td><td>Bartholdi Tech</td>
      <td>Phase F. Without it the reference partnership has no number attached and earns no credit.</td></tr>
  <tr><td>Hosting footprint and European speech quotes</td><td>Bartholdi Tech</td>
      <td>Phase F. Two of the four Run lines. The third is computed and the fourth is a derived
      sizing.</td></tr>
  <tr><td><b>Container packaging carries no node and no days</b></td><td>Bartholdi Labs</td>
      <td>Phase C and Phase D. The decision that version one ships as one self contained image is taken
      and it is what makes the portability claim in the vision true, but no requirement node carries it,
      no assertion proves the image builds and starts, and no package in the effort table costs the
      image, the registry and the pipeline that produces it. It is small work and it is not zero, and
      the moment it is claimed to a client it needs the same treatment as everything else here.</td></tr>
  <tr><td><b>The Power BI extract feeds nothing</b></td><td>Framing</td>
      <td>Phase C. R17 and R17.1 read the agreed extract and <b>no node in the tree depends on either
      of them</b>, so it is a source the proposal sells at P8 and P10 and the product does not consume.
      Either a function is named that uses it or it leaves version one and stops carrying days and an
      adapter.</td></tr>
  <tr><td><b>GLiNER carries no node</b></td><td>Bartholdi Labs</td>
      <td>Phase C. Entity extraction resident in the image serves the extraction and grounding nodes
      rather than adding a requirement, so it is a design decision inside R4.3 and R4.4 rather than new
      scope. The moment it is stated to Beta as a commitment it needs a node and an assertion like
      everything else here.</td></tr>
  <tr><td>Penetration test</td><td>Bartholdi Tech</td>
      <td>Phase F. A third party invoice, outside the person day model, required by P9 before
      production data.</td></tr>
  <tr><td><b>The Power Automate half of the fallback</b></td><td>Framing</td>
      <td>Phase E. P8 sells an automated fallback, the specification describes manual paste three
      times, and only the SharePoint half is built.</td></tr>
  <tr><td><b>Contact reconciliation</b></td><td>Framing</td>
      <td>Phase C. S12.3 puts it in phase one. No node, no package, no figure.</td></tr>
  <tr><td><b>Deduplication against the client book</b></td><td>Framing</td>
      <td>Phase C. S9.3 makes it mandatory. What is built deduplicates the list against itself.</td></tr>
  <tr><td>Prospect preparation</td><td>Framing</td>
      <td>Phase E. Injection is in version one, the brief is deferred, and the deferred brief is
      account shaped so it would not cover prospects anyway.</td></tr>
  <tr><td>Warranty and security fix commitments</td><td>Framing</td>
      <td>Phase F. P15 grants three months of correction and P9 and P15 both promise fixes without
      delay. The Run sizing is against the twenty four business hour response.</td></tr>
  <tr><td><b>What makes an account A, B or C</b></td><td>Beta, framing interviews</td>
      <td>S3.4 gives the rates, eleven visits a year for A, four for B and two for C, and P6 sells a
      cadence engine by customer class, but no source says what puts an account in a class. The class
      arrives from the client book and nothing in the tree computes or overrides it, so the cadence
      engine inherits whatever the rule is. If the book is classified on last year's revenue the engine
      will faithfully protect a stale cadence. Ask what makes an account A, and when the book was last
      reviewed.</td></tr>
  <tr><td><b>Fixed appointments and the drive home</b></td><td>Framing</td>
      <td>Phase A, beside H5. A stop carries no time so the optimiser can move an appointment the
      customer fixed, and the tour is an open path so the return leg is not costed.</td></tr>
  <tr><td>French numerals spoken rather than typed</td><td>Build</td>
      <td>Phase C. The date parser reads digits. A representative says dans trois jours.</td></tr>
  <tr><td>The sponsor\'s mobile number, and transfers outside the Union</td><td>Framing and the DPO</td>
      <td>Phase D. S14.2 wants a pre push scan, S14.3 wants transfers recorded while the demonstration
      stack is still United States hosted.</td></tr>
  <tr><td><b>The signed definition</b></td><td>Beta, first week of September</td>
      <td>Phase F. Qualified appointment and qualified contact, both, plus the working days figure.
      Three sources give three different visit counts until it is signed.</td></tr>
  <tr><td><b>What two hours is worth</b></td><td>Rafael, early September</td>
      <td>Phase F. The indicator basket and the money conversion. Our own estimate is in the document
      and marked as ours.</td></tr>
  <tr><td>Residency or jurisdiction on the cloud condition</td><td>The IT meeting</td>
      <td>Phase D. Both options are priced so the question can be answered rather than assumed.</td></tr>
</table>
"""

PRELIM = """
<h2><span class="ph">Preliminary</span> Framework and principles</h2>
""" + io([
    ("Input", "Proposal PROP BETA 2026 001; the Letztec group structure, P2; the partner model, P3."),
    ("Output", "Architecture function, principles, governance gates, the repository."),
    ("Node", "The eight rules below are asserted by the gate rather than published as a poster."),
    ("Coverage", cov("PRELIM", True)),
]) + """
<h3>Architecture function and authority</h3>
<p>Bartholdi Labs holds the architecture function within the Letztec group, Luxembourg holding, P2.
Bartholdi Tech is the engineering and delivery backbone; Qytos is the security house. Per P3 the group
CTO carries tech authority and security as a horizontal, so architecture decisions are made in one
place and are not a per project negotiation. On the client side the sponsor is Mathias Haudebert and
the gatekeeper for anything touching data is the Beta group IT director.</p>
<h3>Architecture principles, and how each is enforced</h3>
<table>
  <tr><th style="width:34mm">Principle</th><th>Enforced by</th></tr>
  <tr><td><b>Idempotency</b></td><td>Plan generation is a pure function of a snapshot key; every
      mutating endpoint takes an idempotency key; a replayed offline capture is a no operation and
      the gate asserts it.</td></tr>
  <tr><td><b>Scalability</b></td><td>Stateless services behind a queue. Ten users is a pricing input,
      never a design assumption, and the acceptance harness runs at one hundred.</td></tr>
  <tr><td><b>Modularity</b></td><td>One adapter per source, one schema generating three language
      bindings, the note field order owned in exactly one place.</td></tr>
  <tr><td><b>Reasoning as a graph</b></td><td>Non trivial reasoning is a real graph with verification
      and bounded retry, never a single model call behind a route.</td></tr>
  <tr><td><b>No bandaids</b></td><td>The overnight tour exception is a parameter, not a special case.
      Grounding failures state what is missing rather than guessing a replacement.</td></tr>
  <tr><td><b>Security</b></td><td>Identity from token claims only; no send scope requested; the
      approval identifier is an invariant of the wire format, not a policy.</td></tr>
  <tr><td><b>Operationalisation</b></td><td>Deployed on the client's own infrastructure from the
      walking skeleton, with latency and approval audit instrumented from day one.</td></tr>
  <tr><td><b>Service boundaries</b></td><td>Four independently deployable processes with explicit
      contracts, and layer rules that the gate refuses to let a module violate.</td></tr>
</table>
<h3>The principle that carries the most weight here, stated in full</h3>
<p>The eight above are compressed to one line each because most of them are ordinary good practice.
<b>Modularity is not ordinary here.</b> It is the principle three commercial promises rest on, so it is
written out properly rather than left as a row.</p>
<table>
  <tr><th style="width:26mm">Element</th><th>Modularity</th></tr>
  <tr><td><b>Statement</b></td><td>Every external system is reached through an adapter that isolates it,
      every concern has exactly one owner in the codebase, and no component may be replaced by
      rewriting another.</td></tr>
  <tr><td><b>Rationale</b></td><td>Three things the proposal already promises are only deliverable if
      this holds. <b>Reversibility</b>, P9 and P15: any component can be replaced without a rebuild and
      Beta's data comes back in open formats, which is what lets the client walk away and therefore what
      makes them willing to start. <b>Group rollout</b>, P14: the Run stream is priced per subsidiary
      and the next market installs without a rebuild, including the shape where a subsidiary sells
      through agents and takes the management layer alone. <b>Demonstrability</b>, S11.5: each adapter
      ships sample data beside a real wiring stub, which is the only reason this product could be shown
      in the field for a month while data access is still gated.</td></tr>
  <tr><td><b>Implications</b></td><td>One adapter per source, never a shared client. One schema
      generating the TypeScript, the Python and the JSON, so the note contract cannot drift between
      three services. The locked ProClient field order owned in exactly one file. Layers that name what
      they may do, so the browser holds no credential and only the execution substrate acts outbound.
      Every production swap point marked in advance rather than discovered at cutover. <b>And no client
      specific fork:</b> Beta configuration is data, not a branch, because a branch per subsidiary is
      the rebuild P14 says will not happen.</td></tr>
  <tr><td><b>How it is enforced</b></td><td>Not by review. The gate refuses a module whose layer may not
      do the work it is assigned, refuses an exported function no requirement claims, and refuses a
      requirement naming a function that does not exist. Node R26 asserts the open format export, so the
      exit path is tested rather than promised, and node R31 asserts per subsidiary sizing including the
      cockpit only case, which is deferred scope carried for the rollout argument.</td></tr>
</table>
<div class="seam"><div class="t">The commercial consequence</div>
  P15 keeps reusable generic components as Bartholdi Labs property while granting Beta a perpetual
  licence on the delivered product. <b>That split is only honest if the two layers are physically
  separable in the repository</b>, and it is only valuable if the generic layer really does install
  elsewhere without a rebuild. Modularity is therefore not a preference about code tidiness. It is the
  engineering precondition for the ownership position the proposal has already taken with the
  client.</div>

<div class="gate"><div class="t">Governance gates established here</div>
  No production data access before the security framework is jointly validated, P10. Framing signature
  before build. Formal acceptance against named criteria closes each milestone, P15, and the gate
  refuses an acceptance recorded against no criteria. An external penetration test gates production
  access, P9.</div>
"""

PHASE_A = """
<h2><span class="ph">Phase A</span> Architecture Vision</h2>
""" + VISION + """
""" + io([
    ("Input", "Proposal PROP BETA 2026 001; S2 client and market; S3 the productivity thesis; the call of 5 August."),
    ("Output", "Statement of Architecture Work, goals traced to objectives, stakeholder map, capability and readiness assessments, risk register, scope, the vision itself."),
    ("Node", "Root V1 and the five phase nodes. Objectives bind to R25, the indicator basket."),
    ("Coverage", cov("A", True)),
]) + """
<h3>The eleven steps, and what each produced here</h3>
<table>
  <tr><th style="width:7mm">#</th><th>Step</th><th style="width:52mm">What it produced</th>
      <th style="width:17mm">State</th></tr>
  <tr><td class="n">1</td><td>Establish the architecture project</td><td>Framing engagement, 8,000 euros
      at signature, deducted from Build</td><td>Awaiting signature</td></tr>
  <tr><td class="n">2</td><td>Identify stakeholders, concerns, requirements</td><td>Stakeholder map A.3
      with the viewpoint each one needs</td><td>Done</td></tr>
  <tr><td class="n">3</td><td>Confirm business goals, drivers, constraints</td><td>A.2, five goals traced
      to five drivers and five measurable objectives</td><td>Done</td></tr>
  <tr><td class="n">4</td><td>Evaluate business capabilities</td><td>A.4, nine capabilities with baseline
      and target maturity</td><td>Done</td></tr>
  <tr><td class="n">5</td><td>Assess transformation readiness</td><td>A.5, twelve factors rated with
      actions</td><td>Done, two factors low</td></tr>
  <tr><td class="n">6</td><td>Define scope</td><td>A.6, breadth, depth, period, domains, and what is
      explicitly out</td><td>Done</td></tr>
  <tr><td class="n">7</td><td>Confirm architecture principles</td><td>The eight rules in the Preliminary
      phase, each with its enforcement</td><td>Done</td></tr>
  <tr><td class="n">8</td><td>Develop the Architecture Vision</td><td>A.8, one testable paragraph and the
      solution concept</td><td>Done</td></tr>
  <tr><td class="n">9</td><td>Define value propositions and indicators</td><td>A.7 per stakeholder;
      indicators are the P12 basket, node R25</td><td>Done</td></tr>
  <tr><td class="n">10</td><td>Identify transformation risks</td><td>A.9, eight risks with initial and
      residual rating</td><td>Done</td></tr>
  <tr><td class="n">11</td><td>Statement of Architecture Work, secure approval</td><td>A.1 below;
      approval is the go or no go at the end of framing</td><td>Drafted, unsigned</td></tr>
</table>

<h3>A.1 The Request for Architecture Work</h3>
<p>The request for architecture work arrived as four numbered sections from Rafael Zamora Riesco on
5 August at 16:13 CEST, copying Yves Cabanac and Thomas, reproduced below as the evidence keys E1 to
E4. <b>It came from inside Bartholdi rather than from Beta</b>, and the difference is worth stating at
the top of a phase that rests on it. What is Beta's in it is the estate at E3 and, behind the ask, the
two gates the Beta IT department set before any data access at S1.2: a priced build and run proposal,
and demonstrated European data sovereignty. <b>The scope enumeration at E1 and the exclusions at E2 are
ours.</b> They are the scope we set for the proposal we intend to send, not a scope the client has
returned in writing, which is exactly what the framing signature converts.</p>
<table>
  <tr><th style="width:16mm">Key</th><th>What the request says</th></tr>
  <tr><td class="n">E1</td><td><b>Scope of the deliverable, the first version, the one for Friday's
      proposal.</b> A sales representative companion application covering planning and route, with a
      visit cadence algorithm, geographic route optimisation and prospect injection into the route. A
      post visit voice debrief, voice to text, with an automatic recap email. Simple follow up: order
      status tracking and a message to customer service. Voice guided actions: client email draft, and
      task or appointment creation in Microsoft 365. Target of ten users for this first version.</td></tr>
  <tr><td class="n">E2</td><td><b>Features considered but excluded from this first version.</b> The
      product catalogue, meaning lookup and search by reference. The manager cockpit, meaning dashboard,
      attrition and whitespace alerts, and pre visit briefs. The voice receptionist, meaning inbound
      capture and missed call handling.</td></tr>
  <tr><td class="n">E3</td><td><b>Beta's current infrastructure.</b> SAP, with ProClient as the customer
      relationship and order management module. Azure. Microsoft 365 for calendar, tasks and
      email.</td></tr>
  <tr><td class="n">E4</td><td><b>What is required from us.</b> <b>(a)</b> Cost and resource estimates,
      split into Build for the version one implementation and Run for hosting, tokens and maintenance.
      <b>(b)</b> A draft architecture proposal clearly addressing intellectual property ownership of the
      solution, cybersecurity, and data sovereignty with European Union hosting and processing
      ideally.</td></tr>
</table>
<h3>Where each part of the request is answered</h3>
<table>
  <tr><th style="width:16mm">Asked</th><th style="width:52mm">Answered in</th><th>State</th></tr>
  <tr><td class="n">E1 scope</td><td>Phase A scope, Phase B capabilities, and every node of the
      database</td><td>Complete, and wider than E1 because the proposal expanded it</td></tr>
  <tr><td class="n">E2 exclusions</td><td>A.6 and the exclusion set in the database</td>
      <td><b>Superseded on two points.</b> See the note below</td></tr>
  <tr><td class="n">E3 estate</td><td>Phase D, which requires a European region on infrastructure that
      runs containers and names no provider</td><td>Complete</td></tr>
  <tr><td class="n">E4a cost</td><td>Phase E effort by work package, Phase F resource profile and the
      computed against blocked table</td><td>Effort and inference computed. Day rate, hosting, speech,
      maintenance and the penetration test need quotes</td></tr>
  <tr><td class="n">E4b IP</td><td>Phase H, three layers, and the ownership split the proposal already
      states at P15</td><td>Complete</td></tr>
  <tr><td class="n">E4b security</td><td>Phase D identity and least privilege, Phase G the approval
      gate, the audit and the compliance mechanism</td><td>Complete</td></tr>
  <tr><td class="n">E4b sovereignty</td><td>Phase D, European Union data boundary, with the two open
      provider decisions named</td><td>Complete, two decisions to confirm in writing</td></tr>
</table>
<div class="seam"><div class="t">The request and the proposal disagree, and the proposal wins</div>
  E2 excludes the product catalogue and the pre visit briefs. The proposal issued the same day sells
  both: P6 offers the Catalogue as one of the four spaces, and P7 leads the assistant with the pre visit
  brief. On the call under three hours before the email, at 13:23, Rafael named exactly two additions as needed
  on top of the base, <b>a routing tool that suggests the order of the visits</b> and <b>pre meeting
  briefings read out loud</b>, and said the rest were not needed in this first version. So the briefing
  was approved on the call, excluded in the email, and reinstated in the proposal. The architecture
  follows the proposal, and both approved additions are built: routing at node R2 and the brief at node
  R14.</div>

<h3>A.1b Statement of Architecture Work</h3>
<table>
  <tr><th style="width:30mm">Element</th><th>Content</th></tr>
  <tr><td><b>Request</b></td><td>As set out above: E1 to E4 of the message of 5 August 2026, which asks
      for a costed and resourced first version and a draft architecture answering ownership, security
      and sovereignty.</td></tr>
  <tr><td><b>Scope</b></td><td>Set out in full immediately below, across breadth, depth, period,
      domains, the systems touched and the systems deliberately untouched.</td></tr>
  <tr><td><b>Constraints</b></td><td><b>1.</b> No production data access before the security framework
      is jointly validated with group IT, P10. <b>2.</b> Encryption guarantees, and <b>no reliance on
      United States hosted clouds for Beta data</b>, which is the group IT director's explicit condition
      at S12.2 and a stated desire of the customer rather than a preference to accommodate later. See
      the note below, because it is not fully satisfiable as the estate stands. <b>3.</b> European
      jurisdiction and residency for everything this engagement introduces. <b>4.</b> Outlook remains
      the calendar of record; the application never becomes a second place to look. <b>5.</b> Nothing
      leaves in a representative's name without a one tap human approval. <b>6.</b> No spoken commitment
      on price, stock, availability or delivery. <b>7.</b> Read only toward Beta systems of record until
      the write back connector passes acceptance. <b>8.</b> The working language of the engagement is
      English; every field artifact is formal professional French.</td></tr>
  <tr><td><b>Roles</b></td><td>Sponsor Mathias Haudebert. Engagement owner Yves Cabanac. Architecture
      owner Travis Dayton. Product owner Thomas. Requirements interviews Rafael Zamora Riesco. Gate
      holder, the Beta group IT director.</td></tr>
  <tr><td><b>Work products</b></td><td>This document, the engineering design, the executable
      requirement tree, the security assurance brief, the firm quote.</td></tr>
  <tr><td><b>Schedule</b></td><td>Framing two to three weeks, IT meeting in the window of 27 or 28
      August, requirements interviews the first week of September, Sprint 1 at end of framing.</td></tr>
  <tr><td><b>Acceptance</b></td><td>Approval is the informed go or no go at the end of framing, against
      a firm quote and a validated security framework, not a signature on a vision.</td></tr>
</table>
<h3>A.1c Scope of the architecture work</h3>
<table>
  <tr><th style="width:30mm">Dimension</th><th>Extent</th></tr>
  <tr><td><b>Breadth, organisation</b></td><td>Beta France commercial operations. Two pilot sectors
      first, both in Rhone Alpes and PACA: the automotive book held by Frederic Carlini and the industry
      book held by Sebastien Guine, with Fabrice Giordano as demonstrator and a user of visit capture
      rather than a quota holder. The wider test then extends to the full French field force at ten
      users. <b>Beta France also covers the Maghreb and the French overseas territories; those
      territories are outside the pilot</b> and nothing in this architecture assumes them.</td></tr>
  <tr><td><b>Breadth, process</b></td><td><b>Two use cases and the actions that hang off the second.</b>
      UC1 plans and routes the day. UC2 captures the visit by voice and returns a note and a recap email
      draft. Order status, the service memo, the client email, the task and the appointment are taken in
      the same voice loop. Management reporting is computed and stored but never surfaced, because the
      dashboard is outside version one, and the catalogue and the pre visit brief are outside it
      too.</td></tr>
  <tr><td><b>Depth, by domain</b></td><td>Business to capability and value stream level, nine
      capabilities with baseline and target maturity. Data to canonical object and flow level, fifteen
      flows each with a direction, a posture and a classification. Application to module and function
      level, which is the deepest layer and the reason eighty leaves each name one implementable
      function. Technology to service and region level, named products in a named region.</td></tr>
  <tr><td><b>Time period</b></td><td>Baseline is today, a working prototype in the field running on
      files already provided. Target is day ninety of the pilot, counted from data access. The target
      architecture is carried one step further than that, far enough to price industrialisation and the
      group rollout, but not designed in detail for either.</td></tr>
  <tr><td><b>Architecture domains</b></td><td>All four. No domain is deferred, because the request asks
      for cost and for a security and sovereignty answer in the same breath, and neither is answerable
      without the technology domain.</td></tr>
  <tr><td><b>Systems touched</b></td><td>ProClient read, then write once the connector is accepted. SAP
      read for product master data. SharePoint read and write for
      notes. Microsoft 365 delegated for calendar, tasks and mail drafts. A self hosted routing service.
      An inference endpoint under European residency.</td></tr>
  <tr><td><b>Systems deliberately untouched</b></td><td>No change to SAP as the system of record. No
      replacement of ProClient. No new customer facing system for the distributor. No modification of
      the existing reseller portal. The architecture adds a field layer beside the estate rather than
      inside it, which is what keeps the reversibility promise at P15 honest.</td></tr>
  <tr><td><b>Out of scope</b></td><td>The manager dashboard, the voice receptionist and the real time
      SAP interface, the last two being priced options rather than omissions. Automated outbound calling
      of any kind. Any spoken commitment on price, stock, availability or delivery. Aged balance dunning
      and Country Manager email triage, both recorded as expansion cases.</td></tr>
  <tr><td><b>Extension points</b></td><td>Per subsidiary sizing, including the deferred cockpit only shape for
      markets that sell through independent agents rather than employed representatives. That is the
      one design decision taken now for a scope that is deliberately not in this cycle.</td></tr>
</table>

<div class="seam"><div class="t">The sovereignty constraint is not fully satisfiable, and saying so now is cheaper than at the IT meeting</div>
  The customer wants no reliance on a United States cloud. <b>Residency and jurisdiction are different
  things and only one of them is fully in our gift.</b> Placing everything in a European region answers
  residency and encryption: the bytes sit inside the Union and stay
  there. It does not answer jurisdiction, because a provider incorporated in the United States remains
  subject to United States law wherever the data physically sits.<br><br>
  Beta already carries that exposure and did not acquire it from us. E3 lists Microsoft 365 in the
  estate and never names Entra; P8 names Entra and the Microsoft stack and never says Microsoft 365;
  between them the estate is on the record, and identity, calendar and mail already run on a United
  States owned provider by Beta's own choice. The position this architecture takes is therefore precise rather than
  absolute. <b>We introduce no new United States dependency.</b> Application, orchestration, database,
  routing and speech are placed inside the European Union, the routing service is self hosted so
  geography never leaves the boundary, and Microsoft is used only in delegated personal scope with no
  service account and no send permission.<br><br>
  What remains is one decision that belongs to group IT and not to us. <b>A European region on the
  estate Beta already runs satisfies residency; a French sovereign cloud operator through the
  infrastructure partner, which S12.2 names as the second route, satisfies jurisdiction as well.</b> The second route costs more, integrates less
  naturally with an Entra estate, and needs its own inference and speech answer. Put both on the table
  at the meeting of 27 or 28 August with prices attached, and let the IT director choose which of the
  two conditions they are actually buying. <b>No source names the IT director or states more about them than the role</b>, so the role is all this document claims.</div>
<div class="keep">
<h3>A.2 Goals, drivers and measurable objectives</h3>
<table>
  <tr><th style="width:38mm">Business goal</th><th style="width:44mm">Driver behind it</th>
      <th>Measurable objective</th><th style="width:13mm">Source</th></tr>
  <tr><td><b>G1</b> More customer facing time per representative</td><td><b>D2</b> Transfer price
      pressure cut headcount and left the Country Manager carrying operational load, S2.4; the
      administrative tax on the field force is what S2.5 sets out to reduce</td>
      <td>Net selling time up, administrative hours per week down</td><td>P4, S2.4, S2.5</td></tr>
  <tr><td><b>G2</b> Free capacity converted into prospection</td><td><b>D3</b> The reseller base is
      passive, so growth must come from Beta initiated activity</td>
      <td>Qualified appointments per representative per day up against baseline</td><td>P12, S2.4</td></tr>
  <tr><td><b>G3</b> No retyping between the field and the CRM</td><td><b>D2</b> Evening administration
      is unpaid selling time</td><td>Share of notes landing in ProClient without retyping</td>
      <td>P5, P12</td></tr>
  <tr><td><b>G4</b> Faster customer follow up</td><td><b>D1</b> Asian competition arrives daily at a
      fraction of the price; slow follow up loses the deal</td>
      <td>Average days from visit to follow up, down</td><td>P12</td></tr>
  <tr><td><b>G5</b> A reference transferable to the group</td><td><b>D5</b> A European sovereign stack
      is a differentiator against a market leader owned in the United States</td>
      <td>Group model priced per subsidiary; extension without a rebuild</td><td>P14, P15</td></tr>
  <tr><td><b>G6</b> Representatives who stay</td><td><b>D6</b> The job is punishing enough that
      attrition is high, WK:237, and every departure costs six months of ramp before the replacement is
      productive, WK:258, on a role WK:254 puts at about a hundred thousand a year</td>
      <td><b>No indicator, and Beta does not track one.</b> Asked directly for a churn rate the answer
      was that they do not have it. See A.9b</td><td>WK</td></tr>
</table>
<div class="seam"><div class="t">The goal with no measure, and it is half the value</div>
  G6 is not decoration. The two hours were never all meant for selling: the intent stated on the weekly
  call is one hour back to the representative because the job is punishing, and one hour to prospection
  and revenue. <b>Half the benefit this engagement is bought for lands on a goal with no indicator</b>,
  in a basket P12 fills entirely with productivity outcomes, against a client who does not measure
  churn today.<br>
  That is not an argument for inventing a number. It is the reason the first hour has to be visible in
  the day ninety story as something other than an unmeasured claim, and the cheapest instrument is the
  one already being built: the representatives are using the product all day, so engagement and
  activation stand in for retention long before an HR figure exists. A.9b already asks for those two
  and this is a second reason to get them.</div>
</div>
<div class="seam"><div class="t">Constraint that outranks the goals</div>
  Group IT will not open data before the security framework is validated, P10. Every objective above is
  therefore gated on Phase D and the Preliminary gates, which is why the readiness assessment below
  rates IT capacity as the binding factor rather than anything on the engineering side.</div>

<h3>A.3 Stakeholder map, with the viewpoint each one needs</h3>
<table>
  <tr><th style="width:38mm">Stakeholder</th><th style="width:20mm">Influence, interest</th>
      <th>Concern</th><th style="width:30mm">Viewpoint that answers it</th></tr>
  <tr><td><b>Mathias Haudebert</b>, sponsor</td><td>High, high</td><td>Productivity he can defend
      upward to the group</td><td>Value stream, indicator basket, day ninety pack</td></tr>
  <tr><td><b>Beta group IT director</b></td><td>High, medium</td><td>Sovereignty, identity, access
      modality. Holds the key.</td><td>Technology architecture, security brief</td></tr>
  <tr><td><b>Roberto Ciceri</b>, PDG</td><td>High, low until day ninety</td><td>Is France a
      transferable reference</td><td>Change management path, group pricing model</td></tr>
  <tr><td><b>The Beta DPO</b></td><td>Medium, high</td><td>Lawful basis, register, impact
      assessment</td><td>Data architecture, node R24</td></tr>
  <tr><td><b>Guine and Carlini</b>, pilot representatives</td><td>Low formally, decisive in
      practice</td><td>Does it save me time on the road</td><td>The working prototype itself, and the
      voice loop hardened first</td></tr>
  <tr><td><b>Nadine</b> and customer service</td><td>Low, medium</td><td>Memo quality, and no order
      taken by a machine</td><td>Business services, node R7.2</td></tr>
  <tr><td><b>David Delamer</b>, commercial director</td><td>Medium, medium</td><td>Prospect list
      quality</td><td>Data architecture, node R3.5</td></tr>
  <tr><td><b>Yves Cabanac</b>, engagement owner</td><td>High, high</td><td>A quote that survives
      delivery</td><td>Work packages, transitions, the cost model</td></tr>
</table>
<p>The two pilot representatives have no formal authority and decide the outcome anyway, because the
sponsor's adoption model is bottom up through respected seniors and internal word of mouth. That is why
the voice loop is hardened before anything is built on it.</p>

<h3>A.4 Business capability assessment</h3>
<p>Maturity on a five point scale, where one is ad hoc and five is optimised. Target is what day ninety
requires, not an aspiration.</p>
<table>
  <tr><th>Capability</th><th class="r">Base</th><th class="r">Target</th><th>The gap, in one line</th></tr>
  <tr><td>Cadence management</td><td class="r">1</td><td class="r">4</td><td>Class rules exist on paper;
      nothing computes debt or flags late accounts</td></tr>
  <tr><td>Territory and route planning</td><td class="r">2</td><td class="r">4</td><td>Manual, per
      representative, not reproducible</td></tr>
  <tr><td>Prospection</td><td class="r">1</td><td class="r">3</td><td>Lists exist; no geocoding, no
      deduplication against the book, no injection</td></tr>
  <tr><td>Visit preparation</td><td class="r">1</td><td class="r">3</td><td>Improvised account research
      before each visit</td></tr>
  <tr><td>Visit capture</td><td class="r">2</td><td class="r">4</td><td>Written in the evening, retyped
      into ProClient, often late</td></tr>
  <tr><td>Selling moment support</td><td class="r">2</td><td class="r">3</td><td>Equivalence knowledge
      is in people, not in a dataset</td></tr>
  <tr><td>Follow up and service</td><td class="r">2</td><td class="r">4</td><td>Memos by phone and mail,
      no structured trace</td></tr>
  <tr><td>Assurance</td><td class="r">2</td><td class="r">4</td><td>No approval audit, no impact
      assessment, no penetration test</td></tr>
  <tr><td>Measurement</td><td class="r">1</td><td class="r">4</td><td>No baseline, no agreed definition
      of a qualified appointment</td></tr>
</table>
<p>Measurement is rated one and targeted four deliberately. It is the capability with the largest gap
and the least visible cost, and it is the one that decides whether day ninety is a factual conversation
or a debate.</p>

<h3>A.5 Business transformation readiness</h3>
<table>
  <tr><th style="width:44mm">Factor</th><th style="width:16mm">Readiness</th><th>Basis, and the action
      it implies</th></tr>
  <tr><td>Sponsorship and leadership</td><td><b>High</b></td><td>Country Manager is the sponsor and
      initiated the July exchange. No action.</td></tr>
  <tr><td>Need</td><td><b>High</b></td><td>Three converging pressures on the model, S2.4. No action.</td></tr>
  <tr><td>Governance</td><td><b>High</b></td><td>Gates defined and acceptance criteria named. No
      action.</td></tr>
  <tr><td>Accountability</td><td><b>High</b></td><td>Named owner per role on both sides. No action.</td></tr>
  <tr><td>Workable approach</td><td><b>High</b></td><td>Framing, one decisive sprint, ninety day pilot,
      industrialisation. No action.</td></tr>
  <tr><td>Vision clarity</td><td><b>Fair</b></td><td>Two baseline figures are in circulation, so the
      value case is not yet unambiguous. Settle on one number before Friday.</td></tr>
  <tr><td>Business case and funding</td><td><b>Fair</b></td><td>Framing fee fixed at 8,000 euros; the
      Build package is still a placeholder. Firm quote at end of framing.</td></tr>
  <tr><td>Desire and willingness</td><td><b>Fair</b></td><td>A prototype is in the field, which is
      evidence of appetite, but adoption rests on two representatives. Win them first.</td></tr>
  <tr><td>Enterprise capacity to execute</td><td><b>Fair</b></td><td>The sponsor and his team are
      stretched, S17.3. Bartholdi carries the operational load of the pilot.</td></tr>
  <tr><td>Ability to operate</td><td><b>Fair</b></td><td>Ten users is wider than the two
      representative pilot and wider than the field force itself: S2.1 counts six to seven field
      representatives. <b>WK:294 puts the whole French team at ten to twelve people</b>, so ten
      users is not a sample of the commercial organisation, it is close to all of it. Onboarding
      material per representative, node X6.</td></tr>
  <tr><td><b>IT capacity to execute</b></td><td><b>Low</b></td><td>No access, no app registration, no
      extract path agreed, and the meeting is not yet held. <b>This is the binding factor.</b> Hold the
      27 or 28 August meeting with the six instruction items prepared.</td></tr>
  <tr><td><b>Data readiness</b></td><td><b>Low</b></td><td>Contact data is fragmented across SAP,
      ProClient, Outlook and personal phones, S12.3, and new contacts entered in ProClient do not flow
      back to SAP. ProClient write capability is unverified. Audit in phase one; the connector spike
      verifies ingestion first.</td></tr>
</table>
<div class="gate"><div class="t">What the readiness assessment changes</div>
  Ten factors are high or fair and two are low, and both low factors sit on the client side of the
  boundary rather than ours. That is the argument for the shape of the plan: <b>everything that can be
  built without data access is built first</b>, so a slip in the IT meeting costs schedule rather than
  momentum, and the pilot start date never depends on a decision we do not control.</div>

<h3>A.6 Scope</h3>
<div class="grid2">
  <div class="box on"><span class="tag">In</span><div class="t">Two use cases, and how far they reach</div>
    <p><b>UC1 plans and routes the day. UC2 captures the visit by voice and returns a note and a recap
    email draft.</b> The order status question, the service memo, the client email, the task and the
    appointment ride the same voice loop as UC2 rather than counting as use cases of their own.</p>
    <p>Beta France commercial operations. Two pilot sectors in Rhone Alpes and Sud Est first, ten users
    at the wider test. All four architecture domains. Baseline to day ninety, with the target
    architecture defined far enough to price industrialisation.</p></div>
  <div class="box off"><span class="tag">Out</span><div class="t">Explicitly excluded</div>
    <p>The manager dashboard, base package. The catalogue and the pre visit brief. Inbound voice
    reception and real time SAP, both priced options. Automated outbound calling of any kind. Any spoken
    commitment on price, stock, availability or delivery. Aged balance dunning and Country Manager email
    triage, recorded as expansion cases.</p></div>
</div>

<h3>A.7 Value proposition, by stakeholder</h3>
<table>
  <tr><th style="width:38mm">Stakeholder</th><th>What they actually get</th></tr>
  <tr><td>The representative</td><td>The evening back. One dictation instead of an hour of typing, and
      a day already ordered when the phone comes out of the pocket.</td></tr>
  <tr><td>The sponsor</td><td>A number he can take to Milan that was measured rather than
      asserted.</td></tr>
  <tr><td>Customer service</td><td>Structured memos with an account attached, instead of a voicemail and
      a callback.</td></tr>
  <tr><td>Group IT</td><td>A system that requests no send permission, holds no credential in the
      browser, and can be audited action by action.</td></tr>
  <tr><td>The group</td><td>A pattern that installs in the next subsidiary without a rebuild, and a
      management layer that works even where the sales force is agents rather than employees.</td></tr>
</table>

<h3>A.8 The problem, stated before the solution</h3>
<div class="gate"><div class="t">Problem statement</div>
  <b>Because nothing captures a visit at the moment it ends, and nothing plans the day from the client
  book,</b> a Beta France representative holding roughly fifteen departments writes up at night what
  finished at five o'clock, and rebuilds the morning route from memory. <b>That happens twice a day,
  every working day, to the six or seven people, S2.1, who are the only channel through which Beta
  reaches the end customers it differentiates on.</b> The specification puts the recoverable part of it
  at 105 to 150 minutes per representative per day, S3.3, of which 30 to 45 is the evening write up and
  30 to 40 the morning plan and route. It is worst on distant tours, where the travel is already paid
  for and the day still ends at four visits.<br>
  <b>Which leads to two losses, and Beta counts neither of them today.</b> The first is selling capacity,
  in a fourteen million euro business, S2.1, where the field force is the whole channel. The second is
  the people: the job is punishing enough that attrition is high, WK:237, and every departure costs six
  months of ramp before the replacement is productive, WK:258, on a role WK:254 puts at about a hundred
  thousand a year.</div>
<h3>A.8b The vision, clause by clause</h3>
<table>
  <tr><th style="width:62mm">Clause</th><th style="width:20mm">Node</th><th>How it is proven</th></tr>
  <tr><td>Plan the week from the client book rather than from memory</td>
      <td class="mono">R2.4, R1.2</td><td>A plan generated under a deterministic key from the book
      snapshot, with late accounts surfaced first.</td></tr>
  <tr><td>Dictate every visit once and never retype it</td>
      <td class="mono">R15.1, R25.4</td><td>The note writes back into ProClient behind the approval, and
      the indicator measures the share that lands without retyping.</td></tr>
  <tr><td>Freed capacity filled with prospect stops the system proposed</td>
      <td class="mono">R3.1, R3.2</td><td>Injection under both guards, each card carrying its segment,
      distance and signal.</td></tr>
  <tr><td>Five indicators, each measured against a baseline taken before the representatives start</td>
      <td class="mono">R25.1 to R25.6</td><td>Five indicators rather than one headline number, R25.1 to
      R25.5. The sixth node, R25.6, is a reporting function that refuses to publish any indicator whose
      baseline was never captured, which is why days one to fifteen of the pilot are reserved for
      capturing it.</td></tr>
  <tr><td>Runs in Beta's own European tenant</td><td class="mono">R20.1, R21.1</td>
      <td>A European region on infrastructure Beta chooses, with encryption and environment
      separation asserted.</td></tr>
  <tr><td>Requests no permission to send in a representative's name</td>
      <td class="mono">X1.b, R5.2.a</td><td>The Graph send scope is refused at the token exchange, and
      every outbound action needs an approval bound to its payload hash.</td></tr>
  <tr><td>Installs in the next subsidiary without a rebuild</td><td class="mono">R31.1, R26.1</td>
      <td>Per subsidiary sizing including the deferred cockpit only case, and open format export.</td></tr>
  <tr><td>Ships as containers, so it runs on any infrastructure that runs them</td>
      <td class="mono">none yet</td><td><b>The one clause with no node behind it.</b> The decision is
      taken and argued in Phase D, and the work of packaging and proving it is named on the open items
      page. It is stated here rather than quietly dropped, because a vision clause nobody has to
      pass is the kind that gets asserted at day ninety and cannot be checked.</td></tr>
</table>

<h3>A.8c Core assumptions, written as testable hypotheses</h3>
<p>SP again: write the core assumptions as testable hypotheses, so the vision is treated as a set of
claims requiring evidence rather than as a manifesto. Each row below names a user, an action and an
expected outcome, what would falsify it, and the window in which the evidence arrives. <b>A risk is
something that might go wrong; a hypothesis is something we currently believe and could be wrong
about.</b> The document had the first and not the second.</p>
<table>
  <tr><th style="width:10mm">Id</th><th>Hypothesis</th><th style="width:52mm">Falsified by</th>
      <th style="width:22mm">Window</th></tr>
  <tr><td class="n">H1</td><td>The binding constraint is administrative load, not territory
      coverage.</td><td>Administrative hours saved rises while qualified appointments per day does
      not move.</td><td>Days 16 to 60</td></tr>
  <tr><td class="n">H2</td><td>A representative on the road will dictate a debrief rather than defer it
      to the evening.</td><td>Capture rate per completed visit stays low once the loop is
      reliable.</td><td>Days 1 to 15, then 16 to 60</td></tr>
  <tr><td class="n">H3</td><td>The generated note is good enough to send after a glance rather than a
      rewrite.</td><td>Drafts are heavily edited before sending, or abandoned.</td><td>Days 16 to 60</td></tr>
  <tr><td class="n">H4</td><td>Proposed prospect stops are accepted often enough to fill the free
      cadence capacity.</td><td>A low acceptance rate on injections, which S3.6 already names as the
      adoption signal.</td><td>Days 16 to 60</td></tr>
  <tr><td class="n">H5</td><td>The cadence and route the planner proposes match how a representative
      actually wants the day.</td><td>Routine overriding of the proposed order, visible in the patch
      list.</td><td>Days 16 to 60</td></tr>
  <tr><td class="n">H6</td><td>One minute of brief changes what happens in the visit. <b>Deferred:
      the brief is outside version one, so this is tested only if the proposal's scope is
      confirmed.</b></td><td>The brief is skipped, or opened and not read.</td>
      <td>Only if reinstated</td></tr>
  <tr><td class="n">H7</td><td>Ten users is a wider test rather than a rollout, and support scales with
      it. <b>Weakened by WK:294, which puts the whole French team at ten to twelve people</b>, so ten
      users is closer to the entire commercial organisation than to a sample, and the support
      assumption should be sized against that reading.</td><td>Support load per representative exceeds
      the fraction of a person the Run stream prices.</td><td>End of August onward</td></tr>
  <tr><td class="n">H8</td><td><b>Data access opens in the window, so the pilot clock can start.</b></td>
      <td>The IT meeting does not close the six instruction items.</td><td>27 or 28 August</td></tr>
</table>
<div class="seam"><div class="t">Where this standard and the proposal pull against each other</div>
  SP says ship small, validate the most important assumption first, and keep initial investment low. P6
  sells the opposite: a <b>hardened, secured production version</b>, fully integrated with the Beta
  information system. Both are right for their context and the tension is resolvable rather than
  fatal, because <b>the prototype already played the MVP role</b>: it is in the field and has been since
  July. So the learning loop does not wait for V1. H2 and H3 can be tested on the prototype during
  the field preparation window of days 1 to 15, before the hardened build is finished, which is the one
  place where this engagement can still buy evidence cheaply.</div>

<div class="seam"><div class="t">H5 has two constraints against it that the planner does not model</div>
  H5 says the proposed route matches how a representative wants the day, falsified by routine
  overriding. The weekly call describes a real day and gives the two reasons it looked inefficient,
  WK:217: <b>was the customer free and did he accept a meeting, and the representative has to get back
  home or to the office.</b> Both are hard constraints on the order and neither is in the model.<br>
  A stop carries an identifier, a kind, a dwell in minutes, a geocode and an injection reason. <b>It
  carries no time</b>, so an appointment the customer fixed is as reorderable as a cold call, while
  R10.2 already holds those times in Outlook. And the optimiser returns the cheapest open path from the
  origin: the selection loop takes the minimum over end nodes and never adds the leg back, so the drive
  home is not costed on a day WK:214 says can end two hours from base.<br>
  Neither is hard to fix and both are cheaper before the pilot than after, because <b>the failure mode
  is exactly the one H5 names.</b> A representative who is shown a route that moves a committed
  appointment, or that ends ninety minutes from home, overrides it once and stops reading it after
  that. Pin the fixed stops and cost the return leg, or say plainly that version one orders the
  discretionary stops only and leaves the fixed ones where the calendar put them.</div>

<h3>A.9 Transformation risks</h3>
<p>Rated before mitigation and after, so the mitigation has to earn its place.</p>
<table>
  <tr><th style="width:40mm">Risk</th><th style="width:20mm">Initial</th><th>Mitigation already in the
      architecture</th><th style="width:20mm">Residual</th></tr>
  <tr><td>Data access slips at the IT meeting, <b>and with it day ninety, because the pilot clock
      starts at access</b></td><td>Critical, likely</td><td>Everything buildable without access is built
      first; hosting options priced separately so the quote does not wait on architecture; the vision
      states its datum so a slip moves a known date rather than breaking a promised one</td>
      <td>Marginal, occasional</td></tr>
  <tr><td>ProClient cannot accept automated notes</td><td>Critical, occasional</td><td>The spike
      verifies ingestion first; SharePoint fallback is standing, and node R15.2 refuses a fallback
      that does not record why. <b>The residual assumes the fallback is the automated one P8 sells.
      What is built is the SharePoint half, and S6.2.3 says the interim behaviour is manual paste,
      so until the Power Automate flow is sized the residual is Critical rather than Marginal and
      K1 moves the wrong way during any fallback period.</b></td><td>Marginal once the flow is
      built, Critical until then</td></tr>
  <tr><td>The voice loop fails on the actual handset</td><td>Critical, likely</td><td>Hardened on the
      real device before anything is built on it; text stays the fallback input</td><td>Marginal,
      occasional</td></tr>
  <tr><td>European speech misses the latency budget</td><td>Critical, occasional</td><td>Instrumented
      before field cutover; documented fallback is text first with voice secondary, escalated rather
      than absorbed</td><td>Marginal, seldom</td></tr>
  <tr><td>Representatives do not adopt</td><td>Catastrophic, occasional</td><td>Bottom up through
      two respected seniors; first impression engineered; anything data dependent reaches the field
      only after access. <b>The engineering of that first impression now has three known holes, all
      of them visible in week one: an injected prospect can be a customer they invoiced last month
      because deduplication is against the list and not the book, the same prospect arrives with no
      preparation because the brief is deferred and is account shaped anyway, and a task asked for
      dans trois jours becomes a task to sort out later because the date parser reads digits.</b>
      Each is small and each lands on the half of the product that is new to them</td>
      <td>Critical, seldom once the three are closed; Critical, likely if the pilot starts with
      them open</td></tr>
  <tr><td>The value case cannot be proven at day ninety</td><td>Critical, likely</td><td>Baseline in
      days one to fifteen, a basket rather than one headline, and reporting refused where no
      baseline exists. <b>Two things the mitigation does not reach.</b> K1 targets minus one
      hundred and twenty minutes and version one delivers eighty to one hundred and fifteen, so the
      headline indicator is set up to miss unless the target is restated with the scope. And half
      the intended benefit is retention, which the basket does not measure and the client does not
      track</td><td>Marginal on the measured indicators, Critical on the headline until K1 is
      restated</td></tr>
  <tr><td>Scope drifts between documents</td><td>Critical, frequent</td><td><b>Occurred repeatedly,
      not once.</b> Reading the sources line by line found the fallback sold automated and built
      manual, a warranty and a security commitment in no figure, contact reconciliation scheduled
      by the specification and priced nowhere, and deduplication against the client book required
      and not built. Evidence hierarchy with the proposal on top, a gate that re keys rather than
      negotiates, and the open items table under the introduction so the drift is visible in one
      place</td><td>Marginal, and only while that table is read</td></tr>
  <tr><td>Contact and sales data quality</td><td>Marginal, likely</td><td>Phase one audit focused on
      what is exploitable; contact reconciliation as a named workstream</td><td>Negligible,
      occasional</td></tr>
</table>

<h3>A.9b A gap in the measurement basket, by this standard</h3>
<p>SP names four things to instrument before launch: activation, retention, engagement and lifetime
value. <b>The five indicators the proposal commits to at P12 are all productivity outcomes. Not one of
them measures whether the representatives are using the thing.</b> The closest is the injection
acceptance rate, which the specification calls the adoption signal, and it only fires once a
representative is already in the plan.</p>
<table>
  <tr><th style="width:34mm">Missing signal</th><th>What it would be here, and why it matters</th></tr>
  <tr><td><b>Activation</b></td><td>The share of representatives who complete a first voice debrief
      end to end within their first week. It is the earliest possible warning that the loop is not
      usable on the road, and it arrives weeks before any productivity indicator moves.</td></tr>
  <tr><td><b>Retention</b></td><td>Weekly active representatives, and debriefs per completed visit over
      time. A bottom up adoption model that spreads by word of mouth fails quietly rather than loudly,
      and this is the number that shows it.</td></tr>
  <tr><td><b>Qualitative signal</b></td><td>SP insists on qualitative alongside quantitative. S17.2
      already provides the instrument: day in the life observation across two representatives and two
      different day types, which also counters the known milk run bias in accompanied tours. It is in
      the specification and not in the basket.</td></tr>
</table>
<p><b>These are a recommendation, not a commitment.</b> P12 is what was sold, and this document does
not quietly extend it. Raise activation and retention with the sponsor at framing: they cost almost
nothing to instrument, they are the two numbers that predict the pilot failing early enough to fix, and
day ninety is a poor time to discover nobody opened the application in week three.</p>

<h3>A.10 Communications</h3>
<table>
  <tr><th style="width:34mm">Audience</th><th>What, and when</th></tr>
  <tr><td>Sponsor</td><td>Weekly indicator note during the pilot; the day ninety evidence pack.</td></tr>
  <tr><td>Group IT</td><td>Security assurance brief and the sovereignty position before the 27 or 28
      August meeting; the six instruction items as the agenda.</td></tr>
  <tr><td>Pilot representatives</td><td>One page onboarding each before the wider test, node X6, and a
      two week feedback cycle that lands in the decisions log within the week.</td></tr>
  <tr><td>DPO</td><td>Impact assessment session during framing, and the processing register before any
      production purpose.</td></tr>
  <tr><td>Group leadership</td><td>Day ninety only. The sponsor does not present before the results are
      solid.</td></tr>
</table>
"""

PHASE_B = """
<h2><span class="ph">Phase B</span> Business Architecture</h2>
""" + io([
    ("Input", "P6 the four spaces, S3.4 the cadence model, S4.2 actors, P12 indicators."),
    ("Output", "Capabilities, the value stream, business rules, the measurement basket."),
    ("Node", "R1, R2, R3, R13, R14, R25 and the phase parents."),
    ("Coverage", cov("B")),
]) + """
<h3>The two use cases, and what sits beside them</h3>
""" + uc_table("UC1", "UC2", "SUPPORTING", "FOUNDATION", "ASSURANCE", "DEFERRED") + """
<p>UC1 and UC2 are the version one deliverable, supporting nodes are the voice actions the same loop
carries, and foundation and assurance are required by both and owned by neither.</p>
<h3>The process</h3>
""" + f'<div class="gviz"><div class="gt">The two flows, and where they stop</div>{decision_plain()}</div>' + """
<div class="gate"><div class="t">The three refusals are the product</div>
  Everything else here is plumbing that could be built many ways. These three are why a representative
  can trust the output, and each is a code path with a test rather than a line in a prompt. <b>It will
  not invent</b>: an unresolvable reference comes back empty and the note says so. <b>It will not
  send</b> in the representative's name without an approval bound to that exact payload, so an altered
  action cannot ride an old one. <b>It will not drop anything</b>: a request it cannot classify becomes
  a follow up task rather than silence.</div>

<h3>Business capabilities</h3>
<div class="grid3">
  <div class="box"><div class="t">Cadence management</div><p>Who is owed a visit and how badly.
  Class A eleven a year, B four, C two, with late accounts surfaced before accounts merely due.</p></div>
  <div class="box"><div class="t">Territory and route</div><p>Ordering the day to minimise travel and
  knowing what slack remains, so free capacity is visible rather than assumed.</p></div>
  <div class="box"><div class="t">Prospection</div><p>Converting that slack into qualified prospect
  visits from COFAQ and the business registry. <b>Deduplicated within the source lists today, and not
  yet against the client book</b>, which S9.3 makes mandatory. See the note in Phase C.</p></div>
  <div class="box off"><div class="t">Visit preparation</div><p>Challenges, three discovery questions,
  two upsell paths, one differentiation angle, delivered in under a minute. <b>Deferred, and outside
  version one:</b> this is the pre visit brief that E2 excludes and P7 sells.</p></div>
  <div class="box"><div class="t">Visit capture</div><p>Spoken debrief to a structured CRM note in the
  locked field order, with a recap email drafted for the representative to send.</p></div>
  <div class="box off"><div class="t">Selling moment support</div><p>Promotions, family filtering and
  competitor equivalence at hand during the conversation. <b>Deferred, and outside version one:</b>
  this is the catalogue that E2 excludes and P6 sells.</p></div>
  <div class="box"><div class="t">Follow up and service</div><p>Order status, memo to customer service,
  tasks and appointments, all by voice and all behind an approval.</p></div>
  <div class="box"><div class="t">Assurance</div><p>Approval audit, encryption, environment
  separation, penetration test and the impact assessment with the DPO.</p></div>
  <div class="box"><div class="t">Measurement</div><p>The five indicator basket, baselined before the
  pilot and tracked weekly, with reporting refused where no baseline exists.</p></div>
</div>
<h3>The business requirements behind those capabilities</h3>
<p>Generated from the database rather than restated, so this table and the build cannot disagree.</p>
""" + req_table("B") + """
<h3>The value stream, which is the representative's day</h3>
<p class="mono">boot &rarr; morning plan and route (UC1) &rarr; visit and debrief (UC2) &rarr;
note and draft &rarr; follow up actions &rarr; write back &rarr; weekly measurement</p>
<p>Not a diagram drawn for this document: it is the execution order of the tree, so each step names
the requirement that carries it and the assertion that proves it.</p>
<h3>Business rules that bind the architecture</h3>
<ul>
  <li><b>Four qualified contacts a day is the planning floor</b>, and prospects are injected only once
  the day's cadence duties are covered.</li>
  <li><b>Nothing leaves in the representative's name without a one tap approval.</b> A business rule
  before it is a control, and why the application requests no send permission at all.</li>
  <li><b>The system never commits</b> on price, stock, availability or delivery. Order intents route to
  customer service.</li>
  <li><b>Nothing is invented</b>, and <b>Outlook is the calendar of record</b>, so the application never
  becomes a second place to look.</li>
</ul>
"""

PHASE_C = """
<h2><span class="ph">Phase C</span> Information Systems Architectures</h2>
""" + io([
    ("Input", "P8 the estate, S12.3 systems of record, S13.2 canonical objects, P9 data protection."),
    ("Output", "Data architecture, application architecture, the integration contract."),
    ("Node", "X2, X5, R4 family, R6, R13, R15, R17, R19, R24."),
    ("Coverage", "data " + cov("C_DATA") + "; application " + cov("C_APP")),
]) + """
<h3>Data architecture: systems of record</h3>
<table>
  <tr><th style="width:32mm">System</th><th>Role</th><th style="width:34mm">Phase one posture</th></tr>
  <tr><td><b>SAP</b></td><td>Group ERP and the actual system of record. P8 scopes product master data
      and orders through API or structured extract.</td><td>Read, scoped in framing. Real time is a
      priced option, P14.</td></tr>
  <tr><td><b>ProClient</b></td><td>The field reporting surface. E3 calls it a CRM module on SAP, S12.3
      a portal on SAP, P8 neither.</td>
      <td>Read, then write back once the connector is accepted.</td></tr>
  <tr><td><b>Power BI</b></td><td>Management analytics extracts, P8 and P10. <b>Read by R17.1 and
      consumed by no function in the tree</b>, so it is sold scope that feeds nothing. On the open items
      page.</td><td>Read only, and the gate refuses a write.</td></tr>
  <tr><td><b>SharePoint</b></td><td>Notes and documents, and the documented fallback that keeps the
      pilot date off the connector's critical path.</td><td>Read and write.</td></tr>
  <tr><td><b>Microsoft 365</b></td><td>Identity, calendar, tasks and mail drafts.</td>
      <td>Delegated, the representative's own mailbox scope only.</td></tr>
</table>
<div class="seam"><div class="t">Three things the sources settle badly, and what each costs</div>
  <b>What ProClient is.</b> E3 calls it a CRM module on SAP, S12.3 a portal on SAP, the proposal
  neither. It decides one requirement: whether delivery state for order status is one adapter or two.
  <b>Deduplication runs against the wrong thing.</b> S9.3 makes deduplication against the client book
  mandatory; R3.5 deduplicates the source list against itself, and no function in the tree takes both a
  list and the book. <b>Contact reconciliation is scheduled by one source and priced by none.</b> S12.3
  puts it in phase one; it is in no node, package or figure. Each is argued in full in the annex and
  each carries a line on the open items page.</div>
<h3>Three findings from reading the sources line by line</h3><div class="seam"><div class="t">Three things the sources settle badly, and what each costs</div>
  <b>What ProClient is.</b> E3 calls it a CRM module on SAP, S12.3 a reseller portal on SAP, and the
  proposal characterises it neither way. E outranks S until the IT meeting says otherwise. It decides
  one requirement: whether delivery state for order status lives in ProClient or only in SAP, which is
  one adapter or two.<br>
  <b>Deduplication runs against the wrong thing.</b> S9.3 makes deduplication against the client book
  mandatory, because COFAQ entries include active Beta resellers. R3.5 deduplicates the source list
  against itself and filters by region. <b>No function in the tree takes both a prospect list and the
  book.</b> It needs a node, an assertion and days, and none exist. Fix it before the pilot: the
  failure is a representative offered, as a new prospect, a customer they invoiced last month, in the
  week S17.2 makes the whole adoption strategy.<br>
  <b>Contact reconciliation is scheduled by one source and priced by none.</b> S12.3 puts it in phase
  one: contacts do not flow back from ProClient to SAP and live partly in Outlook and on personal
  phones. It is in no node, package or figure here, which is defensible because E1 enumerates version
  one without it and E outranks S. But E2 lists what was considered and excluded and it is not there
  either, so it was never decided, merely never carried. Either it enters version one with its own days
  or it joins the exclusion list.</div>
<h3>Canonical objects</h3>
<p>Account, Prospect, Stop, DayPlan, VisitNote, Task, Equivalence, Promo, CatalogueRef, Brief,
ApprovalId and AuditRow. The visit note is the one with a hard contract: emitted in the locked
ProClient field order, closed by a relance carrying a channel and a delay, and <b>every populated field
carries provenance back to the adapter row it came from</b>, which is what turns the grounding rule
from a promise into a mechanical test.</p>

<h3>Data flows</h3>
<p>Direction and posture are the point. Left is read, the one write back is dashed and gated on
acceptance, right is written inside the representative's own delegated scope and not by a service
account. The fifteen rows behind it are in the annex.</p>
<div class="gviz">""" + dataflow() + """</div>
<div class="gate"><div class="t">What the flows settle</div>
  One write into a Beta system of record, dashed because it does not exist until the connector passes
  acceptance. One write into personal data, delegated, which is why no service account and no send
  permission appear anywhere. The prospection feed carries professional entity data only, which keeps
  it out of the harder end of the impact assessment. Audio is the only transient store and is deleted
  once the transcript exists.</div>
<h3>The fifteen flows, one row each</h3>
<table>
  <tr><th style="width:7mm">#</th><th style="width:34mm">Source to target</th><th>Payload</th>
      <th style="width:26mm">Posture</th><th style="width:24mm">Classification</th>
      <th style="width:16mm">Node</th></tr>
  <tr><td class="n">1</td><td>ProClient to adapter</td><td>Accounts, contacts, history, order state</td>
      <td>Read</td><td>Commercial, professional contact</td><td>R6.2</td></tr>
  <tr><td class="n">2</td><td>BFF to ProClient</td><td>The visit note in the locked field order</td>
      <td><b>Write, only once the connector is accepted, and only behind an approval</b></td>
      <td>Commercial</td><td>R15.1</td></tr>
  <tr><td class="n">3</td><td>Power BI to adapter</td><td>Sales extracts by product, client, family, zone</td>
      <td>Read only, a write throws</td><td>Commercial</td><td>R17.1</td></tr>
  <tr><td class="n">4</td><td>SAP to adapter</td><td>Product master data and orders</td>
      <td>Read, by API or structured extract</td><td>Commercial</td><td>R19.1</td></tr>
  <tr><td class="n">5</td><td>Client book files to adapter</td><td>Class book: account, class, sector, geocode</td>
      <td>Read, phase zero and after</td><td>Commercial</td><td>X2.a</td></tr>
  <tr><td class="n">6</td><td>COFAQ and the national registry to the prospection engine</td>
      <td>Points of sale, activity codes, geocodes</td><td>Read, deduplicated within the list</td>
      <td><b>Professional entity data only</b></td><td>R3.5</td></tr>
  <tr><td class="n">7</td><td>Device to BFF</td><td>Visit audio, then the transcript</td>
      <td>Write, queued when offline and replay safe</td>
      <td>Audio transient, deleted after transcription</td><td>R4.1.a X4.b</td></tr>
  <tr><td class="n">8</td><td>BFF to the reasoning graphs</td><td>Transcript plus account context</td>
      <td>Internal, no credential crosses</td><td>Commercial</td><td>R4 R7 R14</td></tr>
  <tr><td class="n">9</td><td>BFF to OSRM</td><td>Geocodes of the day's stops</td>
      <td>Read, self hosted inside the boundary</td><td>Commercial</td><td>R2.2</td></tr>
  <tr><td class="n">10</td><td>BFF to Microsoft Graph</td><td>Calendar events, tasks, appointments, mail drafts</td>
      <td>Write, delegated to the representative. <b>No send scope requested</b></td>
      <td>Personal, own mailbox scope</td><td>R5.1.a R9.2 R10.1.a</td></tr>
  <tr><td class="n">11</td><td>Microsoft Graph to BFF</td><td>Calendar deltas made in Outlook</td>
      <td>Read, reconciled back into the plan</td><td>Personal</td><td>R10.2.a</td></tr>
  <tr><td class="n">12</td><td>BFF to SharePoint</td><td>The note, until the connector exists</td>
      <td>Write</td><td>Commercial</td><td>R4.7.a</td></tr>
  <tr><td class="n">13</td><td>the outbound service to customer service</td><td>The approved memo</td>
      <td>Outbound, refused without a bound approval</td><td>Commercial</td><td>R7.3</td></tr>
  <tr><td class="n">14</td><td>Reasoning to the inference endpoint</td><td>Prompt and context</td>
      <td>Read and write, European resident, metered per subsidiary</td><td>Commercial</td>
      <td>R29.1</td></tr>
  <tr><td class="n">15</td><td>Every store to an export</td><td>All data in open formats</td>
      <td>Read, on demand and at contract end</td><td>All</td><td>R26.1</td></tr>
</table>
<h3>The data layer, node by node</h3>
""" + fn_table("C_DATA") + """
<h3>Data protection</h3>
<p>Professional entity data only in the prospection engine. Audio deleted once transcription
completes, transcripts and notes persist. Encryption in transit and at rest, test and production
separated with production data refused inside a test environment. The impact assessment runs with the
Beta DPO, and R24 refuses a purpose that is not in the agreed register, which makes the register a
control rather than a filing cabinet.</p>
<h3>Application architecture: one self contained image</h3>
<p>Version one ships as a single container image that carries its own stores. Nothing inside it is a
managed service the next subsidiary has to buy before the system will start, and that is what turns the
portability clause of the vision from an aspiration into a fact: <b>one compose file is a running
system.</b> <b>It is infrastructure agnostic.</b></p>
<div class="gviz"><div class="gt">Version one, one image</div>""" + container_stack() + """</div>
<table>
  <tr><th style="width:22mm">Inside the image</th><th>What it carries</th>
      <th style="width:30mm">Nodes</th></tr>
  <tr><td><b>React</b></td><td>The application in the representative's hand. The day with each stop's
      reason on its face, one tap accept or decline, and the day cached so a coverage hole does not end
      the round.</td><td class="mono">R3.6 X4.a</td></tr>
  <tr><td><b>Node</b></td><td>The back end. Assembles and persists the week's plan under an idempotency
      key, issues the approval bound to the payload hash, and writes the audit row that closes every
      turn.</td><td class="mono">R2.4 R5.2.a X7.a</td></tr>
  <tr><td><b>LangGraph</b></td><td>The reasoning, as a state machine rather than a chain of prompts,
      because the grounding gate returns a run to extraction and the approval gate suspends one in
      flight. Argued in full below.</td><td class="mono">R4.3.a R4.4.a</td></tr>
  <tr><td><b>GLiNER</b></td><td>Entity extraction on the box. The spoken visit is reduced to entities
      locally before anything is sent for generation, which narrows what crosses the boundary at all and
      gives the grounding gate a local candidate to check each field
      against.</td><td class="mono">R4.3.a R4.4.a</td></tr>
  <tr><td><b>SQLite</b></td><td>The transactional store: the week's plan, the approval ledger, the audit
      trail. One file on the volume, and a backup is a copy of it.</td><td class="mono">R2.4 X7.a</td></tr>
  <tr><td><b>DuckDB</b></td><td>The analytical store: the SAP extracts, the class book and the prospect
      universe, queried where they land rather than loaded into a server first. Visit debt and the
      ranking are queries.</td><td class="mono">R1.1 R1.2 R3.5 R19.1</td></tr>
  <tr><td><b>MinIO</b></td><td>The object store: visit audio while it is being transcribed and nothing
      after it, and the open format export at contract end.</td><td class="mono">R4.1.a R26.1</td></tr>
</table>
<div class="seam"><div class="t">What the microservice is worth</div>
  <b>One service, one image, one deployment.</b> Installing in the next subsidiary is running the
  image, not procuring a database and an object store in whichever tenant that subsidiary happens to
  have, which is what the group reference rests on and why a subsidiary profile is a sizing rather than
  a project, R31.1.<br>
  <b>The boundary is the container, which is what makes the sovereignty answer short.</b> Encryption and
  environment separation are asserted over stores inside one boundary rather than across four managed
  services, R20.1 and R21.1, and every store is a file in an open format, so the export at contract end
  is a copy rather than a project, R26.1.<br>
  <b>It comes back from a restart on its own.</b> The plan persists under an idempotency key and an
  offline capture is replay safe, R2.4 and X4.b, so the demonstration, the pilot and the production
  system are the same image rather than three builds. <b>That is the difference between a container as
  packaging and a container as the unit of the architecture.</b></div>

<h3>The technical solution: the reasoning graphs</h3>
<div class="seam"><div class="t">Why a graph and not a chain of prompts</div>
  The reasoning layer is a state machine, deliberately, because a chain of prompts is cheaper to write
  and would pass a demonstration. Three behaviours the proposal sells are transitions rather than
  instructions. The grounding gate <b>returns the run to extraction</b>, twice, before emitting the
  note with its gap stated. The approval gate <b>suspends</b> a run mid flight and resumes it where it
  stopped, for a human who may answer in four seconds or four hours. A replayed offline capture must
  know it has already run. As prompt text these are instructions the model is asked to respect, and an
  instruction is not a control.<br>
  <b>And it is why the next phase is cheap.</b> The four things a system needs before it may take a
  step on its own are already built here for other reasons: state that survives a restart, a checkpoint
  at every transition, an append only record, and a human interrupt that can hold a run indefinitely.
  Version one takes none of those steps and nothing in the price assumes an agentic phase. The claim is
  only that the next conversation is about which decisions the system may take, not about rebuilding
  the reasoning layer first.</div>
<p>The reasoning layer is LangGraphs rather than prompts. Two of the three below carry version one:
the debrief that turns a spoken visit into a CRM note, and the action graph behind the voice follow ups.
The third is the brief, which is deferred. Each box carries the requirement node and the function that
implements it, so the picture is traceable to the gate rather than decorative.</p>

<div class="gviz"><div class="gt">graph.debrief &nbsp;<span>the spoken visit becomes a CRM note</span></div>
""" + graph_debrief() + """
<p class="gc">Transcription streams, extraction emits the locked ProClient field order, spoken product
references resolve against the catalogue and account fields are grounded on the client book.
<b>verify is the node that earns the engagement</b>: it re reads every populated field against the
adapter payload and sends the run back to extraction when a claim has no source, twice, then emits the
note with the gap stated plainly rather than guessed. The French draft is checked for the copy rule
before it becomes a mailbox draft, and nothing leaves without the approval. The note lands in
SharePoint today and in ProClient once the connector passes acceptance, which is the same graph with a
different terminal rather than a different graph.</p></div>
<div class="seam"><div class="t">Which capture mode is the real one, from the ride along</div>
  S6.2.1 permits two modes and node R4.1 implements both: the debrief after the visit, or during it
  with the counterpart's consent, with the consent flag carried on the capture. <b>The field evidence
  says only one of them will happen.</b> WK:109 is first hand, from a full day in the car with two
  representatives: in Europe the conversation cannot be recorded, and the clients would not want it
  anyway because what they talk about is family and friends as much as business. WK:114 gives the mode
  that does work, recording everything from the previous visit on the drive to the next one, voice to
  text on the fly.<br>
  Nothing in the architecture changes, and that is the point: the consent flag exists so the in room
  mode is an explicit opt in that leaves a trace, rather than a default. What changes is what we build
  for and what we demonstrate. <b>The primary mode is a hands free dictation in a moving car</b>, which
  is why S11.3 asks for one hand and background noise tolerance and why the turn machine is the widest
  estimate in Phase E. Demonstrating an in room recorder to representatives who know their clients will
  refuse it would spend the first impression S17.2 makes the whole adoption strategy rest on.</div>

<div class="gviz"><div class="gt">graph.action &nbsp;<span>a spoken request becomes an approved action</span></div>
""" + graph_action() + """
<p class="gc">Classification routes to one of six handlers and there is no seventh path: an utterance
matching nothing becomes a follow up task, so a request never dies quietly. Order status passes the no
commitment guard before it is spoken, which is how the prohibition on price, stock and delivery
promises becomes a code path rather than a line in a prompt. <b>Every branch converges on the same
approval node</b>, and the outbound service refuses a payload whose approval identifier does not bind to the payload
hash, so a tampered action cannot ride a valid approval. The audit row closes the turn with actor,
action, approval and payload hash.</p></div>
<div class="seam"><div class="t">French date inference reads digits and not yet words</div>
  The task handler resolves a spoken due date, and today it matches demain, apres demain, fin de
  semaine, la semaine prochaine, and <span class="mono">dans N jours</span> or
  <span class="mono">dans N semaines</span> where N is a digit. <b>A spelled out numeral is not matched
  and throws.</b> S6.4.1 gives its own example as end of week or in three days, and in French voice that
  is dans trois jours, which is the form the transcription will produce far more often than dans 3
  jours.<br>
  It fails in the right direction, which is why this is a gap rather than a defect: the throw is caught
  by node R12.1, the utterance becomes a follow up task, and nothing is scheduled on a guessed date. But
  the representative asked for a task in three days and got a task to sort out later, on the feature
  the follow up bullet of E1 sells. <b>It is a lookup table of about twenty French numerals and an
  assertion, and it belongs in the voice actions package before the pilot rather than in a defect list
  after it.</b></div>

<div class="gviz"><div class="gt">graph.brief &nbsp;<span>deferred: outside version one, built because the
proposal sells it</span></div>
""" + graph_brief() + """
<p class="gc">Not part of version one. The scope email excludes it inside the cockpit bullet and slide 7
sells it, so it is built and gated but priced separately. Four independent generations fan out from the account
context and fan back in, which is what makes the one minute promise achievable: they run concurrently
rather than in sequence. <b>The assembly node is a gate, not a formatter.</b> It refuses a brief that
took longer than the budget rather than shipping it late, and it enforces the shape the proposal sold,
exactly three discovery questions and exactly two upsell paths. A slide claim became a constraint the
build cannot quietly miss.</p></div>

<h3>The application layer, node by node</h3>
<p>""" + f"{len(nodes_in('C_APP', exclude_universal=False))} of the {len(INV)}" + """ nodes touch the
application layer, which is what a field application with a reasoning service behind it looks like when
it is counted rather than described. <b>Both figures are generated from the gate run</b>, so this
sentence and the ADM coverage table cannot say different things.</p>
""" + fn_table("C_APP") + """
<div class="gate"><div class="t">Why these are graphs and not chained calls</div>
  A chain has nowhere to put a verification that can send the run backwards, no bounded retry, and
  nowhere to resume from when a connection drops mid visit. All three checkpoint, so a debrief
  interrupted by a coverage hole resumes rather than restarts, and the verification is a real edge back
  into extraction rather than an if statement after the fact.</div>
<div class="grid2">
  <div class="box"><div class="t">The credential boundary, stated as an application rule</div>
    <p>The browser holds nothing. The reasoning service decides nothing that touches the outside world.
    The BFF holds one identity, its own registration, and cannot send. Only the outbound service acts outbound, and it
    refuses a payload with no approval identifier bound to the payload hash.</p></div>
  <div class="box"><div class="t">Why this survives contact with the IT director</div>
    <p>Because it is checkable. The layer rule is data in the module map, the gate refuses a module in
    the wrong layer, and the approval binding is asserted against a tampered payload rather than
    described in a policy document.</p></div>
</div>
"""

PHASE_D = """
<h2><span class="ph">Phase D</span> Technology Architecture</h2>
""" + io([
    ("Input", "P8 the Microsoft stack, P9 sovereignty and assurance, E3 the estate including Azure."),
    ("Output", "The platform, the sovereignty position, the swap points, the open decisions."),
    ("Node", "X1, R16, R17, R19, R20, R21, R23."),
    ("Coverage", cov("D")),
]) + """
<h3>Platform</h3>
<table>
  <tr><th style="width:40mm">Concern</th><th>Decision</th></tr>
  <tr><td>Hosting</td><td>Docker compatible infrastructure in a European region, determined by
      Beta.</td></tr>
  <tr><td>Compute</td><td>One container, on any scheduler that runs a standard image. A managed
      container service, a Kubernetes cluster, or a single host under a compose file are all the same
      deployment to this product, which also retires the shared plan and the webhook token
      workaround.</td></tr>
  <tr><td>Packaging</td><td><b>Version one is a single container image carrying its own stores, and
      that is a requirement of the architecture rather than a convenience of the build.</b> One image,
      built from a pinned base, carrying its configuration through environment and its secrets through
      the vault at start up, and holding no hostname, no region and no tenant inside the image. What
      the platform supplies is where the image is scheduled and the volume it writes to. Nothing above
      the scheduler knows what it is running on. Phase C lists what is inside.</td></tr>
  <tr><td>Portability</td><td>The consequence of the row above, and it is the row Group IT should read
      first. The same image runs on a managed container service, on any Kubernetes, on a French
      sovereign host, or on a single machine under a compose file for a demonstration. Moving the
      system is a redeploy and a volume copy, not a rebuild, so <b>the hosting question stops being a
      lock in and becomes a choice that can be revisited after the pilot rather than
      before it.</b></td></tr>
  <tr><td>State</td><td>Inside the image, on a persistent volume. SQLite carries the plan, the approval
      ledger and the audit trail; DuckDB carries the extracts; MinIO carries audio while it is being
      transcribed and the export after that. <b>No managed database is procured for the pilot</b>, which
      is what makes the next subsidiary a deployment rather than a purchase.</td></tr>
  <tr><td>The cost of collapsing to one image</td><td>The outbound sender held the credentials in its
      own deployable, and process isolation was doing part of that work. In one image it becomes a
      separate process with its own secret scope inside the boundary, so the control is now a build
      obligation rather than a deployment topology. <b>It is named here because it is the one thing the
      single image makes harder rather than easier</b>, and it belongs in the security framework
      validated with group IT before access.</td></tr>
  <tr><td>Secrets</td><td>Whatever secret store the chosen platform provides, injected at start up
      against a platform identity. No secret in an image, an environment
      variable or the browser bundle. S14.2 asks for one thing more than credential hygiene and it is
      not a credential: <b>the sponsor's personal mobile number, used in demonstrations, must never
      reach the public bundle, client code, browser logs or a committed file, verified before any
      push.</b> That is personal data about a named individual rather than a secret, no node carries
      it, and no gate checks it. It wants a pre push scan rather than a paragraph, and it is on the
      framing agenda as one.</td></tr>
  <tr><td>Data protection</td><td>S14.3 sets the GDPR posture and no node carries that section either.
      Most of it the architecture satisfies as designed. One item is a live obligation now rather than
      at go live: <b>documentation of any transfer outside the European Union until the sovereign swap
      completes.</b> The demonstration stack is United States hosted on the specification's own account
      at S12.2, and phase zero is running on it today, so the transfers exist and the record has to
      exist beside them. That is a register entry and a conversation with the DPO rather than a build
      item, and it belongs on the 27 or 28 August agenda with the rest.</td></tr>
  <tr><td>Identity</td><td>Entra ID single sign on with multi factor authentication, P9. Delegated
      Graph scopes only, and <b>Mail.Send is not requested</b>, which the gate asserts by refusing that
      scope at the token exchange.</td></tr>
  <tr><td>Geography</td><td>Self hosted OSRM for the travel duration matrix, so route data never
      leaves the boundary.</td></tr>
  <tr><td>Observability</td><td>Structured logs and metrics on the container's own interfaces, so any
      collector the platform already runs can read them. Latency instrumentation and the approval audit
      surface.</td></tr>
</table>
<div class="seam"><div class="t">Residency and jurisdiction, without naming a provider</div>
  The architecture requires a European region and encryption in transit and at rest, R20.1, and it
  requires nothing else of the host. That satisfies the residency condition and the encryption
  condition on any compliant infrastructure. <b>It does not settle a jurisdictional reading of the
  customer's desire for no United States cloud</b>, because a United States incorporated provider
  remains subject to United States law regardless of where the bytes sit. That question is about who
  Beta contracts with, not about how this system is built, and it is the IT meeting's to answer.<br>
  <b>Which is exactly why no provider is named here.</b> A hosting choice written into an architecture
  becomes a dependency that costs a rebuild to revisit. Written as a deployment choice it costs a
  redeploy and a volume copy. So Beta can start on the estate it already runs, E3, satisfying the
  Microsoft native commitment of P8 if that is what the meeting decides, and move to the sovereign
  French route of S12.2 later without paying twice. <b>The question the IT director is being asked
  stops being an irreversible one.</b> The only thing that needs a named equivalent on any move is the
  platform secret store, because everything else travels inside the image. That single dependency, not
  the application, is the whole of the portability work.</div>
<div class="seam"><div class="t">Two technology decisions that are not ours alone to make</div>
  <b>Inference residency.</b> Two credible routes, Claude on Microsoft Foundry which bills through the
  Microsoft marketplace at standard rates and suits Beta if the estate stays Microsoft, or the first party API
  with its region pinning parameter, which is not available on Foundry. Confirm the accepted region
  values and the regional availability in writing with the provider before any residency claim reaches
  the IT director. <b>Speech.</b> Transcription and synthesis must move to European hosted providers,
  which is both the open cost line and the open latency risk. Get the quote and the latency figure in
  the same conversation.</div>
<h3>The technology requirements, node by node</h3>
""" + fn_table("D") + """
<h3>Production swap points</h3>
<p>Every one is marked, which is what makes the handover mechanical: the recipient and notification
locks, the sending credential to Microsoft Graph, routing from the demonstration provider to the self
hosted engine, the voice stack to European providers, the outbound service, and the ProClient write back
replacing manual paste.</p>
"""

PHASE_E = """
<h2><span class="ph">Phase E</span> Opportunities and Solutions</h2>
""" + io([
    ("Input", "The gap between the working prototype, P5, and the target architecture."),
    ("Output", "Work packages, transition architectures, the build and run split."),
    ("Node", "Every leaf, partitioned into work packages."),
    ("Coverage", cov("E")),
]) + """
<h3>Transition architectures</h3>
<table>
  <tr><th style="width:26mm">Transition</th><th>What is true at the end of it</th>
      <th style="width:30mm">Gate to leave it</th></tr>
  <tr><td><b>T0 today</b></td><td>A working prototype in the field, running on files already
      provided. No production data access.</td><td>Framing signature</td></tr>
  <tr><td><b>T1 hardened, no access</b></td><td>Walking skeleton deployed, voice loop hardened,
      planner and note contract complete on sample data, every adapter shipping a real wiring
      stub.</td><td>Security framework validated with group IT</td></tr>
  <tr><td><b>T2 read only pilot</b></td><td>Live client book and BI extracts read only, notes to
      SharePoint, Graph drafts and calendar live, baseline captured.</td><td>Connector accepted</td></tr>
  <tr><td><b>T3 write back</b></td><td>Notes land in ProClient with no retyping, behind the approval
      gate. The fallback stays available.</td><td>Ninety day evidence pack</td></tr>
  <tr><td><b>T4 industrialised</b></td><td>Swap points executed, options activated on decision, the
      reference packaged for the other subsidiaries.</td><td>Group decision</td></tr>
</table>
<h3>Work packages and effort</h3>
<p>Effort is in person days and carries no rate, so the Build figure is one multiplication away and the
rate stays commercial rather than an engineering assumption. Two anchors ground the scale, both from
the sources rather than from feel.</p>
<div class="io">
  <div class="r"><div class="k">Anchor one</div><div>Two person days for a demonstrable slice: web
  application with login, a voice note, a generated summary and prompted highlighting. Stated on the call
  of 5 August, T:59 to T:61.</div></div>
  <div class="r"><div class="k">Anchor two</div><div>Ten to fifteen person days for the ProClient write
  back connector, from the specification's two to three week estimate at S16.4, carried into P11.</div></div>
  <div class="r"><div class="k">Multiplier</div><div>A hardened capability costs roughly four times its
  demonstrable version once tests, error paths, offline behaviour, the approval gate, audit and French
  localisation are included. <b>This is the one assumption in the model</b> and it is the first thing to
  validate against the first completed package.</div></div>
</div>
""" + pkg_table(PACKAGES, "Version one total", "121 to 178",
    "The number a version one quote should carry. Excludes the penetration test, which is a third party cost. Every requirement and function node in the tree sits in exactly one package above, checked at build time.") + """
<div class="gate"><div class="t">The coherence check that makes the range credible</div>
  The proposal's own plan gives Sprint 1 at two to three weeks and then production use from day sixteen to
  day sixty of the pilot, P11. A team of three to four over roughly twelve working weeks supplies about
  180 to 240 person days. Version one at 121 to 178 sits inside that envelope with room for the widest
  package to run long, and even with both deferred packages added it still fits, so <b>the plan and the
  effort agree without either being bent to fit the other.</b></div>
<h3>The sequencing judgement, and why the two critical paths differ</h3>
<div class="gate"><div class="t">The sequencing judgement</div>
  P11 puts the write back connector first because it is the commercial critical path: it unlocks data
  access and it is what the sponsor bought. The adoption critical path is different, and it is the
  voice loop, because the sponsor's model is bottom up through two respected representatives and a
  truncated opening sentence in a demonstration costs more than a month of roadmap. <b>They are
  independent, so run them in parallel from day one</b> rather than choosing.</div>
<h3>Deferred, and priced separately</h3>
<p>The scope email excludes both of these from version one. The proposal issued the same day sells both.
They are built and gated in the database, so they are estimable rather than hypothetical, and they are
kept out of the version one total <b>because a quote that silently includes deferred scope is wrong in
the client's favour today and in ours later.</b></p>
""" + pkg_table(DEFERRED_PACKAGES, "Deferred total", "18 to 27",
    "Add to the version one total only if the proposal's scope is confirmed over the email's. Both figures go to Yves so he can price either.") + """
<div class="seam"><div class="t">Version one injects prospects and cannot yet tell you who they are</div>
  WK:167 states the requirement as one thing rather than two: a new prospect means you also have to
  prepare it, you need to know what this business is about, so the preparation comes with it. Version
  one delivers the injection and not the preparation. <b>The representative gets a stop at a company
  they know nothing about</b>, on the half of UC1 that is genuinely new to them.<br>
  What they do get is the injection reason, node R3.2, rendered on the card by R3.6: the segment, the
  distance to the route, the network affiliation and any known relationship. That is real and it is
  thin. <b>Reinstating the deferred brief would only partly close it</b>, because R14 is account shaped
  by construction. Its first generator is probable challenges <b>for this account</b>, and it reads
  ProClient history, which a prospect does not have. A prospect brief is a different generator over the
  registry and COFAQ fields, and it is neither built nor priced in either table above.<br>
  Worth deciding rather than discovering: either the injection card carries enough to walk in on, which
  is a small extension of R3.2, or prospect preparation is named as out of scope so nobody expects it at
  day ninety.</div>
<div class="seam"><div class="t">What the fallback actually is, because the sources do not agree</div>
  P8 sells <b>a documented SharePoint and Power Automate fallback</b>. The specification describes
  something weaker three times, and the third time it is explicit: S16.3 calls it a SharePoint holding
  pattern for notes, S16.4 calls it the read only fallback, and <b>S6.2.3 states that until the
  connector concludes the note is delivered for manual paste</b>, with SharePoint as the interim store
  so no note is lost. Node R15.2 carries the SharePoint half and nothing else, and until this paragraph
  neither did this document.<br>
  The proposal governs, so <b>the fallback we have sold is an automated path and not a folder</b>, and
  the difference is not cosmetic. The fallback exists to protect the pilot date if the connector slips.
  A holding pattern protects the date and breaks the promise underneath it, because during the fallback
  period the representative is pasting the note into ProClient by hand. That is not an inference: it is
  what S6.2.3 says the interim behaviour is, and it is the exact pain the engagement was bought to
  remove. It would also pollute the measurement: K1 counts administrative
  minutes, so a fallback that restores manual entry moves the number the pilot is judged on, in the
  wrong direction, for reasons that have nothing to do with the product.<br>
  <b>Size the Power Automate flow inside the connector package rather than discovering it in Sprint 1.</b>
  It is small, it is the difference between a fallback that holds the line and one that only holds the
  date, and the IT meeting needs to know a Power Automate licence and a service account are in scope.</div>

"""

PHASE_F = """
<h2><span class="ph">Phase F</span> Migration Planning</h2>
""" + io([
    ("Input", "P11 the approach, P13 and P14 the investment, P16 the next steps."),
    ("Output", "The sequenced plan, the cost model, the fixed dates."),
    ("Node", "R28 acceptance, R25 baseline, R29 metering."),
    ("Coverage", cov("F", True)),
]) + """
<table>
  <tr><th style="width:30mm">When</th><th>What</th></tr>
  <tr><td class="n">On agreement</td><td>NDA and proposal validation, Beta France.</td></tr>
  <tr><td class="n">27 or 28 August</td><td>Technical meeting with Beta group IT. Six items instructed
      jointly, from ProClient read modality to test accounts and an anonymised dataset. Token rotated
      and security brief finalised first.</td></tr>
  <tr><td class="n">At framing signature</td><td>Eight thousand euros, payable at signature and
      deducted from the Build package if the project is confirmed.</td></tr>
  <tr><td class="n">First week of September</td><td>Requirements interviews with Mathias and the pilot
      representatives. The signed one page definition belongs here, and S3.5 and S19.3 both say it
      covers <b>two</b> metrics: a qualified appointment, K2, and a qualified contact, the floor of four
      a day R1.3 plans against. The same signature fixes the working days figure and closes the 220
      against 214 conflict. <b>Signing only the appointment definition leaves the planner measuring
      against an unagreed number.</b></td></tr>
  <tr><td class="n">End of framing</td><td>Sprint 1 launch on the ProClient connector, firm quote and
      full contract.</td></tr>
  <tr><td class="n">Days 1 to 15</td><td>Field preparation and <b>baseline capture</b>. Node R25.6
      refuses to report any indicator that has no baseline, so this window is not optional.</td></tr>
  <tr><td class="n">Days 16 to 60</td><td>Production use with two week iterations.</td></tr>
  <tr><td class="n">Days 61 to 90</td><td>Quantified results and the presentation to Gruppo Beta
      leadership.</td></tr>
</table>
<h3>Resource profile</h3>
<p>The same effort seen by role. Each work package above sits with exactly one role here, so the two
tables cannot drift apart: the column adds to the version one total by construction. Where a package
spans roles, it is placed with the role that carries its risk, which is why the planner sits with
reasoning and the voice loop sits with the front end. <b>This is an allocation of the same work, not a
second estimate</b>, and it is a team shape rather than five job descriptions.</p>
""" + role_table() + """
<p>Two to three people over roughly twelve working weeks. The share column is person days divided by the
sixty working days in that window, so it reads as a fraction of one person rather than as a headcount.
The envelope of three to four people the proposal's own plan supports is therefore not tight: it absorbs
both deferred packages and still leaves room for the widest package to run long. The Run stream needs a
different and much smaller shape: an ongoing fraction of a person for fixes, security watch and minor
evolutions against the twenty four business hour response the proposal commits to on P14, plus the
monitoring that produces the quarterly usage report.</p>

<h3>What is computed here, and what still needs a quote</h3>
<table>
  <tr><th style="width:36mm">Line</th><th style="width:22mm">State</th><th>Basis</th></tr>
  <tr><td>Build effort</td><td><b>Computed</b>, 121 to 178 days for version one, 18 to 27 more if the
      deferred scope is confirmed</td><td>Two anchors from the sources, one stated multiplier, eleven
      packages, checked against the plan's own envelope.</td></tr>
  <tr><td>Build price</td><td><b>Modelled</b></td><td>The rate grid, effort against a swept band. One
      input outstanding, the cost per person day, a commercial number deliberately not invented
      here.</td></tr>
  <tr><td>Run, inference</td><td><b>Computed</b></td><td>Published per million token rates against the
      specification's volumes. Metered and capped by R29 and R30.</td></tr>
  <tr><td>Run, hosting</td><td><b>Blocked</b></td><td>Footprint at ten users: the container and its
      volume, an ingress, the OSRM host. No managed database line, because the stores travel inside the
      image.</td></tr>
  <tr><td>Run, European speech</td><td><b>Blocked</b></td><td>Per minute transcription and per
      character synthesis, European hosted. Ask latency in the same conversation.</td></tr>
  <tr><td>Run, maintenance</td><td><b>Sizing derived</b></td><td>22 to 44 person days a year against
      the response commitment. A rate decision now rather than a sizing one.</td></tr>
  <tr><td>Penetration test</td><td><b>Blocked</b></td><td>Third party, once before production data
      access, P9.</td></tr>
</table>

<h3>The one cost line I can compute rather than quote</h3>
<p>P14 carries an inference line at an amount per representative per month. From the published per
million token rates and the volumes in the specification, at ten users:</p>
<table>
  <tr><th>Call</th><th class="r">Per call</th><th class="r">Per year</th><th>Volume basis</th></tr>
  <tr><td>Visit debrief</td><td class="r">0.043</td><td class="r">378</td><td>4 visits, 10 users, 220 days</td></tr>
  <tr><td>Day plan</td><td class="r">0.121</td><td class="r">266</td><td>1 per user per day</td></tr>
  <tr><td>Voice action</td><td class="r">0.0135</td><td class="r">446</td><td>15 per user per day, assumption</td></tr>
  <tr><td><b>Total</b></td><td class="r"></td><td class="r"><b>1,090</b></td><td><b>About 9 dollars per
      representative per month</b></td></tr>
</table>
<p>Amounts are United States dollars; the proposal is in euros, so apply the rate of the day and say
which one. It stays under six thousand five hundred a year even at sixty representatives, and WK:292 puts the group at sixty to eighty, so sixty is the low end of the real range and the line is still small at the top of it. The
conclusion matters more than the number: <b>token spend is not the run cost driver.</b> Hosting,
European speech and the maintenance commitment are, and those three need quotes rather than estimates.
The pre visit brief would raise the inference line if it is reinstated, because it is a per visit
generation that version one does not carry; size it then, not now.</p>

<h3>The profit and loss, by stream</h3>
<p>W6 asks for a profit and loss position from Bartholdi Tech. The architecture cannot supply the cost
rates but it can supply the shape, which is the part usually got wrong. <b>These are two businesses
with opposite economics, and the proposal already says so.</b></p>
<div class="grid2">
  <div class="box on"><span class="tag">Build</span><div class="t">At cost by design, P13</div>
    <p>Revenue is the person day grid in Phase E at whatever cost rate Bartholdi Tech carries.
    Contribution is near zero on purpose and the return arrives in three other places: the reference,
    testimony and regional introductions Beta accepts in exchange, P15; the Run stream beside this box;
    and <b>a reusable product</b>, the direction of WK:430 that every deal should drive to a resellable
    platform. P15 already reserves that by keeping reusable generic components as Bartholdi Labs
    property, on the stated grounds that it is what lets cost be shared across clients, so it is
    disclosed to Beta rather than assumed behind it.<br>
    <b>Treating Build margin as the objective would misprice the engagement</b>, and leaving the
    platform out understates it the other way. The number to protect is the effort range, not the
    margin, because at cost means an overrun is absorbed rather than billed.</p></div>
  <div class="box off"><span class="tag">Run</span><div class="t">Where the economics actually live</div>
    <p>Recurring, per subsidiary, and the stream that compounds when the reference converts, P14. It
    carries one argument we have made and not yet sold: that ownership of the product and an ongoing
    recurring cost are not in conflict. It was put and accepted at T:33, <b>between Bartholdi people
    rather than with the client</b>. The sponsor was not on that call and has not been asked, so treat
    it as a position we hold and still have to win. Price the Run on its three real drivers and pass
    the fourth through.</p></div>
</div>
<table>
  <tr><th style="width:34mm">Run line, P14</th><th style="width:22mm">State</th>
      <th style="width:26mm">Basis for the number</th><th>What it does to the margin</th></tr>
  <tr><td>AI inference</td><td><b>Computed</b></td><td>About nine dollars per representative per
      month</td><td>Pass through with a monthly cap, R29 and R30. Meter and bill actuals: a margin here is
      small and costs the transparency that makes the cap credible.</td></tr>
  <tr><td>Sovereign hosting</td><td><b>Quote needed</b></td><td>Hosting footprint at ten users</td>
      <td>Largely fixed per subsidiary, so it dilutes as seats grow. The line that makes the group
      rollout attractive rather than merely repeatable.</td></tr>
  <tr><td>European speech</td><td><b>Quote needed</b></td><td>Per minute and per character,
      European hosted</td><td>The one line that scales with usage rather than seats. Ask for latency in the
      same conversation: the sovereign provider holds the voice contract as well as the price,
      S18.5.</td></tr>
  <tr><td>Maintenance and support</td><td><b>Sizing derived</b></td><td>22 to 44 person days a year
      against the twenty four business hour response</td><td>The margin bearing line, and the one to
      quote deliberately. <b>Sized against the loosest of the three support commitments the proposal
      makes</b>, which the annex sets out.</td></tr>
</table>
<h3>The three support commitments, and why only one of them is sized</h3>
<div class="seam"><div class="t">The proposal commits to support three times, and they are not the
  same commitment</div>
  <b>P14</b> sells maintenance with a twenty four business hour response, and that is the one the
  sizing above is against. <b>P9</b> and <b>P15</b> both commit to <b>critical security fixes without
  delay</b>, which is a tighter obligation with no bound on it and is stated twice rather than once.
  And <b>P15</b> grants a <b>three month warranty after final acceptance</b>, which is a period of
  free defect correction sitting between delivery and the first Run invoice.<br>
  Neither of the last two appears in the effort model, in the Run lines or anywhere else here. Both are
  reasonable things to sell and the sponsor has been told they are included, so this is <b>an argument
  for pricing what was promised rather than what was convenient to size</b>. Three questions, all
  answerable in an hour once the day rate exists. What does without delay mean operationally and what
  does it cost to staff against. How many days of free correction does a three month warranty consume,
  and does the Run stream start at acceptance or after it. And is the twenty four business hour
  response the general case with the security commitment as its exception, which is the reading that
  makes all three consistent.</div>
<div class="gate"><div class="t">The three inputs that turn all of this into a quote</div>
  <b>One,</b> Bartholdi Tech's cost per person day, which prices Build and maintenance from the tables
  already here. <b>Two,</b> the hosting and European speech quotes. <b>Three,</b> the market rate the at
  cost Build is being discounted from, so the reference partnership has a number attached to it.
  Everything else in Phase E and Phase F is already computed.</div>

"""

PHASE_G = """
<h2><span class="ph">Phase G</span> Implementation Governance</h2>
""" + io([
    ("Input", "The architecture contracts from the Preliminary phase and Phase D."),
    ("Output", "Compliance mechanism, acceptance criteria, the audit surface."),
    ("Node", "The whole tree. This is where it earns its place."),
    ("Coverage", cov("G")),
]) + """
<h3>The compliance mechanism is a command</h3>
<p class="mono">npm run gate &nbsp;&nbsp; typecheck, then """ + str(COV["nodes"]) + """ nodes, """ + str(COV["leaves"]) + """ leaves, """ + str(COV["assertions"]) + """ assertions,
ADM coverage at three thresholds, non zero exit on any failure</p>
<p>Architecture compliance runs as a command in the pipeline rather than as a review after the code
is written. A leaf with no assertion fails, so a requirement cannot enter the build
without someone stating how you would know it works. A parent rolls up the conjunction of its
children, so the root cannot report coherent unless every leaf did.</p>
<h3>What the gate actually refuses</h3>
<div class="grid2">
  <div class="box on"><div class="t">Architecture violations</div><p>A module in a layer that may not
  do that work. An outbound action from a layer that may never hold a credential. A parent that also
  names a function. An export no requirement claims.</p></div>
  <div class="box on"><div class="t">Behavioural violations</div><p>A draft reporting itself sent. A
  write to ProClient before the connector is accepted. A payload executing with no approval, or with an
  approval bound to different content. A note in the wrong field order. An invented product reference
  or guessed date. A price or delivery promise. An indicator reported with no baseline.</p></div>
</div>
<h3>Compliance review points</h3>
<ul>
  <li><b>Every commit.</b> The gate runs and fails closed.</li>
  <li><b>End of framing.</b> Architecture definition accepted, firm quote issued against it.</li>
  <li><b>Sprint 1 acceptance.</b> Connector against named criteria; node R28 refuses an acceptance
  recorded against no criteria, which is how a sign off stops being a formality.</li>
  <li><b>Before production data.</b> Penetration test passed, impact assessment recorded, encryption
  and environment separation asserted.</li>
  <li><b>Day ninety.</b> The indicator basket against its baseline, presented to group leadership.</li>
</ul>
<h3>The dispensation register</h3>
<p>Every node below rests on a written derivation with no source key. Each is load bearing, none is
stated by the client, and the gate reports every one of them as a warning on every run rather than
letting it pass silently. <b>They are the framing agenda</b>, generated here rather than remembered.</p>
""" + derivation_register() + """
"""

PHASE_H = """
<h2><span class="ph">Phase H</span> Architecture Change Management</h2>
""" + io([
    ("Input", "P14 the group model and the options, P15 reversibility and ownership."),
    ("Output", "The change process, the rollout path, the classification rules."),
    ("Node", "The evidence hierarchy itself, which is what absorbs a change."),
    ("Coverage", cov("H", True)),
]) + """
<h3>The change process, demonstrated once already</h3>
<p>This architecture has already survived its first change of authority, and the mechanism is worth
recording because it will happen again. The proposal arrived after the tree was complete against the
scope email. Rather than reconciling two documents, the proposal became evidence key <b>P</b> and was
placed above the email, and the tree absorbed it: the Catalogue space and the pre visit brief came
back as built and gated nodes, read only stopped being absolute, and the prospect universe stopped
being a guess. New nodes and their assertions were added and the gate returned to green in one pass.
<b>A new authoritative document re keys the tree; it does not start a negotiation.</b> What it does not
do is silently widen the delivery: the two reinstated capabilities stay outside version one and are
priced separately, because the scope email is the scope we set for ourselves and the proposal is what we
offered. <b>Neither is the client speaking.</b> E is from Rafael Zamora at Bartholdi, to Travis, with Yves
and Thomas in copy, so the whole evidence base above the specification is our own side writing down what
it intends to sell. The client has validated none of it in writing yet, and the framing signature is where
that changes.</p>
<h3>Change classification</h3>
<table>
  <tr><th style="width:30mm">Class</th><th>Handling</th><th style="width:40mm">Example here</th></tr>
  <tr><td><b>Simplification</b></td><td>Absorb, note in the register.</td><td>Removing the unused
      outbound send workflow once the tree showed no requirement claimed it.</td></tr>
  <tr><td><b>Incremental</b></td><td>New nodes and gates, same architecture.</td><td>The proposal
      reinstating the Catalogue space and the pre visit brief.</td></tr>
  <tr><td><b>Re architecture</b></td><td>New ADM cycle.</td><td>A subsidiary that sells through
      independent agents rather than employed representatives.</td></tr>
</table>
<h3>Anticipated change drivers</h3>
<ul>
  <li><b>Group rollout</b>, P14. The Run stream is priced per subsidiary and the architecture is
  deliberately separable, so a subsidiary can take the management layer alone. That is what makes the
  France pilot a reference rather than a one off.</li>
  <li><b>Option activation</b>, P14. The voice receptionist after telecom provisioning and DPO
  validation, and the real time SAP interface. Both are held on branches with the boundary already
  drawn, so activation is a decision rather than a project.</li>
  <li><b>The manager cockpit.</b> Excluded from the base package, but its two field facing outputs,
  the brief and the equivalences, are already built, so the cockpit becomes an addition rather than a
  rebuild.</li>
  <li><b>Reversibility as a standing obligation</b>, P15. Beta owns its data at all times and every
  store exports in an open format. Node R26 asserts it, which means the exit path is tested rather
  than promised.</li>
</ul>
<h3>The change surface, node by node</h3>
<p>Change management is the thinnest phase in the tree and that is honest rather than alarming: the
group rollout is a future cycle, not something to pad now. What exists is the machinery that makes the
next cycle cheap.</p>
""" + fn_table("H") + """
<div class="gate"><div class="t">The ownership split that makes all of this possible</div>
  P15 grants Beta a perpetual usage licence on full payment and retains reusable generic components
  as Bartholdi Labs property. That is exactly the separation the repository already enforces: the Beta
  specific layer, the delivered product, and the platform beneath it. Because the layers are physically
  separable in the code, the commercial position and the architecture agree, and neither has to bend
  for the other at contract time.</div>
"""

REQM = """
<h2><span class="ph">Central</span> Requirements Management</h2>
<p class="lead">Every phase above cites the same requirement database. Here is what it holds and what
it refuses to let through.</p>
<div class="grid3">
  <div class="box on"><span class="tag">Structure</span><div class="t">""" + str(COV["nodes"]) + """ nodes, four levels</div>
    <p>Root, phase, requirement, function. A node with sub functions is a parent; depth continues until
    a node names exactly one implementable function.</p></div>
  <div class="box on"><span class="tag">Traceability</span><div class="t">""" + str(COV["leaves"]) + """ leaves, every export claimed</div>
    <p>Every leaf resolves through the registry to a callable function, and every export is claimed by
    at least one leaf. Coherence one hundred percent.</p></div>
  <div class="box on"><span class="tag">Verification</span><div class="t">""" + str(COV["assertions"]) + """ assertions</div>
    <p>Each calls the function its node names and cites the clause it checks. One hundred percent
    passing, and a leaf with no assertion fails.</p></div>
</div>
<h3>Two relations, deliberately not the same relation</h3>
<p><b>Decomposition</b> builds the tree and answers what implements what. <b>Execution order</b> builds
the directed graph and answers what must work before what. The LangGraph uses both, so a parent runs
only once every child has reported and a dependency releases the children of whatever depends on it.
The traversal order is the representative's day, which is why Phase B could describe the value stream
by reading the graph rather than drawing one.</p>
<h3>ADM coverage, computed rather than claimed</h3>
<p>The document and the database are the same thing seen twice, so the match between them is a gate
rather than a statement. Three thresholds, all at one hundred percent, and this document refuses to
build if any of them is short.</p>
<p><b>Read two rows in the table below differently from the rest.</b> Phase E and Requirements
Management are universal by construction rather than assigned node by node: Phase E partitions every
leaf into a work package, and Requirements Management is the database itself. Their hundred percent is
therefore true by definition and earns nothing. Every other row is a count of nodes that were actually
placed in that phase, and those are the numbers worth reading.</p>
""" + "".join([
  '<table><tr><th style="width:18mm">Phase</th><th>Title</th><th class="r" style="width:16mm">Nodes</th>'
  '<th class="r" style="width:24mm">Share of tree</th></tr>'
] + [
  f'<tr><td class="n">{k}</td><td>{v["title"]}'
  f'{" <b>universal by construction</b>" if k in ("E", "RM") else ""}</td>'
  f'<td class="r">{v["count"]}</td>'
  f'<td class="r">{v["share"]} percent</td></tr>'
  for k, v in COV["byPhase"].items()
] + ["</table>"]) + """
<div class="gate"><div class="t">What the three thresholds mean</div>
  <b>Node coverage</b>, every node belongs to at least one phase: a requirement no phase discusses is
  one the architecture did not address. <b>Phase coverage</b>, every phase carries at least one node: a
  phase with no node is a section written from imagination. <b>Source coverage</b>, every requirement
  bearing slide of the proposal is claimed by at least one node. It is the check that found two slides
  nobody had read closely enough.</div>
<div class="gate"><div class="t">What source coverage is worth, stated exactly</div>
  It is measured per slide, and a slide counts as covered the moment one node cites it. <b>P13 and P16
  each clear the threshold on a single node</b>, and P13 is the Build investment slide: the framing fee,
  the at cost condition, and seven package lines, all cleared by one citation. So the number proves the
  proposal was read and partitioned, and it does not prove every commitment on a slide is carried.<br>
  That is not a hypothetical. P15 counted as covered at five nodes while two of its promises, the three
  month warranty and critical security fixes without delay, were carried in no node, no package and no
  figure. They were found by reading the slide sentence by sentence, not by this threshold, and the
  finding is in Phase F. <b>Read the hundred percent as coverage of the document, not of its
  obligations</b>, and read the deck sentence by sentence before signing anything priced from it.</div>
<h3>The evidence hierarchy, enforced by the type system</h3>
<p><span class="mono">P &gt; E &gt; S &gt; T</span>. A requirement marked as stated must carry a source
key. A requirement marked as derived must carry a written derivation, and the union type makes a
requirement with neither impossible to construct. That is the mechanism which stopped this
architecture from quietly inventing scope, and it is the reason the dispensation register in Phase G
has exactly """ + f"{len([n for n in INV if n['derivationOnly']])}" + """ entries rather than an unknown
number. <b>That count is generated from the gate run rather than typed</b>, because it was typed once
and drifted.</p>
<div class="gate"><div class="t">Whose voice each source actually is</div>
  Worth stating plainly, because it changes how the whole hierarchy reads. <b>Every source in this
  corpus was written by Bartholdi.</b> The proposal is ours, addressed to Beta. The scope email is
  Rafael to Travis. The transcript is Travis with Rafael. The thread is four of us. Even the
  specification carries "Prepared by Bartholdi Labs for Beta France" on its cover.<br>
  <b>The client has validated none of it in writing.</b> The specification is the only source that
  records what the client said, because it is the one written after the working sessions with the
  sponsor and it reports his instructions and the IT director's conditions second hand. So a sentence
  in this document claiming Beta asked for, required or accepted something, and resting on the
  proposal, the email, the call or the thread, is our own side's words wearing the client's authority.
  That is not a citation error and no citation check finds it: the reference resolves, the speaker is
  wrong. It is now its own check, and the build fails on it.<br>
  None of this weakens the architecture. It sharpens what the framing signature is for: it is the
  first moment any of this becomes the client's rather than ours.</div>
<p>The group thread of 5 August, cited as <span class="mono">W</span> by message, sits outside that
ordering deliberately. It carries instructions about this document rather than requirements about the
product, so it can ask for a section and it can never create scope. Every figure in the sections it
asked for resolves to the proposal, the specification or a computation shown at the point of use, and
the thread is cited only for what was asked and by whom.</p>
"""

APPENDIX = """
<h2><span class="ph">Appendix</span> Full requirement traceability</h2>
<p class="lead">Every requirement in the database, its evidence, the function that implements it, the
ADM phases that address it and the number of assertions that check it. <b>This table is generated from
the gate run</b>, so it cannot drift from the build, and the document refuses to be produced if the gate
is red or any coverage threshold is short.</p>
""" + appendix() + """
"""

FOOT = """
<div class="foot">
  <b>Basis.</b> Authority is the client facing proposal PROP BETA 2026 001 of 5 August 2026, received
  by Taildrop at 17:27 the same day, cited as P by slide. Below it the scope email of Rafael Zamora
  Riesco of 5 August 2026 16:13 CEST, the complete project specification version 2.0 of 3 August 2026,
  and the conversation of 5 August 2026. Node identifiers, counts and the coherence and assertion
  figures are taken from the run of <span class="mono">beta/requirements-graph</span> on 5 August 2026, which is reproducible
  with one command. Every node count, coverage percentage and phase node list in this document is
  generated from that run rather than typed, and this document refuses to build if node, phase or
  source coverage is below one hundred percent or the gate is red. The inference cost model uses published per million token rates and the volume
  assumptions stated at the point of use. No price, latency figure or residency claim is asserted where
  the basis is not shown, and the two numeric conflicts between the proposal and the specification are
  printed in Phase A rather than resolved silently.<br><br>
  <b>Classification.</b> Confidential, internal working document. Beta France engagement,
  Bartholdi Labs.
</div>
"""

# --- one phase, one page ---------------------------------------------------
# The body carries the argument, the annex carries the evidence behind it.
# Nothing is deleted by this: a section named below moves to the annex under
# the phase that owned it, and the phase page says where it went. The split is
# declared here rather than buried in the prose so it can be read in one place
# and changed in one place.

MOVED: list[tuple[str, str]] = []


def demote(section: str, phase: str, titles: list[str]) -> str:
    """Move the named h3 blocks out of a phase and into the annex."""
    blocks = re.split(r"(?=<h3>)", section)
    keep, gone = [], []
    for b in blocks:
        m = re.match(r"<h3>(.*?)</h3>", b, re.S)
        name = " ".join(re.sub(r"<[^>]+>", " ", m.group(1)).split()) if m else ""
        (gone if any(name.startswith(t) for t in titles) else keep).append(b)
    if len(gone) != len(titles):
        found = [" ".join(re.sub(r"<[^>]+>", " ", re.match(r"<h3>(.*?)</h3>", b, re.S).group(1)).split())
                 for b in gone]
        sys.exit(f"demote {phase}: asked for {len(titles)}, matched {len(found)}: {found}")
    if gone:
        MOVED.append((phase, "".join(gone)))
    return "".join(keep)


A = demote(PHASE_A, "Phase A, Architecture Vision", [
    "The eleven steps", "A.1 The Request", "Where each part of the request",
    "A.1b Statement", "A.1c Scope of the architecture work",
    "A.2 Goals", "A.3 Stakeholder map", "A.4 Business capability",
    "A.5 Business transformation", "A.7 Value proposition",
    "A.8c Core assumptions", "A.9 Transformation risks", "A.9b A gap", "A.10 Communications"])
TARGET = """<h2><span class="ph">A.6b</span> The two use cases, in the Zachman frame</h2>
""" + f'<div class="gviz"><div class="gt">UC1, plan and route the day</div>{zachman(ZACH_UC1)}</div>' + f'<div class="gviz" style="margin-top:8px"><div class="gt">UC2, debrief the visit by voice</div>{zachman(ZACH_UC2)}</div>' + """"""

B = demote(PHASE_B, "Phase B, Business Architecture", [
    "Business capabilities", "The business requirements behind", "The value stream"])
C = demote(PHASE_C, "Phase C, Information Systems", [
    "Three findings from reading", "Canonical objects", "Data flows", "The fifteen flows",
    "The data layer, node by node",
    "Data protection", "The technical solution", "The application layer, node by node"])
D = demote(PHASE_D, "Phase D, Technology Architecture", [
    "The technology requirements, node by node"])
E = demote(PHASE_E, "Phase E, Opportunities and Solutions", [
    "The sequencing judgement", "Deferred, and priced separately"])
F = demote(PHASE_F, "Phase F, Migration Planning", [
    "Resource profile", "What is computed here", "The one cost line",
    "The three support commitments"])
PRICE = """<h2><span class="ph">Price</span> From effort to price, and the one input that is not ours to invent</h2>
<p>The thread asked for the number and for pricing, W1 and W2. The effort above is an engineering
output, as settled as it can honestly be before the first package is built. Turning it into a price
needs one further input, a cost per person day, and that belongs to Bartholdi Tech rather than to this
architecture. So the price is the model and its sensitivity across a band of rates, and <b>the grid
becomes a quote the moment one cell is chosen.</b> Nothing below is a rate recommendation.</p>
<div class="gate"><div class="t">Read P13 before reading the grid</div>
  The proposal does not sell this Build at a market rate. It sells it <b>at cost, under NDA, as part of
  the reference partnership</b>, in exchange for Beta France becoming the flagship sales reference
  transferable to the other subsidiaries, P4 and P13. That single sentence decides which column of the
  grid is the offer and which column is the comparison. <b>The rate that prices the Build is a cost
  rate, and the market rate belongs beside it as the discount being granted.</b> A discount that is
  never named is a discount that earns no goodwill and no reference.</div>
<table>
  <tr><th style="width:34mm">Blended rate per person day</th>
      <th class="r">Version one, 121 days</th><th class="r">Version one, 178 days</th>
      <th class="r">Deferred, 18 to 27 days</th><th>Read</th></tr>
  <tr><td class="n">500</td><td class="r">60,500</td><td class="r">89,000</td>
      <td class="r">9,000 to 13,500</td><td>Lower bound of the band.</td></tr>
  <tr><td class="n">600</td><td class="r">72,600</td><td class="r">106,800</td>
      <td class="r">10,800 to 16,200</td><td>Midpoint of the band.</td></tr>
  <tr><td class="n">700</td><td class="r">84,700</td><td class="r">124,600</td>
      <td class="r">12,600 to 18,900</td><td>Midpoint of the band.</td></tr>
  <tr><td class="n">800</td><td class="r">96,800</td><td class="r">142,400</td>
      <td class="r">14,400 to 21,600</td><td>Upper bound of the band.</td></tr>
</table>
<p>Amounts exclude value added tax, P13, and exclude the penetration test, which is a third party
invoice rather than person days. The eight thousand euro framing fee is payable at signature and
deducted from the Build if the project is confirmed, P13 and P16, so the grid is the package before
that deduction. <b>The sensitivity that matters is the effort range, not the rate:</b> the spread
between 121 and 178 days is about a third of the package at any rate in the band, and it closes as the
first completed package validates or breaks the hardening multiplier. That is why framing exists, and
it is the honest reason the firm quote comes at the end of it rather than today.</p>"""

BENCH = """<h2><span class="ph">Benchmark</span> Normalising a second quote against ours</h2>
<p>W7 records a quote requested from New Now, and T:15 and T:19 name the same comparison alongside an
in house estimate. Two quotes are comparable only once normalised, and as issued these almost certainly
are not. <b>Normalise on these six before comparing a single figure.</b></p>
<table>
  <tr><th style="width:38mm">Normalise on</th><th>The question to ask of both quotes</th></tr>
  <tr><td>Scope</td><td>Version one as E1 defines it, or the four spaces the proposal sells. The
      difference between them is the deferred packages, and this document prices that difference
      separately so it can be added or removed from either side.</td></tr>
  <tr><td>Hardening</td><td>Whether the figure is a working prototype or a production system with
      tests, error paths, offline behaviour, the approval gate, audit and French localisation. That
      distinction is the hardening multiplier, and it is the largest single reason two quotes for the
      same feature list differ by a factor.</td></tr>
  <tr><td>Sovereignty</td><td>Whether European hosting, European speech and European resident inference
      are inside the number or outside it. The proposal commits to it at P9, and the IT director's
      condition is explicit at S12.2: guarantees on encryption and no reliance on United States hosted
      clouds for Beta data. <b>It gates access, so a quote that omits it is quoting a system Beta cannot
      switch on.</b></td></tr>
  <tr><td>The connector</td><td>Whether the ProClient write back is included, and whether a documented
      fallback protects the pilot date. P8 and P11 make it the decisive first workstream, and a quote
      that treats it as a phase two spike is quoting a different project.</td></tr>
  <tr><td>Run</td><td>Whether hosting, inference, maintenance and the response commitment are priced at
      all. A Build figure without a Run figure is not a lower price, it is an unpriced liability.</td></tr>
  <tr><td>Ownership</td><td>What Beta actually holds at the end. P15 grants a perpetual usage licence on
      full payment with reusable generic components retained, which is what allows the at cost Build in
      the first place.</td></tr>
</table>
<div class="gate"><div class="t">What the comparison is really measuring</div>
  The at cost position of P13 means our Build figure is not a market price and should not be defended
  as one. If a benchmark comes in lower, the question is which of the six rows above it left out, not
  whether to discount further. If it comes in higher on the same six rows, <b>the delta is the value of
  the reference partnership and it should be stated to Beta in euros</b>, because that is the number
  that makes the testimony and the introductions of P15 a fair exchange rather than a favour.</div>"""

VALUE = """<h2><span class="ph">Value</span> What version one actually delivers of the two hours</h2>
<p>W8 asks that the price be counter checked against value created, with two hours saved per
representative per day as the driver. That figure is not a sales claim invented for the thread: it is
the specification's own productivity objective, S1.2 and S3.1, and S3.3 decomposes it into five levers
with a range on each, which makes it checkable rather than rhetorical.</p>
<table>
  <tr><th style="width:44mm">Lever, S3.3</th><th class="r" style="width:22mm">Minutes per day</th>
      <th style="width:26mm">In version one</th><th>Why</th></tr>
  <tr><td>Visit capture, voice debrief replacing evening writing</td><td class="r">30 to 45</td>
      <td><b>Yes</b></td><td>UC2, the second use case.</td></tr>
  <tr><td>Planning, optimised route and calendar synchronisation</td><td class="r">30 to 40</td>
      <td><b>Yes</b></td><td>UC1, the first use case.</td></tr>
  <tr><td>Correspondence, drafted emails, memos, order status</td><td class="r">20 to 30</td>
      <td><b>Yes</b></td><td>The supporting voice actions of E1.</td></tr>
  <tr><td>Preparation, the pre visit brief</td><td class="r">15 to 20</td>
      <td><b>No</b></td><td>Excluded by E2, sold on P7, deferred package R14.</td></tr>
  <tr><td>Inbound capture, the voice receptionist</td><td class="r">10 to 15</td>
      <td><b>No</b></td><td>Excluded by E2, an option on P14, not built.</td></tr>
  <tr><td><b>Full system</b></td><td class="r"><b>105 to 150</b></td><td></td>
      <td>The two hour objective sits inside this range, S3.3.</td></tr>
  <tr><td><b>Version one, as scoped</b></td><td class="r"><b>80 to 115</b></td><td></td>
      <td><b>The number the counter check must use.</b></td></tr>
</table>
<div class="seam"><div class="t">The finding to settle before a value number goes beside a price</div>
  <b>Version one does not deliver the two hours.</b> On the specification's own central estimates it
  delivers 97.5 minutes against the 120 minute target of K1, and the missing 22.5 sit precisely in the
  two packages the written scope excludes. This is not an argument against the price but for saying it
  first, because K1 is baselined with a signed definition, S3.6 and R25.6, and a target missed at day
  ninety against a number we wrote ourselves is the most expensive way this engagement can end.
  <b>Quote the full system figure and the version one figure separately, exactly as the effort tables
  already separate them.</b></div>
<table>
  <tr><th style="width:44mm">Selling time returned, at 220 working days</th>
      <th class="r" style="width:26mm">Hours per year</th><th>Scope and population</th></tr>
  <tr><td>The pilot, two representatives</td><td class="r">587 to 843</td>
      <td>What day ninety can actually measure, S4.1.</td></tr>
  <tr><td>Beta France, version one</td><td class="r">1,760 to 2,952</td>
      <td>The six to seven field representatives of S2.1, on the version one levers.</td></tr>
  <tr><td>Beta France, full system</td><td class="r">2,310 to 3,850</td>
      <td>With the deferred brief and the receptionist option activated.</td></tr>
</table>
<div class="seam"><div class="t">The two hours are not all sold, and the money measure has an owner
  and a date</div>
  Two things from the weekly call change how this table reads, both from the person who set the
  target.<br>
  <b>The two hours split in half.</b> WK:236 gives the intent: one hour back to the representative,
  because attrition is high and the job is punishing, and one to prospection and revenue. Half and
  half, in his words. So the returned time is not all selling capacity. Roughly half is retention
  value, real money in a role S2.4 says the group has already thinned, and it converts to revenue only
  indirectly. <b>A value case that books all the returned hours as new selling time overstates by about
  a factor of two</b>: the table above counts hours returned, not hours sold.<br>
  <b>The money measure does not exist yet, and that is on the record rather than an omission.</b>
  Asked on the same call what two hours a day is worth in direct cost, WK:242 answers no, that it is
  the question Rafael is working, and WK:249 puts the numbers in <b>early September</b>, the same week
  P16 puts the requirements interviews. The missing input has an owner, a date and a place in the
  plan.<br>
  <b>One number to settle in the same conversation.</b> WK:207 says five to six clients a day, P4 says
  two to five qualified visits, S3.6 baselines K2 at one to two qualified appointments. All three can
  be true only if a client seen, a qualified visit and a qualified appointment are different things,
  which is why S3.5 and S19.3 want the definition signed before any measurement.</div>
<div class="seam"><div class="t">The euro figures exist after all, and they are ours rather than
  Beta's</div>
  An earlier draft of this section said the loaded cost and the conversion from freed time to orders
  were in no source we hold. They are, on the same weekly call, and the correction matters more than
  the omission did. <b>WK:254 puts a representative at roughly a hundred thousand a year including
  commission and before bonus, plus the car. WK:258 puts ramp up to full productivity at six months.
  WK:272 expects the two hours to produce a five to ten percent revenue increase.</b><br>
  Against S2.1's fourteen million of Beta France revenue that last one is <b>seven hundred thousand to
  one million four hundred thousand a year</b>, which is six to nine times the whole Build package at
  the swept rates. That ratio is the answer to what W8 asked for, and <b>it is far too good to put in
  front of a client without saying whose number it is.</b><br>
  It is Yves's, on an internal call, and he flags it himself in the next breath: do we have a factor
  for that, the return needs to be further tuned, can we get rough indicators from the sponsor. The
  client has not confirmed any of it. The measured version arrives early September from Rafael, WK:242
  and WK:249. <b>So this belongs in our own pricing conversation as the order of magnitude, and in
  front of Beta only once the indicator basket carries it.</b> The honest sentence for the proposal is
  that the value is large enough that the price is not the question, and that we will measure it rather
  than assert it.<br>
  Two further figures, both worth having and neither confirmed by the client: attrition is the cost the
  first hour is aimed at, with six months of ramp behind every departure, and the prospection target is
  two to three new prospects a week, WK:286, which is what K3 counts.</div>
<p>Converting hours into euros needs Beta's own loaded cost and its own conversion from freed time to
orders, confirmed by the client rather than estimated by us, and that is what is missing. <b>The
comparison that needs no such input is cost per hour returned.</b> Taking the version one hours above,
the central effort of 149.5 person days at each rate in the Phase E band, and a three year amortisation
window. <b>No source states a term.</b> P14 sells the Run annually with no committed duration, so three
years is our comparison window and not a contract length; at one year the figures below triple and the
argument still holds:</p>
<table>
  <tr><th style="width:30mm">Blended rate</th><th class="r" style="width:26mm">Build package</th>
      <th class="r" style="width:34mm">Cost per hour of selling time returned</th><th>Read</th></tr>
  <tr><td class="n">500</td><td class="r">74,750</td><td class="r">10 to 12</td>
      <td rowspan="4">Build only, spread over three years, Run excluded because it is not yet quoted.
      Against the loaded hourly cost of a French field sales representative, every cell in this column
      is materially below it. <b>That is the counter check W8 asked for, and it survives without a
      single assumption about conversion rates.</b></td></tr>
  <tr><td class="n">600</td><td class="r">89,700</td><td class="r">12 to 14</td></tr>
  <tr><td class="n">700</td><td class="r">104,650</td><td class="r">14 to 16</td></tr>
  <tr><td class="n">800</td><td class="r">119,600</td><td class="r">16 to 19</td></tr>
</table>
<p>Two honesty notes, both already the proposal's own position. P12 frames the uplift plainly: routing
alone yields roughly twenty percent and reaching four to five qualified appointments needs the full
system, which is why a basket's trajectory is measured rather than one headline. S3.2 calls the two
hour return aggressive though consistent with a full deployment, no single lever reaching it alone.
<b>The value case is strong enough that overstating it is the only way to lose it.</b></p>"""

H = demote(PHASE_H, "Phase H, Change Management", ["The change surface, node by node"])

ANNEX = ('<h2><span class="ph">Annex</span> The evidence behind each page</h2>'
         '<p class="lead">One page a phase is a discipline, not a claim that the rest does not exist. '
         'Everything a phase page refers to and does not print is here, under the phase that owned it, '
         'in the order the phases run. Nothing was cut to make the pages fit: it was moved, and the '
         'page above says so.</p>'
         + "".join(f'<h3 style="border-top:1px solid var(--hair);padding-top:6px">{ph}</h3>{html}'
                   for ph, html in MOVED))

DOC = (COVER + INTRO + A + TARGET + B + C + D + E + PRICE + F + VALUE + BENCH + PHASE_G + H + REQM + OPEN
       + PRELIM + ANNEX + APPENDIX + FOOT)

HTML.write_text(
    '<!doctype html><html lang="en"><head><meta charset="utf-8">'
    "<title>Beta France field sales copilot, TOGAF ADM</title>"
    f"<style>{CSS}</style></head><body>{DOC}</body></html>",
    encoding="utf-8")

# --- copy rule check -------------------------------------------------------
text = re.sub(r"<svg.*?</svg>", " ", DOC, flags=re.S)
text = re.sub(r"<span class=\"mono\">.*?</span>", " ", text, flags=re.S)
text = re.sub(r"<p class=\"mono\">.*?</p>", " ", text, flags=re.S)
text = re.sub(r"<style.*?</style>", " ", text, flags=re.S)
text = htmllib.unescape(re.sub(r"<[^>]+>", " ", text))
bad = [(c, m.start()) for c in "-–—|" for m in re.finditer(re.escape(c), text)]
if bad:
    for c, i in bad:
        print(f"forbidden {c!r} near: ...{text[max(0, i - 80):i + 80].strip()}...")
    sys.exit("copy rule violated")

def render() -> None:
    subprocess.run([
        "google-chrome", "--headless", "--disable-gpu", "--no-sandbox",
        "--no-pdf-header-footer", f"--print-to-pdf={PDF}", HTML.as_uri()],
        check=True, capture_output=True)


# The contents page carries real page numbers rather than asserted ones, which
# needs two passes: render once, read where each section actually landed, write
# the numbers in, render again. Every section starts a page, so the label in its
# heading is the first thing on that page and that is what is matched.
render()
pages = subprocess.run(["pdftotext", "-layout", str(PDF), "-"],
                       check=True, capture_output=True, text=True).stdout.split("\f")
found: dict[str, int] = {}
for n, page in enumerate(pages, 1):
    if n == 2:
        continue                      # the contents page names them all
    first = " ".join(page.split())
    for label, _title, _blurb in SECTIONS:
        if label not in found and first.startswith(label):
            found[label] = n
missing = [lab for lab, _, _ in SECTIONS if lab not in found]
if missing:
    sys.exit(f"contents: no page found for {missing}")

html = HTML.read_text(encoding="utf-8")
for label, page in found.items():
    html = html.replace(f"@@PG:{label}@@", str(page))
if "@@PG:" in html:
    sys.exit("contents: a placeholder was left unresolved")
HTML.write_text(html, encoding="utf-8")
render()
final = subprocess.run(["pdftotext", str(PDF), "-"], check=True,
                       capture_output=True, text=True).stdout.count("\f")
print(f"{PDF}  {PDF.stat().st_size / 1024:.0f} KB, {final} pages")
