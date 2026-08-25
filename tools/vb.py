#!/usr/bin/env python3
"""Views and Beyond: the architecture documentation package for Beta version one.

Method: Views and Beyond, Clements, Bachmann, Bass, Garlan, Ivers, Little, Merson,
Nord and Stafford, "Documenting Software Architectures: Views and Beyond",
second edition, 2010. Three viewtypes, module for static structure, component and
connector for runtime, allocation for the mapping to the environment, plus the
"beyond" part that makes a set of views into a document: roadmap, view template,
system overview, mapping between views, rationale and directory.

The method's discipline, and the reason it beats drawing four diagrams and a
scenario: **views are selected from stakeholders, not from a catalogue.** The
central artifact is a stakeholder and view table with a level of detail in every
cell, and a view nobody needs does not get written. This file refuses to record a
view that no stakeholder needs beyond "none", which is the same rule stated as a
gate.

Everything is grounded in what came before rather than invented alongside it:

  - stakeholders are quoted from the specification and the calls, verbatim
  - each view's rationale points at real rows of Beta.add_decisions
  - each view names the Beta.qaw_scenarios drivers it helps a reader reason about
  - mappings between views must reference views that exist

    python tools/vb.py            # verify
    python tools/vb.py --write    # verify, then write into the lakehouse
"""
from __future__ import annotations

import json
import pathlib
import subprocess
import sys

import pyarrow as pa
import pyarrow.parquet as pq

REPO = pathlib.Path(__file__).resolve().parent.parent
PARQUET = REPO / "artifacts" / "beta_artifacts.parquet"
LAKEHOUSE = "/mnt/projects/Deathstar-Lakehouse/lance/Beta"
EMBEDDER = "/mnt/projects/Deathstar-Lakehouse/etl/bartholdi_embed_cpu.py"
EMBED_PYTHON = "/mnt/projects/dev/hivemind/.venv/bin/python"

PACKAGE_ID = "VB-BETA-V1-20260825"
PACKAGE_DATE = "2026-08-25"
METHOD = "Views and Beyond, Clements et al., 2nd edition 2010"

DETAIL = ("none", "overview only", "moderate detail", "detailed information")

# ------------------------------------------------------------- the stakeholders
# side: client, us, partner, external
STAKEHOLDERS = [
    ("SH01", "Mathias Haudebert", "Country Manager Beta France, engagement sponsor and product "
     "owner counterpart", "client", "S4.2",
     "Mathias Haudebert, Country Manager Beta France, engagement sponsor"),
    ("SH02", "Roberto Ciceri", "PDG and majority shareholder of Gruppo Beta, audience for the "
     "proof of concept results", "client", "S4.2",
     "Roberto Ciceri, PDG and majority shareholder of Gruppo Beta"),
    ("SH03", "Beta group IT director", "Gatekeeper for data access. Requires the priced proposal "
     "and the sovereignty guarantees before opening ProClient and the BI data", "client", "S4.2",
     "gatekeeper for data access"),
    ("SH04", "The Beta DPO", "Runs the data protection impact assessment with us", "client",
     "P9F#page11", "data protection impact assessment run with the Beta DPO"),
    ("SH05", "Sebastien Guine and Frederic Carlini", "The two pilot representatives, industry "
     "and automotive books", "client", "S4.1",
     "Pilot representatives: Sebastien Guine"),
    ("SH06", "Fabrice Giordano", "Dedicated demonstrator, runs accompanied tours and is a user "
     "of visit capture", "client", "S4.1",
     "Fabrice Giordano, dedicated demonstrator"),
    ("SH07", "David Delamer", "Commercial director Beta France, source of the reseller prospect "
     "lists", "client", "S4.2",
     "David Delamer, commercial director Beta France"),
    ("SH08", "Nadine and the customer service team", "Recipients of memos and order intents",
     "client", "S4.2", "Nadine and the customer service team"),
    ("SH09", "Independent sales agents", "External companies carrying the Beta card in Italy and "
     "now Spain. Not Beta employees, and entitled to the same product", "client",
     "C20260817-170739:32", "beta area managers dealing with these agents"),
    ("SH10", "Yves Cabanac", "Engagement owner", "us", "S4.2", "Yves Cabanac, engagement owner"),
    ("SH11", "Rafael Zamora Riesco", "Requirements interviews and KPI collection", "us", "S4.2",
     "requirements interviews with Mathias"),
    ("SH12", "Travis Dayton", "Group CTO, technology authority and security ownership", "us",
     "P9F#page5", "Tech authority and security ownership"),
    ("SH13", "New Now", "Named partner and party to the NDA in the V9 FINAL", "partner",
     "P9F#page5", "Bartholdi Labs | New Now"),
    ("SH14", "The external penetration test team", "Must pass before production data access",
     "external", "P9F#page11",
     "external penetration test planned before production data access"),
    ("SH15", "The Run team", "Fixes, security watch, minor evolutions, against a 24 business "
     "hour response commitment", "us", "P9F#page19",
     "24 business hour response"),
    ("SH16", "The next subsidiary's implementers", "Whoever deploys this for Italy or Iberia "
     "without a rebuild", "client", "P9F#page19",
     "Extension to the other Gruppo Beta subsidiaries on the validated pilot, without a rebuild"),
]

