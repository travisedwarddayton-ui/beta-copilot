#!/usr/bin/env python3
"""Engineering design for the Beta France field sales copilot, V1.

This is the code level design that precedes coding: requirement baseline with
traceability, architecture decision records, module and interface design, the
planner algorithm, the voice state machine, data contracts, API surface, test
strategy mapped to requirements, the run cost model, and the gate against the
eight architecture rules.

Primary sources, in order of authority. Nothing is taken from an earlier
deliverable of mine:

    Rafael Zamora Riesco, email of 5 August 2026 16:13 CEST, subject
    "Beta Tools, inputs needed for your estimate", to travis.dayton@
    realtimedata.ai, copying Thomas and Yves. AUTHORITATIVE ON SCOPE.

    ~/Downloads/Bartholdi_Labs_Beta_Complete_Specification_EN_v2_20260803.docx
        Version 2.0, Yves Cabanac. AUTHORITATIVE ON BEHAVIOUR.

    ~/live-transcribe/sessions/20260805-131640/transcript.txt
        13:16 to 13:29 CEST call with Rafael.

    claude-api skill, cached model and pricing table of 2026-06-24, for model
    identifiers, per million token rates, and the platform availability matrix
    used in the sovereignty section.

Where the email and the specification disagree, the email wins on scope and the
specification wins on behaviour, and the disagreement is printed.

Copy rule: no em dashes, no en dashes, no pipes and no hyphens in my own prose.
Code, identifiers and product names keep their real form, and the checker at the
bottom of this file exempts anything inside a code or mono element.
"""
from __future__ import annotations

import html as htmllib
import pathlib
import re
import subprocess

from diagrams import dataflow, decision_plain, target_conceptual
import sys

HERE = pathlib.Path(__file__).parent
HTML = HERE / "beta_design.html"
PDF = HERE / "Beta_Engineering_Design_V1_05Aug2026.pdf"

CSS = """
:root{
  --navy:#16233f; --ink:#232b3d; --grey:#6b7280; --hair:#dfe2e8;
  --bronze:#8a6234; --green:#2f6b4f; --amber:#8a6a2f; --red:#8c3b32;
  --off:#f6f7f9; --code:#f4f6f8;
  --serif:"Instrument Serif",Georgia,serif;
  --sans:"Instrument Sans","Helvetica Neue",Arial,sans-serif;
  --mono:"JetBrains Mono","DejaVu Sans Mono",monospace;
}
*{box-sizing:border-box}
html,body{margin:0}
@page{size:A4;margin:13mm 12mm 13mm 12mm}
body{font-family:var(--sans);color:var(--ink);font-size:9.9px;line-height:1.5;
  -webkit-font-smoothing:antialiased}
p{margin:0 0 6px}

.cover{border-bottom:2.5px solid var(--bronze);padding-bottom:8px;margin-bottom:10px}
.kick{font-size:7.4px;letter-spacing:.24em;text-transform:uppercase;color:var(--bronze);
  font-weight:700;margin:0}
h1{font-family:var(--serif);font-weight:400;font-size:31px;line-height:1.03;
  margin:5px 0 4px;color:var(--navy);letter-spacing:-.2px}
.sub{font-size:9.2px;color:var(--grey);margin:0;line-height:1.48}

h2{font-size:8.4px;letter-spacing:.2em;text-transform:uppercase;color:var(--bronze);
  font-weight:700;margin:13px 0 7px;display:flex;align-items:center;gap:9px;
  break-after:avoid}
h2:after{content:"";flex:1;height:1px;background:var(--hair)}
h2 .num{font-family:var(--serif);font-size:13px;letter-spacing:0;color:var(--navy);
  text-transform:none}
h3{font-size:10.2px;color:var(--navy);margin:10px 0 4px;font-weight:700;break-after:avoid}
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
td{padding:4px 7px 4px 0;border-bottom:1px solid var(--hair);vertical-align:top;
  line-height:1.4}
td.n{font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--navy);font-weight:700}
td.r{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
th.r{text-align:right}
tr{break-inside:avoid}
.mono{font-family:var(--mono);font-size:8.2px;color:var(--navy)}

pre.code{font-family:var(--mono);font-size:7.9px;line-height:1.45;background:var(--code);
  border:1px solid var(--hair);border-left:3px solid var(--navy);padding:7px 9px;
  margin:4px 0 8px;white-space:pre;overflow:hidden;break-inside:avoid;color:#1d2738}
pre.code .c{color:#6b7280}

ul{margin:0 0 7px;padding-left:14px}
li{margin-bottom:2.5px;line-height:1.42}

.foot{border-top:1px solid var(--navy);padding-top:6px;margin-top:11px;font-size:8px;
  color:var(--grey);line-height:1.44;break-inside:avoid}
.foot b{color:var(--navy)}

.seam{background:#fdf8ef;border:1px solid #e8d9bd;border-left:3px solid var(--amber);
  padding:7px 9px;margin:7px 0;font-size:8.9px;line-height:1.44;break-inside:avoid}
.seam .t{font-size:7px;letter-spacing:.14em;text-transform:uppercase;font-weight:700;
  color:var(--amber);margin-bottom:2px}
.gate{background:#f1f6f3;border:1px solid #cfe0d6;border-left:3px solid var(--green);
  padding:7px 9px;margin:7px 0;font-size:8.9px;line-height:1.44;break-inside:avoid}
.gviz{border:1px solid var(--hair);padding:8px 9px 6px;margin:6px 0 9px;break-inside:avoid;
  background:#fff}
.gt{font-size:8.6px;font-weight:700;color:var(--navy);font-family:var(--mono);margin-bottom:4px}
.gate .t{font-size:7px;letter-spacing:.14em;text-transform:uppercase;font-weight:700;
  color:var(--green);margin-bottom:2px}

.adr{border:1px solid var(--hair);border-top:2px solid var(--navy);padding:7px 9px;
  margin-bottom:7px;break-inside:avoid}
.adr .h{display:flex;align-items:baseline;gap:7px;margin-bottom:3px}
.adr .id{font-family:var(--serif);font-size:14px;color:var(--bronze);line-height:1}
.adr .t{font-size:9.6px;font-weight:700;color:var(--navy)}
.adr p{margin:0 0 3px;font-size:8.9px;line-height:1.42}
.adr .v{font-size:7px;letter-spacing:.12em;text-transform:uppercase;font-weight:700;
  color:var(--green);margin-left:auto;white-space:nowrap}

.flow{border:1px solid var(--hair);background:var(--off);padding:8px 9px;margin:4px 0 8px;
  break-inside:avoid}
.flow .st{display:grid;grid-template-columns:16px 1fr;gap:7px;font-size:8.8px;
  line-height:1.4;padding:3px 0;border-top:1px solid var(--hair)}
.flow .st:first-of-type{border-top:none}
.flow .st .i{font-family:var(--serif);font-size:12px;color:var(--bronze);line-height:1.2}
"""

# ---------------------------------------------------------------------------

COVER = """
<div class="cover">
  <p class="kick">Bartholdi Labs, engineering design, version 1 build</p>
  <h1>Beta France field sales copilot</h1>
  <p class="sub">Code level design preceding implementation. Scope is Rafael Zamora Riesco's
  written cut of 5 August 2026 16:13 CEST; behaviour is the complete project specification
  version 2.0 of 3 August 2026. Client Beta France, a subsidiary of Beta Utensili. Sponsor
  Mathias Haudebert. Engagement owner Yves Cabanac. Engineering owner Travis Dayton.<br>
  Issued 5 August 2026. Inputs due to Rafael end of day 6 August. Client proposal Friday 7 August.</p>
</div>
"""

INTRO = """
<p class="lead">This document is the build contract for version one. It sets out every requirement
once, traces each one to the component that implements it and the test that checks it, records the
decisions that are expensive to reverse, and specifies the planner, the voice loop, the data contracts
and the API surface at the level a developer implements from. <b>Four deployables: the application on
the representative's phone, a back end that holds one identity and cannot send, a reasoning service,
and a small outbound service that is the only thing holding a sending credential. Each ships as a
container image, so Azure is where they are scheduled rather than something they are written against,
and no credential ever reaches the browser.</b>
Sections 9 to 11 answer the three questions Rafael asked in writing: intellectual property,
cybersecurity and data sovereignty, with the run cost model that goes under the price.</p>
"""

# --- 1. requirements --------------------------------------------------------

