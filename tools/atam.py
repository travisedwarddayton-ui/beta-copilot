#!/usr/bin/env python3
"""ATAM: the architecture tradeoff analysis, over the design that preceded it.

Method: Architecture Tradeoff Analysis Method, Kazman, Klein and Clements,
CMU/SEI-2000-TR-004. Nine steps in two phases. Outputs, in the method's own
vocabulary: a utility tree, risks, non risks, sensitivity points, tradeoff
points, and risk themes consolidated back to the business drivers.

The definitions are the method's and are worth stating, because the difference
between the last three is where evaluations usually go soft:

  risk              an architectural decision that may create a future problem
                    for some quality attribute
  non risk          a decision that analysis shows is safe given the stated
                    goals, and recording these is half the value
  sensitivity point a property of one or more elements that is critical to
                    achieving one particular quality attribute response
  tradeoff point    a property that is a sensitivity point for MORE THAN ONE
                    attribute, where improving one worsens another
  risk theme        several risks that reveal one systemic weakness, tied to the
                    business driver it endangers

The last two are gated here rather than asserted: a tradeoff point naming fewer
than two quality attributes is a sensitivity point wearing a better name, and it
fails.

Inputs come from the tables that produced them, not from memory:
  Beta.qaw_scenarios   the scenarios the utility tree is built from
  Beta.add_decisions   the architectural approaches the analysis examines
  Beta.qaw_workshop    the business drivers the risk themes tie back to

One honesty note, the same one as the workshop. ATAM rates each utility tree
leaf on importance to the business and difficulty to achieve. Difficulty is the
architect's call and is owned here. Importance is the decision makers' call and
they were not in the room, so it is derived and labelled, never presented as
theirs.

    python tools/atam.py            # verify
    python tools/atam.py --write    # verify, then write into the lakehouse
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

EVAL_ID = "ATAM-BETA-V1-20260825"
EVAL_DATE = "2026-08-25"
METHOD = "ATAM, Kazman, Klein and Clements, CMU/SEI-2000-TR-004"

STEPS = [
    (1, "Present the ATAM", "Method presented from the technical report. Phase 1 roles held by "
     "the architect.", ""),
    (2, "Present business drivers", "Read from Beta.qaw_workshop, seven drivers, each carrying "
     "the row of the artifact table that states it.", ""),
    (3, "Present the architecture", "Read from Beta.vb_views, twelve views across three "
     "viewtypes, and from the running system.", ""),
    (4, "Identify architectural approaches", "Read from Beta.add_decisions, nineteen decisions "
     "with their alternatives and rationale already recorded.", ""),
    (5, "Generate quality attribute utility tree", "Built from the 25 scenarios of "
     "QAW-BETA-V1-20260825 rather than generated afresh, which is the correct relationship "
     "between the two methods.",
     "Importance is derived rather than voted, and labelled. Difficulty is the architect's "
     "judgement, which is whose judgement it is meant to be."),
    (6, "Analyze architectural approaches", "Every (H,H) leaf analysed against the decisions "
     "that implement it, producing risks, non risks, sensitivity points and tradeoff points.", ""),
    (7, "Brainstorm and prioritize scenarios", "NOT RUN. Phase 2 needs the wider stakeholder "
     "group. The scenario set is the workshop's, which has the same gap.",
     "MATERIAL. Phase 2 is the half that finds what the architect did not think of."),
    (8, "Analyze architectural approaches, second pass", "Not run, for the same reason as step 7.",
     "MATERIAL, and dependent on step 7."),
    (9, "Present results", "This table, the report generated beside it, and the risk themes "
     "tied back to the drivers.", ""),
]

# ---------------------------------------------------------- step 5, the utility
# importance: derived from the business drivers a scenario serves and whether it
#             gates a milestone. Not a decision maker vote.
# difficulty: the architect's judgement, owned.
U = dict
UTILITY = [
    U(scenario="QAW-003", attribute="Performance", refinement="Spoken turn latency",
      importance="H", difficulty="H", drivers=["BD1"],
      why_important="The two hours returned rest on voice capture being usable in a workshop.",
      why_difficult="Unproven on both native platforms. Echo cancellation and adaptive end of "
                    "speech have to hold against engine noise on real hardware."),
    U(scenario="QAW-004", attribute="Performance", refinement="Reasoning round trip",
      importance="H", difficulty="M", drivers=["BD1"],
      why_important="A debrief nobody waits for is a debrief nobody dictates.",
      why_difficult="Solved once and measured, 4.7 seconds against 39.5, but the resident model "
                    "is shared with other work on one card."),
    U(scenario="QAW-001", attribute="Availability", refinement="Capture without connectivity",
      importance="H", difficulty="M", drivers=["BD1", "BD3"],
      why_important="The work happens where there is no signal. A lost note is a lost visit.",
      why_difficult="Durability across process death is straightforward natively and was not "
                    "honestly promisable before."),
    U(scenario="QAW-006", attribute="Security", refinement="No secret in a shipped artefact",
      importance="H", difficulty="M", drivers=["BD4"],
      why_important="Data access is gated on the security framework, and a store binary is a "
                    "file anyone can download.",
      why_difficult="Well trodden with a public client and PKCE, but it is now two artefacts "
                    "and neither has been built yet."),
    U(scenario="QAW-009", attribute="Data sovereignty", refinement="Processing location",
      importance="H", difficulty="M", drivers=["BD4", "BD5"],
      why_important="Named by the IT director as a condition of opening the data.",
      why_difficult="Provable for our own components; procurement facts about a recogniser are "
                    "outside the architecture and can only be refused, not guaranteed."),
    U(scenario="QAW-020", attribute="Interoperability", refinement="ProClient write back",
      importance="H", difficulty="H", drivers=["BD1", "BD4"],
      why_important="The decisive first workstream, and the fallback is what protects the "
                    "pilot date.",
      why_difficult="The connector's acceptance depends on a system we have not seen, and the "
                    "fallback breaks the promise it protects: during it the representative "
                    "pastes by hand."),
    U(scenario="QAW-021", attribute="Deployability", refinement="Two artefacts, one source tree",
      importance="H", difficulty="M", drivers=["BD5"],
      why_important="One codebase is the hard requirement, and the rollout claim rests on it.",
      why_difficult="Mechanically routine once accounts exist. The accounts do not exist."),
    U(scenario="QAW-011", attribute="Modifiability", refinement="Hosting portability",
      importance="H", difficulty="L", drivers=["BD5"],
      why_important="The next subsidiary being a deployment rather than a purchase is the "
                    "group rollout claim.",
      why_difficult="Already true and asserted. One image, one volume."),
    U(scenario="QAW-013", attribute="Veracity", refinement="Refusal to invent",
      importance="H", difficulty="L", drivers=["BD7"],
      why_important="A wrong product code on an order is worse than a missing one, and this is "
                    "what a flagship reference is judged on.",
      why_difficult="Implemented and asserted. The hard part was deciding to fail closed."),
    U(scenario="QAW-015", attribute="Auditability", refinement="Approval binding",
      importance="H", difficulty="L", drivers=["BD7"],
      why_important="Without binding, the approval gate is a button.",
      why_difficult="Implemented and asserted."),
    U(scenario="QAW-008", attribute="Security", refinement="Production access gating",
      importance="H", difficulty="L", drivers=["BD4"],
      why_important="Taking access early is the fastest way to lose it.",
      why_difficult="A pipeline precondition once the report exists."),
    U(scenario="QAW-022", attribute="Scalability", refinement="Beyond the pilot",
      importance="M", difficulty="H", drivers=["BD5", "BD6"],
      why_important="Ten users is most of this organisation and none of the next one.",
      why_difficult="Embedded stores on one volume and one shared resident model have no "
                    "horizontal story, and nothing has been load tested."),
    U(scenario="QAW-012", attribute="Reversibility", refinement="Export in open formats",
      importance="M", difficulty="M", drivers=["BD7"],
      why_important="Contractual, and what lets Beta agree to a reference partnership.",
      why_difficult="Server side is solved. Data resting on ten handsets is new."),
    U(scenario="QAW-017", attribute="Usability", refinement="Agent and employee parity",
      importance="M", difficulty="L", drivers=["BD5"],
      why_important="Italy is the larger domestic market and runs on agents.",
      why_difficult="One codebase makes it true by construction."),
    U(scenario="QAW-002", attribute="Availability", refinement="Plan without connectivity",
      importance="M", difficulty="L", drivers=["BD1"],
      why_important="The first thing a representative does is open the plan.",
      why_difficult="Cache first with a stamped sync time."),
    U(scenario="QAW-018", attribute="Usability", refinement="Honest degradation",
      importance="M", difficulty="M", drivers=["BD7"],
      why_important="A copilot that invents a note is worse than one that admits it could not "
                    "hear.",
      why_difficult="Native adds permission states the web build never had."),
    U(scenario="QAW-019", attribute="Testability", refinement="Requirements carry tests",
      importance="M", difficulty="L", drivers=["BD7"],
      why_important="Sold to the client by name as a property of the system.",
      why_difficult="Already running, 321 assertions, green."),
    U(scenario="QAW-024", attribute="Performance", refinement="Tender response time",
      importance="H", difficulty="H", drivers=["BD3", "BD4"],
      why_important="Raised by the client as a game changer and named in the demo that unlocks "
                    "data access.",
      why_difficult="Outside version one, unpriced, unbuilt, and resting on a catalogue figure "
                    "the proposal contradicts."),
    U(scenario="QAW-025", attribute="Interoperability", refinement="Reseller potential analysis",
      importance="H", difficulty="H", drivers=["BD3", "BD4"],
      why_important="The other half of the demo the client expects on 27 or 28 August.",
      why_difficult="Cockpit work, excluded by the scope email, with no agreed definition of "
                    "potential and no agreed peer set rule."),
]

# ------------------------------------------------------- step 6, the findings
# kind: risk | non-risk | sensitivity | tradeoff
F = dict
FINDINGS = [
    # ------------------------------------------------------------------ risks
    F(id="ATAM-R1", kind="risk", title="The voice contract is unproven and gates a framework choice",
      scenarios=["QAW-003"], approaches=["ADD-D04", "ADD-D01"], attributes=["Performance", "Usability"],
      statement="ADD-D04 is recorded as pending spike. Acoustic echo cancellation, barge in and "
                "adaptive end of speech have never run on either native platform. The framework "
                "decision itself is conditional on that spike, so a late failure does not cost "
                "an audio module, it costs the codebase.",
      consequence="If the spike fails after screens are built, the fallback to Flutter strands "
                  "every TypeScript invariant in packages/ and the front end restarts.",
      mitigation="Run the spike first, before any screen, on both handsets. That ordering is "
                 "already recorded in the decision, and it is the whole mitigation."),

    F(id="ATAM-R2", kind="risk", title="The envelope shown to the client is below its own cost basis",
      scenarios=["QAW-008", "QAW-012", "QAW-019"], approaches=["ADD-D19"],
      attributes=["Security", "Reversibility", "Testability"],
      statement="The V9 FINAL shows an indicative envelope of 28,000 to 34,000 EUR. The package "
                "table totals version one at 163 to 240 person days, which at the floor of the "
                "swept rate band is 81,500 to 120,000. This is a commercial fact with an "
                "architectural consequence.",
      consequence="When an envelope has to be met, the work that gets cut is the work a demo "
                  "does not show. That is precisely the assurance set: the penetration test "
                  "gate, the reversibility export, the requirement gate itself.",
      mitigation="Reconcile the day count before the firm quote, and name the assurance items "
                 "as line items rather than as an implicit part of the build."),

    F(id="ATAM-R3", kind="risk", title="Data access is gated on a demo of features outside version one",
      scenarios=["QAW-024", "QAW-025"], approaches=["ADD-D03"],
      attributes=["Interoperability", "Performance"],
      statement="The client stated that the objective is validation to get access to the data, "
                "and the demo he described is reseller potential analysis and tender matching. "
                "The scope email excludes the manager cockpit, and neither feature is in the "
                "requirement tree, the plan or the price.",
      consequence="The project's critical path depends on building something nobody has "
                  "estimated, in the week of the demo, while the architecture round says the "
                  "rewrite must not start until after it.",
      mitigation="Decide explicitly whether the demo is built on the existing web build as a "
                 "throwaway or becomes scope. Both are defensible. Drifting into the first "
                 "while believing the second is not."),

    F(id="ATAM-R4", kind="risk", title="Beta's data now rests in places the design did not count",
      scenarios=["QAW-012", "QAW-001"], approaches=["ADD-D10", "ADD-D15"],
      attributes=["Reversibility", "Security"],
      statement="A native application with a durable queue means visit notes, a day plan and a "
                "token rest on up to ten handsets outside the server boundary. Reversibility "
                "and the impact assessment were both written for a server side system.",
      consequence="An export that returns every server store and silently omits what is queued "
                  "on a device makes a contractual promise quietly untrue.",
      mitigation="ADD-D15 already extends the export with a device census. The DPIA needs the "
                 "same extension, and the DPO has not seen it."),

    F(id="ATAM-R5", kind="risk", title="Store review sits on the release path and the support commitment does not know",
      scenarios=["QAW-021"], approaches=["ADD-D17", "ADD-D01"],
      attributes=["Deployability", "Availability"],
      statement="The Run stream commits to a 24 business hour response and to critical security "
                "fixes without delay. A native application ships through two review processes "
                "that we do not control.",
      consequence="A critical client side fix can be ready in an hour and unavailable to a "
                  "representative for days. The commitment was written when the client was a "
                  "web page and a deploy was instant.",
      mitigation="Keep client side logic thin so most fixes stay server side, use the expedited "
                 "review path for security, and say the words in the Run terms rather than "
                 "discovering them during an incident."),

    F(id="ATAM-R6", kind="risk", title="Scale is asserted from a ten user pilot",
      scenarios=["QAW-022"], approaches=["ADD-D14"], attributes=["Scalability", "Performance"],
      statement="Embedded stores on one volume and one resident model shared with other "
                "workloads. The proposal prices a per subsidiary rollout across a field force "
                "of sixty to eighty.",
      consequence="The design is right for ten and untested above it. The first subsidiary "
                  "rollout is where that is discovered, which is also the moment the reference "
                  "claim is being made.",
      mitigation="Load the harness at 100 concurrent users, ten times the acceptance bar, "
                 "before the day ninety review rather than after it."),

    F(id="ATAM-R7", kind="risk", title="Three external dependencies sit on the critical path",
      scenarios=["QAW-021", "QAW-006"], approaches=["ADD-D17", "ADD-D07"],
      attributes=["Deployability", "Security"],
      statement="Apple developer enrolment, a Mac last seen 53 days ago, and Beta group IT for "
                "an Entra registration. None is architectural and all three can stop a build.",
      consequence="iOS cannot leave a cable without Apple, and identity cannot be proven "
                  "without a tenant.",
      mitigation="Cloud builds remove the Mac. Registering the native client in our own tenant "
                 "removes group IT from the spike. Apple enrolment has no architectural "
                 "mitigation and has to start now."),

    # -------------------------------------------------------------- non risks
    F(id="ATAM-N1", kind="non-risk", title="The credential boundary holds after the client changed",
      scenarios=["QAW-006"], approaches=["ADD-D07", "ADD-D08", "ADD-D09", "ADD-D13"],
      attributes=["Security"],
      statement="A public client with PKCE, tokens in the platform keystore, identity resolved "
                "server side on every request, and every adapter credential kept behind the "
                "back end for front end.",
      consequence="Analysis finds no path by which a shipped artefact carries a secret, given "
                  "these four decisions held together.",
      mitigation="Not needed. Keep the assertion running against the built artefacts rather "
                 "than against the source."),

    F(id="ATAM-N2", kind="non-risk", title="Provider replacement is genuinely a configuration change",
      scenarios=["QAW-010"], approaches=["ADD-D13"], attributes=["Modifiability"],
      statement="Every external system sits behind an adapter, and the native decision was the "
                "moment it would have been easiest to let the handset call Graph directly. It "
                "did not.",
      consequence="Swapping a transcription or routing provider stays confined to one module "
                  "and its configuration.",
      mitigation="Not needed."),

    F(id="ATAM-N3", kind="non-risk", title="The three refusals are implemented, not promised",
      scenarios=["QAW-013", "QAW-014", "QAW-015"], approaches=["ADD-D16"],
      attributes=["Veracity", "Auditability"],
      statement="It will not invent, it will not send alone, it never commits. Each is a "
                "function with assertions in a gate that fails closed on every commit.",
      consequence="The most reputationally dangerous behaviours of an AI product are the ones "
                  "with the strongest evidence here.",
      mitigation="Not needed."),

    F(id="ATAM-N4", kind="non-risk", title="Hosting portability is real",
      scenarios=["QAW-011"], approaches=["ADD-D14"], attributes=["Modifiability", "Data sovereignty"],
      statement="One image with embedded stores on one volume, running unchanged on managed "
                "cloud, Kubernetes or a sovereign host.",
      consequence="Option A to Option B is a redeploy and a volume copy, which is what makes "
                  "the group rollout claim honest.",
      mitigation="Not needed. Note it is in tension with scale, recorded as ATAM-T3."),

    # --------------------------------------------------------- sensitivity points
    F(id="ATAM-S1", kind="sensitivity", title="The echo cancellation binding",
      scenarios=["QAW-003"], approaches=["ADD-D04"], attributes=["Performance"],
      statement="Whether libwebrtc's AEC3 can be bound and tuned on both platforms determines "
                "whether the spoken turn meets its 800 and 1500 millisecond thresholds in a "
                "noisy cabin.",
      consequence="Performance response for the whole voice loop moves with this one property.",
      mitigation="Measure it first."),

    F(id="ATAM-S2", kind="sensitivity", title="Concurrent capacity of the single resident model",
      scenarios=["QAW-004"], approaches=["ADD-D06"], attributes=["Performance"],
      statement="Extraction latency is a function of how many representatives dictate at once "
                "against one model that also serves other workloads.",
      consequence="4.7 seconds is a single user measurement. The response degrades with "
                  "concurrency and nobody has plotted the curve.",
      mitigation="Measure at ten, then at a hundred."),

    F(id="ATAM-S3", kind="sensitivity", title="The approval to payload binding",
      scenarios=["QAW-015"], approaches=["ADD-D16"], attributes=["Auditability"],
      statement="Auditability rests entirely on an approval identifier that binds to the exact "
                "payload it approved.",
      consequence="Weaken the binding and every outbound action becomes deniable.",
      mitigation="Already asserted. Keep the assertion on the outbound path, not beside it."),

    F(id="ATAM-S4", kind="sensitivity", title="modules.ts as the single path declaration",
      scenarios=["QAW-019"], approaches=["ADD-D02"], attributes=["Testability"],
      statement="The coherence gate resolves every requirement through the declared module "
                "path. Testability of the whole tree is sensitive to that one file.",
      consequence="Moving the interface without planning the map turns 202 nodes red for "
                  "reasons unrelated to the code, and a red gate everyone knows is spurious is "
                  "a gate nobody reads.",
      mitigation="Change the declaration before the filesystem."),

    # ------------------------------------------------------------ tradeoff points
    F(id="ATAM-T1", kind="tradeoff", title="Thinking off trades reasoning depth for latency",
      scenarios=["QAW-004", "QAW-013"], approaches=["ADD-D06"],
      attributes=["Performance", "Veracity"],
      statement="Disabling the model's reasoning pass took extraction from 39.5 seconds to 4.7. "
                "On the measured dictation the direct answer was also more complete, so the "
                "trade resolved favourably, but it is still a trade.",
      consequence="On a long or ambiguous dictation the reasoned pass may extract better. The "
                  "current setting buys latency at an accuracy cost nobody has yet measured on "
                  "a hard case.",
      mitigation="Keep REASONING_THINKING as an escape hatch and measure both on a difficult "
                 "transcript before the pilot, not after."),

    F(id="ATAM-T2", kind="tradeoff", title="Native trades release latency for audio and platform fidelity",
      scenarios=["QAW-003", "QAW-021"], approaches=["ADD-D01", "ADD-D17"],
      attributes=["Performance", "Usability", "Deployability"],
      statement="Real platform views and real audio APIs are what the voice contract needs. "
                "The price is that shipping now passes through two review processes.",
      consequence="Better product, slower fixes. The support commitment was written for the "
                  "faster half of that trade.",
      mitigation="Thin client, server side logic, and honest Run terms."),

    F(id="ATAM-T3", kind="tradeoff", title="One image with embedded stores trades scale for portability",
      scenarios=["QAW-011", "QAW-022"], approaches=["ADD-D14"],
      attributes=["Modifiability", "Data sovereignty", "Scalability"],
      statement="Embedded stores on one volume are what make the system a redeploy and a volume "
                "copy. They are also what stops it scaling horizontally.",
      consequence="The property that sells the group rollout is the property that limits the "
                  "size of any single deployment.",
      mitigation="Per subsidiary deployment is already the pricing model, so the architecture "
                 "and the commercial model agree. Say so explicitly rather than leaving it to "
                 "be discovered at sixty users."),

    F(id="ATAM-T4", kind="tradeoff", title="The device queue trades availability for exposure",
      scenarios=["QAW-001", "QAW-012"], approaches=["ADD-D10", "ADD-D15"],
      attributes=["Availability", "Security", "Reversibility"],
      statement="Durable on device storage is what makes the van case work, and it is what puts "
                "client data on ten handsets outside the server boundary.",
      consequence="Availability improves exactly to the degree that the data perimeter widens.",
      mitigation="Encrypt at rest on device, keep the queue drained aggressively, and count the "
                 "device in both the export and the impact assessment."),

    F(id="ATAM-T5", kind="tradeoff", title="The SharePoint fallback protects the date and breaks the promise",
      scenarios=["QAW-020"], approaches=["ADD-D13"],
      attributes=["Interoperability", "Usability"],
      statement="Read only toward ProClient with a documented fallback is what stops the "
                "connector delaying the pilot. During the fallback the representative pastes "
                "the note into ProClient by hand.",
      consequence="The product's headline promise is that a field note is never retyped, and "
                  "the mechanism protecting the schedule is retyping.",
      mitigation="Time box the fallback explicitly and report the retyping rate as an "
                 "indicator, so the cost of the protection is visible rather than absorbed."),
]

# ------------------------------------------------------ step 9, the risk themes
RT = dict
RISK_THEMES = [
    RT(id="ATAM-RT1", title="The core proposition is unproven on the hardware it runs on",
       findings=["ATAM-R1", "ATAM-S1", "ATAM-T2"], drivers=["BD1"],
       statement="Two hours returned per representative per day depends on voice capture "
                 "working in a workshop, and no part of that has run on a handset.",
       impact="If it fails, the primary business driver has no mechanism and the framework "
              "decision reopens with screens already built on it."),
    RT(id="ATAM-RT2", title="Commercial commitments have outrun the architecture",
       findings=["ATAM-R2", "ATAM-R3"], drivers=["BD4", "BD7"],
       statement="An envelope a third of its own cost basis, a demo built from features outside "
                 "the scope, and a deck that still quotes a gate figure two revisions old. Each "
                 "is small; together they are a pattern of the commercial artefact moving "
                 "faster than the thing it describes.",
       impact="The pressure lands on whatever a demo does not show, which is the assurance work "
              "the same client made a condition of access."),
    RT(id="ATAM-RT3", title="The data perimeter widened and the paperwork did not",
       findings=["ATAM-R4", "ATAM-T4"], drivers=["BD4", "BD5"],
       statement="Going native put visit notes, plans and tokens on handsets. Reversibility was "
                 "extended for it. The impact assessment and the sovereignty argument were "
                 "written for a server side system and have not been.",
       impact="The DPO and the IT director are the two people who can stop this project, and "
              "both hold documents that no longer describe it."),
    RT(id="ATAM-RT4", title="Scale is a claim rather than a measurement",
       findings=["ATAM-R6", "ATAM-S2", "ATAM-T3"], drivers=["BD5", "BD6"],
       statement="Ten users designed and tested, sixty to eighty promised, one resident model "
                 "and one volume, and no load run above the acceptance bar.",
       impact="The rollout claim is what the reference partnership is priced against, and the "
              "first subsidiary is a poor place to learn the limit."),
    RT(id="ATAM-RT5", title="Delivery depends on parties outside the project",
       findings=["ATAM-R5", "ATAM-R7"], drivers=["BD4"],
       statement="Apple enrolment, an offline Mac, Beta group IT, and two store review "
                 "processes. None is an architectural decision and all four can stop a release.",
       impact="The dates in the proposal assume a deployment model the product no longer uses."),
]


# ----------------------------------------------------------------- machinery
def upstream():
    import lancedb

    db = lancedb.connect(LAKEHOUSE)
    sce = {r["scenario_id"]: r for r in db.open_table("qaw_scenarios").to_arrow().to_pylist()}
    dec = {r["decision_id"]: r for r in db.open_table("add_decisions").to_arrow().to_pylist()}
    drv = {}
    for r in db.open_table("qaw_workshop").to_arrow().to_pylist():
        if r["step_name"].startswith("Business driver "):
            bid = r["step_name"].split()[2].rstrip(":")
            drv[bid] = {"title": r["step_name"].split(": ", 1)[1], "evidence": r["as_run"]}
    return sce, dec, drv


def verify(scenarios, decisions, drivers) -> list[str]:
    problems = []
    leaf_ids = {u["scenario"] for u in UTILITY}

    for u in UTILITY:
        if u["scenario"] not in scenarios:
            problems.append(f"utility leaf {u['scenario']} is not a scenario in Beta.qaw_scenarios")
        for b in u["drivers"]:
            if b not in drivers:
                problems.append(f"utility leaf {u['scenario']}: driver {b} is not on record")
        if u["importance"] not in "HML" or u["difficulty"] not in "HML":
            problems.append(f"utility leaf {u['scenario']}: rating must be H, M or L")

    for f in FINDINGS:
        if not f["approaches"]:
            problems.append(f"{f['id']}: cites no architectural approach, so it is an opinion "
                            f"rather than a finding")
        for a in f["approaches"]:
            if a not in decisions:
                problems.append(f"{f['id']}: approach {a} is not in Beta.add_decisions")
        for s in f["scenarios"]:
            if s not in scenarios:
                problems.append(f"{f['id']}: scenario {s} is not in Beta.qaw_scenarios")
        # The method's own distinction, as a gate. A tradeoff point that touches
        # one attribute is a sensitivity point with a more impressive name, and
        # calling it a tradeoff is how an evaluation flatters itself.
        if f["kind"] == "tradeoff" and len(f["attributes"]) < 2:
            problems.append(f"{f['id']}: a tradeoff point must be a sensitivity point for more "
                            f"than one quality attribute; this names {len(f['attributes'])}")
        if f["kind"] == "sensitivity" and len(f["attributes"]) != 1:
            problems.append(f"{f['id']}: a sensitivity point is critical to one attribute "
                            f"response; this names {len(f['attributes'])}, which makes it a "
                            f"tradeoff point")

    finding_ids = {f["id"] for f in FINDINGS}
    for t in RISK_THEMES:
        if len(t["findings"]) < 2:
            problems.append(f"{t['id']}: a risk theme consolidates several risks; this names "
                            f"{len(t['findings'])}")
        for fid in t["findings"]:
            if fid not in finding_ids:
                problems.append(f"{t['id']}: finding {fid} does not exist")
        if not t["drivers"]:
            problems.append(f"{t['id']}: ties back to no business driver, which is the one "
                            f"thing a risk theme is for")
        for b in t["drivers"]:
            if b not in drivers:
                problems.append(f"{t['id']}: driver {b} is not on record")

    # ATAM analyses the high priority leaves. An (H,H) leaf with no finding is a
    # leaf the evaluation walked past.
    analysed = {s for f in FINDINGS for s in f["scenarios"]}
    for u in UTILITY:
        if u["importance"] == "H" and u["difficulty"] == "H" and u["scenario"] not in analysed:
            problems.append(f"{u['scenario']} is rated (H,H) and no finding analyses it")
    return problems


UTILITY_SCHEMA = pa.schema([
    ("leaf_id", pa.string()), ("evaluation_id", pa.string()), ("evaluation_date", pa.string()),
    ("method", pa.string()), ("quality_attribute", pa.string()), ("refinement", pa.string()),
    ("scenario_id", pa.string()), ("scenario", pa.string()), ("response_measure", pa.string()),
    ("importance", pa.string()), ("difficulty", pa.string()), ("rating", pa.string()),
    ("importance_method", pa.string()), ("why_important", pa.string()),
    ("why_difficult", pa.string()), ("business_drivers", pa.list_(pa.string())),
    ("analysed", pa.bool_()), ("vector", pa.list_(pa.float32())),
])

FINDING_SCHEMA = pa.schema([
    ("finding_id", pa.string()), ("evaluation_id", pa.string()), ("kind", pa.string()),
    ("title", pa.string()), ("statement", pa.string()), ("consequence", pa.string()),
    ("mitigation", pa.string()), ("quality_attributes", pa.list_(pa.string())),
    ("scenarios", pa.list_(pa.string())), ("architectural_approaches", pa.list_(pa.string())),
    ("in_risk_themes", pa.list_(pa.string())), ("vector", pa.list_(pa.float32())),
])

THEME_SCHEMA = pa.schema([
    ("theme_id", pa.string()), ("evaluation_id", pa.string()), ("title", pa.string()),
    ("statement", pa.string()), ("impact_on_business_driver", pa.string()),
    ("findings", pa.list_(pa.string())), ("business_drivers", pa.list_(pa.string())),
    ("business_driver_titles", pa.list_(pa.string())), ("risk_count", pa.int32()),
])

STEP_SCHEMA = pa.schema([
    ("evaluation_id", pa.string()), ("evaluation_date", pa.string()), ("method", pa.string()),
    ("step_number", pa.int32()), ("step_name", pa.string()), ("as_run", pa.string()),
    ("deviation_from_method", pa.string()), ("phase", pa.int32()),
])

IMPORTANCE_METHOD = (
    "DERIVED, NOT A DECISION MAKER VOTE. ATAM has the decision makers rate importance and the "
    "architect rate difficulty. Difficulty here is the architect's and is owned. Importance is "
    "derived from which business drivers the scenario serves and whether failing it stops data "
    "access, the pilot date or go live."
)


def build(scenarios, decisions, drivers):
    analysed = {s for f in FINDINGS for s in f["scenarios"]}
    themes_of = {}
    for t in RISK_THEMES:
        for fid in t["findings"]:
            themes_of.setdefault(fid, []).append(t["id"])

    utility = []
    for u in UTILITY:
        s = scenarios[u["scenario"]]
        utility.append({
            "leaf_id": f"{EVAL_ID}/{u['scenario']}", "evaluation_id": EVAL_ID,
            "evaluation_date": EVAL_DATE, "method": METHOD,
            "quality_attribute": u["attribute"], "refinement": u["refinement"],
            "scenario_id": u["scenario"], "scenario": s["title"],
            "response_measure": s["response_measure"],
            "importance": u["importance"], "difficulty": u["difficulty"],
            "rating": f"({u['importance']},{u['difficulty']})",
            "importance_method": IMPORTANCE_METHOD,
            "why_important": u["why_important"], "why_difficult": u["why_difficult"],
            "business_drivers": u["drivers"], "analysed": u["scenario"] in analysed,
        })

    findings = []
    for f in FINDINGS:
        findings.append({
            "finding_id": f["id"], "evaluation_id": EVAL_ID, "kind": f["kind"],
            "title": f["title"], "statement": f["statement"], "consequence": f["consequence"],
            "mitigation": f["mitigation"], "quality_attributes": f["attributes"],
            "scenarios": f["scenarios"], "architectural_approaches": f["approaches"],
            "in_risk_themes": themes_of.get(f["id"], []),
        })

    themes = []
    for t in RISK_THEMES:
        themes.append({
            "theme_id": t["id"], "evaluation_id": EVAL_ID, "title": t["title"],
            "statement": t["statement"], "impact_on_business_driver": t["impact"],
            "findings": t["findings"], "business_drivers": t["drivers"],
            "business_driver_titles": [drivers[b]["title"] for b in t["drivers"]],
            "risk_count": sum(1 for fid in t["findings"]
                              for f in FINDINGS if f["id"] == fid and f["kind"] == "risk"),
        })

    steps = [{"evaluation_id": EVAL_ID, "evaluation_date": EVAL_DATE, "method": METHOD,
              "step_number": n, "step_name": name, "as_run": as_run,
              "deviation_from_method": dev, "phase": 1 if n <= 6 else 2}
             for n, name, as_run, dev in STEPS]
    return utility, findings, themes, steps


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


def write_report(utility, findings, themes, steps, drivers) -> None:
    out = [
        "# ATAM evaluation: Beta France field sales copilot, version one",
        "",
        f"Method: **{METHOD}**. Evaluation `{EVAL_ID}`, {EVAL_DATE}.",
        "",
        "Generated by `tools/atam.py`. The utility tree is built from `Beta.qaw_scenarios`, the",
        "architectural approaches examined are rows of `Beta.add_decisions`, and the business",
        "drivers the themes tie back to are read from `Beta.qaw_workshop`. A finding citing no",
        "approach fails, a tradeoff point naming one attribute fails, and an (H,H) leaf with no",
        "finding fails.",
        "",
        "## What was not run",
        "",
        "Phase 2, steps 7 and 8, needs the wider stakeholder group and was not held. That is the",
        "half of ATAM that finds what the architect did not think of, so read everything below",
        "as one person's analysis checked against its own record, not as a group's.",
        "",
        "Importance ratings are derived and labelled. Difficulty ratings are the architect's,",
        "which is whose they are supposed to be.",
        "",
        "## The utility tree",
        "",
        "| Quality attribute | Refinement | Scenario | (I,D) | Drivers |",
        "| --- | --- | --- | :---: | --- |",
    ]
    for u in sorted(utility, key=lambda x: (x["rating"] != "(H,H)", x["quality_attribute"])):
        out.append(f"| {u['quality_attribute']} | {u['refinement']} | `{u['scenario_id']}` "
                   f"{u['scenario']} | **{u['rating']}** | {', '.join(u['business_drivers'])} |")
    hh = [u for u in utility if u["rating"] == "(H,H)"]
    out += ["", f"{len(hh)} leaves are rated (H,H) and every one of them is analysed below: "
            + ", ".join(f"`{u['scenario_id']}`" for u in hh) + ".", ""]

    labels = {"risk": "Risks", "non-risk": "Non risks",
              "sensitivity": "Sensitivity points", "tradeoff": "Tradeoff points"}
    for kind in ("risk", "non-risk", "sensitivity", "tradeoff"):
        rows = [f for f in findings if f["kind"] == kind]
        out += [f"## {labels[kind]} ({len(rows)})", ""]
        for f in rows:
            out += [f"### {f['finding_id']}. {f['title']}", "",
                    f"*{', '.join(f['quality_attributes'])} | approaches "
                    f"{', '.join('`' + a + '`' for a in f['architectural_approaches'])} | "
                    f"scenarios {', '.join('`' + s + '`' for s in f['scenarios'])}*", "",
                    f"{f['statement']}", "",
                    f"**Consequence.** {f['consequence']}", "",
                    f"**Mitigation.** {f['mitigation']}", ""]

    out += ["## Consolidated risk themes", "",
            "| Theme | Business drivers at risk | Risks |", "| --- | --- | ---: |"]
    for t in themes:
        out.append(f"| **{t['theme_id']}** {t['title']} | "
                   f"{'; '.join(t['business_driver_titles'])} | {t['risk_count']} |")
    out.append("")
    for t in themes:
        out += [f"### {t['theme_id']}. {t['title']}", "",
                t["statement"], "",
                f"**Impact.** {t['impact_on_business_driver']}", "",
                f"**Consolidates.** " + ", ".join(f"`{x}`" for x in t["findings"]), "",
                f"**Business drivers at risk.** " +
                "; ".join(f"{b} {drivers[b]['title']}" for b in t["business_drivers"]), ""]

    out += ["## The evaluation as run", "", "| Step | Phase | Name | Deviation |",
            "| ---: | :---: | --- | --- |"]
    for s in steps:
        out.append(f"| {s['step_number']} | {s['phase']} | {s['step_name']} | "
                   f"{s['deviation_from_method'] or 'none'} |")
    out.append("")
    (REPO / "documents" / "ATAM_20260825.md").write_text("\n".join(out), "utf-8")


def main() -> int:
    scenarios, decisions, drivers = upstream()
    problems = verify(scenarios, decisions, drivers)
    utility, findings, themes, steps = build(scenarios, decisions, drivers)

    print(METHOD)
    print(f"{EVAL_ID}, {EVAL_DATE}")
    kinds = {}
    for f in FINDINGS:
        kinds[f["kind"]] = kinds.get(f["kind"], 0) + 1
    hh = [u for u in utility if u["rating"] == "(H,H)"]
    print(f"  utility tree: {len(UTILITY)} leaves over "
          f"{len({u['attribute'] for u in UTILITY})} quality attributes, {len(hh)} rated (H,H)")
    print(f"  findings: " + ", ".join(f"{k} {v}" for k, v in kinds.items()))
    print(f"  risk themes: {len(RISK_THEMES)}, tying to "
          f"{len({b for t in RISK_THEMES for b in t['drivers']})} of {len(drivers)} business drivers")
    print()
    for th in themes:
        print(f"  {th['theme_id']}  {th['risk_count']} risk(s)  drivers "
              f"{','.join(th['business_drivers'])}  {th['title'][:58]}")

    if problems:
        print("\nTHE EVALUATION DOES NOT HOLD TOGETHER")
        for p in problems:
            print("  " + p)
        return 1
    print("\nevery finding cites a real approach, every tradeoff names more than one attribute, "
          "every (H,H) leaf analysed")

    write_report(utility, findings, themes, steps, drivers)
    print("wrote documents/ATAM_20260825.md")

    if "--write" not in sys.argv:
        print("dry run. pass --write to store in the lakehouse")
        return 0

    import lancedb
    uv = embed([f"{u['quality_attribute']} {u['refinement']}. {u['scenario']}" for u in utility])
    for i, u in enumerate(utility):
        u["vector"] = [float(x) for x in uv[i]] if uv else []
    fv = embed([f"{f['title']}. {f['statement']}" for f in findings])
    for i, f in enumerate(findings):
        f["vector"] = [float(x) for x in fv[i]] if fv else []

    db = lancedb.connect(LAKEHOUSE)
    existing = set(db.table_names())
    for name, data, schema, key in (
        ("atam_utility_tree", utility, UTILITY_SCHEMA, "leaf_id"),
        ("atam_findings", findings, FINDING_SCHEMA, "finding_id"),
        ("atam_risk_themes", themes, THEME_SCHEMA, "theme_id"),
        ("atam_evaluation", steps, STEP_SCHEMA, "step_name"),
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