# ------------------------------------------------------------------- the views
V = dict
VIEWS = [
    # ---------------------------------------------------------- module viewtype
    V(id="VW-M1", viewtype="module", style="decomposition",
      name="Decomposition view",
      purpose="What the system is made of, and which unit of work owns each piece.",
      primary_presentation=(
          "apps/native (the two store applications, one source tree)\n"
          "packages/  adapters, planner, prospection\n"
          "services/  bff, reasoning, outbound\n"
          "ops/       packaging, stores, security, compliance, metrics, reversibility, run\n"
          "requirements-graph (the specification, which executes)"),
      element_catalog=(
          "Elements are modules with a declared path and a declared set of exports. "
          "Relation is is-part-of. Properties per module: layer, path on disk, exported "
          "signatures. 41 modules, 123 exports, every one claimed by at least one requirement."),
      context_diagram=(
          "Outside the boundary: ProClient, SAP, Microsoft 365, Power BI, COFAQ and the "
          "business registry, OSRM, the reasoning model, the store review processes."),
      variability=(
          "The reasoning model and the transcription engine are configuration, not code. "
          "Hosting is Option A or Option B without a source change."),
      decisions=["ADD-D01", "ADD-D13", "ADD-D14"],
      drivers=["QAW-010", "QAW-011"]),

    V(id="VW-M2", viewtype="module", style="uses",
      name="Uses view",
      purpose="What breaks when a module changes, and what has to exist before a piece can "
              "be built or tested.",
      primary_presentation=(
          "apps/native uses packages/* and the bff over HTTPS only\n"
          "bff uses graph/*, adapters/*, outbound/*, ops/*\n"
          "graph/* uses adapters/* for grounding and never the reverse\n"
          "adapters/* use nothing inside the system\n"
          "The requirement tree's dependsOn relation is the runtime order over the same set."),
      element_catalog=(
          "Elements are modules. Relation is uses, in the sense of depends correct functioning "
          "on. Incremental subsets are readable straight off this view, which is what makes the "
          "build order in the graph README the same order as the tree's execution trace."),
      context_diagram="Same boundary as VW-M1.",
      variability="None. A uses cycle is a defect rather than an option.",
      decisions=["ADD-D02", "ADD-D13"],
      drivers=["QAW-019"]),

    V(id="VW-M3", viewtype="module", style="layered",
      name="Layered view",
      purpose="Where a credential may live and which layer may act outside the system. This "
              "is the view the IT director and the penetration testers read first.",
      primary_presentation=(
          "native   may hold no credential and perform no outbound action\n"
          "bff      resolves identity per request, holds downstream credentials\n"
          "graph    reasoning; may never hold a credential\n"
          "adapter  isolates every external system; may never hold a credential\n"
          "outbound the only layer permitted to act outside the system\n"
          "ops      packaging, stores, security, metrics, reversibility"),
      element_catalog=(
          "Elements are layers. Relation is allowed to use. The rules are executable: the "
          "requirement gate fails if a function is owned by a layer not permitted to do that "
          "work."),
      context_diagram="The system boundary is the credential boundary. Everything outside it is "
                      "reached only through the adapter or outbound layers.",
      variability="None. This is the constraint, not a choice.",
      decisions=["ADD-D07", "ADD-D08", "ADD-D09", "ADD-D13", "ADD-D16"],
      drivers=["QAW-006", "QAW-013", "QAW-015"]),

    V(id="VW-M4", viewtype="module", style="data model",
      name="Data model view",
      purpose="The canonical objects, so that two adapters cannot disagree about what an "
              "account is.",
      primary_presentation=(
          "account, prospect, product, day_plan, injection_decision, visit_note, sales_order, "
          "approval, audit_row, cadence_compliance, schema_version, isolation_probe"),
      element_catalog=(
          "Elements are the canonical objects and the ledger tables that hold them. Relations "
          "are the foreign keys and the tenant scoping. Every object is asserted canonical by "
          "the adapter registry, so a field that exists in one adapter and not another is a "
          "gate failure rather than a surprise."),
      context_diagram="ProClient and SAP hold the systems of record. This model is the shape we "
                      "read them into, not a second master.",
      variability="Schema version is explicit and checked on boot; today it is version 7.",
      decisions=["ADD-D13", "ADD-D15"],
      drivers=["QAW-012", "QAW-014"]),

    # ------------------------------------------- component and connector viewtype
    V(id="VW-C1", viewtype="component-and-connector", style="client-server",
      name="Request path view",
      purpose="What talks to what while the system is running, and over which connector.",
      primary_presentation=(
          "[native app] --HTTPS, bearer token--> [bff]\n"
          "[bff] --in process--> [reasoning graphs] --HTTPS--> [resident model, EU]\n"
          "[bff] --in process--> [adapters] --HTTPS--> [ProClient | SAP | Graph | Power BI | OSRM]\n"
          "[bff] --in process--> [outbound] --HTTPS--> [mail]\n"
          "[bff] --SQL--> [ledger]   [bff] --file--> [analytical store]"),
      element_catalog=(
          "Components are running things; connectors are the protocols between them. The "
          "native application is a client and holds no server role. Only outbound initiates a "
          "call that leaves the system on the user's behalf, and only behind an approval bound "
          "to its payload."),
      context_diagram="The only inbound connector is HTTPS from the handsets. There is no other "
                      "way in.",
      variability="The reasoning endpoint and the transcription endpoint are configuration. "
                  "Neither may be non European, which is refused at configuration.",
      decisions=["ADD-D01", "ADD-D07", "ADD-D13", "ADD-D16"],
      drivers=["QAW-006", "QAW-009", "QAW-015"]),

    V(id="VW-C2", viewtype="component-and-connector", style="shared data",
      name="Ledger and evidence view",
      purpose="Where state lives, who may write it, and how an action is proved afterwards.",
      primary_presentation=(
          "[bff] --writes--> [ledger: account, visit_note, approval, audit_row, ...]\n"
          "[migrate job] --owns schema--> [ledger]\n"
          "[bff role] cannot create, cannot delete evidence, cannot bypass row level security\n"
          "[analytical store] derived, rebuildable from the ledger"),
      element_catalog=(
          "The repository is the ledger. Three database roles deliberately: the server owns the "
          "data directory, the migration job owns the schema, the application owns neither. An "
          "approval and its audit row are appended in the same transaction as the thing they "
          "approve."),
      context_diagram="The ledger never leaves the European region and never leaves the volume.",
      variability="Single tenant install uses a service in the compose file; for the group it "
                  "becomes a connection string to one shared database.",
      decisions=["ADD-D14", "ADD-D15", "ADD-D16"],
      drivers=["QAW-011", "QAW-012", "QAW-015"]),

    V(id="VW-C3", viewtype="component-and-connector", style="communicating processes",
      name="Offline capture and replay view",
      purpose="What happens to work done where there is no signal, which is where the work "
              "actually happens.",
      primary_presentation=(
          "[capture] --enqueue(idempotency key)--> [device queue, SQLite, survives process death]\n"
          "[connectivity returns] --drain in order--> [bff] --> [ledger + audit row]\n"
          "state is one of stored | queued | sent, and nothing sets sent optimistically\n"
          "[morning sync] --> [day plan cache, stamped with the time it was cached]"),
      element_catalog=(
          "The queue is a durable component on the handset, not a cache. Replay is a no "
          "operation by key. The connector to the back end is the same HTTPS request path as "
          "VW-C1, deferred in time."),
      context_diagram="The device is outside the server boundary and inside the data boundary, "
                      "which is why reversibility has to count it.",
      variability="Queue depth and drain batch size are configuration.",
      decisions=["ADD-D10", "ADD-D11", "ADD-D12", "ADD-D15"],
      drivers=["QAW-001", "QAW-002", "QAW-016"]),

    V(id="VW-C4", viewtype="component-and-connector", style="state based",
      name="Voice turn view",
      purpose="The behaviour a representative actually experiences, and the one place a "
              "millisecond is a requirement.",
      primary_presentation=(
          "idle -> speaking -> listening -> thinking -> confirm -> idle\n"
          "microphone opens only on the audio ended event\n"
          "end of speech: 800 ms after a complete phrase, 1500 ms after a hesitation\n"
          "barge in interrupts playback; echo cancellation is on throughout"),
      element_catalog=(
          "The turn machine is the component; the capture module and the reasoning call are its "
          "collaborators. Latency is instrumented end to end and reaches the screen, because a "
          "budget nobody can see is a budget nobody keeps."),
      context_diagram="The recogniser and the reasoning model are outside the handset and inside "
                      "the European boundary.",
      variability="Thinking is off by default and can be re enabled for a model that needs it. "
                  "Measured here at 4.7 seconds against 39.5.",
      decisions=["ADD-D04", "ADD-D05", "ADD-D06", "ADD-D18"],
      drivers=["QAW-003", "QAW-004", "QAW-018"]),

    # ------------------------------------------------------- allocation viewtype
    V(id="VW-A1", viewtype="allocation", style="deployment",
      name="Deployment view",
      purpose="Where the software runs, which is the question that gates data access.",
      primary_presentation=(
          "Option A, provider hosted: one image on EU infrastructure operated by us\n"
          "Option B, Beta hosted: the same image on infrastructure chosen by group IT, Azure "
          "supported\n"
          "one volume carries the embedded stores; secrets injected at start up from the vault\n"
          "moving between options is a redeploy and a volume copy"),
      element_catalog=(
          "Elements are the image, the volume, the vault and the region. Relation is allocated "
          "to. The identical image digest runs in both options, which is what makes the group "
          "rollout a deployment rather than a purchase."),
      context_diagram="Every processing location is European, and a non European endpoint is "
                      "refused at configuration rather than at runtime.",
      variability="Option A or Option B, decided jointly with group IT in the architecture "
                  "workshop, never imposed.",
      decisions=["ADD-D14", "ADD-D19"],
      drivers=["QAW-009", "QAW-011", "QAW-008"]),

    V(id="VW-A2", viewtype="allocation", style="install",
      name="Install view",
      purpose="How the product reaches a handset, and what of Beta's data then lives there.",
      primary_presentation=(
          "one source tree -> EAS Build -> [Android artefact] and [iOS artefact]\n"
          "Android: internal testing -> production, Google Play\n"
          "iOS: TestFlight -> production, App Store\n"
          "on the device: the token in Keychain or Keystore, the capture queue, the day plan "
          "cache. No credential, no secret."),
      element_catalog=(
          "Elements are the two artefacts and what each installs. A build producing only one "
          "artefact fails. Store review is now on the release path and is the reason a fix is "
          "not always same day."),
      context_diagram="The stores are third parties on the delivery path and neither is inside "
                      "the European boundary for review purposes, which is a distribution fact "
                      "rather than a data processing one.",
      variability="Distribution channel: internal, TestFlight, or public store listing. Whose "
                  "developer accounts is an open decision.",
      decisions=["ADD-D01", "ADD-D08", "ADD-D17"],
      drivers=["QAW-021", "QAW-006", "QAW-012"]),

    V(id="VW-A3", viewtype="allocation", style="work assignment",
      name="Work assignment view",
      purpose="Who builds which part, which is what makes the estimate readable and the "
              "dependencies visible.",
      primary_presentation=(
          "front end, the two use cases on the handset and the native shell\n"
          "back end, the bff, the ledger and the adapters\n"
          "reasoning, the graphs and the extraction contract\n"
          "delivery and governance, acceptance, training, documentation\n"
          "security, identity, the impact assessment, the penetration test gate"),
      element_catalog=(
          "Elements are modules; the relation is assigned to. The audio spike sits with front "
          "end and is the one item that can change the framework decision for everybody else."),
      context_diagram="The external penetration test team and the store review processes are "
                      "outside the team and on the critical path.",
      variability="The resource profile is per package, so a package can move between people "
                  "without moving between modules.",
      decisions=["ADD-D03", "ADD-D17"],
      drivers=["QAW-022"]),

    V(id="VW-A4", viewtype="allocation", style="implementation",
      name="Implementation view",
      purpose="Where each module lives on disk, which is what the requirement gate resolves "
              "against and therefore what breaks when files move.",
      primary_presentation=(
          "apps/native/...        the two store applications\n"
          "apps/mobile/...        the web build, alive until the leadership demo\n"
          "packages/{adapters,planner,prospection}/src/...\n"
          "services/{bff,reasoning,outbound}/src/...\n"
          "ops/{packaging,stores,security,compliance,metrics,reversibility,run}/...\n"
          "requirements-graph/src/modules.ts declares every path above"),
      element_catalog=(
          "Elements are directories; the relation is contains. modules.ts is the single "
          "declaration and the gate reads it and nothing else, which is why a path change is "
          "planned in the tree before it happens in the filesystem."),
      context_diagram="The repository is private under mutual NDA and carries client scope and "
                      "pricing.",
      variability="None worth having. Two declarations of one module is the defect the map "
                  "exists to prevent.",
      decisions=["ADD-D02", "ADD-D03"],
      drivers=["QAW-019"]),
]