REQS = """
<h2><span class="num">1</span> Evidence sources and citation key</h2>
<p>Every requirement below carries the source that produced it. Nothing enters the build without one.
Requirements marked <b>stated</b> appear in a source in substance; requirements marked <b>derived</b> do
not, and the derivation is shown so it can be challenged. A requirement with neither is not a requirement,
it is an assumption, and section 1.3 lists those separately rather than mixing them in.</p>
<table>
  <tr><th style="width:14mm">Key</th><th>Source</th><th style="width:38mm">Authority</th></tr>
  <tr><td class="n">E1 to E4</td><td>Rafael Zamora Riesco, email of 5 August 2026 16:13 CEST, numbered
      sections 1 to 4.</td>
      <td><b>Scope. Supersedes everything.</b></td></tr>
  <tr><td class="n">S n.n</td><td>Complete project specification version 2.0 of 3 August 2026, section
      numbers as printed in that document.</td><td>Behaviour, data, constraints</td></tr>
  <tr><td class="n">T:line</td><td>conversation of 5 August 2026 13:16 to 13:29 CEST, line numbers as
      recorded.</td><td>Intent only, superseded by E where they differ</td></tr>
</table>

<h2><span class="num">1.1</span> Factored requirements</h2>
<table>
  <tr><th style="width:10mm">Id</th><th>Requirement</th><th style="width:20mm">Evidence</th>
      <th style="width:15mm">Status</th><th style="width:26mm">Component</th><th style="width:13mm">Proof</th></tr>

  <tr><td class="n">R1.1</td><td>Cadence by client class, eleven visits a year for A, four for B, two for C</td>
      <td class="n">E1, S3.4</td><td>stated, rates derived</td><td>planner.cadence</td><td>T4</td></tr>
  <tr><td class="n">R1.2</td><td>Late accounts are surfaced before accounts merely due</td>
      <td class="n">S6.1.3</td><td>stated</td><td>planner.cadence</td><td>T4</td></tr>
  <tr><td class="n">R1.3</td><td>Four qualified contacts a day is the planning floor</td>
      <td class="n">S3.4</td><td>stated, working assumption of the sponsor</td><td>planner.assemble</td><td>T4</td></tr>
  <tr><td class="n">R1.4</td><td>Cadence compliance computed per class per month</td>
      <td class="n">S6.1.3</td><td>stated</td><td>planner.cadence, stored not shown</td><td>T4</td></tr>

  <tr><td class="n">R2.1</td><td>Stops of a day ordered to minimise travel</td>
      <td class="n">E1</td><td>stated</td><td>planner.sequence</td><td>T4</td></tr>
  <tr><td class="n">R2.2</td><td>A travel duration matrix between geocoded stops</td>
      <td class="n">none</td><td><b>derived</b>: R2.1 is not computable without one</td><td>osrm adapter</td><td>T4</td></tr>
  <tr><td class="n">R2.3</td><td>A working day expressed in minutes, and a dwell time per visit</td>
      <td class="n">none</td><td><b>derived</b>: injection needs slack, slack needs a budget</td><td>config</td><td>T4</td></tr>

  <tr><td class="n">R3.1</td><td>Prospects filtered by segment priority and distance to the active route</td>
      <td class="n">E1, S6.1.4</td><td>stated</td><td>planner.inject</td><td>T4</td></tr>
  <tr><td class="n">R3.2</td><td>Each injection card carries its reason: segment, distance, known signal</td>
      <td class="n">S6.1.4</td><td>stated</td><td>planner.inject</td><td>T4</td></tr>
  <tr><td class="n">R3.3</td><td>One tap accept into plan and calendar, one tap decline with optional reason</td>
      <td class="n">S6.1.4</td><td>stated</td><td>pwa.plan, bff.plan</td><td>T4, T5</td></tr>
  <tr><td class="n">R3.4</td><td>Accept and decline both logged; acceptance rate is the adoption signal</td>
      <td class="n">S3.6, S6.1.1</td><td>stated</td><td>bff.plan, audit</td><td>T4</td></tr>
  <tr><td class="n">R3.5</td><td>A prospect universe to inject from, geocoded, deduplicated within the source list. <b>S9.3 also requires deduplication against the client book, so existing resellers are recognised as clients rather than prospects. That is not built and needs its own days.</b></td>
      <td class="n">S9.2, S9.3</td><td><b>derived</b>: see the gap in 1.4</td><td>prospection engine</td><td>T4</td></tr>

  <tr><td class="n">R4.1</td><td>Debrief recorded after the visit, or during it with the counterpart's consent</td>
      <td class="n">E1, S6.2.1</td><td>stated</td><td>voice.capture</td><td>T6</td></tr>
  <tr><td class="n">R4.2</td><td>Transcription is real, not simulated, and streams</td>
      <td class="n">S6.2.1</td><td>stated</td><td>voice.transcribe</td><td>T6</td></tr>
  <tr><td class="n">R4.3</td><td>Note emitted in the locked ProClient field order, closed by a relance</td>
      <td class="n">S6.2.1</td><td>stated</td><td>graph.debrief</td><td>T2</td></tr>
  <tr><td class="n">R4.4</td><td>Only stated information is filled; nothing is invented</td>
      <td class="n">S6.2.1, S11.6</td><td>stated</td><td>graph.debrief verify</td><td>T3</td></tr>
  <tr><td class="n">R4.5</td><td>Spoken product references resolve to real codes against the full catalogue</td>
      <td class="n">S6.2.2</td><td>stated</td><td>adapter.catalogue</td><td>T3</td></tr>
  <tr><td class="n">R4.6</td><td>Account fields grounded in the client book, not in the transcript alone</td>
      <td class="n">S6.2.2</td><td>stated</td><td>adapter.book</td><td>T3</td></tr>
  <tr><td class="n">R4.7</td><td>Note persisted to SharePoint until the write back connector exists</td>
      <td class="n">S6.2.3</td><td>stated</td><td>bff.notes</td><td>T2</td></tr>

  <tr><td class="n">R5.1</td><td>Recap email drafted into the representative's own mailbox</td>
      <td class="n">E1, S6.2.2</td><td>stated</td><td>bff.graph</td><td>T1, T5</td></tr>
  <tr><td class="n">R5.2</td><td>Never sent in the representative's name without the approval</td>
      <td class="n">S6.1.5, S11.6</td><td>stated</td><td>approval ledger, the outbound service</td><td>T1</td></tr>
  <tr><td class="n">R5.3</td><td>Formal professional French, no dash or hyphen characters</td>
      <td class="n">S1.3, S11.1</td><td>stated</td><td>graph draft nodes</td><td>T2</td></tr>

  <tr><td class="n">R6.1</td><td>Order status from the representative's own portfolio, with delivery state</td>
      <td class="n">E1, S6.4.1</td><td>stated</td><td>bff.orders</td><td>T3</td></tr>
  <tr><td class="n">R6.2</td><td>Source of order data is ProClient as the module on SAP</td>
      <td class="n">E3</td><td>stated</td><td>adapter.proclient</td><td>T3</td></tr>
  <tr><td class="n">R6.3</td><td>Reading only; no write toward ProClient in phase one</td>
      <td class="n">S12.4</td><td>stated</td><td>adapter layer</td><td>T8</td></tr>
  <tr><td class="n">R6.4</td><td>No spoken commitment on price, stock, availability or delivery</td>
      <td class="n">S4.4</td><td>stated, and it <b>constrains</b> R6.1</td><td>graph.action</td><td>T3</td></tr>

  <tr><td class="n">R7.1</td><td>Memo to customer service captured with no intermediate questions</td>
      <td class="n">E1, S6.4.1</td><td>stated</td><td>graph.action</td><td>T6</td></tr>
  <tr><td class="n">R7.2</td><td>Order intents route to customer service rather than being actioned</td>
      <td class="n">S10.2</td><td>stated</td><td>graph.action</td><td>T1</td></tr>
  <tr><td class="n">R8.1</td><td>Client email drafted by voice into the mailbox</td>
      <td class="n">E1, S6.4.1</td><td>stated</td><td>graph.action, bff.graph</td><td>T1, T5</td></tr>
  <tr><td class="n">R9.1</td><td>Task capture with French date inference, for example fin de semaine</td>
      <td class="n">E1, S6.4.1</td><td>stated</td><td>graph.action</td><td>T5</td></tr>
  <tr><td class="n">R9.2</td><td>Tasks land in Microsoft 365 natively, not in a local store</td>
      <td class="n">S6.1.2</td><td>stated</td><td>bff.graph</td><td>T5</td></tr>
  <tr><td class="n">R10.1</td><td>Appointments created into Microsoft 365 by voice</td>
      <td class="n">E1, S6.4.1</td><td>stated</td><td>bff.graph</td><td>T5</td></tr>
  <tr><td class="n">R10.2</td><td>Outlook is the calendar of record and changes flow both ways</td>
      <td class="n">S6.1.2</td><td>stated, demonstrated 30 July</td><td>bff.graph sync</td><td>T5</td></tr>
  <tr><td class="n">R11.1</td><td>Ten users in version one</td>
      <td class="n">E1</td><td>stated, see the conflict in 1.4</td><td>sizing</td><td>T7</td></tr>
  <tr><td class="n">R12.1</td><td>Unresolvable requests never dead end; they create a follow up task</td>
      <td class="n">S6.4.1</td><td>stated</td><td>graph.action fallback</td><td>T6</td></tr>
</table>

<h2><span class="num">1.2</span> Excluded, and what the exclusion actually removes</h2>
<table>
  <tr><th style="width:34mm">Excluded by E2</th><th>What comes out</th><th style="width:46mm">What stays in
      anyway, and why</th></tr>
  <tr><td><b>Product catalogue</b></td><td>The lookup and search surface: the tab, family filtering,
      promotions browsing, and the competitor equivalence selling moment.</td>
      <td><b>The catalogue adapter stays.</b> R4.5 requires spoken references to resolve to real codes, and
      that is a data dependency, not a screen. The exclusion is a user interface cut and must be priced as
      one.</td></tr>
  <tr><td><b>Manager cockpit</b></td><td>Dashboard, attrition and whitespace alerts, pre visit briefs, and
      the cadence steering surface.</td>
      <td><b>R1.4 still computes cadence compliance</b> and stores it. Nothing displays it in version one.
      Removing the computation as well would make the cockpit a rebuild rather than an addition.</td></tr>
  <tr><td><b>Voice receptionist</b></td><td>Inbound capture, telephony, forwarding, per representative
      numbers, call notes.</td>
      <td>Nothing. This one is cleanly separable, which is why it sits on its own branch. The representative
      registry it needs is not built in version one.</td></tr>
</table>

<h2><span class="num">1.3</span> Requirements no source states, that must still be built and priced</h2>
<p>These are derived. Each is load bearing, none appears in E1, and pricing that omits them prices a
different product. They are listed here so the estimate is auditable rather than optimistic.</p>
<table>
  <tr><th style="width:10mm">Id</th><th>Requirement</th><th style="width:56mm">Derivation</th></tr>
  <tr><td class="n">X1</td><td>Authentication, authorisation and per representative data scoping</td>
      <td>E3 names Microsoft 365; S14.1 names Entra ID B2B and Conditional Access. Without it R5.1 cannot
      write to a mailbox and R6.1 cannot scope a portfolio.</td></tr>
  <tr><td class="n">X2</td><td>Ingestion and normalisation of the client book and sales extracts</td>
      <td>S16.1 states phase zero runs on the files already provided. Every planner requirement reads that
      data; somebody has to shape it first.</td></tr>
  <tr><td class="n">X3</td><td>French language interface and generated artifacts</td>
      <td>S11.1. The working language of the engagement is English; the product is not.</td></tr>
  <tr><td class="n">X4</td><td>Offline tolerance: morning cache, queued captures, reconciliation</td>
      <td>S11.4. A representative on the road loses coverage; a debrief lost to a coverage hole ends
      adoption.</td></tr>
  <tr><td class="n">X5</td><td>Adapter per source with sample data and a real wiring stub</td>
      <td>S11.5. It is what keeps the product demonstrable while data access is still gated.</td></tr>
  <tr><td class="n">X6</td><td>Onboarding material, one page per representative</td>
      <td>S19.5, for the end of August wider test. Ten users, per R11.1, is that wider population.</td></tr>
  <tr><td class="n">X7</td><td>Approval ledger and audit trail</td>
      <td>S11.6 makes the gate absolute and S14.1 promises audit trails to the IT director. An absolute gate
      with no record is not evidence of anything.</td></tr>
</table>

<h2><span class="num">1.4</span> Conflicts and gaps in the evidence, by use case</h2>
<p>Version one is two use cases, so the evidence problems are grouped by the use case they land on
rather than by whether they are a gap or a conflict. A gap in UC1 delays the planner. The same gap in
deferred scope does not. The grouping is the point.</p>

<h3>Landing on use case one, plan and route the day</h3>
<div class="seam"><div class="t">Material: injection has no stated source of prospects</div>
  E1 requires prospect injection into the route. E2 does not exclude the prospection data engine and E1
  does not include it. The engine is a real workstream in S9: roughly eight hundred thirty COFAQ points
  of sale, the SOCODA declarations, segment discovery through the French national registries by
  activity code, geocoding through the national address base, and mandatory deduplication against the
  client book. <b>Injection without that universe is not implementable.</b> Either the engine is in
  version one and is priced, or version one injects only from the lists already provided and the engine
  is phase two. Ask Rafael which, and do not price the injection line until he answers.</div>
<div class="seam"><div class="t">Material: the deduplication that is required is not the one that is built</div>
  S9.3 makes deduplication against the client book mandatory, because entries on the COFAQ list are
  already active Beta resellers and must be recognised as clients rather than prospects. What R3.5
  implements is deduplication of the source list against itself by identifier, plus a region filter. No
  function in the tree takes both a prospect list and the client book. <b>The failure is the most
  visible one the product can produce</b>: a representative is offered, as a new prospect, a customer
  they invoiced last month.</div>
<div class="seam"><div class="t">Nothing states what makes an account A, B or C</div>
  S3.4 gives the rates, eleven visits a year for A, four for B, two for C, and counts the pilot book by
  class. P6 sells a cadence engine by customer class. <b>No source says what puts an account in one.</b>
  The class arrives on the account from the client book at X2.a and nothing computes it, which is
  correct, because a classification rule invented here would be a commercial decision wearing an
  algorithm. The cadence output inherits whatever the rule is, so it is a question for the framing
  interviews rather than an assumption.</div>
<div class="seam"><div class="t">Two route constraints the optimiser does not model</div>
  WK:217 describes a real day and names the two reasons it looked inefficient: whether the customer was
  free and had accepted a meeting, and the representative having to get back home or to the office. A
  Stop carries an identifier, a kind, a dwell, a geocode and an injection reason, and <b>no time</b>,
  so an appointment the customer fixed is as reorderable as a cold call. And heldKarpOrder returns the
  cheapest open path, so the drive home is uncosted.</div>

<h3>Landing on use case two, debrief the visit by voice</h3>
<div class="seam"><div class="t">The fallback we sold is automated, the one described is manual</div>
  P8 sells a documented SharePoint and Power Automate fallback. The specification describes something
  weaker three times, and the third is explicit: S16.3 calls it a holding pattern, S16.4 the read only
  fallback, and <b>S6.2.3 says the note is delivered for manual paste</b> until the connector concludes.
  R15.2 carries the SharePoint half. The proposal governs, so the automated path is what was sold, and
  during any fallback period K1 moves the wrong way because the representative is retyping.</div>
<div class="seam"><div class="t">Which capture mode is real, from the ride along</div>
  S6.2.1 permits the debrief after the visit or during it with consent, and R4.1 implements both.
  WK:109 is first hand: in Europe the conversation cannot be recorded and the clients would not want it
  anyway. WK:114 gives the mode that works, dictating the previous visit on the drive to the next.
  Nothing in the architecture changes; what changes is what we build for and what we demonstrate.</div>

<h3>Landing on the supporting voice actions of E1 bullets three and four</h3>
<div class="seam"><div class="t">The date parser reads digits and the representative speaks words</div>
  Task capture infers a French due date and matches demain, apres demain, fin de semaine, la semaine
  prochaine, and <span class="mono">dans N jours</span> where N is a digit. A spelled out numeral
  throws. S6.4.1 gives its own example as end of week or in three days, which in French voice is dans
  trois jours. It fails in the right direction, into a follow up task, so it is a gap and not a defect,
  and it is a lookup table of about twenty numerals.</div>
<div class="seam"><div class="t">A phase one workstream in the specification and in no price</div>
  S12.3 states that contact data is fragmented across SAP, ProClient, Outlook and personal phones and
  that <b>a contact reconciliation workstream is part of phase one</b>, with S13.2 naming the canonical
  Contact object. It is in no node, no package and no figure. E1 does not contain it and E outranks S,
  so excluding it is defensible; E2 does not list it either, so it was never decided, only never
  carried.</div>

<h3>Cross cutting, and not attributable to one use case</h3>
<div class="seam"><div class="t">Ten users is not the pilot roster, and now has a size</div>
  E1 says ten users. S4.1 names a pilot of two sector representatives plus a demonstrator. S2.1 counts
  six to seven field representatives. <b>WK:294 puts the whole French team at ten to twelve people</b>,
  so ten users is not a sample of the commercial organisation, it is close to all of it. Onboarding,
  support load and first impression risk all size to ten rather than to two.</div>
<div class="seam"><div class="t">The pre visit briefing, and why this is thinner than it looks</div>
  On the call at T:70 Rafael asked for pre meeting briefings, read out loud, and at T:72 described what
  they would contain. Four hours later E2 excluded the manager cockpit and named pre visit briefs
  inside that exclusion. <b>The apparent collision mostly dissolves at T:73, where he calls it "another
  add on" in the same breath.</b> He asked for it and classified it himself. The written scope governs,
  this design excludes it, and it is still worth a sentence in the reply because P7 sells it.</div>
<div class="seam"><div class="t">Two framings of ProClient, load bearing for R6</div>
  E3 describes ProClient as the CRM and order management module of SAP. S12.3 describes SAP as the
  system of record and ProClient as the reseller facing portal plugged on it, with a separate BI layer.
  P8 characterises it neither way and speaks only of read access then write back. Same estate, two
  framings, and E outranks S. It matters because R6.1 asks for order status with delivery state, and
  which system holds delivery state decides whether one adapter is enough or two.</div>

<div class="gate"><div class="t">What this factoring changes in the estimate</div>
  Forty six requirement nodes across the tree, nine of them resting on a written derivation that no
  source states, one unresolved workstream in the prospection engine, and a user population five times
  the pilot roster. <b>An estimate built from E1's five bullet points alone would miss the nine derived
  items and the engine entirely.</b> That is the difference between a number that survives contact with
  delivery and one that does not.</div>
"""

