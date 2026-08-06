#!/usr/bin/env python3
"""Engineering specification for the Beta France field sales copilot.

Written for engineers, not for the sponsor. It restates the product as a build
contract: layers, interfaces, canonical objects, workflows, gates, tests and the
scope boundary that was fixed on the call of 5 August 2026.

Primary sources, in order of authority. Nothing is taken from an earlier
deliverable of mine:

    ~/Downloads/Bartholdi_Labs_Beta_Complete_Specification_EN_v2_20260803.docx
        Version 2.0, August 2026, Yves Cabanac, supersedes version 1.0 of
        2 August 2026. Section numbers cited in the document body.

    ~/live-transcribe/sessions/20260805-131640/transcript.txt
        13:16:45 to 13:29:13 CEST, 5 August 2026, Travis Dayton with Rafael
        Zamora Riesco. Fixes the first version scope for the Friday proposal.
        Line numbers cited in the document body.

    ~/live-transcribe/sessions/20260805-121642/transcript.txt
        12:16:43 to 12:35:08 CEST, 5 August 2026, weekly business development
        call. Confirms the Friday pricing deadline.

Where the specification and the call disagree, the call wins on scope and the
specification wins on behaviour, and the disagreement is printed rather than
silently resolved.

Copy rule: no em dashes, no en dashes, no pipes and no hyphens in my own prose.
Company and product names keep their real form. A checker at the bottom of this
file fails the build if a stray dash reaches the rendered text.
"""
from __future__ import annotations

import html as htmllib
import pathlib
import re
import subprocess
import sys

HERE = pathlib.Path(__file__).parent
HTML = HERE / "beta_engineering.html"
PDF = HERE / "Beta_Engineering_Specification_05Aug2026.pdf"

CSS = """
:root{
  --navy:#16233f; --ink:#232b3d; --grey:#6b7280; --hair:#dfe2e8;
  --bronze:#8a6234; --green:#2f6b4f; --amber:#8a6a2f; --red:#8c3b32;
  --off:#f6f7f9; --band:#eef1f5;
  --serif:"Instrument Serif",Georgia,serif;
  --sans:"Instrument Sans","Helvetica Neue",Arial,sans-serif;
  --mono:"JetBrains Mono","DejaVu Sans Mono",monospace;
}
*{box-sizing:border-box}
html,body{margin:0}
@page{size:A4;margin:14mm 13mm 14mm 13mm}
body{font-family:var(--sans);color:var(--ink);font-size:10.2px;line-height:1.52;
  -webkit-font-smoothing:antialiased}
p{margin:0 0 6px}

.cover{border-bottom:2.5px solid var(--bronze);padding-bottom:9px;margin-bottom:12px}
.kick{font-size:7.6px;letter-spacing:.24em;text-transform:uppercase;color:var(--bronze);
  font-weight:700;margin:0}
h1{font-family:var(--serif);font-weight:400;font-size:33px;line-height:1.03;
  margin:6px 0 5px;color:var(--navy);letter-spacing:-.2px}
.sub{font-size:9.6px;color:var(--grey);margin:0;line-height:1.5}

h2{font-family:var(--sans);font-size:8.6px;letter-spacing:.2em;text-transform:uppercase;
  color:var(--bronze);font-weight:700;margin:12px 0 7px;display:flex;align-items:center;gap:9px;
  break-after:avoid}
h2:after{content:"";flex:1;height:1px;background:var(--hair)}
h3{font-size:10.6px;color:var(--navy);margin:11px 0 4px;font-weight:700;break-after:avoid}
h3 .ref{font-weight:400;font-size:8.2px;color:var(--grey);letter-spacing:.04em}

.lead{font-size:11.2px;line-height:1.55;color:var(--ink)}
.lead b{color:var(--navy)}
b{color:var(--navy)}
.q{font-size:9.4px;color:var(--grey);font-style:italic}

.grid2{display:grid;grid-template-columns:1fr 1fr;gap:9px}
.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:9px}
.grid4{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}

.box{border:1px solid var(--hair);padding:8px 10px 9px;background:#fff;break-inside:avoid}
.box.on{border-left:3px solid var(--green)}
.box.off{border-left:3px solid var(--red);background:var(--off)}
.box.watch{border-left:3px solid var(--amber)}
.box .t{font-size:9.6px;font-weight:700;color:var(--navy);margin-bottom:3px}
.box p{margin:0;font-size:9.2px;line-height:1.45}
.box .tag{font-size:6.8px;letter-spacing:.12em;text-transform:uppercase;font-weight:700;
  color:var(--grey);display:block;margin-bottom:2px}

table{width:100%;border-collapse:collapse;margin:4px 0 8px;font-size:9.2px}
th{text-align:left;font-size:7.2px;letter-spacing:.14em;text-transform:uppercase;
  color:var(--grey);font-weight:700;border-bottom:1px solid var(--navy);padding:0 8px 3px 0;
  vertical-align:bottom}
td{padding:4.5px 8px 4.5px 0;border-bottom:1px solid var(--hair);vertical-align:top;
  line-height:1.42}
td.n{font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--navy);font-weight:700}
tr{break-inside:avoid}
.mono{font-family:var(--mono);font-size:8.4px;color:var(--navy)}

.stack{border:1px solid var(--hair);background:var(--off);padding:9px;margin:2px 0 8px}
.layer{display:grid;grid-template-columns:26mm 1fr;gap:9px;align-items:start;
  background:#fff;border:1px solid var(--hair);border-left:3px solid var(--navy);
  padding:6px 9px;margin-bottom:5px;break-inside:avoid}
.layer:last-child{margin-bottom:0}
.layer .nm{font-size:9.4px;font-weight:700;color:var(--navy);line-height:1.3}
.layer .nm span{display:block;font-size:7px;letter-spacing:.12em;text-transform:uppercase;
  color:var(--bronze);font-weight:700;margin-top:2px}
.layer .bd{font-size:9.1px;line-height:1.45}
.layer.eu{border-left-color:var(--green)}
.layer.us{border-left-color:var(--amber)}

ul{margin:0 0 8px;padding-left:15px}
li{margin-bottom:3px;line-height:1.44}
ol{margin:0 0 8px;padding-left:16px}
ol li{margin-bottom:4px}

.rule{border:none;border-top:1px solid var(--hair);margin:11px 0}
.foot{border-top:1px solid var(--navy);padding-top:6px;break-inside:avoid;margin-top:12px;font-size:8.2px;
  color:var(--grey);line-height:1.45}
.foot b{color:var(--navy)}

.kpi{display:grid;grid-template-columns:14mm 1fr;gap:8px;border-top:1px solid var(--hair);
  padding:5px 0;break-inside:avoid}
.kpi .id{font-family:var(--serif);font-size:17px;color:var(--bronze);line-height:1}
.kpi .bd{font-size:9.2px;line-height:1.45}

.seam{background:#fdf8ef;border:1px solid #e8d9bd;border-left:3px solid var(--amber);
  padding:8px 10px;margin:8px 0;font-size:9.2px;line-height:1.46;break-inside:avoid}
.seam .t{font-size:7.2px;letter-spacing:.14em;text-transform:uppercase;font-weight:700;
  color:var(--amber);margin-bottom:3px}
.gate{background:#f1f6f3;border:1px solid #cfe0d6;border-left:3px solid var(--green);
  padding:8px 10px;margin:8px 0;font-size:9.2px;line-height:1.46;break-inside:avoid}
.gate .t{font-size:7.2px;letter-spacing:.14em;text-transform:uppercase;font-weight:700;
  color:var(--green);margin-bottom:3px}
"""