# ------------------------------------------ the stakeholder and view table
# The central artifact of the method. detail is an index into DETAIL.
SV = dict
STAKEHOLDER_VIEWS = [
    SV(sh="SH01", view="VW-A1", detail=1, why="The sponsor has to be able to say where it runs "
       "when the CEO asks."),
    SV(sh="SH01", view="VW-C1", detail=1, why="Enough to describe what the product does without "
       "opening a module."),
    SV(sh="SH01", view="VW-A3", detail=2, why="He is the counterpart on scheduling and knows "
       "which of his people are needed when."),
    SV(sh="SH02", view="VW-A1", detail=1, why="Group level interest is sovereignty and whether "
       "the next subsidiary is a deployment."),
    SV(sh="SH02", view="VW-C1", detail=1, why="One diagram, at the day ninety review."),
    SV(sh="SH03", view="VW-A1", detail=3, why="He is the gatekeeper for data access and the "
       "hosting decision is jointly his."),
    SV(sh="SH03", view="VW-C1", detail=3, why="He needs every inbound and outbound connector, "
       "not a summary of them."),
    SV(sh="SH03", view="VW-M3", detail=2, why="Where a credential may live is the question "
       "behind the access he controls."),
    SV(sh="SH03", view="VW-C2", detail=2, why="What is stored, by which role, and what cannot "
       "be deleted."),
    SV(sh="SH03", view="VW-A2", detail=2, why="Two store applications on his estate's handsets "
       "is a device management question."),
    SV(sh="SH04", view="VW-C2", detail=2, why="The impact assessment is about what is stored "
       "and for how long."),
    SV(sh="SH04", view="VW-A1", detail=2, why="Processing location is the first question in the "
       "assessment."),
    SV(sh="SH04", view="VW-C3", detail=2, why="Personal data resting on a handset is data "
       "processing too, and the queue is where it rests."),
    SV(sh="SH05", view="VW-C4", detail=0, why="Representatives need the product to work, not "
       "the architecture. Recorded as none deliberately, because a stakeholder who needs no "
       "view is a finding rather than an omission."),
    SV(sh="SH06", view="VW-C4", detail=1, why="He demonstrates the voice loop on accompanied "
       "tours and gets asked how it works."),
    SV(sh="SH07", view="VW-C1", detail=0, why="The commercial director supplies prospect lists "
       "and consumes outcomes, not structure."),
    SV(sh="SH08", view="VW-C1", detail=1, why="Customer service receives memos and needs to know "
       "what generated them and that a human approved."),
    SV(sh="SH09", view="VW-A2", detail=1, why="Agents are external companies installing a "
       "client's application on their own devices, which is a question they will ask."),
    SV(sh="SH10", view="VW-A3", detail=2, why="The engagement owner staffs it."),
    SV(sh="SH10", view="VW-A1", detail=1, why="Enough to answer the sovereignty question in a "
       "commercial conversation."),
    SV(sh="SH11", view="VW-M1", detail=2, why="Requirements interviews land against modules, "
       "and a requirement that names no module cannot enter the tree."),
    SV(sh="SH11", view="VW-M4", detail=2, why="The canonical objects are the vocabulary the "
       "interviews have to use."),
    SV(sh="SH11", view="VW-C1", detail=2, why="To know which asks are a new connector rather "
       "than a new screen."),
    SV(sh="SH12", view="VW-M3", detail=3, why="Security ownership sits with the CTO and this is "
       "the view that encodes it."),
    SV(sh="SH12", view="VW-C1", detail=3, why="Technology authority over every connector."),
    SV(sh="SH12", view="VW-A1", detail=3, why="The hosting decision and its reversal cost."),
    SV(sh="SH12", view="VW-A4", detail=3, why="The gate resolves against these paths."),
    SV(sh="SH13", view="VW-M1", detail=2, why="A partner building against this needs the module "
       "boundaries before the code."),
    SV(sh="SH13", view="VW-M3", detail=2, why="A partner writing code inside the boundary has "
       "to know which layer may hold a credential."),
    SV(sh="SH13", view="VW-C1", detail=2, why="Which connectors exist, and which are ours to "
       "add to."),
    SV(sh="SH14", view="VW-C1", detail=3, why="An attack surface is a connector list."),
    SV(sh="SH14", view="VW-M3", detail=3, why="The credential rules are what the test tries to "
       "break."),
    SV(sh="SH14", view="VW-A1", detail=3, why="Deployment topology, secrets handling and "
       "environment separation."),
    SV(sh="SH14", view="VW-A2", detail=3, why="Two shipped binaries are two artefacts to pull "
       "apart, which is the point of QAW-006."),
    SV(sh="SH15", view="VW-A1", detail=3, why="The Run team operates it against a 24 business "
       "hour commitment."),
    SV(sh="SH15", view="VW-C2", detail=3, why="Most incidents are state incidents."),
    SV(sh="SH15", view="VW-A4", detail=2, why="A fix starts by finding the file."),
    SV(sh="SH15", view="VW-M2", detail=2, why="A minor evolution against a 24 business hour "
       "commitment is a change plus everything that change breaks, and the uses relation is "
       "the only view that answers the second half."),
    SV(sh="SH13", view="VW-M2", detail=2, why="A partner writing code inside the boundary needs "
       "the uses relation to build and test an incremental subset without standing the whole "
       "system up."),
    SV(sh="SH15", view="VW-C3", detail=2, why="A capture stuck in a queue is a support call "
       "with no server side symptom."),
    SV(sh="SH16", view="VW-A1", detail=3, why="The next subsidiary deploys it, which is the "
       "whole rollout claim."),
    SV(sh="SH16", view="VW-M1", detail=2, why="To know what is generic and what is French."),
    SV(sh="SH16", view="VW-M3", detail=2, why="The same credential rules apply in Italy."),
    SV(sh="SH16", view="VW-A2", detail=2, why="Store distribution differs by country and by "
       "whether the field force is employed or agents."),
]