ARCH = """
<h2><span class="num">2</span> Architecture</h2>
<p>Three pictures before the prose, because the prose is easier to check against a drawing. The first
is the target seen in layers, the second is every flow that crosses a boundary with its direction and
posture, and the third is what the reasoning actually decides, drawn for a reader who is not an
engineer.</p>
""" + f'<div class="gviz"><div class="gt">Target architecture, conceptual</div>{target_conceptual()}</div>' + """
""" + f'<div class="gviz"><div class="gt">System data flows, direction and posture</div>{dataflow()}</div>' + """
""" + f'<div class="gviz"><div class="gt">The two flows, and where they stop</div>{decision_plain()}</div>' + """
<p>Four processes. The split is drawn on two lines: <b>who may hold a credential</b>, and <b>what is
deterministic</b>. The browser holds nothing, the reasoning service decides nothing that touches the
outside world, and the outbound service performs every outbound action behind an approval.</p>
<pre class="code">  Representative phone
        |
  [1] PWA   React, Vite, TypeScript, service worker, IndexedDB queue
        |  https, Entra ID access token
        v
  [2] BFF   Node, Fastify, TypeScript. Session, MSAL on behalf of, Microsoft
            Graph, adapter reads, planner, approval ledger. Stateless.
        |                       |
        |  internal             |  internal
        v                       v
  [3] REASONING                [4] the outbound service
      Python, FastAPI,             Execution substrate. Holds the sending
      LangGraph, Postgres          credentials. Send approved email,
      checkpointer.                memo to customer service, intent route.
      Claude via API.              Every run carries an approval id.
        |
        v
      Adapters   proclient(ro) | bi(ro) | catalogue(ro) | book(ro) | sharepoint(rw)
                 each ships sample data plus a real wiring stub</pre>
<div class="grid2">
  <div class="box"><div class="t">What the BFF may do</div><p>Authenticate, authorise, read adapters,
  run the planner, call the reasoning service, write drafts and tasks into the representative's own
  Microsoft 365 mailbox and calendar through delegated Graph, record approvals. It holds one identity:
  its own Entra application registration, resolved through managed identity.</p></div>
  <div class="box"><div class="t">What the BFF may not do</div><p>Send mail. Post to customer service.
  Write to ProClient. Hold a shared or service credential for any third party. Accept a representative
  identifier from a request body. Those four rules make the security review short.</p></div>
</div>
<h3>Deployment target <span class="ref">Azure, confirmed as Beta infrastructure in Rafael's email</span></h3>
<table>
  <tr><th style="width:34mm">Component</th><th>Azure service</th><th style="width:30mm">Notes</th></tr>
  <tr><td>PWA static bundle</td><td>Static Web Apps or Blob plus Front Door</td>
      <td>No secrets in the bundle</td></tr>
  <tr><td>BFF</td><td>Container Apps</td><td>Scale to zero out of hours</td></tr>
  <tr><td>Reasoning service</td><td>Container Apps</td><td>Internal ingress only</td></tr>
  <tr><td>the outbound service</td><td>Container Apps, dedicated instance</td><td>Retires the shared plan and the
      webhook token workaround</td></tr>
  <tr><td>Graph state, approvals, audit</td><td>Database for PostgreSQL flexible server</td>
      <td>LangGraph checkpointer and the approval ledger</td></tr>
  <tr><td>Secrets</td><td>Key Vault plus managed identity</td><td>No secret in any image or variable</td></tr>
  <tr><td>Route matrix</td><td>Self hosted OSRM container</td><td>Keeps geography inside the boundary</td></tr>
  <tr><td>Telemetry</td><td>Application Insights, Log Analytics</td><td>Latency and approval audit</td></tr>
</table>
"""