# ----------------------------------------------------------------------------
# 1. Cover, scope boundary, productivity contract
# ----------------------------------------------------------------------------

COVER = """
<div class="cover">
  <p class="kick">Bartholdi Labs, engineering specification</p>
  <h1>Beta France field sales copilot</h1>
  <p class="sub">The build contract for the pilot. Derived from the complete project
  specification version 2.0 of 3 August 2026 and from the scope call of 5 August 2026.
  Sponsor Mathias Haudebert, Country Manager Beta France. Engagement owner Yves Cabanac.
  Engineering owner Travis Dayton.<br>
  Issued 5 August 2026. Proposal to the client Friday 7 August 2026.</p>
</div>
"""

INTRO = """
<p class="lead">Beta France sells roughly eighteen thousand references through distribution with
six to seven representatives holding territories of about fifteen departments each. The engagement
buys back selling time and spends it on prospection. <b>The engineering target is two hours
returned per representative per working day</b>, decomposed into five instrumented levers so the
result is attributable rather than asserted. Everything in this document exists to serve that
number or to survive the gates that stand in front of it.</p>
"""

SCOPE = """
<h2>Scope boundary fixed on 5 August</h2>
<p>The specification defines three product lines on one platform. Rafael confirmed on the call that
the first version carries one of them. This is the boundary the Friday proposal prices, and it is
narrower than the specification reads.</p>
<div class="grid3">
  <div class="box on"><span class="tag">In, first version</span>
    <div class="t">Rep Daily Loop</div>
    <p>The Progressive Web App the representative uses all day, four tabs, Plan, Visite, Catalogue,
    Suivi. Absorbs former capabilities A to F. This is the two hours.</p></div>
  <div class="box off"><span class="tag">Out, later phase</span>
    <div class="t">Sales Management Cockpit</div>
    <p>Manager layer requested by the sponsor on 30 July. Briefs, attrition and whitespace alerts,
    tender responses, cadence steering. Explicitly excluded from version one.</p></div>
  <div class="box off"><span class="tag">Out, held on a branch</span>
    <div class="t">Inbound Capture</div>
    <p>Voice receptionist for missed calls. Built, on hold pending telephony provisioning,
    sovereignty conformity and data protection sign off. Excluded from version one.</p></div>
</div>
<div class="seam">
  <div class="t">Scope seam to resolve before the proposal goes out</div>
  Rafael asked for <b>pre meeting briefings, read aloud</b>, inside the first version. The
  specification puts brief generation in the cockpit, section 7.2, which is the product line he
  excluded. Version one therefore needs either a thin briefing generator inside the Rep Daily Loop
  reading the client book and the sales extracts already provided, or the cockpit brief workflow
  lifted forward on its own. Priced as the first, since the client book files are already in hand
  and no data access gate applies to them.
</div>
<div class="seam">
  <div class="t">Open input</div>
  Rafael owes a written cut of the eighteen page specification with the required items highlighted.
  It had not arrived when the call was cut short. Until it lands, the required set is what he stated
  out loud: map routing over the visit order, visit preparation, voice capture, and a functional
  product rather than a mockup, because Yves has already shown the interface mockup.
</div>
"""