# ----------------------------------------------------- the beyond: mappings
MAPPINGS = [
    ("MAP1", "VW-M1", "VW-C1", "Module to running component. Most modules are not components: "
     "packages/* compile into the bff process, and only the bff, the reasoning graphs, the "
     "outbound service and the native application are separately running things."),
    ("MAP2", "VW-M1", "VW-A4", "Module to directory. One to one and declared in modules.ts, "
     "which is why the gate can check it and why moving a file is a planned change."),
    ("MAP3", "VW-M3", "VW-C1", "Layer to connector. The layer that owns a function determines "
     "which connectors it may use: adapter and outbound reach outside, native reaches only the "
     "bff, graph reaches neither."),
    ("MAP4", "VW-M4", "VW-C2", "Canonical object to ledger table. Each object has one table and "
     "one tenant scoping rule; an adapter that invents a field fails the canonical assertion."),
    ("MAP5", "VW-C3", "VW-A2", "Queue to installed artefact. The device queue is part of what "
     "the install view puts on a handset, which is why reversibility counts it."),
    ("MAP6", "VW-C2", "VW-A1", "Store to volume. Both embedded stores live on the one volume "
     "the deployment view allocates, which is what makes a move a volume copy."),
    ("MAP7", "VW-A3", "VW-M1", "Work assignment to module. Packages are assigned whole, so a "
     "person moves between packages and never between halves of one."),
]

