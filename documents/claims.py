#!/usr/bin/env python3
"""Claims audit for the architecture document.

The coverage gate proves the requirements are grounded. It says nothing about
the PROSE: a sentence can state a figure, a date or a name that appears in no
source and the gate will still pass. This closes that hole.

The process, and it is deliberately mechanical:

  1  render the document to visible text, dropping code, identifiers and the
     generated tables, because those already carry their evidence in the row
  2  extract every falsifiable token from the prose: quantities, dates, money,
     percentages, and the named people, places and products
  3  look each one up in the register below, which maps a claim to the source
     that authorises it
  4  anything unregistered is reported and the audit exits non zero

A claim in the register is not automatically true. It is traceable, which is
the property that can be checked mechanically. Truth is checked by reading the
source, and the register records which source to read.
"""
from __future__ import annotations

import pathlib
import re
import sys

HERE = pathlib.Path(__file__).parent
HTML = HERE / "beta_togaf.html"

# --------------------------------------------------------------- the register
# key: the token as it appears in prose. value: the source that authorises it.
REGISTER: dict[str, str] = {
    # --- the client and the market, from the proposal and the specification
    "250": "P4, around two hundred fifty distributors",
    "16,000": "P4, about sixteen thousand references",
    "sixteen thousand": "P4",
    "57": "P6, fifty seven product families",
    "fifty seven": "P6",
    "two to five": "P4, current qualified visits per day",
    "one to two": "S3.6, the K2 baseline",
    "six to seven": "S2.1, field representatives",
    "fifteen departments": "S2.1, territory size",
    "fifteen years": "S2.4, Facom under Stanley Black and Decker",

    # --- the cadence model
    "eleven": "S3.4, class A visits per year",
    "four": "S3.4, class B visits per year, and the qualified contacts floor",
    "two": "S3.4, class C visits per year",
    "220": "S3.4, working days, pending the 214 alignment",
    "214": "S3.5 and S18.6, the tournee sheet figure the signed definition must reconcile against "
           "the 220 of S3.4. Named here rather than left implicit because the losing figure of a "
           "declared conflict is still a figure the reader will meet in the specification",
    "four qualified contacts": "S3.4",

    # --- the plan and its dates
    "ninety": "P11 days 1 to 90, S16.3 the ninety day pilot after access",
    "90": "P11",
    "fifteen": "P11, days 1 to 15 baseline window",
    "sixty": "P11, days 16 to 60 production use",
    "27 or 28 August": "P16 \"August 27 or 28, 2026\", the IT meeting window",
    "8,000": "P13 and P16, the framing fee in euros",
    "eight thousand": "P13, P16",
    "first week of September": "P16, requirements interviews",
    "two to three weeks": "P11 framing, and S16.4 for the connector spike",
    "30 July": "S5.3 \"requested by the sponsor on 30 July\", and P4 \"July 30, 2026\"",
    "5 August": "P1 \"August 5, 2026\", the date of the proposal, the email and the call",
    "3 August": "the specification version 2.0 date",
    "24 business hour": "P14, the support response commitment",

    # --- scope and sizing
    "ten users": "E1, target for the first version",
    "ten": "E1",
    "two representatives": "S4.1 \"Pilot representatives\", Guine and Carlini",
    "one hundred": "computed, ten times the ten user acceptance bar of E1",

    # --- the work packages, each an estimate from the anchors and the multiplier
    "25 to 36": "estimate, identity and adapter foundation",
    "15 to 22": "estimate, Microsoft 365 integration",
    "10 to 15": "S16.4 \"estimated two to three weeks\" at five days a week, the anchored package",
    "6 to 9": "estimate, reversibility and acceptance",
    "10 to 15": "estimate, packaging and the store discipline, costed as a port",
    "22 to 33": "estimate, delivery, governance and training",
    "8 to 12": "estimate, the deferred pre visit brief",

    # --- effort, anchored, and every range recomputed in verify_claims.py
    "two person days": "T:59 \"a day or two just to stand up something proving functionality\", confirmed at T:61",
    "ten to fifteen": "S16.4 two to three weeks, at five working days a week",
    "four times": "stated assumption, the hardening multiplier, to validate on package one",
    "155 to 228": "computed, every version one package added",
    "18 to 27": "computed, the two deferred packages added",
    "180 to 240": "computed, three to four people over twelve weeks, team size assumed",

    # --- the resource profile, an allocation of the same packages by role
    "24 to 36": "computed, the voice loop package",
    "60 to 88": "computed, foundation, connector, Microsoft and packaging added",
    "18 to 26": "computed, the planner package",
    "38 to 56": "computed, delivery, measurement and reversibility added",
    "15 to 22": "computed, the security package",
    "10 to 14": "computed, the measurement and Run package",
    "2.6 to 3.8": "computed, the total over the sixty working days of the window",
    "0.4 to 0.6": "computed, front end days over sixty",
    "1.0 to 1.5": "computed, back end days over sixty",
    "0.3 to 0.4": "computed, reasoning days over sixty",
    "0.6 to 0.9": "computed, delivery days over sixty",
    "0.3": "computed, security days over sixty",

    # --- the model layer and cost
    "5.00": "published per million token input rate, Opus tier",
    "25.00": "published per million token output rate, Opus tier",
    "1.00": "published input rate, Haiku tier",
    "3.00": "published input rate, Sonnet tier",
    "15.00": "published output rate, Sonnet tier",
    "1,090": "computed, annual model spend at ten users",
    "378": "computed, visit debrief line",
    "266": "computed, day plan line",
    "446": "computed, voice action line",
    "9": "computed, dollars per representative per month",
    "6,500": "computed, sensitivity at sixty representatives",
    "0.043": "computed, per debrief",
    "0.121": "computed, per day plan",
    "0.0135": "computed, per voice action",

    # --- the voice contract
    "800": "S6.4.2 \"eight tenths of a second\", converted to milliseconds",
    "1500": "S6.4.2 \"one and a half seconds\", converted to milliseconds",
    "one minute": "P7, the pre visit brief budget",
    "three": "P7, discovery questions, exactly",
    "two rings": "S10.2, inbound answer time, option only",

    # --- the catalogue and equivalence
    "eighty percent": "P7, equivalence coverage on core hand tools",
    "eight hundred thirty": "S9.2, COFAQ points of sale",

    # --- the database: injected from the gate run below, never typed

    # --- named people
    "Mathias Haudebert": "S4.2, Country Manager and sponsor",
    "Roberto Ciceri": "S4.2, PDG of Gruppo Beta",
    "Yves Cabanac": "S4.2 and P1, engagement owner",
    "Rafael Zamora Riesco": "S4.2 and E, requirements interviews",
    "Sebastien Guine": "S4.1, pilot representative, industry",
    "Frederic Carlini": "S4.1, pilot representative, automotive",
    "Fabrice Giordano": "S4.1, dedicated demonstrator",
    "David Delamer": "S4.2, commercial director",
    "Nadine": "S4.2, customer service",
    "Travis Dayton": "P3, group CTO",
    "Thomas": "E0, in copy on the scope email as thomas@qytos.eu",

    # --- places and organisations
    "La Ciotat": "S2.1, Beta France base",
    "Rhone Alpes": "S4.1, pilot perimeter",
    "PACA": "S3.4, the two pilot sectors",
    "Sud Est": "S4.1, pilot perimeter",
    "Letztec": "P2, the group holding",
    "Qytos": "P2, the cybersecurity house",
    "Bartholdi": "P1 and P2",
    "Bartholdi Labs": "P1, the issuer of the proposal",
    "Bartholdi Tech": "P2 \"the engineering and delivery backbone\"",
    "Microsoft Graph": "P10 \"the scope of Microsoft Graph permissions\"",
    "Microsoft Foundry": "our decision list, the Azure route for the model",
    "Beta Utensili": "S2.1, the Italian parent",
    "Gruppo Beta": "P11 and S4.2",
    "COFAQ": "S9.2 and P6, the reseller list",
    "SOCODA": "S9.2, realisation declarations",
    "Facom": "P7 and S6.3.2",
    "USAG": "P7",
    "Wurth": "P7",
    "Gedore": "P7",
    "Wera": "P7, and the coverage gap",
    "Stanley Black and Decker": "S2.4",
    "ProClient": "P8 and S12.3",
    "SAP": "P8 and E3",
    "Power BI": "P8 and P10",
    "SharePoint": "P8 and S6.2.3",
    "Power Automate": "P8 \"a documented SharePoint and Power Automate fallback\". The specification "
                      "describes only a SharePoint holding pattern at S16.3, and the proposal governs",
    "Microsoft": "P8 and E3",
    "Entra": "P9 and S14.1",
    "Azure": "E3 \"Azure\", the estate Beta already runs. The deck never names Azure anywhere; P8 "
             "commits only to a Microsoft native production target, so the hosting decision rests on "
             "the scope email and not on the proposal",
    "France Central": "our decision, ADR 2, the region chosen to answer E4 sovereignty",
    "OSRM": "ADR 5, self hosted routing",
    "Outlook": "S6.1.2, the calendar of record",
    "Anthropic": "our decision, the inference provider",
    "Application Insights": "our decision, the Azure telemetry service",
    "Held Karp": "ADR 5, the exact ordering method",
    "LangGraph": "ADR 3, the reasoning substrate",
    "React": "our decision, the stack specified for this build",
    "Vite": "our decision, the build tool",
    "Fastify": "our decision, the Node framework",
    "Node": "our decision, the back end runtime",
    "Docker": "our decision, the container runtime the product targets",
    "GLiNER": "our decision, entity extraction resident in the image",
    "SQLite": "our decision, the transactional store inside the image",
    "DuckDB": "our decision, the analytical store inside the image",
    "MinIO": "our decision, the object store inside the image",
    "TOGAF": "the method itself, our decision to use it",
    "Iberia": "P14 and S16.5, rollout target",
    "Italy": "S7.5 \"notably Italy\", the agent based market, and S16.5 rollout",
        "France": "S2.1, Beta France, the pilot country",
    "Maghreb": "S2.1, Beta France covers France, the Maghreb and the overseas territories",
    "Gabriel Cruz": "SP, author of the product development standard",
    "19:34": "the time the product development standard arrived by Taildrop",
    "34": "19:34, the Taildrop arrival time of the standard",
    "19": "19:34, the Taildrop arrival time of the standard",
    "28 July": "SP \"28 juillet 2026\", the publication date of the standard",

    # --- the resource profile, derived from the effort model in Phase E
    "twelve": "computed, twelve working weeks across the pilot build window",

    # --- the productivity thesis, decomposed lever by lever in the specification
    "30 to 45": "S3.3, lever one, visit capture",
    "30 to 40": "S3.3, lever two, planning",
    "24 to 36": "S3.3, lever three, correspondence",
    "15 to 20": "S3.3, lever four, the pre visit brief",
    "10 to 15": "S3.3, lever five, inbound capture",
    "105 to 150": "computed, the five levers of S3.3 added at each end",
    "80 to 115": "computed, the three levers of S3.3 that version one delivers",
    "97.5": "computed, the central estimates of the three version one levers",
    "120": "S3.6 \"target minus one hundred twenty\", the K1 target in minutes",
    "22.5": "computed, the 120 minute K1 target less the 97.5 minute version one central",
    "eighty one percent": "computed, 97.5 minutes over the 120 minute K1 target",
    "twenty percent": "P12 \"roughly 20 percent uplift\" from routing alone",
    "four to five": "P12, the qualified appointment ambition of the full system",

    # --- selling time returned, from the levers, the population and the year
    "587 to 843": "computed, the version one levers over two pilot representatives",
    "1,760 to 2,952": "computed, the version one levers over six to seven representatives",
    "2,310 to 3,850": "computed, the full system levers over six to seven representatives",

    # --- the pricing grid, effort multiplied by a rate that is an input not a claim
    "500": "our decision, the lower point of the rate band swept in Phase E. A sweep point chosen to "
           "show sensitivity, not a rate proposed to the client",
    "600": "our decision, a middle point of the rate band swept in Phase E",
    "700": "our decision, a middle point of the rate band swept in Phase E",
    "800": "our decision, the upper point of the rate band swept in Phase E",
    "60,500": "computed, 121 person days at 500",
    "89,000": "computed, 178 person days at 500",
    "72,600": "computed, 121 person days at 600",
    "106,800": "computed, 178 person days at 600",
    "84,700": "computed, 121 person days at 700",
    "124,600": "computed, 178 person days at 700",
    "96,800": "computed, 121 person days at 800",
    "142,400": "computed, 178 person days at 800",
    "9,000 to 13,500": "computed, the 18 to 27 deferred days at 500",
    "10,800 to 16,200": "computed, the 18 to 27 deferred days at 600",
    "12,600 to 18,900": "computed, the 18 to 27 deferred days at 700",
    "14,400 to 21,600": "computed, the 18 to 27 deferred days at 800",

    # --- the value figures, from the weekly call, and ours rather than the client's
    # These entered the prose through the word riding weakness: "hundred" and
    # "thousand" are whole words of existing keys, so a hundred thousand euros
    # per representative rode in unchecked. They are the most consequential
    # numbers in the document, so each is pinned to the line that says it.
    "a hundred thousand": "WK:254 \"100k a year\", a representative including commission and before "
                          "bonus, plus the car. Yves's estimate on an internal call, not confirmed by "
                          "the client",
    "five to ten percent": "WK:272 \"5 to 10%\", the revenue increase expected from the two hours, "
                           "flagged by the speaker himself as needing tuning",
    "seven hundred thousand": "computed, five percent of the fourteen million of S2.1",
    "one million four hundred thousand": "computed, ten percent of the fourteen million of S2.1",
    "two to three new prospects": "WK:286 \"two to three new prospect of a week\", what K3 counts",
    "six months": "WK:258, ramp up to full productivity for a new representative",

    # --- the amortisation window, ours and marked as ours
    "three year": "our decision, the comparison window for cost per hour returned. No source states a "
                  "term: P14 sells the Run annually with no committed duration",

    # --- containerisation, ours and marked as ours. No source asks for it. It is
    # the answer to the jurisdiction problem in Phase D: it does not remove the
    # problem, it removes the cost of changing the answer to it. Registered here
    # because it is load bearing for a vision clause and carries no node.
    "container image": "our decision, every deployable ships as an image so hosting is a scheduling "
                       "choice rather than a rebuild. No source requests it: P8 commits the production "
                       "target to Microsoft native and E3 lists Azure in the estate, neither of which "
                       "says how the deployables are packaged",

    # --- the run stream sizing
    "22 to 44": "derived, a tenth to a fifth of a person over 220 days against the P14 response "
                "commitment",

    # --- the group thread, which asked for these sections and creates no scope
    "New Now": "W7, and T:15 \"a quote for the development of such a tool from New Now\"",

    # --- phrase anchors, pinned to the slide that actually carries them
    # The tokenizer only surfaces numbers and names, so a distinctive phrase can
    # be attributed to the wrong slide and nothing complains: the citation still
    # resolves, it just resolves to the wrong place. verify_claims checks every
    # register entry whether or not the tokenizer found it, so pinning the
    # load bearing phrases here makes misattribution a build failure. This set
    # exists because "hardened, secured production version" was cited to P5 and
    # lives on P6.
    "hardened, secured production version":
        "P6 \"the hardened, secured production version\", the sentence that sets the build ambition",
    "at cost conditions under NDA":
        "P13 \"Exceptional at cost conditions under NDA\", the pricing posture the grid depends on",
    "decisive first workstream":
        "P8 \"the decisive first workstream of the project\", the ProClient connector",
    "factual conversation":
        "P12 \"a factual conversation, not an opinion\", the day ninety review",
    "perpetual usage licence":
        "P15 \"Perpetual usage licence granted to Beta France on full Build payment\"",
    "flagship sales reference":
        "P4 \"Beta France becomes the flagship sales reference\", what the at cost Build buys",
    "three month warranty":
        "P15 \"Three month warranty after final acceptance\", a free correction period with no line "
        "in the Run stream",
    "critical security fixes without delay":
        "P9 and P15, both \"critical security fixes without delay\", tighter than the twenty four "
        "business hour response the maintenance sizing is against",
    "two hours returned per representative per day":
        "S1.2 \"two hours returned per representative per day\", the productivity objective",

    # --- identifiers and units, not quantities
    "001": "P1 \"PROP BETA 2026 001\", the proposal reference",
    "11": "the eleven Phase A steps, and the eleven work packages",
    "17": "17:27, the time the proposal arrived by Taildrop",
    "365": "E3 \"Microsoft 365\", a product name",
    "60": "P11, day sixty of the pilot",
    "61": "P11 \"Days 61 to 90\", and T:61 as a transcript line reference",
    "forty five": "P11, the days 16 to 60 window is forty five days",
    "twenty four": "P14, the support response commitment in business hours",
    "million": "the unit of the published token rate, not a quantity",
    "16": "16:13 CEST, the time of the request email",
    "13": "16:13 CEST, and 13:23 on the call",
    "23": "13:23 CEST, the moment on the call where the two additions were named",
}