# --- 3. ADRs ----------------------------------------------------------------

ADRS = """
<h2><span class="num">3</span> Decisions that are expensive to reverse</h2>
<div class="adr"><div class="h"><span class="id">1</span><span class="t">Progressive web app on React and
  Vite, not a native application</span><span class="v">Accepted</span></div>
  <p>Rafael confirmed on the call that a web application is acceptable and that Yves has already shown
  the interface mockup. A PWA gives installability, a service worker for the offline requirement and one
  codebase. The cost is that iOS Safari governs the audio path, which is the single largest technical
  risk in the build and is priced as such in section 13.</p></div>
<div class="adr"><div class="h"><span class="id">2</span><span class="t">Azure France Central under the
  European Union data boundary</span><span class="v">Accepted</span></div>
  <p>Beta already runs Azure and Entra, E3 for the cloud and P8 for the Microsoft stack; the deck never names Azure on any slide. Hosting there answers the IT director's sovereignty condition
  with the client's own infrastructure rather than ours, removes the Vercel dependency that blocks the
  IT meeting, and makes Entra identity a native fit rather than an integration. The alternative, a French
  sovereign cloud through the infrastructure partner, stays documented but is now the second option, not
  the first.</p></div>
<div class="adr"><div class="h"><span class="id">3</span><span class="t">Reasoning is a separate LangGraph
  service, not logic inside the BFF</span><span class="v">Accepted</span></div>
  <p>Every non trivial reasoning flow is a graph with real nodes, gates and retries, not a single model
  call behind a route. Keeping it out of the BFF gives independent deployability, a checkpointer for
  resumability, and one place where the no fabrication gate lives. Python rather than the TypeScript port,
  because the existing template library is Python and template reuse is worth more than one language
  across the stack.</p>
  <p><b>Why a state machine rather than a chain of calls, stated once because it is the load bearing
  reason.</b> Three version one behaviours are transitions and not instructions: the grounding gate
  routes back to extraction and retries twice before emitting a note with its gap declared, the
  approval gate suspends a run mid flight until a human answers and resumes at the same node, and a
  replayed offline capture must recognise that it has already run. Each needs durable state at every
  step. The same four properties, persisted state, a checkpoint per transition, an append only record
  and a human interrupt that can hold a run indefinitely, are what a system needs before it may take a
  step on its own. Version one takes none: everything outbound waits for a person. But the reasoning
  layer does not have to be rebuilt to change that, which is the point of paying for the graph now.</p></div>
<div class="adr"><div class="h"><span class="id">4</span><span class="t">the outbound service is retained as the execution
  substrate for version one</span><span class="v">Accepted, with exit</span></div>
  <p>It is built, it holds the credentials today, the approval gate tests are written against it, and it
  gives Yves a low code surface for the customer service memo. On Azure with Key Vault and managed
  identity the credential argument weakens, so the exit is recorded now: when Graph sending moves to the
  application registration, the outbound service keeps only the memo path and is reviewed at industrialisation. Do not add
  new logic to it in the meantime.</p></div>
<div class="adr"><div class="h"><span class="id">5</span><span class="t">Exact tour ordering, no solver
  dependency, self hosted matrix</span><span class="v">Accepted</span></div>
  <p>A representative day holds four to eight stops. Held Karp is exact at that size in microseconds, so
  there is no heuristic to tune, no commercial solver to license and no approximation to explain to the
  sponsor. The only real dependency is the travel time matrix, and self hosted OSRM keeps that inside the
  European boundary rather than calling a third party routing API.</p></div>
<div class="adr"><div class="h"><span class="id">6</span><span class="t">Outlook is the calendar of record,
  and the application is never a second one</span><span class="v">Accepted</span></div>
  <p>Demonstrated to the sponsor on 30 July and carried into the design as a hard rule. The plan writes
  into Outlook and reads changes back. We store a plan and a patch list, never a competing schedule. This
  is what keeps the representative from having two places to look, which is the failure that kills
  adoption.</p></div>
"""

# --- 4. planner -------------------------------------------------------------

