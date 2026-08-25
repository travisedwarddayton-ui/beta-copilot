#!/usr/bin/env python3
"""Attribute Driven Design, version 3.0, over the quality attribute scenarios.

Method: ADD 3.0, Cervantes and Kazman, "Designing Software Architectures: A
Practical Approach", 2016, figure 4.1. Seven steps per iteration:

  1 Review inputs
  2 Establish iteration goal by selecting drivers
  3 Choose one or more elements of the system to refine
  4 Choose one or more design concepts that satisfy the selected drivers
  5 Instantiate architectural elements, allocate responsibilities, define interfaces
  6 Sketch views and record design decisions
  7 Perform analysis of current design and review iteration goal

Five inputs drive it, and all five are held in the artifact database rather than
in somebody's head: design purpose, primary functionality, quality attributes,
architectural concerns, constraints.

This is a **brownfield round**. The system exists: a requirement tree of 202
nodes, a running product, and a decision taken on 25 August that the handset
becomes a native application on both stores. ADD's own diagram has an arrow for
exactly this, from the existing system back into step 1.

What this file refuses to do, in the same spirit as tools/qaw.py:

  - a design decision that names no driver is not a design decision, it is a
    preference, and it fails
  - a driver that does not exist in Beta.qaw_scenarios fails, so the design
    cannot drift from the workshop that justified it
  - every constraint quoted is checked verbatim against the artifact table
  - step 7 reports which of the 25 scenarios this design still does not answer,
    because the useful output of ADD is the gap, not the diagram

    python tools/add.py            # verify
    python tools/add.py --write    # verify, then write into the lakehouse
"""
from __future__ import annotations

import json
import pathlib
import re
import subprocess
import sys

import pyarrow as pa
import pyarrow.parquet as pq

REPO = pathlib.Path(__file__).resolve().parent.parent
PARQUET = REPO / "artifacts" / "beta_artifacts.parquet"
LAKEHOUSE = "/mnt/projects/Deathstar-Lakehouse/lance/Beta"
EMBEDDER = "/mnt/projects/Deathstar-Lakehouse/etl/bartholdi_embed_cpu.py"
EMBED_PYTHON = "/mnt/projects/dev/hivemind/.venv/bin/python"

ROUND_ID = "ADD-BETA-R1-20260825"
ROUND_DATE = "2026-08-25"
METHOD = "ADD version 3.0, Cervantes and Kazman 2016, figure 4.1"

# ------------------------------------------------------------ step 1, inputs
DESIGN_PURPOSE = (
    "Brownfield refinement. The product exists and runs; the round exists because the "
    "handset became a native application on both stores on 25 August, and because a "
    "quality attribute workshop on the same day produced 25 scenarios the current "
    "design had never been assessed against. The purpose is to refine the existing "
    "architecture to meet those drivers, not to design a system from nothing."
)

PRIMARY_FUNCTIONALITY = [
    ("UC1", "Plan and route the day", "E1",
     "Sales rep companion app (planning + route): visit cadence algorithm, geographic route optimization"),
    ("UC2", "Debrief the visit by voice", "E1",
     "Post-visit voice debrief (voice-to-text) with automatic recap email"),
]

CONSTRAINTS = [
    ("CON1", "Native Android and iOS applications from one codebase",
     "NOTE:documents/DECISION_native_mobile_apps.md",
     "Version one ships as a **native Android application and a native iOS"),
    ("CON2", "Data and processing inside the European Union, no United States hosted clouds",
     "S12.2", "no reliance on United States hosted clouds for Beta data"),
    ("CON3", "One self contained container image on the server side",
     "P9F#page15", "One self contained container image carrying its own stores"),
    ("CON4", "No credential in the client, all technical secrets server side",
     "P9", "no credentials in the mobile app"),
    ("CON5", "Read only toward ProClient until the write back connector passes acceptance",
     "P9F#page9", "documented SharePoint and Power Automate fallback so the pilot date is never held hostage"),
    ("CON6", "Ten users in version one", "E1", "Target: 10 users for this first version"),
    ("CON7", "Entra ID single sign on with multi factor authentication",
     "P9F#page11", "role based permissions"),
]

ARCHITECTURAL_CONCERNS = [
    ("AC1", "A demo to Beta leadership on 27 or 28 August rides on the existing web build. "
     "Nothing in this round may put that date at risk, which is why the native track is a "
     "spike this week and a rewrite after it."),
    ("AC2", "The requirement gate is wired to the current file paths. Six pwa layer modules "
     "are declared at apps/mobile/src/..., so moving the interface without a planned module "
     "map turns 202 nodes red for a reason unrelated to the code."),
    ("AC3", "The handset stops being served from the product image and becomes a client of "
     "it, which makes the origin, the token exchange and the store artefacts new surfaces."),
    ("AC4", "The audio contract of S6.4.2 is unproven on either native platform. Every "
     "estimate in this round is conditional on that spike."),
]