LEVERS = """
<h2>The productivity contract, five levers</h2>
<p>Each lever is instrumented separately during the pilot. The sum of the central estimates exceeds
two hours, which leaves margin for adoption friction. Note that levers four and five sit in the two
product lines excluded from version one, so version one on its own reaches roughly eighty to one
hundred fifteen minutes unless the thin briefing generator ships with it.</p>
<table>
  <tr><th style="width:9mm">Lever</th><th>Mechanism</th><th style="width:26mm">Daily return</th>
      <th style="width:24mm">Product line</th></tr>
  <tr><td class="n">L1</td><td><b>Visit capture.</b> Voice debrief after each visit generating the
      structured note and the recap email, replacing evening writing.</td>
      <td class="n">30 to 45 min</td><td>Rep Daily Loop</td></tr>
  <tr><td class="n">L2</td><td><b>Planning.</b> Day and week plan with optimised route and Microsoft
      365 synchronisation, replacing manual route building and calendar work.</td>
      <td class="n">30 to 40 min</td><td>Rep Daily Loop</td></tr>
  <tr><td class="n">L3</td><td><b>Correspondence.</b> Drafted client emails, memos to customer
      service and order status checks by voice.</td>
      <td class="n">20 to 30 min</td><td>Rep Daily Loop</td></tr>
  <tr><td class="n">L4</td><td><b>Preparation.</b> The pre visit brief pushed by the management
      layer, replacing improvised account research.</td>
      <td class="n">15 to 20 min</td><td>Cockpit, lifted forward</td></tr>
  <tr><td class="n">L5</td><td><b>Inbound capture.</b> The voice receptionist recovering missed
      calls, once activated.</td>
      <td class="n">10 to 15 min</td><td>Inbound Capture</td></tr>
</table>
<h2>Acceptance instruments</h2>
<div class="kpi"><div class="id">K1</div><div class="bd"><b>Administrative minutes per
  representative per day</b> across the five levers. Target minus one hundred twenty against a
  baseline captured before the pilot starts.</div></div>
<div class="kpi"><div class="id">K2</div><div class="bd"><b>Qualified appointments per
  representative per day.</b> Baseline one to two, target four inside the cadence rules.</div></div>
<div class="kpi"><div class="id">K3</div><div class="bd"><b>Prospect visits per week and new
  accounts opened</b>, including the acceptance rate of proposed prospect injections, which doubles
  as the adoption signal. The Plan tab must log every accept and decline for this to
  exist.</div></div>
<div class="seam"><div class="t">Measurement blocker</div>
  The definition of a qualified appointment and of a qualified contact is not agreed. It must be
  signed off in writing by Mathias Haudebert before any baseline is taken, and it must fix the
  working days figure, which reads two hundred twenty in the sponsor email and two hundred fourteen
  in the tournee planning sheet. Engineering cannot instrument K2 until that page exists.</div>
"""

CADENCE = """
<h2>The cadence model the planner implements</h2>
<p>Class A eleven visits minimum per year, class B four, class C two. Four qualified contacts
minimum per day. The live client book for the two pilot sectors turns this into the planner
constraint set and, more usefully, quantifies the free capacity the prospection engine fills.</p>
<table>
  <tr><th>Pilot sector</th><th style="width:30mm">Representative</th><th class="n">Active</th>
      <th class="n">A</th><th class="n">B</th><th class="n">C</th>
      <th class="n">Visits per year</th><th class="n">Days at four per day</th></tr>
  <tr><td>Rhone Alpes and PACA, automotive</td><td>Frederic Carlini</td><td class="n">63</td>
      <td class="n">28</td><td class="n">12</td><td class="n">23</td><td class="n">402</td>
      <td class="n">101</td></tr>
  <tr><td>Rhone Alpes and PACA, industry</td><td>Sebastien Guine</td><td class="n">80</td>
      <td class="n">29</td><td class="n">13</td><td class="n">38</td><td class="n">447</td>
      <td class="n">112</td></tr>
</table>
<p>Against two hundred twenty working days, each representative holds roughly one hundred days per
year of theoretical prospection capacity once the portfolio cadence is honoured. Fabrice Giordano
is the dedicated demonstrator, a user of visit capture and not a quota holder. The version one
roster is corrected: the sector representatives are Guine and Carlini.</p>
"""

# ----------------------------------------------------------------------------
# 2. Architecture
# ----------------------------------------------------------------------------

ARCH = """
<h2>Architecture, layers and the credential boundary</h2>
<p class="lead">Reasoning and execution are separated on purpose. <b>Claude reasons, the outbound service
executes and holds every credential, and the browser holds none.</b> Every external action passes a
one tap human approval gate. This is what makes the approval gate testable rather than a promise in
prose.</p>
<div class="stack">
  <div class="layer"><div class="nm">Progressive Web App<span>Front end</span></div>
    <div class="bd">Four tabs, mobility first, voice as primary input and text as the fallback in
    noisy environments. Single purpose screens. No fifth bottom tab, new actions are reached
    conversationally. Daily payload cached at morning sync so a coverage hole does not strand the
    representative. Offline captures queue and reconcile on reconnection.</div></div>
  <div class="layer"><div class="nm">Claude, Anthropic API<span>Reasoning</span></div>
    <div class="bd">Natural language understanding, intent classification, grounded retrieval and
    French drafting. Holds no credential and performs no send. Grounding rule is absolute: no
    product, price, reference, stock status, equivalence, promotion or document is ever fabricated,
    and missing data is stated plainly.</div></div>
  <div class="layer"><div class="nm">the outbound service<span>Execution substrate</span></div>
    <div class="bd">Holds the credentials, performs the sends and the writes. Workflows live in the
    dedicated Beta project folder and are exported as version controlled JSON with declared inputs,
    outputs, grounding adapters and marked production swap points, each with a local
    fallback.</div></div>
  <div class="layer"><div class="nm">Data adapters<span>Isolation</span></div>
    <div class="bd">One adapter per source, each shipping sample data plus a real wiring stub, so
    the application stays demonstrable with any live system down. Real data discipline applies to
    representative testing: sample data serves demonstrations, not the pilot.</div></div>
  <div class="layer"><div class="nm">Voice stack<span>Capture and speech</span></div>
    <div class="bd">Transcription and text to speech for the Rep Daily Loop, plus the telephony pair
    for inbound capture on its held branch. Transcription is real through the serverless
    transcription function, not simulated.</div></div>
  <div class="layer"><div class="nm">Microsoft 365<span>Identity and office</span></div>
    <div class="bd">Entra ID for identity and Microsoft Graph for calendar, tasks and mail drafts in
    the representative's own mailbox. Phase one keeps the permission scope personal, which keeps the
    IT surface minimal.</div></div>
</div>
"""

