#!/usr/bin/env python3
"""Where two sources in the artifact table disagree, and what it costs.

The parquet makes every source queryable together. This is what that buys: a
register of the places where two of them say different things, each side pinned
to the row that says it, with the quote checked to be actually there.

The register is written by hand, because noticing that a framing fee moved from
eight thousand to seven thousand is reading, not string matching. What is
mechanical is the checking: every entry names two unit ids and quotes each of
them, and this refuses to pass if a unit id is missing from the table or a quote
is not present verbatim in the row it claims to come from. A conflict register
that drifts from its sources is worse than none, because it reads as current.

Entries become rows of kind `conflict` in the parquet, so the disagreement is in
the same table as the things disagreeing.

    python tools/deltas.py            # check the register against the parquet
"""
from __future__ import annotations

import pathlib
import sys

import pyarrow.parquet as pq

REPO = pathlib.Path(__file__).resolve().parent.parent
PARQUET = REPO / "artifacts" / "beta_artifacts.parquet"

# One caveat governs every V9 entry below, and it is now weaker than it was.
# A file named V9_Internal_FINAL.pdf sits in the user's Google Drive, dated
# 7 August 2026 on its face, exported on 8 August, carrying the reference
# PROP BETA 2026 001 V9 and a validity of thirty days from issue. That is an
# issued artefact in every respect except a covering message, which the mailbox
# on this machine does not hold. So the V9 sides below cite the FINAL rather
# than the working pptx, and the open question is narrower: not whether V9
# exists but whether it reached Beta. That is a question for Yves.

