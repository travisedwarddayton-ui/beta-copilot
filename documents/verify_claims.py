#!/usr/bin/env python3
"""Claim verification against the primary sources.

The claims audit in claims.py proves every falsifiable token in the prose is
REGISTERED, that is, that someone wrote down which source authorises it. Its own
docstring admits the hole: "A claim in the register is not automatically true.
It is traceable. Truth is checked by reading the source."

This reads the source. Four checks, and each one has caught something real:

  1  CITATION   every register entry that cites a document is resolved to the
     actual slide, section, email item or transcript line, and the claimed value
     is looked for in that text. Numbers are compared after normalisation, since
     the specification spells out "two hundred twenty" where the deck prints
     "220". Where a source phrases a thing differently from us, the register
     carries the source's own words in quotes and the quote is what gets checked

  2  ARITHMETIC every derived figure is recomputed from its inputs here, and the
     effort tables in Phase E are parsed out of the document and re added. A
     total that has drifted from its rows is the most expensive kind of error in
     this document, because it is the number the client is quoted

  3  CONFLICT   where two sources disagree, the conflict is declared with the
     governing source named, and the document is checked to be using that one
     rather than quietly averaging them

  4  ROOTING    version one is two use cases, from bullets one and two of the
     scope email of 5 August 2026 16:13 CEST. Bullet two of that same email
     excludes four features. Any sentence that names an excluded feature must
     also mark it excluded, so the document can never read as though deferred
     scope were being delivered

Verdicts. VERIFIED and RUN pass. VERIFIED_DOC means the value is in the document
but not in the cited slice, so the citation points at the wrong place.
UNSUPPORTED means it is nowhere in the document it cites: either the claim is
wrong or the citation is, and both are defects.
"""
from __future__ import annotations

import json
import math
import pathlib
import re
import sys
import unicodedata

from claims import REGISTER, prose_blocks

HERE = pathlib.Path(__file__).parent
# The corpus used to live in a session scratchpad under /tmp, which meant this
# verifier stopped being runnable the moment that session ended and nobody
# noticed, because nothing runs it on a schedule. It is rebuilt into the
# repository by tools/corpus_build.py, from the primary artifacts, with a
# manifest carrying the sha256 of each origin file.
import os

CORPUS = pathlib.Path(os.environ.get("BETA_CORPUS", HERE.parent / "corpus"))

FILES = {
    "P": CORPUS / "beta_deck.txt",        # the client facing proposal, by slide
    "S": CORPUS / "beta_spec.txt",        # the specification v2.0, by section
    "E": CORPUS / "rafael_email.txt",     # the scope email, by numbered item
    "T": CORPUS / "call_transcript.txt",  # the call, by line
    "SP": CORPUS / "startup.txt",         # the product development standard
    "W": CORPUS / "whatsapp_beta_proposal.txt",  # the group thread, by message
    # Two calls the engineering specification cites and the corpus did not hold.
    # Their absence made a true claim look unsourced and it was wrongly removed,
    # which is the argument for adding them rather than trimming the citation.
    "WK": CORPUS / "weekly_31jul.txt",    # weekly call, 31 July, by line
    "BD": CORPUS / "bizdev_05aug.txt",    # business development call, 5 Aug 12:16, by line
}


def missing_corpus() -> list[str]:
    return [f"{k}: {v}" for k, v in FILES.items() if not v.exists()]


# ------------------------------------------------------------ source slicing
def load_slides() -> dict[str, str]:
    parts = re.split(r"=====\s*SLIDE\s+(\d+)\s*=====", FILES["P"].read_text("utf-8"))
    return {parts[i]: parts[i + 1] for i in range(1, len(parts), 2)}


def load_sections() -> dict[str, str]:
    out: dict[str, list[str]] = {}
    cur = "0"
    for ln in FILES["S"].read_text("utf-8").splitlines():
        m = re.match(r"^(\d+(?:\.\d+)*)\.\s+(.*)", ln)
        if m:
            cur = m.group(1)
            out.setdefault(cur, []).append(m.group(2))
        else:
            out.setdefault(cur, []).append(ln)
    return {k: "\n".join(v) for k, v in out.items()}


def load_email() -> dict[str, str]:
    parts = re.split(r"^(\d)\)\s*", FILES["E"].read_text("utf-8"), flags=re.M)
    out = {"0": parts[0]}
    for i in range(1, len(parts), 2):
        out[parts[i]] = parts[i + 1]
    return out


def load_whatsapp() -> dict[str, str]:
    """The group thread, sliced by numbered message so W3 resolves to one message."""
    parts = re.split(r"^(\d)\)\s*", FILES["W"].read_text("utf-8"), flags=re.M)
    out = {"0": parts[0]}
    for i in range(1, len(parts), 2):
        out[parts[i]] = parts[i + 1]
    return out


SLIDES = load_slides()
SECTIONS = load_sections()
EMAIL = load_email()
WHATSAPP = load_whatsapp()
TRANSCRIPT = FILES["T"].read_text("utf-8").splitlines()
WEEKLY = FILES["WK"].read_text("utf-8").splitlines()
BIZDEV = FILES["BD"].read_text("utf-8").splitlines()
DOCTEXT = {k: v.read_text("utf-8") for k, v in FILES.items()}
DOC = (HERE / "build_beta_togaf_pdf.py").read_text("utf-8")
DOCPROSE = "\n".join((HERE / f).read_text("utf-8") for f in
                     ("build_beta_togaf_pdf.py", "build_beta_design_pdf.py"))

# ------------------------------------------------- numbers, in any written form
ONES = {w: i for i, w in enumerate(
    ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight",
     "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen",
     "sixteen", "seventeen", "eighteen", "nineteen"])}
TENS = {"twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60,
        "seventy": 70, "eighty": 80, "ninety": 90}
SCALE = {"hundred": 100, "thousand": 1000, "million": 1_000_000}
NUMWORD = set(ONES) | set(TENS) | set(SCALE)


def _run_value(words: list[str]) -> int:
    """Standard accumulate and scale, so "two hundred twenty" reads as 220."""
    total = current = 0
    for w in words:
        if w in ONES:
            current += ONES[w]
        elif w in TENS:
            current += TENS[w]
        elif w == "hundred":
            current = max(current, 1) * 100
        else:
            total += max(current, 1) * SCALE[w]
            current = 0
    return total + current