BEYOND = [
    ("B1", "Documentation roadmap",
     "Twelve views in three viewtypes. Read VW-C1 first for what the system is, then the view "
     "your row of the stakeholder table points at. Nobody needs all twelve, and the table says "
     "so explicitly rather than leaving it to be discovered: of 16 stakeholders, two need "
     "nothing at all and most need two or three views at overview or moderate detail."),
    ("B2", "How a view is documented",
     "Each view carries a primary presentation, an element catalogue with elements, relations "
     "and their properties, a context diagram, a variability guide and a rationale. The "
     "rationale is not written twice: it points at rows of Beta.add_decisions, where the "
     "alternatives considered and why they were rejected already live."),
    ("B3", "System overview",
     "A field sales copilot for the representatives and agents of Beta France. Two use cases in "
     "version one: plan and route the day, and debrief the visit by voice. A native application "
     "on both stores talks to one server side image over a single HTTPS connector; that image "
     "carries the back end for front end, the reasoning graphs, the outbound service and two "
     "embedded stores, and runs unchanged on a managed cloud, on Kubernetes or on a sovereign "
     "host inside the European Union. Every external system sits behind an adapter, no "
     "credential exists on the handset, and no outbound action happens without an approval "
     "bound to its payload."),
    ("B4", "Mapping between views",
     "Seven mappings, held as rows rather than prose so that a reader can follow one element "
     "across viewtypes. The one most often needed is MAP1: most modules are not components, "
     "and confusing the two is how a module diagram gets mistaken for a runtime diagram."),
    ("B5", "Rationale",
     "Held in Beta.add_decisions: 19 design decisions, each with the element it refines, the "
     "alternatives considered, the rationale, and the quality attribute scenarios it addresses. "
     "The workshop those drivers came from is in Beta.qaw_scenarios. Nothing in the views "
     "restates a rationale, because a rationale stated twice drifts."),
    ("B6", "Directory",
     "ProClient, the CRM and order management module of Beta's SAP estate. COFAQ, the reseller "
     "network the prospect universe is drawn from. Cadence, the required visit frequency by "
     "customer class A, B or C. Agent, an external company carrying the Beta card, not a Beta "
     "employee. VRP, the French statute the agent model resembles. Tender, a request for "
     "proposal usually written against the market leader's references. Turn machine, the five "
     "state model of one spoken exchange. Approval, a one tap human confirmation bound to the "
     "exact payload it approves."),
]