# The figures the document quotes about its own database are read from the gate
# run rather than copied into the register by hand. Every earlier version of
# this file hardcoded them, so adding a node to the tree invalidated the audit
# silently and someone had to remember to edit two files.
def _gate_figures() -> dict[str, str]:
    import json
    cov = json.loads((HERE.parent / "requirements-graph" / "coverage.json").read_text())
    words = {9: "nine", 10: "ten", 11: "eleven", 12: "twelve", 13: "thirteen", 14: "fourteen",
             15: "fifteen", 16: "sixteen", 17: "seventeen", 18: "eighteen", 19: "nineteen",
             20: "twenty"}
    inv = cov["inventory"]
    figures = {
        "nodes": cov["nodes"],
        "leaves": cov["leaves"],
        "assertions": cov["assertions"],
        "exports claimed by a leaf": len({(n["module"], n["fn"]) for n in inv if n.get("fn")}),
        "requirement nodes": sum(1 for n in inv if n["kind"] == "requirement"),
        "derivation only nodes": sum(1 for n in inv if n["derivationOnly"]),
        "the ADM phase count": len(cov["byPhase"]),
    }
    out: dict[str, str] = {}
    for label, value in figures.items():
        out[str(value)] = f"gate run, {label}"
        if value in words:
            out[words[value]] = f"gate run, {label}"
    out["100"] = "gate run, all four thresholds"
    return out