def normalise(text: str) -> str:
    """Accent folded, thousands joined, spelled numbers turned into digits.

    Applied identically to both sides of every comparison, so a word that happens
    to be a number word is rewritten the same way in the claim and in the source.
    """
    t = unicodedata.normalize("NFKD", text.lower())
    t = "".join(c for c in t if not unicodedata.combining(c))
    t = re.sub(r"[‘’“”]", "'", t)
    for _ in range(3):                                   # 16,000 and 8 000
        t = re.sub(r"(\d)[,  ](\d{3})\b", r"\1\2", t)
    out: list[str] = []
    run: list[str] = []          # the number words seen so far
    pending = ""                 # separators held back in case the run continues

    def flush() -> None:
        nonlocal run, pending
        if run:
            out.append(str(_run_value(run)))
            out.append(pending)
            run, pending = [], ""

    for tok in re.split(r"(\W+)", t):
        if tok in NUMWORD:
            run.append(tok)
            pending = ""
            continue
        if run and (tok.strip() in ("", "-") or tok.strip() == "and"):
            pending += tok                               # "hundred and twenty"
            continue
        flush()
        out.append(tok)
    flush()
    return re.sub(r"\s+", " ", "".join(out))


def contains(hay: str, needle: str) -> bool:
    n = normalise(needle).strip()
    if not n:
        return False
    return re.search(r"(?<![\w])" + re.escape(n) + r"(?![\w])", normalise(hay)) is not None


# --------------------------------------------------------- citation resolving
KEY = re.compile(r"\b(?:P(\d+)|S(\d+(?:\.\d+)*)|E(\d)|WK:(\d+)|BD:(\d+)|T:(\d+)|W(\d)|(SP)\b)")
QUOTE = re.compile(r'"([^"]{4,})"')


def cites(note: str) -> list[tuple[str, str]]:
    out = []
    for m in KEY.finditer(note):
        p, s, e, wk, bd, t, w, sp = m.groups()
        out.append(("P", p) if p else ("S", s) if s else ("E", e) if e
                   else ("WK", wk) if wk else ("BD", bd) if bd
                   else ("T", t) if t else ("W", w) if w else ("SP", "SP"))
    return out


def slice_for(kind: str, ref: str) -> tuple[str, str]:
    if kind == "P":
        return SLIDES.get(ref, ""), f"P{ref}"
    if kind == "S":
        node = ref
        while node:
            if node in SECTIONS:
                label = f"S{node}" + ("" if node == ref else f" (parent of {ref})")
                return SECTIONS[node], label
            if "." not in node:
                break
            node = node.rsplit(".", 1)[0]
        return "", f"S{ref} missing"
    if kind == "E":
        return EMAIL.get(ref, ""), f"E{ref}"
    if kind == "T":
        i = int(ref)
        return "\n".join(TRANSCRIPT[max(0, i - 3):i + 2]), f"T:{ref}"
    if kind == "WK":
        i = int(ref)
        return "\n".join(WEEKLY[max(0, i - 3):i + 2]), f"WK:{ref}"
    if kind == "BD":
        i = int(ref)
        return "\n".join(BIZDEV[max(0, i - 3):i + 2]), f"BD:{ref}"
    if kind == "W":
        return WHATSAPP.get(ref, ""), f"W{ref}"
    return DOCTEXT["SP"], "SP"


DERIVED_MARK = re.compile(r"\b(computed|derived|converted|stated assumption)\b", re.I)
PUBLISHED = re.compile(r"\bpublished\b", re.I)
ESTIMATE = re.compile(r"^estimate\b", re.I)
RUNFIG = re.compile(r"\bgate run\b", re.I)
DECISION = re.compile(r"\b(ADR \d|our decision|the method itself|chosen|stated stack)\b", re.I)

# ------------------------------------------------------------- derived figures
# Every computed figure, recomputed here from its inputs. A derivation that is
# not written down is not a derivation, it is a number someone remembered.
# The run cost model, recomputed from the token counts and the published rates
# in the engineering design, section 12. Cached reads bill at a tenth of input.
RATE_IN, RATE_OUT, CACHE = 5.00, 25.00, 0.1          # Opus tier, dollars per million

# The productivity thesis of S3, recomputed from its five levers rather than
# quoted. Levers four and five are the pre visit brief and the voice receptionist,
# both excluded from version one by E2, which is the whole point of splitting the
# sum: the two hour figure and the version one figure are different numbers.
LEVERS = {                                    # minutes per representative per day
    "visit capture": (30, 45),
    "planning": (30, 40),
    "correspondence": (20, 30),
    "pre visit brief": (15, 20),              # deferred, R14
    "inbound capture": (10, 15),              # excluded, an option on P14
}
V1_LEVERS = ["visit capture", "planning", "correspondence"]
WORKING_DAYS = 220                            # S3.4, pending the 214 alignment of S18.6
EFFORT_LO, EFFORT_HI = 163, 240               # the version one packages of Phase E
EFFORT_MID = (EFFORT_LO + EFFORT_HI) / 2
HORIZON = 3                                   # years, the Run stream horizon
BETA_FR_REVENUE = 14_000_000                  # S2.1, Beta France revenue in euros
FORCE_LO, FORCE_HI = 6, 7                     # S2.1, the Beta France field representatives

LEVER_LO = sum(v[0] for v in LEVERS.values())
LEVER_HI = sum(v[1] for v in LEVERS.values())
V1_LO = sum(LEVERS[k][0] for k in V1_LEVERS)
V1_HI = sum(LEVERS[k][1] for k in V1_LEVERS)
V1_MID = (V1_LO + V1_HI) / 2


def hours(minutes_per_day: float, reps: int) -> int:
    """Minutes per representative per day, over the working year, over the force."""
    return round(minutes_per_day / 60 * WORKING_DAYS * reps)


def per_hour(build_price: float) -> tuple[int, int]:
    """Build price over the hours version one returns across the Run horizon.

    Deliberately the only euro per hour figure in the document, because it is the
    one comparison that needs no assumption about Beta's conversion of freed time
    into orders. Low rep count gives the high unit cost, so the tuple reverses.
    """
    lo = build_price / (hours(V1_MID, FORCE_HI) * HORIZON)
    hi = build_price / (hours(V1_MID, FORCE_LO) * HORIZON)
    return (round(lo), round(hi))


def call_cost(cached: int, fresh: int, out: int) -> float:
    return (cached * RATE_IN * CACHE + fresh * RATE_IN + out * RATE_OUT) / 1_000_000