# ----------------------------------------------------------------- machinery
def upstream() -> tuple[dict, dict]:
    """Decisions and scenarios come from the tables that produced them."""
    import lancedb

    db = lancedb.connect(LAKEHOUSE)
    dec = {r["decision_id"]: r for r in db.open_table("add_decisions").to_arrow().to_pylist()}
    sce = {r["scenario_id"]: r for r in db.open_table("qaw_scenarios").to_arrow().to_pylist()}
    return dec, sce


def verify(rows: dict, decisions: dict, scenarios: dict) -> list[str]:
    problems = []
    sh_ids = {s[0] for s in STAKEHOLDERS}
    view_ids = {v["id"] for v in VIEWS}

    for sid, name, role, side, uid, quote in STAKEHOLDERS:
        text = rows.get(uid)
        if text is None:
            problems.append(f"{sid}: {uid} is not in the artifact table")
        elif quote not in text:
            problems.append(f"{sid}: {uid} does not contain {quote!r}")

    for v in VIEWS:
        for d in v["decisions"]:
            if d not in decisions:
                problems.append(f"{v['id']}: rationale cites {d}, which is not in Beta.add_decisions")
        for q in v["drivers"]:
            if q not in scenarios:
                problems.append(f"{v['id']}: cites driver {q}, which is not in Beta.qaw_scenarios")

    for sv in STAKEHOLDER_VIEWS:
        if sv["sh"] not in sh_ids:
            problems.append(f"stakeholder/view row names unknown stakeholder {sv['sh']}")
        if sv["view"] not in view_ids:
            problems.append(f"stakeholder/view row names unknown view {sv['view']}")
        if not 0 <= sv["detail"] < len(DETAIL):
            problems.append(f"{sv['sh']}/{sv['view']}: detail level out of range")

    # The method's own economy rule, as a gate: a view nobody needs beyond "none"
    # should not be in the package. Writing it anyway is how documentation grows
    # into something nobody reads.
    needed = {sv["view"] for sv in STAKEHOLDER_VIEWS if sv["detail"] > 0}
    for v in VIEWS:
        if v["id"] not in needed:
            problems.append(f"{v['id']} '{v['name']}': no stakeholder needs it beyond none, so "
                            f"it should not be written")

    for mid, a, b, _ in MAPPINGS:
        for x in (a, b):
            if x not in view_ids:
                problems.append(f"{mid}: maps to {x}, which is not a view")
    return problems


VIEW_SCHEMA = pa.schema([
    ("view_id", pa.string()), ("package_id", pa.string()), ("package_date", pa.string()),
    ("method", pa.string()), ("viewtype", pa.string()), ("style", pa.string()),
    ("name", pa.string()), ("purpose", pa.string()), ("primary_presentation", pa.string()),
    ("element_catalog", pa.string()), ("context_diagram", pa.string()),
    ("variability_guide", pa.string()), ("rationale_decision_ids", pa.list_(pa.string())),
    ("drivers_documented", pa.list_(pa.string())),
    ("stakeholders_needing_it", pa.list_(pa.string())), ("max_detail_needed", pa.string()),
    ("vector", pa.list_(pa.float32())),
])