# ---------------------------------------------------- steps 2 to 7, iterations
ITERATIONS = [
    dict(
        id="ADD-I1", goal="Make the handset a native application without breaking the gate",
        drivers=["QAW-021", "QAW-006", "QAW-017"],
        elements=["apps/mobile (pwa layer)", "requirements-graph module map"],
        analysis="Goal met on paper, not in code. QAW-021 and QAW-006 become assertable the "
                 "moment a build exists. QAW-017 was already true and stays true because the "
                 "interface is one codebase. The gate risk of AC2 is retired by planning the "
                 "module map before the move rather than after.",
    ),
    dict(
        id="ADD-I2", goal="Rebuild identity for a client that is no longer same origin",
        drivers=["QAW-006", "QAW-007"],
        elements=["bff/auth", "the native application's token store"],
        analysis="QAW-006 is satisfied by construction once the public client carries no "
                 "secret. QAW-007 needs the offboarding path exercised against a real tenant, "
                 "which our own Entra registration makes possible this week without waiting "
                 "for Beta group IT.",
    ),
    dict(
        id="ADD-I3", goal="Make offline the normal case rather than a browser concession",
        drivers=["QAW-001", "QAW-002", "QAW-016"],
        elements=["pwa/offline", "bff/plan", "bff/notes"],
        analysis="QAW-001 and QAW-002 become measurable for the first time, because a native "
                 "store survives a process kill in a way a service worker cache does not. "
                 "QAW-016 is unchanged in logic and stronger in practice: a queued item that "
                 "has not left the device cannot report itself sent.",
    ),
    dict(
        id="ADD-I4", goal="Meet the voice contract on real hardware",
        drivers=["QAW-003", "QAW-004"],
        elements=["voice/capture", "voice/machine", "services/reasoning"],
        analysis="This is the iteration that can fail. QAW-003 is unproven on either platform "
                 "and is the trigger for the recorded fallback to Flutter. QAW-004 is already "
                 "measured and fixed: 4.7 seconds with the model answering directly against "
                 "39.5 seconds when it reasons first.",
    ),
    dict(
        id="ADD-I5", goal="Hold the boundaries that were sold: sovereignty, reversibility, refusal",
        drivers=["QAW-009", "QAW-010", "QAW-011", "QAW-012", "QAW-013", "QAW-015", "QAW-020"],
        elements=["packages/adapters", "bff/approvals", "ops/reversibility", "ops/packaging"],
        analysis="Every driver here is already implemented and asserted server side, and the "
                 "native decision does not move any of them. The iteration exists to say so "
                 "with evidence rather than to assume it, and to catch the one thing that does "
                 "move: an export now has to include what is queued on a device.",
    ),
]