SOVEREIGN = """
<h2>The sovereignty gate, an architecture driver</h2>
<p>The Beta group IT director set two explicit conditions before any data access: guarantees on
encryption, and no reliance on United States hosted clouds for Beta data. This is not a preference
to accommodate later, it decides the hosting of every component that touches client data.</p>
<div class="grid2">
  <div class="box watch"><span class="tag">Demonstration only</span>
    <div class="t">The prototype stack</div>
    <p>Vercel hosting, United States hosted transcription, speech synthesis and telephony. Acceptable
    for demonstrations on sample data or on consented data only. Not acceptable for the pilot, and
    not acceptable for anything carrying Beta client data.</p></div>
  <div class="box on"><span class="tag">Production target</span>
    <div class="t">European by design</div>
    <p>European Union hosted application and orchestration, a dedicated European outbound service at pilot
    go live, European resident inference endpoints for the reasoning layer, and European hosted
    transcription and speech synthesis.</p></div>
</div>
<p>Two coherent hosting options go to the IT architecture meeting, and the decision belongs there.
The <b>Microsoft route</b>, Azure France under the European Union data boundary, coherent with
Beta's existing Microsoft estate and Entra identity. The <b>sovereign route</b>, a French cloud
operator reached through the infrastructure partner. The specification requires only that every
component processing Beta client data runs under European jurisdiction and residency, or carries a
documented Beta data protection sign off as an explicit exception.</p>
<p><b>Neither route is written into the code.</b> All four deployables ship as container images built
from pinned bases, taking configuration from the environment and secrets from the vault at start up,
holding no hostname, region or tenant inside the image. The choice above therefore decides where the
images are scheduled and nothing above the scheduler. Two managed services are the exception and
should be read as the real cost of moving: the Postgres instance and the secret store both need a
named equivalent on the sovereign route, and picking those equivalents is what makes the option
genuinely open rather than nominally open.</p>
<h3>Production swap points <span class="ref">the handover is mechanical because each one is
marked</span></h3>
<ul>
  <li>Recipient and notification locks move from the locked demonstration address to real
  recipients. The lock is enforced server side inside the workflow, not in the browser.</li>
  <li>The sending credential moves to Microsoft Graph.</li>
  <li>Routing moves from the demonstration provider to the self hosted routing engine.</li>
  <li>The voice stack moves to European hosted providers.</li>
  <li>The outbound service moves from the shared plan to the dedicated European host, which also retires the
  webhook token workaround below.</li>
  <li>The ProClient write back connector replaces manual paste.</li>
</ul>
<div class="seam"><div class="t">Recorded workarounds, both with an owner</div>
  The webhook token is stored in node because the current shared the outbound service plan carries no environment
  variables. It resolves on the dedicated host. The exposed token identified earlier is rotated
  before the IT meeting, and that rotation is a precondition of the access conversation, not a
  cleanup task after it.</div>
<div class="seam"><div class="t">Latency risk carried by the sovereignty move</div>
  European hosted voice and inference components must hold the latency budget of the voice
  interaction contract. Instrument the European stack before field cutover, and keep the demonstration stack
  available for internal use while that is proven.</div>
"""

# ----------------------------------------------------------------------------
# 3. Rep Daily Loop, Plan and Visite
# ----------------------------------------------------------------------------

PLAN_TAB = """
<h2>Rep Daily Loop, the Plan tab</h2>
<h3>Planner <span class="ref">specification 6.1.1 and 6.1.3</span></h3>
<p>A daily and weekly calendar of visits built from the client book, the cadence rules and geography,
with an optimised route. The representative can refuse a stop, move an appointment or add one. The
engine generates against the class A, B and C cadence, <b>flags late accounts first</b>, and reports
cadence compliance per class per month. Prospects are injected only when the day's cadence duties
are covered, or when geography makes the marginal cost of a prospect stop near zero, which is the
case on distant tours with overnight stays.</p>
<h3>Microsoft 365 synchronisation <span class="ref">specification 6.1.2, demonstrated to the sponsor
on 30 July</span></h3>
<p>Accepted plans write to the representative's Outlook calendar and modifications flow in both
directions. Tasks and new appointments created by voice land in Microsoft 365 natively. The contract
is explicit and worth repeating to anyone building the front end: <b>the calendar of record is
Outlook, not the application</b>. The application never becomes a second place to look.</p>
<h3>Prospect injection <span class="ref">specification 6.1.4, feeds K3</span></h3>
<p>Prospects come from the prospection data engine, filtered by segment priority and distance to
route. Each injection card carries the reason it was proposed: segment, distance and any known
signal. One tap accepts into the plan and the calendar. One tap declines with an optional reason
that improves targeting. Both outcomes are logged, because the acceptance rate is the adoption
signal and there is no other instrument for it.</p>
<h3>The ritual the design is built around <span class="ref">specification 6.1.5</span></h3>
<p>During the day the representative delegates by voice. In the evening the drafts sit in the
representative's own mailbox for review and send. In the morning the plan proposes the day with
injections to accept. <b>The application never sends in the representative's name without the
gate.</b></p>
"""