SV_SCHEMA = pa.schema([
    ("cell_id", pa.string()), ("package_id", pa.string()), ("stakeholder_id", pa.string()),
    ("stakeholder", pa.string()), ("stakeholder_role", pa.string()), ("side", pa.string()),
    ("view_id", pa.string()), ("view_name", pa.string()), ("viewtype", pa.string()),
    ("detail_level", pa.string()), ("detail_rank", pa.int32()), ("why", pa.string()),
    ("stakeholder_evidence_unit_id", pa.string()), ("stakeholder_evidence_quote", pa.string()),
])

BEYOND_SCHEMA = pa.schema([
    ("record_id", pa.string()), ("package_id", pa.string()), ("package_date", pa.string()),
    ("method", pa.string()), ("record_kind", pa.string()), ("title", pa.string()),
    ("body", pa.string()), ("from_view", pa.string()), ("to_view", pa.string()),
])


def build(decisions: dict, scenarios: dict):
    sh = {s[0]: s for s in STAKEHOLDERS}
    vw = {v["id"]: v for v in VIEWS}

    per_view = {}
    for s in STAKEHOLDER_VIEWS:
        if s["detail"] > 0:
            per_view.setdefault(s["view"], []).append((s["sh"], s["detail"]))

    views = []
    for v in VIEWS:
        needs = per_view.get(v["id"], [])
        views.append({
            "view_id": v["id"], "package_id": PACKAGE_ID, "package_date": PACKAGE_DATE,
            "method": METHOD, "viewtype": v["viewtype"], "style": v["style"],
            "name": v["name"], "purpose": v["purpose"],
            "primary_presentation": v["primary_presentation"],
            "element_catalog": v["element_catalog"], "context_diagram": v["context_diagram"],
            "variability_guide": v["variability"],
            "rationale_decision_ids": v["decisions"], "drivers_documented": v["drivers"],
            "stakeholders_needing_it": [sh[x][1] for x, _ in needs],
            "max_detail_needed": DETAIL[max([d for _, d in needs], default=0)],
        })

    cells = []
    for s in STAKEHOLDER_VIEWS:
        st, v = sh[s["sh"]], vw[s["view"]]
        cells.append({
            "cell_id": f"{s['sh']}/{s['view']}", "package_id": PACKAGE_ID,
            "stakeholder_id": s["sh"], "stakeholder": st[1], "stakeholder_role": st[2],
            "side": st[3], "view_id": s["view"], "view_name": v["name"],
            "viewtype": v["viewtype"], "detail_level": DETAIL[s["detail"]],
            "detail_rank": s["detail"], "why": s["why"],
            "stakeholder_evidence_unit_id": st[4], "stakeholder_evidence_quote": st[5],
        })

    beyond = []
    for bid, title, body in BEYOND:
        beyond.append({"record_id": bid, "package_id": PACKAGE_ID, "package_date": PACKAGE_DATE,
                       "method": METHOD, "record_kind": "beyond", "title": title, "body": body,
                       "from_view": "", "to_view": ""})
    for mid, a, b, body in MAPPINGS:
        beyond.append({"record_id": mid, "package_id": PACKAGE_ID, "package_date": PACKAGE_DATE,
                       "method": METHOD, "record_kind": "mapping",
                       "title": f"{vw[a]['name']} to {vw[b]['name']}", "body": body,
                       "from_view": a, "to_view": b})
    return views, cells, beyond


def embed(texts):
    if not pathlib.Path(EMBED_PYTHON).exists():
        return None
    res = subprocess.run([EMBED_PYTHON, EMBEDDER, "--stdio"],
                         input=json.dumps(texts).encode(), capture_output=True, timeout=3600)
    if res.returncode != 0:
        print("embedder failed, writing without vectors")
        return None
    try:
        return json.loads(res.stdout.decode("utf-8"))
    except Exception:
        return None