# left  = the source the requirement tree is grounded in, or our own model
# right = the source that disagrees with it
# ruling = which one governs, and why, in the engagement's own authority order
CONFLICTS: list[dict] = [
    {
        "id": "D1",
        "topic": "The framing fee moved",
        "left": ("P13", "8 000 €"),
        "right": ("P9F#page18", "7 000 EUR fixed"),
        "ruling": "The V9 deck is the later revision of the same client facing document, "
                  "so it governs the figure. The requirement tree, the claims register and "
                  "every document built from them still carry 8 000.",
        "consequence": "CLAIM:8,000 cites P13 and P16 and is now stale. Any document quoting "
                       "the framing fee to Beta is quoting the superseded number.",
        "severity": "high",
    },
    {
        "id": "D2",
        "topic": "The Build package now carries a number, and it is below our own effort model",
        "left": ("CLAIM:163 to 240", "computed, every version one package added"),
        "right": ("P9F#page18", "Indicative envelope of 28 000 to 34 000 EUR"),
        "ruling": "V2 priced the Build package as X, deliberately, pending framing. V9 commits "
                  "an indicative envelope in front of the client.",
        "consequence": "The package table in the architecture document totals version one at 163 "
                       "to 240 person days. At the 500 EUR per day floor of the rate band swept "
                       "in Phase E that is 81 500 to 120 000 EUR, so the envelope shown to the "
                       "client is roughly a third of the low end of its own cost basis. Either "
                       "the effort model, the rate band or the envelope is wrong, and the deck "
                       "is the one the client has seen.",
        "severity": "high",
    },
    {
        "id": "D3",
        "topic": "Run maintenance is priced below its own sizing",
        "left": ("P14", "Maintenance and support"),
        "right": ("P9F#page19", "Indicative 7500 EUR per year for the pilot perimeter"),
        "ruling": "V9 is the later revision and puts a figure where V2 had a placeholder.",
        "consequence": "The Run stream was sized at 22 to 44 person days a year against the "
                       "24 business hour response commitment. At 500 EUR per day that is 11 000 "
                       "to 22 000 EUR, so 7 500 buys 15 days at the floor rate and fewer above it.",
        "severity": "high",
    },
    {
        "id": "D4",
        "topic": "Inference is capped at a figure the model cost analysis does not need",
        "left": ("CLAIM:1,090", "computed, annual model spend at ten users"),
        "right": ("P9F#page19", "500 EUR per month"),
        "ruling": "Both are ours. The deck figure is what the client will hold us to.",
        "consequence": "6 000 EUR a year against a computed 1 090 dollars of model spend at ten "
                       "users. The gap is margin or it is a misread of the cap, and the deck "
                       "calls it indicative and defers it to IT after framing, which is the "
                       "sentence to keep.",
        "severity": "medium",
    },
    {
        "id": "D5",
        "topic": "The payment schedule was withdrawn",
        "left": ("P15", "Framing 30 percent at signature"),
        "right": ("P9F#page21", "The payment schedule and the firm quote are established at the "
                                "end of framing"),
        "ruling": "V9 governs. The staged 30, 40, 30 schedule is no longer offered.",
        "consequence": "Any cash flow model built on the V2 schedule is modelling terms that are "
                       "no longer on the table.",
        "severity": "medium",
    },
    {
        "id": "D6",
        "topic": "Every P key is positional, and the deck has moved",
        "left": ("P5", "02. SCOPE"),
        "right": ("P9I#slide6", "02. SCOPE"),
        "ruling": "Neither is wrong. The evidence key is a slide number, and V9 inserts slides "
                  "ahead of the ones the tree cites.",
        "consequence": "Measured rather than asserted: all 16 cited slides carry different "
                       "content at their own number in V9, so every P citation in the tree "
                       "would resolve to the wrong slide. The offset is not constant, +0 to +7 "
                       "in the internal revision and +0 to +5 in the New Now one, so no single "
                       "correction repoints them. Six of the sixteen were rewritten rather than "
                       "moved, the TERMS slide most of all at 0.14 similarity. "
                       "corpus/DECK_V2_TO_V9.json holds the slide by slide mapping and "
                       "corpus/CITATION_ANCHORS.json pins each citation to the text it was made "
                       "against, so the next move breaks loudly.",
        "severity": "high",
    },
    {
        "id": "D7",
        "topic": "A second partner appears in the client deck",
        "left": ("P5", "A complete end to end solution, one accountable partner"),
        "right": ("P9F#page5", "Bartholdi Labs | New Now"),
        "ruling": "The New Now variant of V9 puts the partner in front of the client. In V2, "
                  "New Now appears only as a benchmark quote in the group thread at W7.",
        "consequence": "The delivery model in the tree assumes one accountable party. A two "
                       "partner model changes who owns the connector, the credentials and the "
                       "security conversation, none of which the requirements reflect.",
        "severity": "high",
    },
    {
        "id": "D8",
        "topic": "A demo to Beta leadership in early September was committed on a call",
        "left": ("P11", "08. APPROACH AND TIMELINE"),
        "right": ("C20260817-163549:25", "that we will present with the leadership of Beta early September."),
        "ruling": "The proposal timeline runs from framing to a ninety day pilot. The call adds "
                  "a leadership demo ahead of it. A call is intent, not scope, so this is a "
                  "question for the engagement rather than a requirement.",
        "consequence": "No node, no assertion and no package covers a demo build. It is being "
                       "planned outside the requirement tree, which is how work arrives unpriced.",
        "severity": "high",
    },
    {
        "id": "D9",
        "topic": "Reseller potential analysis is asked for and is not in version one",
        "left": ("E2", "Manager cockpit"),
        "right": ("C20260817-170739:73", "for us regarding how we could measure potential for a given reseller."),
        "ruling": "E2 excludes the manager cockpit from version one. Measuring reseller "
                  "potential is cockpit work by another name.",
        "consequence": "Asked for on 17 August, excluded on 5 August, and nothing in between "
                       "records the change. Either the exclusion holds or the scope moved.",
        "severity": "medium",
    },
    {
        "id": "D10",
        "topic": "Tender matching at catalogue scale goes beyond the equivalence the deck sells",
        "left": ("P7", "04. THE AI SALES ASSISTANT"),
        "right": ("C20260817-170739:111", "So it's a hell of a job when we receive, let's say, a tender with the references, FACOM or equivalent, to put it, let's say, in font."),
        "ruling": "P7 sells competitor equivalence on core hand tools with the Wera gap named. "
                  "The call asks for tender response across hundreds to thousands of references.",
        "consequence": "R13 covers equivalence lookup, not tender ingestion and response. The "
                       "coverage claim of roughly eighty percent on core hand tools is a "
                       "different promise from answering a tender, and the second one is what "
                       "was asked for.",
        "severity": "medium",
    },
    {
        "id": "D11",
        "topic": "The pricing grid and the package table disagree about how many days version one is",
        "left": ("CLAIM:163 to 240", "computed, every version one package added"),
        "right": ("CLAIM:60,500", "computed, 121 person days at 500"),
        "ruling": "The package table is the one built from the work packages and printed in the "
                  "document, so it governs. The grid is anchored to a 121 to 178 range that "
                  "nothing in the current document produces.",
        "consequence": "Every figure in the pricing grid rests on 121 or 178 days: 60 500, "
                       "89 000, 72 600, 106 800, 84 700, 124 600, 96 800, 142 400. The claim "
                       "verifier passes all of them because the arithmetic is self consistent, "
                       "and self consistent arithmetic on the wrong input is exactly the defect "
                       "a recompute cannot catch. None of those figures appears in the prose of "
                       "either document any more, so the grid is a stranded artifact.",
        "severity": "high",
    },
    {
        "id": "D12",
        "topic": "The proposal tells the client a number about our own gate that is no longer true",
        "left": ("GATE:verdict", "assertions 321"),
        "right": ("P9F#page16", "132 requirement nodes and 140 assertions, failing closed on every commit"),
        "ruling": "The gate is the fact. The deck is the claim, and the claim is stale: the tree "
                  "reached 202 nodes and 321 assertions on 6 August, the day before the deck is "
                  "dated.",
        "consequence": "This is the one conflict where the client facing document understates "
                       "us rather than overstating, which makes it tempting to leave. It should "
                       "not be left. A figure quoted to a client about our own build has to be "
                       "the figure the build reports, or the next one nobody checks will be the "
                       "one that flatters. Half of it is closed: the graph README carried the "
                       "same stale 132 and 140 and its figures are now generated by "
                       "tools/refresh_graph_readme.py, with --check failing when they drift. The "
                       "half that remains is the deck, which is not ours to edit.",
        "severity": "medium",
    },
    {
        "id": "D13",
        "topic": "The product must be native on both stores, and the deck sells a web app",
        "left": ("P9F#page6", "A web app installable on any phone, built for reps on the road."),
        "right": ("NOTE:documents/DECISION_native_mobile_apps.md",
                  "Version one ships as a **native Android application and a native iOS\napplication**"),
        "ruling": "The proposal is the client facing authority on what was sold. The technology "
                  "decision is the CTO's, and it is recorded as a hard requirement on 25 August "
                  "2026. Both are true at once, which is the definition of a conflict rather "
                  "than a mistake: the deck now describes something we are not going to build.",
        "consequence": "The scope slide needs one sentence changed before the deck is shown "
                       "again, and the change is in Beta's favour, native applications in both "
                       "stores rather than a page saved to a home screen. Underneath it, "
                       "apps/mobile is a React 19 application built by Vite and served from the "
                       "product image; the interface layer is rewritten and the BFF, reasoning "
                       "service, adapters and ledger are untouched. X4 offline stops being a "
                       "browser concession and becomes the real case, a van with no signal.",
        "severity": "high",
    },
]