REGISTER.update(_gate_figures())

# Tokens that are structural rather than claims: section numbers, list counts,
# and the vocabulary of the method. Excluded with the reason recorded.
STRUCTURAL = {
    "one", "first", "second", "third", "fourth", "fifth", "sixth", "seventh",
    "eighth", "ninth", "tenth", "eleventh", "1", "2", "3", "4", "5", "6", "7",
    "8", "0", "zero", "half", "twice", "both", "five", "six", "seven", "eight",
    "2026", "2.0", "V2", "V1", "12", "A.1", "A.2", "A.3", "A.4", "A.5", "A.6", "A.7",
    "A.8", "A.9", "A.10", "A.11",
}

NUM = re.compile(r"\b\d[\d,\.]*\b")
WORD_NUM = re.compile(
    r"\b(?:eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|"
    r"ninety|hundred|thousand|million)\b", re.I)
# A name is two or more capitalised words, or a single capitalised word that is
# NOT at the start of a sentence. That second rule is what removes the noise:
# "Access is gated" is a sentence opener, "reaches Facom" is a claim.
# Person shaped: two capitalised words where the second is not a known noun.
PERSON = re.compile(r"\b[A-Z][a-z]{2,}\s+[A-Z][a-z]{3,}\b")

COMMON_CAPS = {
    "The", "This", "That", "These", "Those", "There", "Their", "They", "It",
    "Every", "Each", "Both", "Where", "When", "What", "Which", "Who", "Why",
    "Whether", "Treating", "Taking", "Converting", "Quote", "Normalise",
    "Before", "After", "Because", "Beta", "Phase", "Node", "Coverage", "Input",
    "Output", "Read", "Write", "Commercial", "Personal", "Audio", "Internal",
    "Marginal", "Critical", "Catastrophic", "Negligible", "Likely", "Seldom",
    "Occasional", "Frequent", "High", "Fair", "Low", "Done", "Awaiting",
    "Drafted", "Simplification", "Incremental", "Absorb", "New", "Group",
    "Sponsorship", "Need", "Governance", "Accountability", "Workable", "Vision",
    "Business", "Desire", "Enterprise", "Ability", "Data", "Client", "Sprint",
    "Framing", "Days", "Production", "Quantified", "Technical", "Requirements",
    "Test", "Access", "Token", "Eight", "Field", "Final", "Reversibility",
    "Ownership", "Confidentiality", "Payment", "Classification", "Basis",
    "Anchor", "Multiplier", "Package", "Nodes", "Person", "Role", "Shape",
    "Line", "State", "Computed", "Blocked", "Needs", "Third", "Azure",
    "Appendix", "Architectures", "August", "Build", "Class", "Communications",
    "Container", "Country", "Decision", "Delegated", "European", "Factor",
    "Front", "Implementation", "Information", "Key", "Migration", "Out",
    "Operationalisation", "Platform", "Preliminary", "Principle", "Residual",
    "Risk", "Scalability", "Security", "September", "Solutions", "Sponsor",
    "System", "Technology", "United", "Architecture", "Modularity", "Reasoning",
    "Asked", "Answered", "Key", "Scope", "Features", "Target", "Simple",
    "Hypothesis", "Falsified", "Window", "Missing", "Activation", "Retention",
    "Statement", "Rationale", "Implications", "Element", "Dimension", "Extent",
    "Management", "Central", "Preliminary", "Appendix",
    "Qualitative", "Problem", "Core",
    "Encryption", "Identity", "Geography", "Secrets", "Compute", "Hosting",
    "Observability", "Transition", "Change", "Option", "Manager", "Product",
    "Visit", "Territory", "Prospection", "Selling", "Follow", "Assurance",
    "Measurement", "Cadence", "Plan", "Catalogue", "Approval", "Order",
    "Memo", "Task", "Appointment", "Amounts", "About", "All", "Already",
    "Accounts", "Adapters", "Active", "Administrative", "Aged", "Full",
    "Direction", "Flow", "Source", "Target", "Payload", "Posture", "Checks",
    "Stakeholder", "Concern", "Viewpoint", "Influence", "Interest", "Base",
    "Capability", "Requirement", "Evidence", "Implemented", "Function",
    "Nothing", "Outlook", "Guard", "Reference", "Persistence", "Structure",
    "Traceability", "Verification", "Decomposition", "Execution", "Title",
    "Share", "Step", "Element", "Content", "Request", "Scope", "Constraints",
    "Roles", "Work", "Schedule", "Acceptance", "Driver", "Objective", "Audience",
}