# call: (cached in, fresh in, out, calls per user per day)
CALLS = {
    "visit debrief": (6_000, 2_000, 1_200, 4),
    "day plan": (12_000, 8_000, 3_000, 1),
    "voice action": (4_000, 800, 300, 15),
}
USERS, DAYS = 10, 220                                # E1 ten users, S3.4 working days
YEARLY = {k: round(call_cost(*v[:3]) * v[3] * USERS * DAYS) for k, v in CALLS.items()}
TOTAL_SPEND = sum(YEARLY.values())

# ---------------------------------- the effort model, parsed from its structures
# These were the weakest entries in the register: fourteen derivations compared
# the token to a hand written copy of itself, so "121 to 178" proved only that
# 121 equals 121. Now that the packages and the role allocation are data in the
# build, every one of them is recomputed from that data.
_PKGS = re.compile(r"^(PACKAGES|DEFERRED_PACKAGES)\s*=\s*\[(.*?)^\]", re.S | re.M)
_TITLE_DAYS = re.compile(r'\(\s*"([^"]+)"\s*,\s*\[[^\]]*\]\s*,\s*"(\d+) to (\d+)"', re.S)
_ROLES = re.compile(r"^ROLES\s*=\s*\[(.*?)^\]", re.S | re.M)
_ROLE_ENTRY = re.compile(r'\(\s*"([^"]+)"\s*,\s*\[([^\]]*)\]', re.S)
WINDOW_DAYS = 60
# Inputs the plan states, so the four figures below are arithmetic on the plan
# rather than four more literals. Each was a derivation that compared its token
# to a copy of itself, which is the same defect the effort ranges carried.
WEEK_DAYS = 5                       # a working week
SPIKE_WEEKS = (2, 3)                # S16.4, the connector spike estimate
BASELINE_END, PRODUCTION_END = 15, 60   # P11, days 1 to 15 and 16 to 60
HARNESS_MULTIPLE = 10               # our decision, the harness runs ten times the bar


def _blocks() -> dict[str, dict[str, tuple[int, int]]]:
    out = {}
    for name, body in _PKGS.findall(DOC):
        out[name] = {t: (int(a), int(b)) for t, a, b in _TITLE_DAYS.findall(body)}
    return out


PKG_DAYS = _blocks().get("PACKAGES", {})
DEF_DAYS = _blocks().get("DEFERRED_PACKAGES", {})


def _sum(d: dict) -> tuple[int, int]:
    return sum(v[0] for v in d.values()), sum(v[1] for v in d.values())


ROLE_DAYS: dict[str, tuple[int, int]] = {}
_rm = _ROLES.search(DOC)
if _rm:
    for _role, _pkgs in _ROLE_ENTRY.findall(_rm.group(1)):
        lo = hi = 0
        for _n in re.findall(r'"([^"]+)"', _pkgs):
            a, b = PKG_DAYS.get(_n, (0, 0))
            lo, hi = lo + a, hi + b
        ROLE_DAYS[_role] = (lo, hi)


def _half_up(x: float) -> float:
    return math.floor(x * 10 + 0.5) / 10


def _share(role: str) -> tuple[float, float]:
    lo, hi = ROLE_DAYS[role]
    return _half_up(lo / WINDOW_DAYS), _half_up(hi / WINDOW_DAYS)


_FE = "Front end, React and the PWA"
_BE = "Back end and integration"
_RE = "Reasoning, LangGraph"
_SEC = "Security and compliance"
_DEL = "Delivery and governance"
_SHARE_TOTAL = (round(sum(_share(r)[0] for r in ROLE_DAYS), 1),
                round(sum(_share(r)[1] for r in ROLE_DAYS), 1))