VISITE_TAB = """
<h2>Rep Daily Loop, the Visite tab</h2>
<p>The representative selects a client or a prospect, records the debrief after the visit, or during
it with the counterpart's consent, and receives a structured note plus a recap email draft. Only
stated information is filled. Nothing is invented, and that is a test, not a guideline.</p>
<h3>The note contract <span class="ref">locked ProClient field order, specification 6.2.1</span></h3>
<p class="mono">Compte &middot; Interlocuteur et fonction &middot; Date du jour &middot; Gammes et
produits discutes &middot; Niveau d'interet &middot; Objections soulevees &middot; Intelligence
concurrentielle &middot; Etape de l'opportunite &middot; Valeur estimee &middot; Prochaine action et
date</p>
<p>The note closes with a suggested relance carrying a channel and a delay. The field order is
locked because ProClient expects it, so the generator emits it verbatim and any reordering is a
regression.</p>
<h3>Reference resolution <span class="ref">specification 6.2.2</span></h3>
<p>The full catalogue in short and long designations is available to the reasoning layer so spoken
references resolve to real product codes. Client context from the book grounds the account fields.
The recap email draft lands in the representative's mailbox for the evening ritual, never in an
outbox of ours.</p>
<h3>Persistence before the connector exists <span class="ref">specification 6.2.3</span></h3>
<p>Until the ProClient write back connector concludes, the note is delivered for manual paste and
SharePoint is the interim store, so no note is lost and the manager keeps visibility. This is the
standing fallback, not a temporary hack to be revisited: the pilot start is never hostage to the
connector.</p>
<div class="gate"><div class="t">Why this tab is built first</div>
  Adoption is bottom up by design. The sponsor's model is to win the two respected senior
  representatives, Guine and Carlini operating as a binome, and let word of mouth carry the rest.
  The first impression is engineered, which is why the voice loop is hardened before the field sees
  it. A truncated opening sentence in a demonstration costs more than a month of roadmap.</div>
"""

# ----------------------------------------------------------------------------
# 4. Catalogue, Suivi, voice contract
# ----------------------------------------------------------------------------

CAT_TAB = """
<h2>Rep Daily Loop, the Catalogue tab</h2>
<p>At eighteen thousand references, browsing does not scale on a phone in a workshop, a point the
sponsor made explicitly. The tab is therefore reduced to two entries, active promotions and the full
catalogue with family filtering and search, and <b>the primary access path is conversational</b>.
The representative asks, the copilot answers from adapter data with the reference, the designation,
the price where authorised, and the competitor equivalence.</p>
<p>Competitor equivalence against Facom, Wurth, Hazet, KS Tools, Sam Outillage, Stanley and others
is the live selling moment, so grounding is mandatory. Every reference, price and equivalence comes
from adapter data and missing data is stated plainly. The differentiation coaching includes the
European sovereignty angle for defence, naval and public accounts, where it is factually relevant:
Facom has belonged to the American group Stanley Black and Decker for more than fifteen years while
Beta remains European and family owned.</p>
<div class="seam"><div class="t">One dataset, three consumers</div>
  The equivalence dataset covering Facom, USAG, Wurth, Gedore, Wera, KS Tools, Stanley and Hazet is
  a live asset of the engagement and it must have one source of truth. It serves the selling moment
  in this tab, the tender response engine, and the cockpit's competitive briefs. Known gaps are
  recorded rather than papered over: Wurth pricing needs a B2B login, and the Wera coverage gap
  across roughly half the Beta range is itself a commercial opportunity. Coverage sits near eighty
  percent on core hand tools and on the validated top one hundred articles.</div>
"""