# ------------------------------------- step 4, 5 and 6: concepts and decisions
# kind: framework | tactic | pattern | deployment | reference architecture
D = dict
DECISIONS = [
    D(id="ADD-D01", iteration="ADD-I1", kind="framework",
      title="React Native with Expo as the one codebase, TypeScript throughout",
      element="apps/native",
      responsibilities="Renders every screen as real platform views. Hosts the domain layer "
                       "unchanged by importing packages/ rather than copying it.",
      interfaces="Imports the existing TypeScript contracts. Talks to the back end for front "
                 "end over HTTPS with a bearer token, no other transport.",
      alternatives="Flutter, rejected for this round because Dart strands every TypeScript "
                   "invariant in packages/ and a translated invariant must be re-proved; held "
                   "as the recorded fallback if ADD-D04 fails. Capacitor around the existing "
                   "web build, rejected because a WebView is not native and handles the voice "
                   "contract worst. Kotlin Multiplatform, rejected because it shares logic and "
                   "not the interface, which is two interfaces.",
      rationale="Of the frameworks that produce one codebase, React Native is the only "
                "mainstream one that renders real platform views, which is what the hard "
                "requirement asks for. It also keeps the language, and the front end "
                "allocation is 0.4 to 0.7 of a person.",
      drivers=["QAW-021", "QAW-017"], status="decided"),

    D(id="ADD-D02", iteration="ADD-I1", kind="tactic",
      title="Keep the module map stable by moving paths in the tree before moving the code",
      element="requirements-graph/src/modules.ts",
      responsibilities="Declares where each pwa layer module lives, and is what the coherence "
                       "gate resolves against.",
      interfaces="modules.ts is the single declaration; the gate reads it and nothing else.",
      alternatives="Move the code first and repair the gate afterwards, rejected because a red "
                   "gate that everyone knows is spurious is a gate nobody reads. Duplicate the "
                   "modules under both paths during transition, rejected because two "
                   "declarations of one module is the defect the map exists to prevent.",
      rationale="Six pwa modules are declared at apps/mobile/src/... A planned path change "
                "keeps 202 nodes green through the migration, so a genuine regression is still "
                "visible while it is happening.",
      drivers=["QAW-019"], status="decided"),

    D(id="ADD-D03", iteration="ADD-I1", kind="deployment",
      title="The web build stays alive and unchanged until after the leadership demo",
      element="apps/mobile, the running container on 8148",
      responsibilities="Carries the 27 or 28 August demo. Receives no changes from this round.",
      interfaces="Unchanged. Same origin, same image.",
      alternatives="Start the rewrite immediately, rejected because it puts the demo that "
                   "unlocks data access at risk in the week it happens.",
      rationale="The demo is the instrument for getting IT access, which the client named as "
                "the first objective. Nothing in an architecture round is worth that date.",
      drivers=[], concern="AC1", status="decided"),

    D(id="ADD-D04", iteration="ADD-I4", kind="tactic",
      title="Acoustic echo cancellation by binding libwebrtc rather than by writing one",
      element="voice/capture native module",
      responsibilities="Opens the microphone, applies echo cancellation and noise suppression, "
                       "emits PCM frames to the turn machine, and reports capture latency.",
      interfaces="getUserMedia with the same constraint shape the web build already uses, so "
                 "recorder.ts and turnStore.ts change an import rather than their logic.",
      alternatives="A hand written echo canceller, rejected as months of signal processing for "
                   "a solved problem. Platform AEC only, iOS VoiceProcessingIO and Android "
                   "AcousticEchoCanceler, held as the fallback if the binding disappoints, at "
                   "the cost of two behaviours to tune instead of one.",
      rationale="libwebrtc carries AEC3, which is the same echo canceller the browser build "
                "already receives. Binding it keeps the tuning we have rather than starting "
                "the acoustic work again.",
      drivers=["QAW-003"], concern="AC4", status="pending spike"),

    D(id="ADD-D05", iteration="ADD-I4", kind="tactic",
      title="Adaptive end of speech stays a domain rule, not a library setting",
      element="voice/machine",
      responsibilities="Owns the five state turn machine and the two silence thresholds, and "
                       "decides which applies from how much speech preceded the pause.",
      interfaces="Consumes PCM frame energy; emits turn transitions. No platform types cross "
                 "this boundary.",
      alternatives="Use a library voice activity detector, rejected because the 800 and 1500 "
                   "millisecond thresholds and the definition of a complete phrase are "
                   "requirements from S6.4.2, not tuning knobs.",
      rationale="Keeping the rule in the domain is what lets the same assertions run on both "
                "platforms and in the gate. A library that changes its heuristic silently "
                "would change a specified behaviour silently.",
      drivers=["QAW-003"], status="decided"),

    D(id="ADD-D06", iteration="ADD-I4", kind="tactic",
      title="The reasoning model answers directly; thinking is off by default",
      element="services/reasoning",
      responsibilities="Turns a dictation into a note in the locked field order, inside a "
                       "stated budget, and says which of the two failure modes occurred.",
      interfaces="Chat completions with enable_thinking false, overridable by "
                 "REASONING_THINKING for a model that needs it.",
      alternatives="Raise the token budget and let it reason, measured at 39.5 seconds and a "
                   "worse note. Post process the reasoning trace, rejected as parsing a "
                   "monologue for a structured answer we can simply ask for.",
      rationale="Extraction is a transcription task against a fixed schema. Measured on this "
                "deployment at 4.7 seconds against 39.5, and the direct answer filled a field "
                "the reasoned one left empty.",
      drivers=["QAW-004"], status="decided"),

    D(id="ADD-D07", iteration="ADD-I2", kind="pattern",
      title="Authorisation code with PKCE from a public client, no secret on the device",
      element="apps/native identity, bff/auth",
      responsibilities="The application proves possession of a code verifier; the back end for "
                       "front end exchanges tokens and holds every downstream credential.",
      interfaces="MSAL native on each platform against the Entra registration; the application "
                 "presents only a bearer token to the back end for front end.",
      alternatives="A confidential client with a secret in the app, rejected because a store "
                   "binary is a file anyone can download. A password grant, rejected because "
                   "it cannot carry multi factor authentication.",
      rationale="A public client with PKCE is the only shape that satisfies both no credential "
                "in the bundle and multi factor authentication at the identity provider.",
      drivers=["QAW-006", "QAW-007"], status="decided"),

    D(id="ADD-D08", iteration="ADD-I2", kind="tactic",
      title="Tokens live in the platform keystore, never in application storage",
      element="apps/native token store",
      responsibilities="Persists refresh material in Keychain and Keystore, and drops it on "
                       "offboarding or on a failed active check.",
      interfaces="A single get and set behind an interface the domain never sees.",
      alternatives="Encrypted file in the sandbox, rejected because the key has to live "
                   "somewhere and that somewhere is the bundle.",
      rationale="Hardware backed storage is the platform's own answer, and using it is what "
                "makes the no credential assertion true of the shipped artefact rather than of "
                "the source.",
      drivers=["QAW-006"], status="decided"),

    D(id="ADD-D09", iteration="ADD-I2", kind="tactic",
      title="Identity is checked on the server on every request, not trusted from the client",
      element="bff/auth",
      responsibilities="Resolves the representative from the token, refuses a body that names "
                       "a representative, and refuses an offboarded identity.",
      interfaces="Unchanged from the web build. This is why the migration does not weaken it.",
      alternatives="Trust a client supplied identity for offline replay, rejected outright: it "
                   "would let a queued capture claim to be anyone.",
      rationale="The rule already exists and already has assertions. The native client changes "
                "who is calling, not whether the server checks.",
      drivers=["QAW-007"], status="decided"),

    D(id="ADD-D10", iteration="ADD-I3", kind="tactic",
      title="A durable on device queue with an idempotency key per capture",
      element="pwa/offline becomes a native store",
      responsibilities="Persists captures across process death, drains in order when "
                       "connectivity returns, and makes a replay a no operation.",
      interfaces="enqueue and drain, unchanged names, backed by SQLite instead of IndexedDB.",
      alternatives="Keep IndexedDB through a WebView, rejected with the WebView. In memory "
                   "with a flush on background, rejected because the case is a process killed "
                   "in a dead spot, which is exactly when memory is lost.",
      rationale="The queue is what makes the van case work, and durability across process "
                "death is the property a browser could not honestly promise.",
      drivers=["QAW-001"], status="decided"),

    D(id="ADD-D11", iteration="ADD-I3", kind="tactic",
      title="The day plan is cached at morning sync and rendered from cache first",
      element="bff/plan, the native cache",
      responsibilities="Stores the plan with the time it was cached, and renders from it "
                       "without a network call.",
      interfaces="cacheDayAndDrainQueue, unchanged.",
      alternatives="Fetch on open with a spinner, rejected because the first thing a "
                   "representative does is open the plan somewhere with no signal.",
      rationale="Cache first with the sync time visible is honest about staleness and still "
                "works in the van.",
      drivers=["QAW-002"], status="decided"),

    D(id="ADD-D12", iteration="ADD-I3", kind="tactic",
      title="A queued item is never reported as sent",
      element="bff/notes, the native queue",
      responsibilities="Distinguishes stored, queued and sent, and shows the difference.",
      interfaces="The note reference carries its own state; there is no boolean called sent "
                 "that anything else may set.",
      alternatives="Optimistic reporting with later correction, rejected because a "
                   "representative who believes a recap went out and finds later it did not "
                   "stops trusting the product.",
      rationale="Already true server side. The queue makes it more important, because the gap "
                "between stored and sent is now hours rather than milliseconds.",
      drivers=["QAW-016"], status="decided"),

    D(id="ADD-D13", iteration="ADD-I5", kind="reference architecture",
      title="Every external system stays behind an adapter, and the native client adds none",
      element="packages/adapters",
      responsibilities="Isolates ProClient, SAP, Graph, Power BI, the catalogue and routing. "
                       "The handset never speaks to any of them.",
      interfaces="The application calls only the back end for front end. Adapters remain server "
                 "side and keep every credential.",
      alternatives="Let the native client call Microsoft Graph directly with its own token, "
                   "rejected because it would put a sending scope on the device and break both "
                   "the no credential rule and the approval gate.",
      rationale="The adapter boundary is what was sold as replaceability and what keeps the "
                "client credential free. The native decision is the moment it would have been "
                "easiest to breach.",
      drivers=["QAW-010", "QAW-006"], status="decided"),

    D(id="ADD-D14", iteration="ADD-I5", kind="deployment",
      title="Server side packaging is unchanged: one image, one volume, EU region",
      element="ops/packaging",
      responsibilities="Ships the back end for front end, the reasoning service and the stores "
                       "as one image that runs unchanged in three places.",
      interfaces="One compose file. The handset is now a client of it rather than served by it.",
      alternatives="Split into services per component now, rejected as scale we do not have at "
                   "ten users and portability we would lose.",
      rationale="The one image claim is what makes the group rollout a deployment rather than a "
                "purchase, and nothing about a native client changes it.",
      drivers=["QAW-011", "QAW-009"], status="decided"),

    D(id="ADD-D15", iteration="ADD-I5", kind="tactic",
      title="Reversibility now has to include what is queued on a device",
      element="ops/reversibility",
      responsibilities="Exports every store in open formats, and states what could not be "
                       "exported because it had not left a handset.",
      interfaces="exportAll, extended with a device queue census rather than a silent omission.",
      alternatives="Export server stores only and call it complete, rejected because it would "
                   "make a contractual promise quietly untrue.",
      rationale="This is the one commitment the native decision genuinely moves. Data at rest "
                "on ten handsets is Beta's data too.",
      drivers=["QAW-012"], status="decided"),

    D(id="ADD-D16", iteration="ADD-I5", kind="tactic",
      title="The approval gate and the refusals stay in the reasoning and outbound layers",
      element="bff/approvals, outbound/service-memo, graph/action",
      responsibilities="Binds an approval to a payload, refuses an unbound or altered payload, "
                       "refuses invented codes and refuses commitments.",
      interfaces="Unchanged. The native client renders the approval; it does not hold it.",
      alternatives="Approve on the device and trust the flag, rejected because it would move a "
                   "control to the least trustworthy place in the system.",
      rationale="Rendering an approval and holding one are different jobs. Keeping the hold "
                "server side is what keeps QAW-013, QAW-015 and QAW-020 true after the client "
                "changes.",
      drivers=["QAW-013", "QAW-014", "QAW-015", "QAW-020"], status="decided"),

    D(id="ADD-D17", iteration="ADD-I1", kind="deployment",
      title="iOS is built and signed in the cloud so the release path has no single machine",
      element="delivery pipeline",
      responsibilities="Produces both store artefacts from one source tree on every release.",
      interfaces="EAS Build for iOS and Android; the same commit produces both.",
      alternatives="Build iOS on the MacBook, rejected as a release path through a machine last "
                   "seen 53 days ago. Two pipelines, rejected because it makes the one codebase "
                   "requirement unverifiable at the point it matters.",
      rationale="A build that can produce only one artefact must fail, and it cannot fail "
                "usefully if the other artefact needs someone to wake a laptop.",
      drivers=["QAW-021"], concern="AC3", status="pending accounts"),

    D(id="ADD-D18", iteration="ADD-I4", kind="tactic",
      title="A refused microphone is a first class state, not an error path",
      element="voice/capture, the visit screen",
      responsibilities="Distinguishes permission never asked, permission refused, no recogniser "
                       "configured and recogniser unreachable, and says which one it is.",
      interfaces="selectInputMode gains the platform permission state; the screen falls back to "
                 "typing and names the reason.",
      alternatives="Treat a refusal as an outage and retry, rejected because a store "
                   "application can have its microphone permission revoked in settings at any "
                   "time and retrying tells the representative nothing. Ask again on every "
                   "open, rejected as the behaviour that trains people to deny permanently.",
      rationale="On the web the only failure was no recogniser. On a store application a "
                "permission can be refused at install, revoked later, or restricted by mobile "
                "device management, and each of those needs a different sentence.",
      drivers=["QAW-018"], concern="AC3", status="decided"),

    D(id="ADD-D19", iteration="ADD-I1", kind="deployment",
      title="Production data access is gated in the pipeline, not in a meeting",
      element="ops/security, the delivery pipeline",
      responsibilities="Refuses a production data configuration unless a dated passing "
                       "penetration test is on file, and records the refusal.",
      interfaces="penTestGate, already exported, moved from advisory to a deployment "
                 "precondition the pipeline evaluates.",
      alternatives="Track it as a project milestone, rejected because a milestone is a promise "
                   "and a gate is a control, and this one is a condition of access. Gate it "
                   "manually at go live, rejected because the person under time pressure at go "
                   "live is the worst possible check.",
      rationale="Access is the project's critical path and the client named the penetration "
                "test as a precondition. A control that lives in a slide is not a control.",
      drivers=["QAW-008"], status="decided"),
]