def main() -> int:
    if not PARQUET.exists():
        print("no parquet, run tools/artifacts_parquet.py first")
        return 1
    rows = {r["unit_id"]: r for r in
            pq.read_table(PARQUET, columns=["unit_id", "text", "artifact_title"]).to_pylist()}

    problems: list[str] = []
    for c in CONFLICTS:
        for side in ("left", "right"):
            uid, quote = c[side]
            row = rows.get(uid)
            if row is None:
                problems.append(f"{c['id']} {side}: {uid} is not in the table")
            elif quote not in row["text"]:
                problems.append(f"{c['id']} {side}: {uid} does not contain {quote!r}")

    for c in CONFLICTS:
        left_uid, right_uid = c["left"][0], c["right"][0]
        print(f"{c['id']:4} [{c['severity']:6}] {c['topic']}")
        print(f"       {left_uid:24} {c['left'][1][:70]!r}")
        print(f"       {right_uid:24} {c['right'][1][:70]!r}")
    print()
    if problems:
        print("REGISTER DOES NOT MATCH THE TABLE")
        for p in problems:
            print("  " + p)
        return 1
    high = sum(1 for c in CONFLICTS if c["severity"] == "high")
    print(f"{len(CONFLICTS)} conflicts, {high} high, every quote present in the row it cites")

    doc = [
        "# Where the sources disagree",
        "",
        "Generated by `tools/deltas.py` from the register in that file. Every quote",
        "below was checked to be present verbatim in the row it cites, in",
        "`artifacts/beta_artifacts.parquet`. If a source changes and a quote stops",
        "matching, the tool fails rather than printing a stale finding.",
        "",
        "**One caveat governs every V9 entry.** The two V9 decks are on this machine,",
        "in Downloads, and nothing on this machine records them being sent to Beta:",
        "the mailbox holds no covering message and no attachment of either file. So",
        "\"V9 governs\" is a ruling about which revision is later, not a finding that",
        "the client has seen it. If V9 was never issued, D1 through D7 are internal",
        "drift rather than client facing commitments, which is a materially different",
        "problem and an easier one.",
        "",
        f"**{len(CONFLICTS)} conflicts, {high} of them high severity.**",
        "",
    ]
    for c in CONFLICTS:
        (lu, lq), (ru, rq) = c["left"], c["right"]
        doc += [
            f"## {c['id']}. {c['topic']}",
            "",
            f"*Severity: {c['severity']}*",
            "",
            f"- `{lu}` ({rows[lu]['artifact_title']}): \"{lq}\"",
            f"- `{ru}` ({rows[ru]['artifact_title']}): \"{rq}\"",
            "",
            f"**Which governs.** {c['ruling']}",
            "",
            f"**What it costs.** {c['consequence']}",
            "",
        ]
    (REPO / "artifacts" / "DELTAS.md").write_text("\n".join(doc), "utf-8")
    print("wrote artifacts/DELTAS.md")
    return 0


if __name__ == "__main__":
    sys.exit(main())