def prose_blocks() -> str:
    """Only the prose I wrote. Generated tables carry their evidence in the row."""
    src = (HERE / "build_beta_togaf_pdf.py").read_text(encoding="utf-8")
    blocks = re.findall(r'"""(.*?)"""', src, flags=re.S)
    text = " ".join(b for b in blocks if "<" in b)
    text = re.sub(r'<span class="mono">.*?</span>', " ", text, flags=re.S)
    text = re.sub(r'<p class="mono">.*?</p>', " ", text, flags=re.S)
    text = re.sub(r'<td class="mono">.*?</td>', " ", text, flags=re.S)
    # Header cells are labels, not prose. Adjacent headers were concatenating into
    # false person names: "Risk Initial", "Status Catalogue", "Statement Every".
    text = re.sub(r"<th[^>]*>.*?</th>", " . ", text, flags=re.S)
    # A block boundary is a sentence boundary. Without this the last word of one
    # cell and the first of the next read as a name: "Entra Complete".
    # A label span sits hard against the heading that follows it, so "<span
    # class="tag">Run</span><div class="t">Where ..." read as a person named
    # "Run Where". A closing span ends a phrase for the same reason a cell does.
    text = re.sub(r"</(td|tr|p|div|li|span|h\d)>", " . ", text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = text.replace("&nbsp;", " ").replace("&rarr;", " ")
    # A citation is a pointer, not a falsifiable quantity, and the tokenizer
    # cannot tell. Two level keys were immune by accident: in "S12.3" the digits
    # follow a word character so no boundary opens. Three level keys are not:
    # "S6.2.3" opens a boundary after the first dot and leaks "2.3" as a claim,
    # and "T:59" leaks "59". Strip the references before extracting tokens, so
    # what remains is the prose making claims rather than the prose citing.
    text = re.sub(r"\b[PSEW]\d+(?:\.\d+)*\b|\b(?:T|WK|BD):\d+\b", " ", text)
    return re.sub(r"\s+", " ", text)


def audit(text: str) -> list[tuple[str, str]]:
    known = {k.lower() for k in REGISTER}
    sentences = [s for s in re.split(r"(?<=[.:])\s+", text) if s.strip()]
    out: list[tuple[str, str]] = []
    seen: set[str] = set()

    def consider(tok: str, sent: str) -> None:
        low = tok.lower().strip(".,;")
        if not low or low in STRUCTURAL or low in known or low in seen:
            return
        # A token counts as registered when it IS a key, or is a whole word of a
        # key such as the "121" of "121 to 178". Plain substring matching let a
        # brand new figure ride in on an unrelated one: "121" inside "0.121".
        if any(set(low.split()) <= set(k.split()) for k in known):
            return
        seen.add(low)
        out.append((tok, sent.strip()[:150]))

    for sent in sentences:
        for m in NUM.finditer(sent):
            consider(m.group(0), sent)
        for m in WORD_NUM.finditer(sent):
            consider(m.group(0), sent)
        for m in PERSON.finditer(sent):
            if m.group(0).split()[0] not in COMMON_CAPS:
                consider(m.group(0), sent)
    return out


def main() -> None:
    text = prose_blocks()
    rows = audit(text)
    print("\nCLAIMS AUDIT of the hand written prose")
    print("=" * 110)
    print(f"  register entries      {len(REGISTER)}")
    print(f"  structural exclusions {len(STRUCTURAL)}")
    print(f"  unregistered claims   {len(rows)}")
    if rows:
        print("\nUNREGISTERED, each needs a source or a rewrite")
        print("-" * 110)
        for tok, sent in sorted(rows):
            print(f"  {tok:28} ...{sent}...")
        sys.exit(1)
    print("\n  every falsifiable token in the prose resolves to a source\n")


if __name__ == "__main__":
    main()