def write_report(views, cells, beyond) -> None:
    sh = {s[0]: s for s in STAKEHOLDERS}
    vw = {v["id"]: v for v in VIEWS}
    order = [v["id"] for v in VIEWS]
    out = [
        "# Views and Beyond: the Beta version one documentation package",
        "",
        f"Method: **{METHOD}**. Package `{PACKAGE_ID}`, {PACKAGE_DATE}.",
        "",
        "Generated by `tools/vb.py`. Stakeholders are quoted from the artifact table,",
        "rationale points at `Beta.add_decisions` rather than restating it, and a view that no",
        "stakeholder needs beyond \"none\" fails the build. Stored as `Beta.vb_views`,",
        "`Beta.vb_stakeholder_views` and `Beta.vb_beyond`.",
        "",
        "## The stakeholder and view table",
        "",
        "The central artifact of the method: rows are stakeholders, columns are views, and each",
        "cell is how much detail that person actually needs. Empty means none.",
        "",
    ]
    header = "| Stakeholder | " + " | ".join(v.replace("VW-", "") for v in order) + " |"
    out += [header, "| --- | " + " | ".join(["---"] * len(order)) + " |"]
    short = {0: "", 1: "O", 2: "M", 3: "D"}
    by_sh = {}
    for c in cells:
        by_sh.setdefault(c["stakeholder_id"], {})[c["view_id"]] = c["detail_rank"]
    for sid, name, role, side, _u, _q in STAKEHOLDERS:
        row = by_sh.get(sid, {})
        out.append(f"| {name} | " + " | ".join(short[row.get(v, 0)] for v in order) + " |")
    out += ["", "O overview only · M moderate detail · D detailed information", ""]

    out += ["## The views", ""]
    for vt in ("module", "component-and-connector", "allocation"):
        out += [f"### {vt} viewtype", ""]
        for v in [x for x in views if x["viewtype"] == vt]:
            out += [f"#### {v['view_id']}. {v['name']}  ({v['style']} style)", "",
                    f"**Purpose.** {v['purpose']}", "",
                    "**Primary presentation.**", "", "```", v["primary_presentation"], "```", "",
                    f"**Element catalogue.** {v['element_catalog']}", "",
                    f"**Context diagram.** {v['context_diagram']}", "",
                    f"**Variability guide.** {v['variability_guide']}", "",
                    f"**Rationale.** " + ", ".join(f"`{d}`" for d in v["rationale_decision_ids"]),
                    "",
                    f"**Drivers it helps a reader reason about.** " +
                    ", ".join(f"`{d}`" for d in v["drivers_documented"]), "",
                    f"**Needed by.** {', '.join(v['stakeholders_needing_it'])} "
                    f"(deepest: {v['max_detail_needed']})", ""]

    out += ["## Beyond the views", ""]
    for b in [x for x in beyond if x["record_kind"] == "beyond"]:
        out += [f"### {b['record_id']}. {b['title']}", "", b["body"], ""]
    out += ["### Mapping between views", "",
            "| Id | From | To | Correspondence |", "| --- | --- | --- | --- |"]
    for m in [x for x in beyond if x["record_kind"] == "mapping"]:
        out.append(f"| {m['record_id']} | {vw[m['from_view']]['name']} | "
                   f"{vw[m['to_view']]['name']} | {m['body']} |")
    out.append("")
    (REPO / "documents" / "VB_package_20260825.md").write_text("\n".join(out), "utf-8")


def main() -> int:
    rows = {r["unit_id"]: (r["text"] or "")
            for r in pq.read_table(PARQUET, columns=["unit_id", "text"]).to_pylist()}
    decisions, scenarios = upstream()
    problems = verify(rows, decisions, scenarios)
    views, cells, beyond = build(decisions, scenarios)

    print(METHOD)
    print(f"{PACKAGE_ID}, {PACKAGE_DATE}")
    counts = {}
    for v in VIEWS:
        counts[v["viewtype"]] = counts.get(v["viewtype"], 0) + 1
    print(f"  {len(VIEWS)} views: " + ", ".join(f"{k} {v}" for k, v in counts.items()))
    print(f"  {len(STAKEHOLDERS)} stakeholders, {len(STAKEHOLDER_VIEWS)} filled cells of "
          f"{len(STAKEHOLDERS) * len(VIEWS)} possible")
    need_none = [s[1] for s in STAKEHOLDERS
                 if not any(c["stakeholder_id"] == s[0] and c["detail_rank"] > 0 for c in cells)]
    print(f"  stakeholders needing no view at all: {len(need_none)}"
          + (f" ({', '.join(need_none)})" if need_none else ""))
    print(f"  {len(MAPPINGS)} mappings between views, {len(BEYOND)} beyond sections")

    if problems:
        print("\nTHE PACKAGE DOES NOT HOLD TOGETHER")
        for p in problems:
            print("  " + p)
        return 1
    print("\nevery stakeholder quoted verbatim, every rationale a real decision, every view "
          "needed by somebody")

    write_report(views, cells, beyond)
    print("wrote documents/VB_package_20260825.md")

    if "--write" not in sys.argv:
        print("dry run. pass --write to store in the lakehouse")
        return 0

    import lancedb
    vecs = embed([f"{v['name']}. {v['purpose']} {v['element_catalog']}" for v in views])
    for i, v in enumerate(views):
        v["vector"] = [float(x) for x in vecs[i]] if vecs else []

    db = lancedb.connect(LAKEHOUSE)
    existing = set(db.table_names())
    for name, data, schema, key in (
        ("vb_views", views, VIEW_SCHEMA, "view_id"),
        ("vb_stakeholder_views", cells, SV_SCHEMA, "cell_id"),
        ("vb_beyond", beyond, BEYOND_SCHEMA, "record_id"),
    ):
        table = pa.Table.from_pylist(data, schema=schema)
        if name in existing:
            db.open_table(name).merge_insert(key).when_matched_update_all() \
                .when_not_matched_insert_all().execute(table)
            print(f"merged {len(data)} rows into Beta.{name}")
        else:
            db.create_table(name, table)
            print(f"created Beta.{name} with {len(data)} rows")
    return 0


if __name__ == "__main__":
    sys.exit(main())