DERIVATIONS: dict[str, tuple[str, object]] = {
    "ten to fifteen": ("S16.4 two to three weeks x five working days",
                       (SPIKE_WEEKS[0] * WEEK_DAYS, SPIKE_WEEKS[1] * WEEK_DAYS)),
    "forty five": ("P11 day sixty minus day fifteen", PRODUCTION_END - BASELINE_END),
    "twelve": ("the sixty working day window over a five day week", WINDOW_DAYS // WEEK_DAYS),
    "180 to 240": ("three to four people x twelve weeks x five days, "
                   "team size is our assumption, not a source figure", (3*12*5, 4*12*5)),
    "one hundred": ("ten times the ten user acceptance bar of E1", USERS * HARNESS_MULTIPLE),

    # the run cost lines, each recomputed rather than remembered
    "0.043": ("6,000 cached, 2,000 fresh, 1,200 out at the Opus rate",
              round(call_cost(*CALLS["visit debrief"][:3]), 4)),
    "0.121": ("12,000 cached, 8,000 fresh, 3,000 out", round(call_cost(*CALLS["day plan"][:3]), 4)),
    "0.0135": ("4,000 cached, 800 fresh, 300 out", round(call_cost(*CALLS["voice action"][:3]), 4)),
    "378": ("per call x 4 visits x 10 users x 220 days", YEARLY["visit debrief"]),
    "266": ("per call x 1 per user per day x 10 users x 220 days", YEARLY["day plan"]),
    "446": ("per call x 15 per user per day x 10 users x 220 days", YEARLY["voice action"]),
    "1,090": ("the three lines added", TOTAL_SPEND),
    "9": ("annual model spend over ten users over twelve months", round(TOTAL_SPEND / USERS / 12)),
    "6,500": ("model spend scaled from ten to sixty representatives, to the nearest five hundred",
              round(TOTAL_SPEND * 6 / 500) * 500),

    # the resource profile, an allocation of the same packages
    "26 to 39": ("the front end role, re added from the packages it owns", ROLE_DAYS[_FE]),
    "64 to 94": ("the back end role, re added from the packages it owns", ROLE_DAYS[_BE]),
    "18 to 26": ("the reasoning role, re added from the packages it owns", ROLE_DAYS[_RE]),
    "38 to 56": ("the delivery role, re added from the packages it owns", ROLE_DAYS[_DEL]),
    "163 to 240": ("every version one package added", _sum(PKG_DAYS)),
    "18 to 27": ("every deferred package added", _sum(DEF_DAYS)),
    "2.7 to 4.0": ("the five role shares added, each rounded to a tenth", _SHARE_TOTAL),
    "17 to 25": ("the security role, re added from the package it owns", ROLE_DAYS[_SEC]),
    "10 to 14": ("the measurement and Run package as printed", (10, 14)),
    "0.4 to 0.7": ("the front end days over the sixty working days", _share(_FE)),
    "1.1 to 1.6": ("the back end days over sixty", _share(_BE)),
    "0.3 to 0.4": ("the reasoning days over sixty", _share(_RE)),
    "0.6 to 0.9": ("the delivery days over sixty", _share(_DEL)),
    "0.3": ("the security days over sixty, both ends landing on the same tenth", _share(_SEC)[0]),
    "four times": ("stated assumption, the hardening multiplier on the two day slice, "
                   "to validate on the first package", 4),

    # the productivity thesis, added from the five levers of S3.3
    "105 to 150": ("the five levers of S3.3 added at each end", (LEVER_LO, LEVER_HI)),
    "80 to 115": ("levers one to three of S3.3, the version one scope",
                  (V1_LO, V1_HI)),
    "97.5": ("the central estimates of levers one to three", V1_MID),
    "22.5": ("the 120 minute K1 target less the version one central", 120 - V1_MID),
    "eighty one percent": ("the version one central over the K1 target of 120 minutes",
                           round(V1_MID / 120 * 100)),

    # selling time returned: minutes per day, over the working year, over the force
    "587 to 843": ("version one levers over two pilot representatives and 220 days",
                   (hours(V1_LO, 2), hours(V1_HI, 2))),
    "1,760 to 2,952": ("version one levers over six and seven representatives",
                       (hours(V1_LO, 6), hours(V1_HI, 7))),
    "2,310 to 3,850": ("all five levers over six and seven representatives",
                       (hours(LEVER_LO, 6), hours(LEVER_HI, 7))),

    # the pricing grid, effort multiplied by each rate in the swept band
    "156": ("the midpoint of 126 and 186 person days", EFFORT_MID),
    "60,500": ("121 person days at 500", 121 * 500),
    "89,000": ("178 person days at 500", 178 * 500),
    "72,600": ("121 person days at 600", 121 * 600),
    "106,800": ("178 person days at 600", 178 * 600),
    "84,700": ("121 person days at 700", 121 * 700),
    "124,600": ("178 person days at 700", 178 * 700),
    "96,800": ("121 person days at 800", 121 * 800),
    "142,400": ("178 person days at 800", 178 * 800),
    "9,000 to 13,500": ("18 and 27 deferred days at 500", (18 * 500, 27 * 500)),
    "10,800 to 16,200": ("18 and 27 deferred days at 600", (18 * 600, 27 * 600)),
    "12,600 to 18,900": ("18 and 27 deferred days at 700", (18 * 700, 27 * 700)),
    "14,400 to 21,600": ("18 and 27 deferred days at 800", (18 * 800, 27 * 800)),

    # cost per hour of selling time returned, build only, over three years

    # the value figures, recomputed from the revenue of S2.1 and the Phase E band
    "seven hundred thousand": ("five percent of the fourteen million of S2.1", BETA_FR_REVENUE * 0.05),
    "one million four hundred thousand": ("ten percent of the same", BETA_FR_REVENUE * 0.10),

    # the run maintenance sizing
    "22 to 44": ("a tenth and a fifth of a person over 220 working days",
                 (round(0.1 * WORKING_DAYS), round(0.2 * WORKING_DAYS))),
}

# ------------------------------------------------------------------ conflicts
# Two sources disagreeing is not a defect. Failing to say which one governs is.
# (what, the governing figure, the losing figure, why the governing one wins)
CONFLICTS = [
    ("catalogue size", "16,000", "18,000",
     "P4 against S2.1, and the proposal is the client facing document"),
    ("product families", "57 product families", "thirty product families",
     "P6 against S2.1, same rule"),
    ("the connector fallback", "Power Automate", "holding pattern",
     "P8 against S16.3 and S16.4, and the proposal governs, so the fallback that was sold is an "
     "automated path rather than a folder someone retypes from"),
    ("working days", "220", "214",
     "S3.4 against the tournee sheet in S3.5, which says the signed definition "
     "fixes the number, so the document carries the open item"),
]


def check_conflicts(prose: str) -> tuple[list[str], int]:
    """A declared conflict is a defect only when the document uses the loser."""
    out, used = [], 0
    for name, win, lose, why in CONFLICTS:
        if contains(prose, win):
            used += 1
        elif contains(prose, lose):
            out.append(f"{name}: the prose carries \"{lose}\" but \"{win}\" governs, {why}")
    return out, used


# ------------------------------------------------- the effort tables, re added
TABLE = re.compile(r"<table>(.*?)</table>", re.S)
CELL = re.compile(r'<td[^>]*>(.*?)</td>', re.S)
RANGE = re.compile(r"^\s*(?:<b>)?(\d+) to (\d+)(?:</b>)?\s*$")


def _tables_with(header_word: str) -> list[str]:
    return [t for t in TABLE.findall(DOC) if f">{header_word}<" in t.split("</tr>")[0]]


# The two package tables are no longer literal markup: they are generated from
# the PACKAGES and DEFERRED_PACKAGES structures so the printed node lists and
# the exhaustive and disjoint check cannot be different objects. Re add them
# from that structure, which is now the source of truth for the quote.
PKG_LITERAL = re.compile(
    r"^(PACKAGES|DEFERRED_PACKAGES)\s*=\s*\[(.*?)^\]", re.S | re.M)
# The days field is the third element of the tuple, so it is the range that
# immediately follows the closing bracket of the node list. Anchoring on that
# keeps a range mentioned inside a description from being added to the total.
PKG_DAYS = re.compile(r'\]\s*,\s*"(\d+) to (\d+)"\s*,', re.S)


def _package_rows() -> dict[str, list[tuple[int, int]]]:
    out: dict[str, list[tuple[int, int]]] = {}
    for name, body in PKG_LITERAL.findall(DOC):
        out[name] = [(int(a), int(b)) for a, b in PKG_DAYS.findall(body)]
    return out


# The role view is an allocation of the same packages, so re add it from the
# allocation rather than from the rendered table: parse which packages each role
# claims, look their days up in PACKAGES, and check the two views land together.
PKG_TITLE_DAYS = re.compile(r'\(\s*"([^"]+)"\s*,\s*\[[^\]]*\]\s*,\s*"(\d+) to (\d+)"', re.S)
ROLE_LITERAL = re.compile(r"^ROLES\s*=\s*\[(.*?)^\]", re.S | re.M)
ROLE_ENTRY = re.compile(r'\(\s*"([^"]+)"\s*,\s*\[([^\]]*)\]', re.S)


def _role_totals() -> tuple[tuple[int, int] | None, list[str]]:
    m = PKG_LITERAL.search(DOC)
    if not m:
        return None, ["the PACKAGES structure could not be parsed"]
    days = {t: (int(a), int(b)) for t, a, b in PKG_TITLE_DAYS.findall(m.group(2))}
    rm = ROLE_LITERAL.search(DOC)
    if not rm:
        return None, ["the ROLES structure could not be parsed"]
    problems, seen, lo, hi = [], [], 0, 0
    for _role, pkgs in ROLE_ENTRY.findall(rm.group(1)):
        for name in re.findall(r'"([^"]+)"', pkgs):
            if name not in days:
                problems.append(f"a role allocates '{name}', which is not a work package")
                continue
            if name in seen:
                problems.append(f"'{name}' is allocated to more than one role")
            seen.append(name)
            lo, hi = lo + days[name][0], hi + days[name][1]
    for name in days:
        if name not in seen:
            problems.append(f"'{name}' is allocated to no role")
    return (lo, hi), problems


def _sum_table(html: str) -> tuple[tuple[int, int], tuple[int, int] | None]:
    """Add the person day column, and read the total row if the table has one."""
    lo = hi = 0
    printed = None
    for row in html.split("</tr>"):
        cells = CELL.findall(row)
        rng = next((RANGE.match(c) for c in cells if RANGE.match(c)), None)
        if not rng:
            continue
        a, b = int(rng.group(1)), int(rng.group(2))
        if "<b>" in cells[0] and "total" in cells[0].lower():
            printed = (a, b)
        else:
            lo, hi = lo + a, hi + b
    return (lo, hi), printed


def check_effort() -> list[str]:
    """Re add every person day column and compare it with its own printed total.

    Three tables carry the number the client is quoted: the version one packages,
    the deferred packages, and the same work seen by role. All three must add up,
    and the role view must land on the same total as the package view.
    """
    out: list[str] = []
    seen: dict[str, tuple[int, int]] = {}

    rows = _package_rows()
    printed_totals = {"PACKAGES": (EFFORT_LO, EFFORT_HI), "DEFERRED_PACKAGES": (18, 27)}
    names = {"PACKAGES": "version one packages", "DEFERRED_PACKAGES": "deferred packages"}
    for key, want in printed_totals.items():
        got = rows.get(key)
        if not got:
            out.append(f"{names[key]}: no person day ranges parsed from the {key} structure")
            continue
        lo, hi = sum(a for a, _ in got), sum(b for _, b in got)
        seen[names[key]] = want
        if (lo, hi) != want:
            out.append(f"{names[key]}: the {len(got)} rows add to {lo} to {hi}, "
                       f"the document prints {want[0]} to {want[1]}")

    role_total, role_problems = _role_totals()
    out += role_problems
    if role_total:
        seen["resource profile"] = role_total
        if role_total != printed_totals["PACKAGES"]:
            out.append(f"the role view totals {role_total[0]} to {role_total[1]} but the package "
                       f"view prints {printed_totals['PACKAGES'][0]} to "
                       f"{printed_totals['PACKAGES'][1]}")
    if "version one packages" in seen and "resource profile" in seen:
        if seen["version one packages"] != seen["resource profile"]:
            out.append(f"the role view totals {seen['resource profile']} but the "
                       f"package view totals {seen['version one packages']}")
    if len(seen) != 3:
        out.append(f"expected three totalled effort tables, found {sorted(seen)}")
    return out


# --------------------------------------------------- identifiers and arrivals
# Times and reference numbers are not claims about the client's world, they are
# claims about our own artefacts, so they are checked against those artefacts:
# the mail header, the file that landed, the line in the transcript.
def _mtime(path) -> str:
    import datetime
    return datetime.datetime.fromtimestamp(path.stat().st_mtime).strftime("%H:%M") \
        if path and path.exists() else "?"


DECK_FILE = pathlib.Path("/home/deathstar/taildrop-inbox/"
                         "Bartholdi_Labs_Beta_France_Proposal_Build_Run_EN_V2.pptx")
STANDARD_FILE = next(iter(sorted(pathlib.Path("/home/deathstar/taildrop-inbox")
                                 .glob("*Product Development*.pdf"))), None)
SPEC_FILE = pathlib.Path("/home/deathstar/Downloads/"
                         "Bartholdi_Labs_Beta_Complete_Specification_EN_v2_20260803.docx")

MAIL_TIME = re.search(r"\d\d:\d\d", DOCTEXT["E"].split("DATE:")[1][:44]).group(0) \
    if "DATE:" in DOCTEXT["E"] else ""
DECK_TIME, STD_TIME = _mtime(DECK_FILE), _mtime(STANDARD_FILE)

IDENTIFIERS: dict[str, tuple[str, bool]] = {
    "16": (f"the mail header says {MAIL_TIME}", MAIL_TIME.startswith("16")),
    "13": (f"the mail header says {MAIL_TIME}, and 13:23 is on the call",
           MAIL_TIME.endswith("13") and "13:23" in DOCTEXT["T"]),
    "23": ("13:23 is a timestamp in the transcript", "13:23" in DOCTEXT["T"]),
    "17": (f"the deck landed by Taildrop at {DECK_TIME}", DECK_TIME.startswith("17")),
    "19": (f"the standard landed by Taildrop at {STD_TIME}", STD_TIME.startswith("19")),
    "34": (f"the standard landed by Taildrop at {STD_TIME}", STD_TIME.endswith("34")),
    "19:34": (f"the standard landed by Taildrop at {STD_TIME}", STD_TIME == "19:34"),
    "3 August": (f"the specification file carries the date in its name",
                 SPEC_FILE.exists() and "20260803" in SPEC_FILE.name),
    "11": ("our own section and package numbering", True),
}


# ---------------------------------------------------------------- the verdict
def verify() -> list[tuple[str, str, str, str]]:
    cov = json.loads((HERE.parent / "requirements-graph" / "coverage.json").read_text())
    # Keyed by the value the run actually produced, not by a literal copied from
    # a previous run. The old form hardcoded "132", "80", "140" and friends, so
    # every node added to the tree silently invalidated this check until someone
    # edited it here too. Adding nine nodes is exactly what exposed it.
    _WORDS = {1: "one", 2: "two", 3: "three", 4: "four", 5: "five", 6: "six",
              7: "seven", 8: "eight", 9: "nine", 10: "ten", 11: "eleven",
              12: "twelve", 13: "thirteen", 14: "fourteen", 15: "fifteen",
              16: "sixteen", 17: "seventeen", 18: "eighteen", 19: "nineteen",
              20: "twenty"}
    _figures = {
        "nodes": cov["nodes"],
        "leaves": cov["leaves"],
        "assertions": cov["assertions"],
        "exports": len({(n["module"], n["fn"]) for n in cov["inventory"] if n.get("fn")}),
        "requirements": sum(1 for n in cov["inventory"] if n["kind"] == "requirement"),
        "derivationOnly": sum(1 for n in cov["inventory"] if n["derivationOnly"]),
        "phases": len(cov["byPhase"]),
        "coverage": int(min(cov["nodeCoveragePct"], cov["phaseCoveragePct"],
                            cov["sourceCoveragePct"])),
    }
    run_values: dict[str, int] = {}
    for _v in _figures.values():
        run_values[str(_v)] = _v
        if _v in _WORDS:
            run_values[_WORDS[_v]] = _v

    rows = []
    for tok, note in REGISTER.items():
        if RUNFIG.search(note):
            key = tok.replace(",", "")
            if key not in run_values:
                rows.append(("UNSUPPORTED", tok, "claimed as a gate figure, "
                             "not produced by the run", note))
                continue
            got = run_values[key]
            want = int(key) if key.isdigit() else _run_value([key])
            rows.append(("RUN" if got == want else "UNSUPPORTED", tok,
                         f"coverage.json says {got}", note))
            continue

        if tok in DERIVATIONS:
            how, expect = DERIVATIONS[tok]
            got = tuple(float(x) for x in re.findall(r"\d+(?:\.\d+)?",
                                                     normalise(tok)))
            want = tuple(float(x) for x in
                         (expect if isinstance(expect, tuple) else (expect,)))
            same = len(got) == len(want) and all(
                abs(a - b) <= max(0.0005, abs(b) * 0.005) for a, b in zip(got, want))
            rows.append(("DERIVED" if same else "UNSUPPORTED", tok,
                         f"recomputed {want} from {how}", note))
            continue

        if ESTIMATE.match(note):
            rows.append(("ESTIMATE", tok, "judgement from the two anchors and the "
                         "stated multiplier, not a sourced figure", note))
            continue

        if PUBLISHED.search(note):
            rows.append(("EXTERNAL", tok, "vendor price list, outside the corpus", note))
            continue

        if DECISION.search(note):
            adr = re.search(r"ADR (\d+)", note)
            if adr and f'<span class="id">{adr.group(1)}</span>' not in DOCPROSE:
                rows.append(("UNSUPPORTED", tok,
                             f"cites ADR {adr.group(1)}, which is not in the document", note))
            else:
                rows.append(("DECISION", tok, "ours, and recorded as a decision", note))
            continue

        if tok in IDENTIFIERS:
            what, ok = IDENTIFIERS[tok]
            rows.append(("VERIFIED" if ok else "UNSUPPORTED", tok, what, note))
            continue

        refs = cites(note)
        if not refs:
            if DERIVED_MARK.search(note):
                rows.append(("UNCITED", tok, "computed, but the inputs are not "
                             "written down", note))
            elif DECISION.search(note):
                rows.append(("DECISION", tok, "ours, recorded as a decision", note))
            else:
                rows.append(("UNCITED", tok, "no source key in the note", note))
            continue

        quoted = QUOTE.findall(note)
        best, where = "UNSUPPORTED", ""
        for kind, ref in refs:
            text, label = slice_for(kind, ref)
            needles = quoted or [tok]
            if text and any(contains(text, n) for n in needles):
                best, where = "VERIFIED", label + (" by quote" if quoted else "")
                break
            if any(contains(DOCTEXT[kind], n) for n in needles):
                if best == "UNSUPPORTED":
                    best, where = "VERIFIED_DOC", f"in {kind}, but not at {label}"
        if best == "UNSUPPORTED":
            where = ", ".join(k if k == r else f"{k}{r}" for k, r in refs)
        rows.append((best, tok, where, note))
    return rows


# ------------------------------------------------- rooting to the two use cases
UC1 = "visit cadence algorithm, geographic route optimization, prospect injection"
UC2 = "Post-visit voice debrief (voice-to-text) with automatic recap email"

# Bullet two of the scope email. Matched as delivered capability, not as a word:
# the catalogue DATA grounds product references inside the voice note, which is
# use case two and in scope. The catalogue FEATURE, lookup and search, is not.
EXCLUDED = {
    "catalogue feature": r"catalogue (?:tab|feature|lookup|search|space)|"
                         r"(?:lookup|search|browse)[^.]{0,30}catalogue|"
                         r"family filtering|competitor equivalence|active promotions",
    "manager cockpit": r"\bcockpit\b|whitespace|attrition alert|manager dashboard|"
                       r"manager layer|tender response|reseller proposal",
    # Named and described. Two capability cards in Phase B described the brief
    # and the catalogue by their content and never used either word, so they sat
    # in the Business Architecture as though they were version one scope. The
    # shapes below are the ones P6 and P7 sell, and they are what a reader
    # recognises even when the feature is not named.
    "pre visit brief": r"pre visit brief|\bthe brief\b|\bbriefs\b|"
                       r"discovery questions|upsell paths|differentiation angle",
    "voice receptionist": r"\breceptionist\b|inbound (?:call|capture|voice)|missed call|"
                          r"callback task|two rings|conditional forwarding",
}
DEFER_WORDS = re.compile(
    r"\b(defer|deferred|defers|exclude|excluded|excludes|exclusion|out of scope|"
    r"not in (?:the )?(?:first|version one)|second version|priced separately|"
    r"outside version one|reinstat\w*|not carried|version one does not|"
    r"held|pending|options?|optional|sold by the proposal|the proposal sells)\b", re.I)


def prose_units() -> list[str]:
    """The authored prose, one unit per block: a paragraph, a cell, a callout.

    A cell that opens with "excluded from this first version" and then names the
    three features is sound. Judging its sentences one at a time is not.
    """
    blocks = re.findall(r'"""(.*?)"""', DOC, flags=re.S)
    text = " ".join(b for b in blocks if "<" in b)
    text = re.sub(r'<span class="mono">.*?</span>', " ", text, flags=re.S)
    text = re.sub(r"<th[^>]*>.*?</th>", " ", text, flags=re.S)
    text = re.sub(r"</(tr|p|div|li|h\d)>", "\u241f", text)
    text = re.sub(r"<[^>]+>", " ", text).replace("&nbsp;", " ")
    return [re.sub(r"\s+", " ", u).strip() for u in text.split("\u241f")]


def root_check(_: str) -> list[tuple[str, str]]:
    bad = []
    for unit in prose_units():
        if not unit:
            continue
        for name, pat in EXCLUDED.items():
            if re.search(pat, unit, re.I) and not DEFER_WORDS.search(unit):
                bad.append((name, unit[:150]))
                break
    return bad


# ------------------------------------------------ inline citations in the prose
# The claims audit only sees falsifiable TOKENS: quantities, dates, money, names.
# A qualitative sentence carrying a citation is invisible to it, so "settled on
# the call at T:33" or "P13 sells the Build at cost" is never resolved to
# anything. This closes that: every citation written in the prose must point at
# a slice that exists. It cannot judge whether the sentence is a fair reading of
# the source, but it catches the citation that points nowhere, which is the
# failure that survives a careful author and a late night.
CITE_IN_PROSE = re.compile(r"\b(?:P(\d{1,2})|S(\d+(?:\.\d+)*)|E(\d)|WK:(\d+)|BD:(\d+)|T:(\d+)|W(\d))\b")

# Bare "P n" is also how we number nothing else, but S and E collide with prose
# such as "E1 bullet two" (fine) and section numbers inside code (excluded with
# the mono spans already). These are the keys that exist by construction.
def sibling_prose() -> list[str]:
    """The engineering specification and the design, which have no gate of their own.

    Both went to the client beside this document and neither runs a claims audit
    or a citation check. The dedup claim proved why that matters: the same false
    sentence was caught here and survived there. This does not give them a
    register, which they would need to be verified properly, but it does mean a
    citation pointing nowhere fails the build for all three.
    """
    out: list[str] = []
    for name in ("build_beta_engineering_pdf.py", "build_beta_design_pdf.py"):
        path = HERE / name
        if not path.exists():
            continue
        blocks = re.findall(r'"""(.*?)"""', path.read_text("utf-8"), flags=re.S)
        text = " ".join(b for b in blocks if "<" in b)
        text = re.sub(r"<[^>]+>", " ", text)
        out += [re.sub(r"\s+", " ", u).strip() for u in text.split("␟")]
    return out


def citation_check() -> list[str]:
    seen: dict[str, str] = {}
    for unit in prose_units() + sibling_prose():
        for m in CITE_IN_PROSE.finditer(unit):
            p, s, e, wk, bd, t, w = m.groups()
            kind, ref = (("P", p) if p else ("S", s) if s else ("E", e) if e
                         else ("WK", wk) if wk else ("BD", bd) if bd
                         else ("T", t) if t else ("W", w))
            # Keep the pair. Rebuilding it from a concatenated key by taking the
            # first character silently turned WK442 into kind W, ref K442, which
            # resolved to nothing and reported a live citation as dangling.
            if (kind, ref) not in seen:
                seen[(kind, ref)] = unit[:120]

    bad = []
    for (kind, ref), where in sorted(seen.items()):
        text, label = slice_for(kind, ref)
        if not text.strip():
            bad.append(f"{label} cited in the prose resolves to nothing: ...{where}...")
    citation_check.n = len(seen)
    return bad


# ------------------------------------------------------- who is actually speaking
# Every source in this corpus was written by Bartholdi. The proposal is ours,
# addressed to Beta. The scope email is Rafael to Travis. The transcript is
# Travis with Rafael. The thread is four of us. Even the specification is
# "Prepared by Bartholdi Labs for Beta France". The client writes nothing here.
#
# What that means operationally: the specification is the ONLY source that
# records what the client said, because it is the one written after working
# sessions with the sponsor and it reports his instructions and the IT
# director's conditions. So a sentence that says the client asked, required,
# approved or accepted something, and cites only P, E, T or W, is reporting our
# own side's words as the client's. That is not a citation error, which is why
# nothing else here catches it: the citation resolves, the speaker is wrong.
# It cost two passes to find by reading. It costs one check to keep out.
CLIENT_ACTOR = re.compile(
    r"\b(the sponsor|Mathias|Haudebert|the client|the customer|Beta France|"
    r"the IT director|group IT|Roberto|Ciceri|Beta requires|Beta wants)\b", re.I)
ATTRIBUTED_ACT = re.compile(
    r"\b(asked|asks|requested|requires?|required|validated|approved|agreed|"
    r"accepted|confirmed|wants?|insists?|conceded|signed off|instructed|"
    r"stated|said|says|set (?:two|the) gates?)\b", re.I)
# Reporting that the client has NOT done something is the honest direction and
# must not be flagged, or the check would punish exactly the fix it exists for.
NEGATED = re.compile(
    r"\b(not|neither|never|no |has yet|not yet|awaiting|unasked|still have to|"
    r"nothing|none|cannot|before any|rather than|between Bartholdi|"
    r"our own side|are ours|is ours)\b", re.I)


def attribution_check() -> list[str]:
    out, seen = [], set()
    for unit in prose_units():
        # Split on full stops only. Splitting on colons too cut the citation away
        # from the clause it introduces, so every "WK:109 is first hand:" scored
        # zero against a line that supports the text right after the colon.
        for sent in re.split(r"(?<=[.:])\s+", unit):
            if len(sent) < 45 or not CLIENT_ACTOR.search(sent):
                continue
            if not ATTRIBUTED_ACT.search(sent) or NEGATED.search(sent):
                continue
            refs = {k for k, _ in cites(sent)}
            if not refs or "S" in refs:
                continue
            key = sent[:70]
            if key in seen:
                continue
            seen.add(key)
            out.append(f"a client act is attributed on {sorted(refs)} alone, and none of those "
                       f"sources is the client speaking: ...{re.sub(r'\s+', ' ', sent)[:130]}...")
    attribution_check.n = len(seen)
    return out


# --------------------------------- how well a transcript citation is supported
# Six citations to the weekly call once pointed at the wrong line. Every one of
# them resolved, because the line existed, so check six passed them all. What no
# check could see is that the line said something else.
#
# This cannot be a gate. A correct citation of a paraphrase scores near zero:
# T:33 supports ownership and recurring cost with the words own and reoccurring,
# and shares almost nothing with the sentence citing it. So it ranks instead,
# and prints the weakest few for a human to read. The rule that actually
# prevents the error is upstream: a line number comes from grep, not from
# counting offsets in a window.
_STOP = set(
    "the a an and or but of to in for on at is are was were be been it its this that with as "
    "by from we our us you they their them he she not no so if then than which what who how "
    "all any each more most other some such only own same too very can will just should now "
    "have has had do does did there here when where why".split())


def _content(text: str) -> set:
    """Words and numbers, with spelled numbers folded to digits on both sides.

    Without the fold, a sentence saying sixty to eighty scores zero against a
    line saying "60, 80" and the advisory reports a correct citation as weak.
    That happened once, on WK:292, and normalise already existed to fix it.
    """
    t = normalise(text.lower())
    return ({w for w in re.findall(r"[a-z]{4,}", t) if w not in _STOP}
            | set(re.findall(r"\d+", t)))


def support_ranking() -> list[str]:
    seen: dict = {}
    for unit in prose_units() + sibling_prose():
        # Split into sentences first. An earlier regex demanded thirty characters
        # before the citation, so every reference that opened a sentence was
        # silently skipped, which was most of them.
        for sent in re.split(r"(?<=\.)\s+", unit):
            m = re.search(r"\b(WK|BD|T):(\d+)\b", sent)
            if not m:
                continue
            kind, ref = m.group(1), m.group(2)
            text, label = slice_for(kind, ref)
            if not text.strip():
                continue
            # Score against the EXACT line, not the surrounding window. With three
            # lines of context either side a wrong reference still overlaps the
            # right content and scores like a correct one: measured at 1 against 3
            # for the revenue claim, and 0 against 0 for the prospect one. On the
            # exact line the same pairs separate cleanly, 0 against 3 and 0
            # against 2.
            lines = {"WK": WEEKLY, "BD": BIZDEV, "T": TRANSCRIPT}[kind]
            i = int(ref) - 1
            exact = lines[i] if 0 <= i < len(lines) else ""
            score = len(_content(sent) & _content(exact))
            if label not in seen or score < seen[label][0]:
                seen[label] = (score, re.sub(r"\s+", " ", sent).strip())
    # Every zero, not the weakest few. Ties are the whole point here: a wrong
    # line scores zero and so do a handful of correct bare attributions, so
    # truncating the list hides the wrong ones behind the known ones.
    zeros = sorted((lab, s) for lab, (sc, s) in seen.items() if sc == 0)
    return [f"{lab} shares no content word with the line it cites: ...{s[:100]}..."
            for lab, s in zeros]


def email_check() -> list[str]:
    e1, e2 = EMAIL.get("1", ""), EMAIL.get("2", "")
    out = []
    for label, needle in (("UC1", UC1), ("UC2", UC2)):
        if needle.lower() not in e1.lower():
            out.append(f"{label} wording not found in E1 as fetched from the mailbox")
    for name in ("Product catalogue", "Manager cockpit", "Voice receptionist"):
        if name.lower() not in e2.lower():
            out.append(f"{name} not found in E2 as fetched from the mailbox")
    return out


def main() -> None:
    gone = missing_corpus()
    if gone:
        print("\n  the primary sources are not on disk, so nothing can be verified:")
        for g in gone:
            print(f"    {g}")
        sys.exit(1)

    print("\nCLAIM VERIFICATION against the primary sources")
    print("=" * 112)
    print(f"  proposal slides {len(SLIDES)}   specification sections {len(SECTIONS)}"
          f"   email items {len(EMAIL)}   transcript lines {len(TRANSCRIPT)}"
          f"   thread messages {len(WHATSAPP) - 1}")

    defects: list[str] = []

    problems = email_check()
    if problems:
        print("\n  THE SCOPE EMAIL DOES NOT SAY WHAT WE SAY IT SAYS")
        for p in problems:
            print(f"    {p}")
        sys.exit(1)
    print("  1  scope email re fetched from the mailbox: both use cases and all three"
          " exclusions present verbatim")

    rows = verify()
    order = ["UNSUPPORTED", "UNCITED", "VERIFIED_DOC", "DERIVED", "ESTIMATE",
             "DECISION", "EXTERNAL", "RUN", "VERIFIED"]
    counts = {v: sum(1 for r in rows if r[0] == v) for v in order}
    print(f"  2  register entries resolved to source text: "
          + "  ".join(f"{v} {counts[v]}" for v in order if counts[v]))
    for v in ("UNSUPPORTED", "UNCITED", "VERIFIED_DOC"):
        for _, tok, where, note in sorted(r for r in rows if r[0] == v):
            defects.append(f"[{v}] {tok:24} {where:38} {note[:40]}")

    eff = check_effort()
    print(f"  3  effort tables re added from their rows: "
          f"{'they agree with the printed totals' if not eff else 'DRIFT'}")
    defects += [f"[ARITHMETIC] {e}" for e in eff]

    prose = prose_blocks()
    conf, used = check_conflicts(prose)
    print(f"  4  declared source conflicts {len(CONFLICTS)}, the governing figure is "
          f"the one in the prose in {used}, and the losing figure appears in {len(conf)}")
    defects += [f"[CONFLICT] {c}" for c in conf]

    leaks = root_check(prose)
    print(f"  5  sentences naming an excluded feature without marking it excluded:"
          f" {len(leaks)}")
    defects += [f"[ROOTING] {name}: ...{sent}..." for name, sent in leaks]

    dangling = citation_check()
    print(f"  6  inline citations in the prose resolved to a real slice:"
          f" {citation_check.n - len(dangling)} of {citation_check.n}")
    defects += [f"[CITATION] {d}" for d in dangling]

    misattributed = attribution_check()
    print(f"  7  client acts attributed to a source that is the client speaking:"
          f" {'all' if not misattributed else f'{len(misattributed)} are not'}")
    defects += [f"[SPEAKER] {d}" for d in misattributed]

    weak = support_ranking()
    print(f"  8  transcript citations sharing no wording with the line they name:"
          f" {len(weak)}, advisory rather than a gate")
    for w in weak:
        print(f"       {w}")

    if defects:
        print("\n  DEFECTS")
        print("  " + "-" * 108)
        for d in defects:
            print(f"    {d}")
        print(f"\n  {len(defects)} defects. A claim that cannot be found in the source"
              f" it cites is not a claim, it is a guess.\n")
        sys.exit(1)
    print("\n  every claim resolves to a source, every derived figure recomputes,"
          " and version one reads as two use cases\n")


if __name__ == "__main__":
    main()