# Left open on purpose, with the reason, because "not addressed" and "not yet
# reached" are different states and only one of them is a risk.
DEFERRED = {
    "QAW-022": "Server side and unchanged by the native decision. The harness is sized against "
               "the back end for front end, not the handset, so it belongs in the round that "
               "takes load rather than this one. Nothing about it got harder today.",
    "QAW-005": "The brief budget is enforced in graph/brief and already throws rather than "
               "shipping late. The native client renders it; it does not time it. Revisit when "
               "the round covers on device rendering cost.",
}

VIEWS = [
    ("V1", "Module decomposition after the round",
     "apps/native  ->  packages/*  (imported, unchanged)\n"
     "apps/native  ->  bff  (HTTPS, bearer token, the only transport)\n"
     "bff          ->  adapters/*  ->  ProClient | SAP | Graph | PowerBI | catalogue | OSRM\n"
     "bff          ->  graph/*  ->  reasoning service (resident, EU)\n"
     "bff          ->  outbound/*  (the only layer that acts outside the system)\n"
     "ops/*        ->  packaging, stores, reversibility, metrics, security"),
    ("V2", "The credential boundary",
     "device: token in Keychain or Keystore, no client secret, no downstream credential\n"
     "  |  bearer token\n"
     "bff: exchanges on behalf of, holds every downstream credential, checks identity per request\n"
     "  |\n"
     "adapters and outbound: hold the sending credentials, never reachable from the device"),
    ("V3", "The offline path",
     "capture -> enqueue(idempotency key) -> SQLite on device (survives process death)\n"
     "        -> drain on connectivity -> bff -> ledger + audit row\n"
     "state is one of stored | queued | sent, and nothing may set sent optimistically"),
]