PLANNER = """
<h2><span class="num">4</span> Planner design <span class="num" style="font-size:8.4px">R1, R2, R3</span></h2>
<p>The planner is pure and deterministic. It is a function of a book snapshot, a prospect snapshot, the
representative configuration and a date. That is what makes it idempotent, and idempotence is what lets
the morning job run twice without producing two different days.</p>
<h3>Cadence debt, the ordering signal</h3>
<pre class="code"><span class="c"># required visits per year by class, from the sponsor's own data</span>
REQUIRED = {"A": 11, "B": 4, "C": 2}

def cadence_debt(account, today):
    <span class="c"># Visits owed to date. Positive means late; the planner sorts on it.</span>
    elapsed = year_fraction(today)              <span class="c"># 0.0 to 1.0</span>
    return REQUIRED[account.klass] * elapsed - account.visits_ytd</pre>
<h3>Week assembly</h3>
<pre class="code">1. candidates = [a for a in book if cadence_debt(a, today) &gt; 0]
2. sort candidates by (cadence_debt desc, days_since_last_visit desc)
3. cluster candidates by geocode into day buckets   <span class="c"># k means, k = working days</span>
4. for each day bucket:
       stops = take(bucket, min_visits_per_day)     <span class="c"># 4 qualified contacts</span>
       order = held_karp(duration_matrix(stops))    <span class="c"># exact, n &lt;= 10</span>
       slack = workday_minutes - (travel(order) + dwell(stops))
5. inject prospects into slack                      <span class="c"># see below</span>
6. emit DayPlan with plan_key</pre>
<h3>Prospect injection, cheapest insertion under two guards</h3>
<pre class="code">def inject(day, prospects, slack):
    for p in rank(prospects):                 <span class="c"># segment priority, distance, signal</span>
        if not cadence_covered(day):          <span class="c"># guard 1: duties first</span>
            break
        delta = cheapest_insertion_cost(day.order, p)
        if delta &lt;= slack:                    <span class="c"># guard 2: fits the day</span>
            day.insert(p, reason=Reason(segment=p.segment,
                                        distance_km=delta_km,
                                        signal=p.signal))
            slack -= delta
    return day</pre>
<p>Guard one is the cadence rule the sponsor cares about; guard two is the travel budget. The exception
the specification calls out, a distant tour with an overnight stay, is expressed as a larger
<span class="mono">workday_minutes</span> for that day rather than as a special case in the injection
logic, because a special case here would not generalise to the next subsidiary.</p>
<h3>Idempotency and user edits</h3>
<pre class="code">plan_key = sha256(book_sha, prospect_sha, rep_id, iso_week, config_version)

<span class="c"># Regeneration never clobbers the representative. Edits are an ordered</span>
<span class="c"># patch list applied over the generated plan, so the same key always</span>
<span class="c"># yields the same base and the same visible day.</span>
DayPlan.render() = apply(patches, generate(plan_key))</pre>
<div class="gate"><div class="t">Why this shape and not a nightly batch that writes a table</div>
  A generated plan plus a patch list is replayable, diffable and explains itself: every stop can answer
  why it is there, which is exactly what the injection card has to show the representative, and exactly
  what K3 needs logged. A table of rows cannot answer that question after the fact.</div>
"""

# --- 5. voice ---------------------------------------------------------------

VOICE = """
<h2><span class="num">5</span> Voice subsystem <span class="num" style="font-size:8.4px">R4, R8, C7</span></h2>
<p>The turn machine lives outside React state, in a plain class behind refs, driven by an explicit
reducer. React batching and the audio element's event ordering do not mix, and the microphone must open
on the audio ended event rather than on a timer. This is the part of the build that decides whether the
field keeps the application after week one.</p>
<pre class="code">states  idle | listening | thinking | speaking | confirm

idle      --TAP-------------&gt; listening      <span class="c"># tap to talk, no wake word</span>
listening --SILENCE(adaptive)-&gt; thinking
listening --CANCEL----------&gt; idle
thinking  --INTENT_OK-------&gt; speaking
thinking  --NEEDS_CONFIRM---&gt; confirm        <span class="c"># any external action</span>
confirm   --APPROVE---------&gt; speaking       <span class="c"># one tap, then the outbound service executes</span>
confirm   --REJECT----------&gt; idle
speaking  --AUDIO_ENDED-----&gt; idle           <span class="c"># ONLY here may the mic reopen</span>
speaking  --BARGE_IN--------&gt; listening      <span class="c"># echo cancellation on</span>

<span class="c"># named constants, tuned in one place, reviewed as a unit</span>
SILENCE_COMPLETE_MS   = 800     <span class="c"># phrase parses as complete</span>
SILENCE_INCOMPLETE_MS = 1500    <span class="c"># specification's upper bound</span></pre>
<h3>Latency budget <span class="ref">proposed targets, instrumented end to end, validated before field
cutover</span></h3>
<table>
  <tr><th>Segment</th><th class="r">Target</th><th>How it is met</th></tr>
  <tr><td>Tap to microphone open</td><td class="r">80 ms</td><td>Stream acquired and warm at mount, not
      on tap</td></tr>
  <tr><td>End of speech detected</td><td class="r">800 to 1500 ms</td><td>Adaptive, per the specification</td></tr>
  <tr><td>First transcript token</td><td class="r">500 ms</td><td>Streaming transcription, not batch</td></tr>
  <tr><td>Intent classified</td><td class="r">400 ms</td><td>Cheap model tier on the classify node only</td></tr>
  <tr><td>First audio out</td><td class="r">0 ms</td><td>Pre cached fixed opener, played while the
      substantive answer generates</td></tr>
  <tr><td>Tap to first audio, end to end</td><td class="r">1.4 s</td><td>The number that gets measured
      in the field</td></tr>
</table>
<div class="seam"><div class="t">The risk this budget carries</div>
  Moving transcription and speech synthesis to European hosted providers, which section 11 requires, can
  spend the whole budget. Instrument the European stack before the field sees it, and keep the
  demonstration stack for internal use only while that is proven. If the European path cannot hold the
  budget, the fallback is text first with voice as the secondary input, and that trade goes to the sponsor
  rather than being absorbed quietly.</div>
"""

# --- 6. graphs --------------------------------------------------------------

GRAPHS = """
<h2><span class="num">6</span> Reasoning graphs</h2>
<p>Two graphs in version one. Both carry a verification gate that can fail the run rather than emit an
unverified artifact, and both checkpoint so a dropped connection resumes instead of restarting.</p>
<h3>graph.debrief <span class="ref">R4, R5, C1, C2, C8</span></h3>
<pre class="code">transcribe -&gt; extract -&gt; resolve_refs -&gt; verify -&gt; draft_email -&gt; gate
                 ^                        |
                 +--------retry (max 2)---+  then escalate to manual paste

class DebriefState(TypedDict):
    visit_id: str; rep_id: str; audio_uri: str
    transcript: str
    note: VisitNote               <span class="c"># locked ProClient field order</span>
    unresolved_refs: list[str]    <span class="c"># spoken product refs with no code</span>
    grounding_errors: list[str]   <span class="c"># any claim not traceable to adapter data</span>
    email_draft: str
    attempts: int</pre>
<p><span class="mono">verify</span> is the node that earns the engagement. It re reads the note against
the adapter payloads and fails any field that asserts a product, price, reference or equivalence that is
not in the retrieved data. A failure returns to <span class="mono">extract</span> with the offending
fields named. After two attempts the note is emitted with those fields stated as missing rather than
guessed, which is the specification's rule expressed as control flow rather than as a prompt.</p>
<h3>graph.action <span class="ref">R6, R7, R8, R9, R10, C3</span></h3>
<pre class="code">classify -&gt; slot_fill -&gt; resolve_entity -&gt; build_action -&gt; confirm -&gt; execute -&gt; log
                |                                             |
                +---- missing slot, one clarifying turn ------+

intents: order_status | service_memo | client_email | task | appointment | manager_message
fallback: unresolvable requests create a follow up task. Nothing dead ends.</pre>
<p><span class="mono">build_action</span> emits a typed action envelope. <span class="mono">execute</span>
never runs without an approval identifier issued by the BFF, and the outbound service rejects a payload that does not carry
one. That is the approval gate as an invariant of the wire format, not a promise in a system prompt.</p>
"""

# --- 7. contracts -----------------------------------------------------------