SUIVI_TAB = """
<h2>Rep Daily Loop, the Suivi tab</h2>
<p>Guided voice actions on the hardened voice loop. Order status from the representative's portfolio
with delivery state. Memo to customer service with no intermediate questions. Client email drafting
to the mailbox. Task capture with French date inference, for example fin de semaine or dans trois
jours. Appointment creation into Microsoft 365. Message to the manager. <b>Unresolvable requests
never dead end</b>, they create a follow up task so nothing is lost.</p>
<h2>The voice interaction contract</h2>
<p>This is the part that decides whether the field keeps the application after week one, so it is
specified as a state machine rather than as behaviour.</p>
<div class="grid2">
  <div class="box"><div class="t">Turn machine</div>
    <p>Five states, strictly. <span class="mono">idle, speaking, listening, thinking,
    confirm</span>. Tap to talk, no wake word, barge in supported. The microphone opens only on the
    audio ended event, never on a timer.</p></div>
  <div class="box"><div class="t">Latency budget</div>
    <p>Pre cached fixed prompts give zero round trip latency on the openings. Adaptive end of speech
    detection shortens from one and a half seconds to eight tenths of a second on complete phrases.
    Latency is instrumented end to end, not sampled by ear.</p></div>
</div>
<div class="grid2">
  <div class="box"><div class="t">Known defect classes to hold</div>
    <p>No truncated opening sentence. No cut off answers. Silence windows are exposed as named
    constants so they are tuned in one place and reviewed, not scattered through the
    handlers.</p></div>
  <div class="box"><div class="t">Echo and environment</div>
    <p>Echo cancellation on. One handed operation on the road with background noise is the design
    case, and text stays available as the fallback input when the workshop is too
    loud.</p></div>
</div>
<h2>Non functional requirements that bind the build</h2>
<ul>
  <li><b>Language.</b> The interface is French and every field artifact is formal professional
  French. Generated French prose carries no hyphen or dash characters, and the phrase forbidden
  across all Bartholdi Labs deliverables is never used. The working language of the engagement
  itself stays English.</li>
  <li><b>Visual identity.</b> Field documents carry the Beta identity, not the Bartholdi identity.
  Ink navy, Liberty Bronze, patina green and paper off white, Georgia for titles and Calibri for
  body, A4 print ready HTML.</li>
  <li><b>Product safety.</b> The human approval gate is absolute. No path sends an email, submits an
  order or notifies a colleague without an explicit one tap approval. Credentials live server side
  only. Each capability is classified copilot or agent with its approval gate placed explicitly in
  the decisions log.</li>
</ul>
"""

# ----------------------------------------------------------------------------
# 5. Data, systems of record, integration phasing, workflows
# ----------------------------------------------------------------------------

DATA = """
<h2>Canonical objects</h2>
<p>Every adapter ships with sample data and a real wiring stub, and every new object is recorded in
a data contracts delta with its sample behaviour and its real wiring action item.</p>
<table>
  <tr><th style="width:26mm">Object</th><th>Shape and origin</th></tr>
  <tr><td><b>Client</b></td><td>From the class book. Account number, name, class, sector,
      responsible representative, net sales, budget, address and geocode.</td></tr>
  <tr><td><b>Visit and note</b></td><td>In the locked ProClient field order given
      under the Visite tab,
      closed by the suggested relance with channel and delay.</td></tr>
  <tr><td><b>Task</b></td><td>With the inferred due date from French date expressions.</td></tr>
  <tr><td><b>Prospect</b></td><td>From the prospection engine, with source, segment, geocode and
      status.</td></tr>
  <tr><td><b>Call</b></td><td>Inbound capture. Identifiers, timestamps, representative, caller,
      intent, detail, urgency, proposed callback, transcript reference and task.</td></tr>
  <tr><td><b>Contact</b></td><td>The phase one reconciliation object, carrying its source systems
      and merge status.</td></tr>
  <tr><td><b>Equivalence</b></td><td>Competitor reference to Beta reference with confidence and
      provenance.</td></tr>
  <tr><td><b>Brief and alert</b></td><td>Cockpit outputs with their grounding references.</td></tr>
</table>
<p>The representative registry maps identity, mobile, territory, notification channel and, for
inbound capture, the dedicated inbound number. The voice receptionist resolves the representative
from the called number through this registry.</p>
"""

SOR = """
<h2>Systems of record, corrected</h2>
<div class="grid3">
  <div class="box"><div class="t">SAP</div><p>The group ERP and the actual system of record. Not
    reached directly in phase one.</p></div>
  <div class="box"><div class="t">ProClient</div><p>The reseller facing portal plugged on SAP, and
    the field reporting surface. Read only in phase one.</p></div>
  <div class="box"><div class="t">BI layer</div><p>Daily sales analytics. Extracts already provided
    carry line level granularity by product, client, family, zone and year on year.</p></div>
</div>
<div class="seam"><div class="t">Contact fragmentation, a phase one workstream not a footnote</div>
  New contacts entered in ProClient do not flow back to SAP, and representative contacts live partly
  in Outlook and partly on personal phones. The sponsor named this as a pain. Phase one therefore
  carries a canonical contact object matched across SAP extracts, ProClient and Outlook through
  Graph, with the representative confirming every merge. Two open items go to the IT meeting: the
  exact BI estate, since working documents reference it as both Power BI and Tableau, and the
  extract paths.</div>
<h2>Integration phasing</h2>
<div class="grid2">
  <div class="box on"><span class="tag">Phase one</span><div class="t">Read only</div>
    <p>ProClient and BI extracts read only. SharePoint for notes. Microsoft Graph for calendar,
    tasks and mail drafts inside the representative's own mailbox, which keeps the permission scope
    personal and the IT surface minimal.</p></div>
  <div class="box watch"><span class="tag">Phase two</span><div class="t">Write back</div>
    <p>The ProClient write back connector, estimated two to three weeks, scoped and timeboxed
    against the read only fallback. Graph scopes widen as agreed. Verification that ProClient can
    accept automated notes at all is the first task of the spike.</p></div>
</div>
<h2>the outbound service workflows</h2>
<table>
  <tr><th style="width:38mm">Workflow</th><th>Contract</th></tr>
  <tr><td><b>intent route</b></td><td>The spine. Classifies and dispatches every voice
      request.</td></tr>
  <tr><td><b>send approved email</b></td><td>Holds the only sending credential. The demonstration
      recipient lock is enforced server side, inside this workflow.</td></tr>
  <tr><td><b>catalogue query</b></td><td>Grounded lookups against adapter data for the Catalogue
      tab.</td></tr>
  <tr><td><b>reassort assemble</b></td><td>Assembles a reassortment proposal and never
      submits.</td></tr>
  <tr><td><b>voice call capture</b></td><td>Inbound capture, on the held branch.</td></tr>
  <tr><td><b>brief generate</b></td><td>New in version 2. Pre visit briefs. The candidate to lift
      forward into version one for the read aloud briefing Rafael asked for.</td></tr>
  <tr><td><b>alert scan</b></td><td>New in version 2. Attrition and whitespace detection.</td></tr>
</table>
"""