# ------------------------------------------------------------- step 7, the gap
def qaw_scenarios() -> dict:
    """The drivers come from the workshop, not from here.

    Reading them back from the lakehouse is what stops the design and the
    workshop drifting apart: a decision may only cite a scenario that exists.
    """
    import lancedb

    tbl = lancedb.connect(LAKEHOUSE).open_table("qaw_scenarios")
    return {r["scenario_id"]: r for r in tbl.to_arrow().to_pylist()}


def verify(rows: dict, scenarios: dict) -> list[str]:
    problems = []

    for cid, title, uid, quote in CONSTRAINTS + [(f[0], f[1], f[2], f[3]) for f in PRIMARY_FUNCTIONALITY]:
        text = rows.get(uid)
        if text is None:
            problems.append(f"{cid}: {uid} is not in the artifact table")
        elif quote not in text:
            problems.append(f"{cid}: {uid} does not contain {quote!r}")

    known_iterations = {i["id"] for i in ITERATIONS}
    for d in DECISIONS:
        if not d["drivers"] and not d.get("concern"):
            problems.append(f"{d['id']}: names no driver and no concern, so it is a preference "
                            f"rather than a design decision")
        for drv in d["drivers"]:
            if drv not in scenarios:
                problems.append(f"{d['id']}: driver {drv} is not in Beta.qaw_scenarios")
        if d["iteration"] not in known_iterations:
            problems.append(f"{d['id']}: iteration {d['iteration']} does not exist")
        if not d["alternatives"].strip():
            problems.append(f"{d['id']}: records no alternative, and a decision with no "
                            f"alternative was not a decision")

    for it in ITERATIONS:
        for drv in it["drivers"]:
            if drv not in scenarios:
                problems.append(f"{it['id']}: driver {drv} is not in Beta.qaw_scenarios")
    return problems