CONTRACTS = """
<h2><span class="num">7</span> Data contracts and API surface</h2>
<p>One schema definition generates the TypeScript types, the Python models and the JSON schema used by
the structured output call, so the note shape cannot drift between the three services.</p>
<pre class="code">type ClientClass = "A" | "B" | "C";

interface Account {
  id: string; name: string; klass: ClientClass; sector: string;
  repId: string; netSales: number; budget: number;
  address: string; geo: { lat: number; lon: number };
  lastVisitAt: string | null; visitsYtd: number;
}

interface PlanStop {
  id: string;
  kind: "client" | "prospect";
  accountId?: string; prospectId?: string;
  startsAt: string; travelMinutes: number; dwellMinutes: number;
  reason?: { segment: string; distanceKm: number; signal?: string };
  outcome?: "accepted" | "declined"; declineReason?: string;   <span class="c">// feeds K3</span>
}

interface DayPlan {
  repId: string; date: string; planKey: string;
  stops: PlanStop[]; patches: Patch[]; generatedAt: string;
}

<span class="c">// Emitted in this order. Reordering is a regression, not a preference.</span>
interface VisitNote {
  compte: string; interlocuteurEtFonction: string; dateDuJour: string;
  gammesEtProduitsDiscutes: string[]; niveauDInteret: string;
  objectionsSoulevees: string[]; intelligenceConcurrentielle: string;
  etapeDeLOpportunite: string; valeurEstimee: number | null;
  prochaineActionEtDate: { action: string; dueAt: string };
  relance: { canal: "email" | "telephone" | "visite"; delaiJours: number };
  provenance: Record&lt;string, string&gt;;   <span class="c">// field -> adapter row id</span>
}</pre>
<p><span class="mono">provenance</span> is not decoration. Every populated field carries the adapter row
it came from, which is what makes the grounding test mechanical rather than a judgement call, and what lets
the manager trace a figure back to a source row.</p>
<h3>BFF surface</h3>
<table>
  <tr><th style="width:52mm">Endpoint</th><th>Contract</th></tr>
  <tr><td class="mono">POST /api/plan/generate</td><td>Idempotency Key required. Returns the DayPlan for
      the requested week; a repeat call with the same key returns the same plan.</td></tr>
  <tr><td class="mono">GET /api/plan/:date</td><td>Rendered plan, patches applied.</td></tr>
  <tr><td class="mono">PATCH /api/plan/:date/stops/:id</td><td>accept, decline with optional reason, move,
      remove. Appends a patch and logs the outcome for K3.</td></tr>
  <tr><td class="mono">POST /api/visits/:id/debrief</td><td>Multipart audio. Returns a job id; the note
      arrives over the event stream.</td></tr>
  <tr><td class="mono">GET /api/visits/:id/note</td><td>The structured note plus provenance.</td></tr>
  <tr><td class="mono">POST /api/actions/voice</td><td>Audio or text. Returns an action envelope pending
      approval.</td></tr>
  <tr><td class="mono">GET /api/approvals</td><td>Pending approvals for the caller only.</td></tr>
  <tr><td class="mono">POST /api/approvals/:id</td><td>approve or reject. The only path to an external
      action.</td></tr>
  <tr><td class="mono">GET /api/orders</td><td>Order status scoped to the caller's portfolio.</td></tr>
  <tr><td class="mono">POST /api/sync</td><td>Drains the offline queue. Every item carries a client
      generated identifier so a replay is a no operation.</td></tr>
</table>
<p>Every mutating endpoint requires an idempotency key and derives <span class="mono">repId</span> from the
Entra token claims. A representative identifier in a request body is rejected, not honoured. That single
rule is what makes cross representative data leakage a design impossibility rather than a test we hope
passes.</p>
"""

# --- 8. flows ---------------------------------------------------------------

FLOWS = """
<h2><span class="num">8</span> The three flows that carry the product</h2>
<div class="grid2">
  <div class="flow">
    <div class="st"><span class="i">1</span><div><b>Morning plan.</b> Overnight job generates the week per
      representative from the book and prospect snapshots.</div></div>
    <div class="st"><span class="i">2</span><div>Accepted stops write to Outlook through delegated Graph.
      Outlook is the calendar of record.</div></div>
    <div class="st"><span class="i">3</span><div>Device syncs on open: plan, briefs and the account context
      cached to IndexedDB for the day.</div></div>
    <div class="st"><span class="i">4</span><div>Representative accepts or declines each injection with one
      tap. Both outcomes log to K3.</div></div>
    <div class="st"><span class="i">5</span><div>Changes made in Outlook during the day reconcile back on
      the next delta query.</div></div>
  </div>
  <div class="flow">
    <div class="st"><span class="i">1</span><div><b>Visit debrief.</b> Tap to talk after the visit, or
      during it with the counterpart's consent.</div></div>
    <div class="st"><span class="i">2</span><div>Audio uploads, or queues in IndexedDB when there is no
      coverage and drains on reconnection.</div></div>
    <div class="st"><span class="i">3</span><div>graph.debrief transcribes, extracts to the locked field
      order, resolves product references, verifies grounding.</div></div>
    <div class="st"><span class="i">4</span><div>Note lands in SharePoint, recap email lands as a draft in
      the representative's own mailbox.</div></div>
    <div class="st"><span class="i">5</span><div>Evening ritual: representative reviews and sends. The
      system never sends in their name.</div></div>
  </div>
</div>
<div class="flow" style="margin-top:0">
  <div class="st"><span class="i">1</span><div><b>Voice action.</b> Tap, speak, for example a memo to
    customer service or a task for the end of the week.</div></div>
  <div class="st"><span class="i">2</span><div>graph.action classifies the intent, fills the slots, resolves
    the account, and builds a typed action envelope.</div></div>
  <div class="st"><span class="i">3</span><div>BFF issues an approval identifier and shows the one tap
    confirmation with the resolved entity spelled out.</div></div>
  <div class="st"><span class="i">4</span><div>On approval, the outbound service executes with the approval identifier
    attached. Without one it refuses the payload.</div></div>
  <div class="st"><span class="i">5</span><div>Audit row written: actor, approval identifier, payload hash,
    outcome. This is the artifact the IT director will ask to see.</div></div>
</div>
"""

# --- 9. IP ------------------------------------------------------------------

IP = """
<h2><span class="num">9</span> Intellectual property <span class="num" style="font-size:8.4px">Rafael's
  question a</span></h2>
<p>Ownership is not one object, and treating it as one is what makes these negotiations stall. Three
layers, separable in the repository from day one, which is an engineering constraint now rather than a
legal footnote later.</p>
<table>
  <tr><th style="width:38mm">Layer</th><th>Contents</th><th style="width:32mm">Recommended</th></tr>
  <tr><td><b>Beta specific</b></td><td>Client book and sales data, the equivalence dataset, French prompt
      content, the note field order, branding, all derived artifacts.</td><td>Beta owns outright</td></tr>
  <tr><td><b>The delivered product</b></td><td>The PWA, the BFF, the graphs and the workflows as configured
      for Beta.</td><td>Assigned or perpetually licensed to Beta, our choice to make commercially</td></tr>
  <tr><td><b>The platform beneath it</b></td><td>Adapter framework, the voice loop, the approval gate,
      the planner engine, the workflow patterns.</td><td>Bartholdi retains, licensed to Beta for use</td></tr>
</table>
<p>The third row is the one that matters for the group. If the platform layer transfers, every other Beta
subsidiary is a rebuild and the France pilot is not a reference. If it is retained and licensed, the same
engine serves Iberia and Italy and the pilot becomes the asset both sides want it to be. That argument is
easier to make now than after a transfer clause is drafted.</p>
<div class="gate"><div class="t">The commercial point worth restating to Yves</div>
  Ownership and recurring revenue are independent. Beta can own the product and still pay a recurring
  amount for hosting, model tokens, adapter maintenance and the support commitment, because those are
  ongoing costs someone has to carry. Ownership decides who holds the asset; it does not decide who runs
  it.</div>
"""

# --- 10. security -----------------------------------------------------------

SECURITY = """
<h2><span class="num">10</span> Cybersecurity <span class="num" style="font-size:8.4px">Rafael's
  question b</span></h2>
<h3>Identity and least privilege</h3>
<p>Entra ID with authorisation code flow and PKCE in the browser, on behalf of exchange in the BFF, and
Conditional Access applied by Beta's own policy. The delegated Graph scopes are deliberately narrow, and
the omission is the point:</p>
<table>
  <tr><th style="width:44mm">Scope requested</th><th>Why</th></tr>
  <tr><td class="mono">Calendars.ReadWrite</td><td>Write accepted stops, read modifications back</td></tr>
  <tr><td class="mono">Tasks.ReadWrite</td><td>Voice captured tasks with inferred French dates</td></tr>
  <tr><td class="mono">Mail.ReadWrite</td><td>Create drafts in the representative's own mailbox</td></tr>
  <tr><td class="mono">Files.ReadWrite (SharePoint)</td><td>Note holding pattern until write back exists</td></tr>
  <tr><td class="mono">User.Read</td><td>Identity only</td></tr>
  <tr><td><b>Not requested: Mail.Send</b></td><td><b>The application is structurally incapable of sending
      mail as the representative. Drafts only. This is the strongest single answer available to the IT
      director, and it is free.</b></td></tr>
</table>
<h3>Controls</h3>
<ul>
  <li><b>Approval gate as an invariant.</b> Every outbound action requires an approval identifier issued
  server side and bound to the payload hash. the outbound service rejects any payload without one, so the gate cannot be
  bypassed by a bug in the front end.</li>
  <li><b>Tenant and representative isolation.</b> Every read is scoped by the representative identifier
  taken from the token, never from the request. Cross representative access is not a permission check that
  can be forgotten; there is no code path that accepts the alternative.</li>
  <li><b>Credential custody.</b> Key Vault plus managed identity. No secret in an image, an environment
  variable or the browser bundle. The exposed webhook token is rotated before the IT meeting and the
  dedicated outbound service retires the workaround that made it necessary.</li>
  <li><b>Audit.</b> Append only ledger of actor, action type, approval identifier, payload hash, target and
  outcome, retained and queryable. This is the evidence pack for the day ninety conversation as much as it
  is a control.</li>
  <li><b>Data minimisation.</b> Audio is retained only until transcription completes and is then deleted;
  transcripts and notes persist. The prospection engine holds professional entity data only.</li>
  <li><b>Supply chain.</b> Pinned dependencies, container scanning in the pipeline, and a software bill of
  materials per release.</li>
</ul>
"""