# ----------------------------------------------------------------------------
# 6. Tests, security, risks, critical path
# ----------------------------------------------------------------------------

TESTS = """
<h2>Tests and definition of done</h2>
<p>These are the tests that decide whether a capability is finished. They are written against the
failure modes that actually threaten this product, which are unauthorised sends and invented facts,
not the usual unit coverage.</p>
<table>
  <tr><th style="width:32mm">Test class</th><th>What it proves</th></tr>
  <tr><td><b>Approval gate</b></td><td>Every send and submit path is covered by a test proving no
      external action occurs without explicit approval.</td></tr>
  <tr><td><b>Recipient lock</b></td><td>A payload resolving to a real recipient still reaches only
      the locked demonstration address, proven against the workflow itself. Mandatory and automated
      for inbound capture.</td></tr>
  <tr><td><b>Grounding</b></td><td>The copilot declines to fabricate a code, a price or an
      equivalence, and states plainly when data is missing. The tender engine reports coverage
      honestly on a scripted tender holding references with and without equivalents.</td></tr>
  <tr><td><b>Planning</b></td><td>A generated week respects the cadence rules, flags late accounts
      first, and injects prospects only under the stated conditions. Calendar writes land in Outlook
      and a modification made in Outlook reconciles back. Injection accept and decline are logged
      for K3.</td></tr>
  <tr><td><b>Cockpit</b></td><td>On the provided sales extracts the attrition scan reproduces at
      least the known cases found by hand, a brief for a named anchor account contains only grounded
      statements, and every figure traces to a source row.</td></tr>
  <tr><td><b>Voice acceptance</b></td><td>The turn machine holds under the reported defect
      scenarios. For inbound: answer within two rings, disclosure in the first sentence, correct
      intent classification per scripted call, correct French callback date, compliant note in the
      locked field order, a prohibition test declining price and delivery commitments, a silence
      test ending politely with no empty task, latency under two minutes from hangup to notification
      on three consecutive calls, and rejection with logging of untokened webhook calls.</td></tr>
  <tr><td><b>Regression</b></td><td>New tests pass alongside the existing suite, the state file and
      decisions log are updated, workflow JSON is exported, and the remote is current.</td></tr>
</table>
"""

SECURITY = """
<h2>Security, data protection and the IT meeting</h2>
<p>The IT architecture meeting is the gate to data access, targeted for the window of 27 and 28
August alongside the sponsor's visit to head office. Three inputs are prepared for it: the bilingual
security assurance brief covering least privilege, Entra ID B2B, Conditional Access, a Microsoft
Graph application registration, European Union data residency commitments, audit trails and
offboarding; the sovereignty architecture above; and the priced build and run proposal,
since the IT director conditions access on cost visibility. A written endorsement from Mathias
Haudebert goes with the request. Certification language is framed as alignment, not certification,
until actual status is confirmed.</p>
<div class="grid2">
  <div class="box"><div class="t">Credential hygiene</div><p>Credentials live server side only and
    never in the public browser build. The exposed token is rotated before the meeting. The sponsor's
    personal mobile number used in demonstrations lives only in server side data and platform
    configuration, never in the public bundle, client code, browser logs or committed files, and
    that is verified before any push.</p></div>
  <div class="box"><div class="t">GDPR posture</div><p>Data minimisation. Disclosure to the caller
    in the first sentence for inbound capture. No audio recording. Purposes limited to qualification,
    callback and sales operations. Professional entity data only in the prospection engine. Any
    transfer outside the European Union documented until the sovereign swap completes.</p></div>
</div>
<h2>Explicitly out of scope for the pilot</h2>
<ul>
  <li>Automated outbound calling of any kind.</li>
  <li>Any price, stock, availability or delivery commitment spoken by the voice assistant.</li>
  <li>Voice order taking on the inbound phone channel, and live call transfer.</li>
  <li>Automatic write back into ProClient until the connector spike concludes.</li>
  <li>Aged balance dunning automation and email triage for the Country Manager. Both are real
  sponsor pains and both are recorded as expansion cases, not built.</li>
</ul>
"""