def coverage(scenarios: dict) -> tuple[dict, list, list]:
    """Which scenarios this round answers, and which it leaves open."""
    addressed = {}
    for d in DECISIONS:
        for drv in d["drivers"]:
            addressed.setdefault(drv, []).append(d["id"])
    open_refined = [s for sid, s in scenarios.items()
                    if sid not in addressed and s["is_refined"]]
    open_raw = [s for sid, s in scenarios.items()
                if sid not in addressed and not s["is_refined"]]
    open_refined.sort(key=lambda s: s["priority_rank"])
    open_raw.sort(key=lambda s: s["priority_rank"])
    return addressed, open_refined, open_raw


DECISION_SCHEMA = pa.schema([
    ("decision_id", pa.string()), ("round_id", pa.string()), ("round_date", pa.string()),
    ("method", pa.string()), ("iteration_id", pa.string()), ("iteration_goal", pa.string()),
    ("design_concept_kind", pa.string()), ("title", pa.string()), ("element", pa.string()),
    ("responsibilities", pa.string()), ("interfaces", pa.string()),
    ("alternatives_considered", pa.string()), ("rationale", pa.string()),
    ("drivers_addressed", pa.list_(pa.string())), ("driver_titles", pa.list_(pa.string())),
    ("concern_addressed", pa.string()), ("status", pa.string()),
    ("add_step_produced", pa.int32()), ("vector", pa.list_(pa.float32())),
])

ROUND_SCHEMA = pa.schema([
    ("round_id", pa.string()), ("round_date", pa.string()), ("method", pa.string()),
    ("record_kind", pa.string()), ("record_id", pa.string()), ("title", pa.string()),
    ("body", pa.string()), ("add_step", pa.int32()),
    ("evidence_unit_id", pa.string()), ("evidence_quote", pa.string()),
])