# --- 11. sovereignty + model ------------------------------------------------

SOV = """
<h2><span class="num">11</span> Data sovereignty and the model layer
  <span class="num" style="font-size:8.4px">Rafael's question b, continued</span></h2>
<p>The IT director's condition is encryption guarantees and no reliance on United States hosted clouds for
Beta data. Application, orchestration, database, routing and storage are answered by ADR 2: they sit in
Azure France Central under the European Union data boundary, in Beta's own estate. Two components need a
decision that is not ours alone to make.</p>
<div class="grid2">
  <div class="box watch"><span class="tag">Decision one</span><div class="t">Inference residency</div>
    <p>Two credible routes. <b>Claude on Microsoft Foundry</b>, which is billed through the Microsoft
    Marketplace at standard Anthropic rates and keeps the estate inside Azure. Or the <b>Anthropic API with
    the region pinning request parameter</b>, which exists on the first party API and is not available on
    Foundry. <b>Confirm the accepted region values and the Foundry regional availability with the provider
    before this goes in front of the IT director.</b> Do not put a residency claim in the proposal that we
    have not verified in writing.</p></div>
  <div class="box watch"><span class="tag">Decision two</span><div class="t">Speech</div>
    <p>Transcription and speech synthesis must move to European hosted providers, and this is also the
    open cost line in section 12. It carries the latency risk from section 5. Get a quote and a latency
    figure in the same conversation, because a provider that meets residency and misses the budget is not
    a candidate.</p></div>
</div>
<h3>Model selection and rates <span class="ref">rates per million tokens, cached table of 24 June 2026</span></h3>
<table>
  <tr><th style="width:34mm">Node</th><th style="width:30mm">Model</th><th class="r">Input</th>
      <th class="r">Output</th><th>Why</th></tr>
  <tr><td>Note extraction, verification, French drafting</td><td class="mono">claude-opus-5</td>
      <td class="r">5.00</td><td class="r">25.00</td><td>Grounding and French quality carry the
      engagement</td></tr>
  <tr><td>Intent classification, slot filling</td><td class="mono">claude-haiku-4-5</td>
      <td class="r">1.00</td><td class="r">5.00</td><td>Latency sensitive, narrow task</td></tr>
  <tr><td>Fallback tier if cost pressure appears</td><td class="mono">claude-sonnet-5</td>
      <td class="r">3.00</td><td class="r">15.00</td><td>Roughly sixty percent of the Opus line</td></tr>
</table>
<p>Adaptive thinking on, effort set per node rather than globally, and prompt caching on the stable prefix,
which is the system instruction, the note schema and the account context. Cached reads bill at about a
tenth of the input rate, which is what makes the cost model in section 12 land where it does.</p>
"""

# --- 12. run cost -----------------------------------------------------------

COST = """
<h2><span class="num">12</span> Run cost model</h2>
<p>Model spend is computed here rather than asserted, so the figure can be defended line by line and
re run when a volume assumption changes. Volumes come from the specification cadence and Rafael's ten
users. Rates are the published per million token rates in section 11. Amounts are United States dollars;
the proposal is in euros, so apply the rate of the day and say which one you used.</p>
<table>
  <tr><th style="width:32mm">Call</th><th class="r">Cached in</th><th class="r">Fresh in</th>
      <th class="r">Out</th><th class="r">Per call</th><th class="r">Per year</th><th>Volume basis</th></tr>
  <tr><td>Visit debrief</td><td class="r">6,000</td><td class="r">2,000</td><td class="r">1,200</td>
      <td class="r">0.043</td><td class="r">378</td><td>4 visits, 10 users, 220 days</td></tr>
  <tr><td>Day plan</td><td class="r">12,000</td><td class="r">8,000</td><td class="r">3,000</td>
      <td class="r">0.121</td><td class="r">266</td><td>1 per user per day</td></tr>
  <tr><td>Voice action</td><td class="r">4,000</td><td class="r">800</td><td class="r">300</td>
      <td class="r">0.0135</td><td class="r">446</td><td>15 per user per day, assumption</td></tr>
  <tr><td><b>Total model spend</b></td><td class="r"></td><td class="r"></td><td class="r"></td>
      <td class="r"></td><td class="r"><b>1,090</b></td><td><b>About 9 dollars per representative per
      month</b></td></tr>
</table>
<pre class="code"><span class="c"># worked example, one visit debrief, so the arithmetic is checkable</span>
cached  6,000 x $5.00 / 1,000,000 x 0.1  = $0.0030   <span class="c"># cache read ~0.1x input</span>
fresh   2,000 x $5.00 / 1,000,000        = $0.0100
output  1,200 x $25.00 / 1,000,000       = $0.0300
                                   total = $0.0430 per debrief
volume  4 visits x 10 users x 220 days   = 8,800 debriefs per year
year    8,800 x $0.0430                  = $378</pre>
<h3>Sensitivity</h3>
<table>
  <tr><th>Scenario</th><th class="r">Model spend per year</th><th>Read</th></tr>
  <tr><td>Base, as above</td><td class="r">1,090</td><td>Negligible against the engagement</td></tr>
  <tr><td>Volumes three times higher</td><td class="r">3,270</td><td>Still not the cost driver</td></tr>
  <tr><td>Sonnet tier throughout</td><td class="r">about 650</td><td>Model tier is not the lever</td></tr>
  <tr><td>Wider rollout, 60 representatives</td><td class="r">about 6,500</td><td>Scales linearly and
      stays small</td></tr>
</table>
<div class="gate"><div class="t">The finding to put in front of Yves</div>
  <b>Token spend is roughly nine to thirty dollars per representative per month and is not the run cost
  driver.</b> The run line is dominated by transcription and speech, the Azure footprint, and the
  maintenance and support commitment. Price the run on those three and treat model tokens as a small,
  predictable, per seat pass through. That is a much stronger position in front of a CFO than a single
  blended number, and it is the difference between a quote and a cost basis.</div>
<div class="seam"><div class="t">Lines that need a quote before Friday, not an estimate</div>
  European hosted transcription and speech synthesis, per minute and per character. The Azure footprint
  for Container Apps, PostgreSQL flexible server and Front Door at ten users. And the build figure, which
  needs the blended day rate you want to price against; I have deliberately not invented one.</div>
"""

# --- 13. tests, risks, plan -------------------------------------------------