CRITICAL = """
<h2>Risks that change what we build</h2>
<table>
  <tr><th style="width:34mm">Risk</th><th>Mitigation already designed in</th></tr>
  <tr><td><b>Commercial gating.</b> If the proposal or the IT meeting slips, data access slips and
      the pilot start with it.</td><td>Phase zero keeps momentum without access, and the proposal is
      decoupled from architecture finalisation by pricing each hosting option
      separately.</td></tr>
  <tr><td><b>Data quality.</b> ProClient and BI may hold partial data, and contact fragmentation is
      confirmed.</td><td>A phase one data audit focused on what is exploitable, the contact
      reconciliation workstream, and confirmation of BI granularity before the routing case is
      built.</td></tr>
  <tr><td><b>Write back maturity.</b> ProClient's capacity to accept automated notes is
      unverified.</td><td>The spike verifies it first, and the SharePoint holding pattern is the
      standing fallback so nothing downstream depends on the answer.</td></tr>
  <tr><td><b>Adoption.</b> Representatives resist if value is not immediate, and the sponsor
      requires real data in their hands.</td><td>Phase zero limits field exposure to the flawless
      voice loop. Anything data dependent reaches the field only after access.</td></tr>
  <tr><td><b>Sovereignty execution.</b> European hosted voice and inference must match the latency
      budget.</td><td>Latency instrumentation runs on the European stack before field cutover, with
      the demonstration stack retained for internal use.</td></tr>
</table>
<div class="gate"><div class="t">The critical path is commercial, not technical</div>
  The build and run proposal is the key that opens data access. Build at a preferential level under
  NDA in exchange for local business development support, run covering tokens, infrastructure and
  maintenance with options per subsidiary size. It is due to the sponsor inside the agreed window
  and it precedes the IT meeting. Rafael needs the in house engineering cost for Friday because Yves
  also holds a quote from New Now to benchmark against, and asked on the same call what the same work
  costs if we deal with it in house, T:15 and T:19. Behind both sits the direction stated on the weekly
  call of 31 July at WK:442: <b>"do we want to subcontract the beta one or do we believe we can build it
  in house, because today we subcontract the delivery and I do not want to do that anymore, I want the
  margin"</b>, and at WK:443 the same speaker asks for the intellectual property on our side, calling it
  a shift we have to do in the model. The pricing deadline itself is fixed at BD:7, I need to come with
  the pricing for Friday. The engineering estimate is therefore a commercial
  instrument this week, not a planning artifact.</div>
<h2>Dates that are already fixed</h2>
<table>
  <tr><th style="width:34mm">When</th><th>What</th></tr>
  <tr><td class="n">Friday 7 August</td><td>First draft of the proposal to the client, carrying a
      usable functional product rather than a mockup, since Yves has already shown the interface
      mockup. Pricing for build and run included.</td></tr>
  <tr><td class="n">Monday 10 August</td><td>Internal presentation of the proposal work, with a
      checkpoint on where we stand.</td></tr>
  <tr><td class="n">End of August</td><td>Wider test with the remaining representatives at the
      sponsor's initiative, at the commercial meeting. Needs an onboarding one pager per
      representative and a flawless voice loop as the entry experience.</td></tr>
  <tr><td class="n">27 or 28 August</td><td>IT architecture meeting window, the gate to data access.
      Token rotated and security brief finalised before it.</td></tr>
  <tr><td class="n">First week of September</td><td>Requirements interviews with Mathias Haudebert and the pilot representatives, P16, run by Rafael per S4.2,
      covering the cockpit, the after sales scope and the KPI baseline.</td></tr>
  <tr><td class="n">Ninety days after access</td><td>Pilot conclusion and the evidence pack for the
      group, which is the instrument for the conversation with Roberto Ciceri.</td></tr>
</table>
"""

FOOT = """
<div class="foot">
  <b>Basis.</b> Behaviour, architecture, data contracts, tests and dates are taken from the complete
  project specification version 2.0 of 3 August 2026, prepared by Yves Cabanac for Beta France,
  which supersedes version 1.0 of 2 August 2026. The scope boundary of the first version, the read
  aloud briefing request and the Friday deliverable standard are taken from the call of 5 August
  2026, 13:16 to 13:29 CEST, Travis Dayton with Rafael Zamora Riesco, and the Friday pricing
  deadline from the business development call of the same morning. Nothing here is inferred from an
  earlier deliverable of mine. Where the specification and the call disagree, the disagreement is
  printed rather than resolved: the two scope seams under the scope boundary
  and the briefing generator under the outbound service workflows are open, and Rafael's written cut of the required items had not arrived at the time of
  writing.<br><br>
  <b>Classification.</b> Confidential, internal working document. Beta France engagement,
  Bartholdi Labs.
</div>
"""

DOC = (
    "<section>" + COVER + INTRO + SCOPE + LEVERS + CADENCE + "</section>"
    "<section>" + ARCH + SOVEREIGN + "</section>"
    "<section>" + PLAN_TAB + VISITE_TAB + "</section>"
    "<section>" + CAT_TAB + SUIVI_TAB + "</section>"
    "<section>" + DATA + SOR + "</section>"
    "<section>" + TESTS + SECURITY + "</section>"
    "<section>" + CRITICAL + FOOT + "</section>"
)

HTML.write_text(
    '<!doctype html><html lang="en"><head><meta charset="utf-8">'
    "<title>Beta France field sales copilot, engineering specification</title>"
    f"<style>{CSS}</style></head><body>{DOC}</body></html>",
    encoding="utf-8")

# --- copy rule check -------------------------------------------------------
# Strip the style block and the tags, then look for the characters the house
# copy rule forbids. Runs before the render so a stray dash never ships.
text = re.sub(r"<style.*?</style>", "", DOC, flags=re.S)
text = htmllib.unescape(re.sub(r"<[^>]+>", " ", text))
bad = [(c, m.start()) for c in "-–—|" for m in re.finditer(re.escape(c), text)]
if bad:
    for c, i in bad:
        print(f"forbidden {c!r} near: ...{text[max(0, i - 70):i + 70].strip()}...")
    sys.exit("copy rule violated")

subprocess.run([
    "google-chrome", "--headless", "--disable-gpu", "--no-sandbox",
    "--no-pdf-header-footer", f"--print-to-pdf={PDF}", HTML.as_uri()],
    check=True, capture_output=True)
print(f"{PDF}  {PDF.stat().st_size / 1024:.0f} KB")