def build(scenarios: dict) -> tuple[list, list, dict, list, list]:
    goals = {i["id"]: i["goal"] for i in ITERATIONS}
    decisions = []
    for d in DECISIONS:
        decisions.append({
            "decision_id": d["id"], "round_id": ROUND_ID, "round_date": ROUND_DATE,
            "method": METHOD, "iteration_id": d["iteration"],
            "iteration_goal": goals[d["iteration"]],
            "design_concept_kind": d["kind"], "title": d["title"], "element": d["element"],
            "responsibilities": d["responsibilities"], "interfaces": d["interfaces"],
            "alternatives_considered": d["alternatives"], "rationale": d["rationale"],
            "drivers_addressed": d["drivers"],
            "driver_titles": [scenarios[x]["title"] for x in d["drivers"]],
            "concern_addressed": d.get("concern", ""), "status": d["status"],
            "add_step_produced": 6,
        })

    addressed, open_refined, open_raw = coverage(scenarios)

    record = []
    record.append(dict(round_id=ROUND_ID, round_date=ROUND_DATE, method=METHOD,
                       record_kind="design_purpose", record_id="PURPOSE", title="Design purpose",
                       body=DESIGN_PURPOSE, add_step=1, evidence_unit_id="", evidence_quote=""))
    for fid, title, uid, quote in PRIMARY_FUNCTIONALITY:
        record.append(dict(round_id=ROUND_ID, round_date=ROUND_DATE, method=METHOD,
                           record_kind="primary_functionality", record_id=fid, title=title,
                           body=quote, add_step=1, evidence_unit_id=uid, evidence_quote=quote))
    for cid, title, uid, quote in CONSTRAINTS:
        record.append(dict(round_id=ROUND_ID, round_date=ROUND_DATE, method=METHOD,
                           record_kind="constraint", record_id=cid, title=title, body=quote,
                           add_step=1, evidence_unit_id=uid, evidence_quote=quote))
    for aid, body in ARCHITECTURAL_CONCERNS:
        record.append(dict(round_id=ROUND_ID, round_date=ROUND_DATE, method=METHOD,
                           record_kind="concern", record_id=aid, title=body[:70], body=body,
                           add_step=1, evidence_unit_id="", evidence_quote=""))
    for it in ITERATIONS:
        record.append(dict(round_id=ROUND_ID, round_date=ROUND_DATE, method=METHOD,
                           record_kind="iteration", record_id=it["id"], title=it["goal"],
                           body=(f"Drivers selected (step 2): {', '.join(it['drivers'])}. "
                                 f"Elements refined (step 3): {'; '.join(it['elements'])}. "
                                 f"Analysis (step 7): {it['analysis']}"),
                           add_step=7, evidence_unit_id="", evidence_quote=""))
    for vid, title, body in VIEWS:
        record.append(dict(round_id=ROUND_ID, round_date=ROUND_DATE, method=METHOD,
                           record_kind="view", record_id=vid, title=title, body=body,
                           add_step=6, evidence_unit_id="", evidence_quote=""))
    for s in open_refined + open_raw:
        record.append(dict(round_id=ROUND_ID, round_date=ROUND_DATE, method=METHOD,
                           record_kind="open_driver", record_id=s["scenario_id"],
                           title=s["title"],
                           body=(f"No decision in this round addresses it. Rank "
                                 f"{s['priority_rank']}, {s['quality_attribute']}, "
                                 f"{'refined' if s['is_refined'] else 'raw'}. "
                                 f"{s['risk_if_unmet']} "
                                 + (f"DEFERRED ON PURPOSE: {DEFERRED[s['scenario_id']]}"
                                    if s["scenario_id"] in DEFERRED else
                                    "Outside version one as scoped.")),
                           add_step=7, evidence_unit_id="", evidence_quote=""))
    return decisions, record, addressed, open_refined, open_raw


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