TESTS = """
<h2><span class="num">13</span> Test strategy, build sequence and risk</h2>
<table>
  <tr><th style="width:26mm">Class</th><th>What it proves</th><th style="width:22mm">Covers</th></tr>
  <tr><td><b>T1 approval gate</b></td><td>No path sends, posts or notifies without an approval identifier
      bound to the payload hash. Proven against the workflow, not the front end.</td><td>C3, R5, R7, R8</td></tr>
  <tr><td><b>T2 contract</b></td><td>Notes emit in the locked field order with provenance on every populated
      field, and generated French carries no dash characters.</td><td>C1, C8, C10</td></tr>
  <tr><td><b>T3 grounding</b></td><td>The copilot declines to invent a code, a price or an equivalence and
      states plainly what is missing. Scripted transcript with known unresolvable references.</td>
      <td>C2, R6</td></tr>
  <tr><td><b>T4 planning</b></td><td>A generated week honours cadence, flags late accounts first, injects only
      under both guards, and is byte identical on a second run with the same key. Accept and decline logged.</td>
      <td>R1, R2, R3</td></tr>
  <tr><td><b>T5 Microsoft 365</b></td><td>Accepted stops appear in Outlook, a change made in Outlook reconciles
      back, tasks and appointments created by voice land natively.</td><td>R9, R10, C5</td></tr>
  <tr><td><b>T6 voice</b></td><td>No truncated opener, no cut answer, microphone opens only on audio ended,
      barge in recovers, latency budget met on the target device.</td><td>R4, C7</td></tr>
  <tr><td><b>T7 load</b></td><td>Ten concurrent users is the acceptance bar; the harness runs at one hundred
      to prove the design does not assume ten.</td><td>R11</td></tr>
  <tr><td><b>T8 security</b></td><td>No secret in the bundle, no representative identifier honoured from a body,
      adapters reject writes in phase one, audit row written for every external action.</td><td>C4, C9, C11</td></tr>
  <tr><td><b>T9 offline</b></td><td>Captures made with the radio off queue and drain once, with replay proven to
      be a no operation.</td><td>C6</td></tr>
</table>
<h3>Build sequence</h3>
<table>
  <tr><th style="width:10mm">Step</th><th>Work</th><th style="width:30mm">Gate to pass</th></tr>
  <tr><td class="n">0</td><td>Walking skeleton: PWA shell with Entra login, BFF health, one adapter on sample
      data, one graph, one the outbound service workflow, all deployed to Azure.</td><td>End to end trace visible</td></tr>
  <tr><td class="n">1</td><td>Voice loop hardened against T6 on the representatives' actual phone model,
      before anything else is built on top of it.</td><td>T6 on target device</td></tr>
  <tr><td class="n">2</td><td>Debrief graph, note contract and provenance, SharePoint holding pattern.</td>
      <td>T2, T3</td></tr>
  <tr><td class="n">3</td><td>Planner, OSRM matrix, injection logging, Outlook two way sync.</td><td>T4, T5</td></tr>
  <tr><td class="n">4</td><td>Action graph, approval ledger, the outbound service execution paths, audit.</td><td>T1, T8</td></tr>
  <tr><td class="n">5</td><td>Offline queue, morning cache, load harness, European stack cutover with latency
      instrumented.</td><td>T7, T9, budget held</td></tr>
</table>
<p>Step 1 sits before step 2 deliberately. The first impression is engineered, the sponsor's adoption model
is bottom up through two senior representatives, and a truncated opening sentence in a demonstration costs
more than a month of roadmap.</p>
<h3>Risks that change the design rather than the schedule</h3>
<table>
  <tr><th style="width:36mm">Risk</th><th>Response already in the design</th></tr>
  <tr><td><b>iOS Safari audio.</b> Gesture requirements, echo cancellation and barge in behave differently from
      desktop, and this is the largest technical unknown in the build.</td>
      <td>Step 1 proves it on the real device before anything depends on it. Confirm with Rafael which handsets
      the pilot representatives carry; the answer changes the estimate.</td></tr>
  <tr><td><b>European speech stack misses the latency budget.</b></td>
      <td>Instrumented before field cutover; documented fallback is text first with voice secondary, escalated
      to the sponsor rather than absorbed.</td></tr>
  <tr><td><b>Catalogue excluded but still needed for grounding.</b></td>
      <td>Adapter built, tab not built. Flag to Rafael so the exclusion is understood as a user interface cut,
      not a data cut, because the estimate assumes the adapter is in.</td></tr>
  <tr><td><b>ProClient cannot accept automated notes.</b></td>
      <td>Verified first in the write back spike; SharePoint holding pattern is the standing fallback, so no
      version one dependency exists.</td></tr>
  <tr><td><b>Ten users invites a ten user design.</b></td>
      <td>Stateless BFF, queue backed, no per instance state. Ten is a pricing input, never an architectural
      assumption.</td></tr>
</table>
"""

# --- 14. gate ---------------------------------------------------------------

GATE = """
<h2><span class="num">14</span> Gate against the eight architecture rules</h2>
<table>
  <tr><th style="width:32mm">Rule</th><th>How this design satisfies it</th></tr>
  <tr><td><b>1 Idempotency</b></td><td>Plan generation is a pure function of a key; every mutating endpoint
      requires an idempotency key; the offline queue carries client generated identifiers so a replay is a no
      operation; graphs checkpoint and resume rather than restart.</td></tr>
  <tr><td><b>2 Scalability</b></td><td>Stateless BFF behind a queue, no per instance state, load harness runs at
      one hundred concurrent against a ten user acceptance bar. Ten users is priced, not designed for.</td></tr>
  <tr><td><b>3 Modularity</b></td><td>One adapter per source with sample data plus a real wiring stub; one schema
      generating all three language bindings; the note field order owned in exactly one place.</td></tr>
  <tr><td><b>4 LangGraph first</b></td><td>Both reasoning flows are genuine graphs with extraction, verification,
      bounded retry and escalation, not single model calls behind a route. Checkpointed to Postgres.</td></tr>
  <tr><td><b>5 No bandaids</b></td><td>The overnight tour exception is expressed as a parameter, not a special
      case. Grounding failures fail closed by stating what is missing rather than guessing a replacement.</td></tr>
  <tr><td><b>6 Security</b></td><td>Representative scope derived from token claims only; no Mail.Send scope; the
      approval identifier is an invariant of the wire format; read only toward the client's systems in phase
      one.</td></tr>
  <tr><td><b>7 Operationalisation</b></td><td>Deployed on the client's own Azure from step 0, latency and approval
      audit instrumented, workflows exported as version controlled JSON, every production swap point marked.</td></tr>
  <tr><td><b>8 Microservice</b></td><td>Four independently deployable processes with explicit contracts: the PWA,
      the BFF, the reasoning service and the outbound service.</td></tr>
</table>
<h3>Open questions that need an answer, not an assumption</h3>
<ul>
  <li><b>Which handsets do the pilot representatives carry.</b> iOS and Android differ enough on the audio path
  that the answer moves the estimate. Ask Rafael with the reply.</li>
  <li><b>The blended day rate to price the build against.</b> Not invented here.</li>
  <li><b>The accepted region values for inference residency, and Foundry regional availability</b>, confirmed in
  writing with the provider before any residency claim reaches the IT director.</li>
  <li><b>Working days, two hundred twenty against two hundred fourteen</b>, and the signed one page definition of
  a qualified appointment. K2 cannot be instrumented until that page exists.</li>
  <li><b>Whether the pre visit briefing is truly out.</b> Rafael asked for it out loud on the call and excluded it
  in writing four hours later. The written scope governs and this design excludes it; confirm rather than
  assume.</li>
</ul>
"""

FOOT = """
<div class="foot">
  <b>Basis.</b> Scope is Rafael Zamora Riesco's written cut of 5 August 2026 16:13 CEST, read through Proton
  Bridge, which supersedes the verbal scope of the 13:16 call on the two points noted in section 1. Behaviour,
  data contracts and constraints are the complete project specification version 2.0 of 3 August 2026, prepared
  by Yves Cabanac for Beta France. Model identifiers, per million token rates and the platform availability
  positions in section 11 are taken from the cached Anthropic model table of 24 June 2026 and are flagged there
  for confirmation before they reach the client. Volume assumptions in section 12 are labelled at the point of
  use. Nothing here is inferred from an earlier deliverable of mine, and no price, latency figure or residency
  claim is asserted where I have not shown the basis.<br><br>
  <b>Classification.</b> Confidential, internal working document. Beta France engagement, Bartholdi Labs.
</div>
"""

DOC = (COVER + INTRO + REQS + ARCH + ADRS + PLANNER + VOICE + GRAPHS + CONTRACTS
       + FLOWS + IP + SECURITY + SOV + COST + TESTS + GATE + FOOT)

HTML.write_text(
    '<!doctype html><html lang="en"><head><meta charset="utf-8">'
    "<title>Beta France field sales copilot, engineering design</title>"
    f"<style>{CSS}</style></head><body>{DOC}</body></html>",
    encoding="utf-8")

# --- copy rule check -------------------------------------------------------
# Strip code blocks and mono spans first: identifiers, model ids and operators
# legitimately carry the characters the house copy rule forbids in prose.
text = re.sub(r"<pre class=\"code\">.*?</pre>", " ", DOC, flags=re.S)
text = re.sub(r"<span class=\"mono\">.*?</span>", " ", text, flags=re.S)
text = re.sub(r"<td class=\"mono\">.*?</td>", " ", text, flags=re.S)
text = re.sub(r"<style.*?</style>", " ", text, flags=re.S)
text = htmllib.unescape(re.sub(r"<[^>]+>", " ", text))
bad = [(c, m.start()) for c in "-–—|" for m in re.finditer(re.escape(c), text)]
if bad:
    for c, i in bad:
        print(f"forbidden {c!r} near: ...{text[max(0, i - 80):i + 80].strip()}...")
    sys.exit("copy rule violated")

subprocess.run([
    "google-chrome", "--headless", "--disable-gpu", "--no-sandbox",
    "--no-pdf-header-footer", f"--print-to-pdf={PDF}", HTML.as_uri()],
    check=True, capture_output=True)
print(f"{PDF}  {PDF.stat().st_size / 1024:.0f} KB")