def write_report(decisions, record, scenarios, addressed, open_refined, open_raw) -> None:
    goals = {i["id"]: i for i in ITERATIONS}
    out = [
        "# Attribute Driven Design, round 1",
        "",
        f"Method: **{METHOD}**. Round `{ROUND_ID}`, {ROUND_DATE}.",
        "",
        "Generated by `tools/add.py`. Drivers are read back from `Beta.qaw_scenarios`, so a",
        "decision cannot cite a scenario the workshop did not produce, and constraints are",
        "checked verbatim against the artifact table. Stored as `Beta.add_decisions` and",
        "`Beta.add_round`.",
        "",
        "## Step 1, the five inputs",
        "",
        f"**Design purpose.** {DESIGN_PURPOSE}",
        "",
        "**Primary functionality.**", "",
    ]
    for fid, title, uid, quote in PRIMARY_FUNCTIONALITY:
        out.append(f"- `{fid}` {title} | `{uid}` \"{quote}\"")
    out += ["", "**Constraints.**", "",
            "| Id | Constraint | Evidence |", "| --- | --- | --- |"]
    for cid, title, uid, quote in CONSTRAINTS:
        out.append(f"| `{cid}` | {title} | `{uid}` |")
    out += ["", "**Architectural concerns.**", ""]
    for aid, body in ARCHITECTURAL_CONCERNS:
        out.append(f"- `{aid}` {body}")
    out += ["", "**Quality attributes.** The 25 scenarios of `QAW-BETA-V1-20260825`, unchanged.", ""]

    out += ["## Steps 2 to 7, the iterations", ""]
    for it in ITERATIONS:
        mine = [d for d in decisions if d["iteration_id"] == it["id"]]
        out += [f"### {it['id']}. {it['goal']}", "",
                f"**Drivers selected (step 2).** " +
                ", ".join(f"`{d}` {scenarios[d]['title']}" for d in it["drivers"]) or "none",
                "",
                f"**Elements refined (step 3).** {'; '.join(it['elements'])}",
                "",
                f"**Decisions (steps 4 to 6).** {len(mine)}", ""]
        for d in mine:
            out += [f"#### {d['decision_id']}. {d['title']}", "",
                    f"*{d['design_concept_kind']} | {d['element']} | {d['status']}*", "",
                    f"- **Responsibilities.** {d['responsibilities']}",
                    f"- **Interfaces.** {d['interfaces']}",
                    f"- **Alternatives considered.** {d['alternatives_considered']}",
                    f"- **Rationale.** {d['rationale']}",
                    f"- **Drivers addressed.** " + (", ".join(f"`{x}`" for x in d["drivers_addressed"]) or "none, addresses concern " + d["concern_addressed"]),
                    ""]
        out += [f"**Analysis (step 7).** {it['analysis']}", ""]

    out += ["## Step 6, sketched views", ""]
    for vid, title, body in VIEWS:
        out += [f"### {vid}. {title}", "", "```", body, "```", ""]

    out += ["## Step 7, what this round does not answer", "",
            f"{len(addressed)} of {len(scenarios)} scenarios are addressed by a decision in "
            f"this round. The rest are listed here rather than left to be discovered.", ""]
    if open_refined:
        out += ["**Refined scenarios with no decision yet.**", ""]
        for s in open_refined:
            why = DEFERRED.get(s["scenario_id"], "")
            out.append(f"- `{s['scenario_id']}` rank {s['priority_rank']}, "
                       f"{s['quality_attribute']}: {s['title']}"
                       + (f" **Deferred on purpose.** {why}" if why else ""))
        out.append("")
    if open_raw:
        out += ["**Raw scenarios, outside version one.**", ""]
        for s in open_raw:
            out.append(f"- `{s['scenario_id']}` {s['quality_attribute']}: {s['title']}")
        out.append("")
    (REPO / "documents" / "ADD_round1_20260825.md").write_text("\n".join(out), "utf-8")


def main() -> int:
    rows = {r["unit_id"]: (r["text"] or "")
            for r in pq.read_table(PARQUET, columns=["unit_id", "text"]).to_pylist()}
    scenarios = qaw_scenarios()
    problems = verify(rows, scenarios)
    decisions, record, addressed, open_refined, open_raw = build(scenarios)

    print(METHOD)
    print(f"{ROUND_ID}, {ROUND_DATE}")
    print(f"  {len(ITERATIONS)} iterations, {len(DECISIONS)} design decisions, "
          f"{len(VIEWS)} sketched views")
    print(f"  {len(CONSTRAINTS)} constraints and {len(PRIMARY_FUNCTIONALITY)} primary "
          f"functions, each checked against the artifact table")
    print(f"  drivers addressed: {len(addressed)} of {len(scenarios)} scenarios")
    print(f"  left open: {len(open_refined)} refined, {len(open_raw)} raw")
    by_status = {}
    for d in DECISIONS:
        by_status[d["status"]] = by_status.get(d["status"], 0) + 1
    print(f"  decision status: {by_status}")
    if open_refined:
        print("\n  refined scenarios with no decision in this round:")
        for s in open_refined:
            print(f"    {s['scenario_id']} rank {s['priority_rank']:>2}  "
                  f"{s['quality_attribute']:<18} {s['title'][:58]}")

    if problems:
        print("\nTHE DESIGN DOES NOT MATCH ITS INPUTS")
        for p in problems:
            print("  " + p)
        return 1
    print("\nevery constraint verbatim, every driver a real scenario, every decision "
          "carrying an alternative")

    write_report(decisions, record, scenarios, addressed, open_refined, open_raw)
    print("wrote documents/ADD_round1_20260825.md")

    if "--write" not in sys.argv:
        print("dry run. pass --write to store in the lakehouse")
        return 0

    import lancedb
    vecs = embed([f"{d['title']}. {d['rationale']} {d['responsibilities']}" for d in decisions])
    for i, d in enumerate(decisions):
        d["vector"] = [float(x) for x in vecs[i]] if vecs else []

    db = lancedb.connect(LAKEHOUSE)
    existing = set(db.table_names())
    for name, data, schema, key in (("add_decisions", decisions, DECISION_SCHEMA, "decision_id"),
                                    ("add_round", record, ROUND_SCHEMA, "record_id")):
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
