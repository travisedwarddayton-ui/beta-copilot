#!/usr/bin/env python3
"""Rebuild the primary source corpus, into the repository this time.

`documents/verify_claims.py` reads its sources from a session scratchpad under
/tmp. That directory is gone, so the one machine that could check a claim
against the document it cites has been unable to run since the session that
built it ended. Everything downstream of it has been trusting a cache.

This rebuilds the same corpus from the primary artifacts themselves and writes
it under `corpus/`, which is in the repository and survives a reboot. The file
names and the slicing markers are the ones verify_claims.py already expects, so
it keeps working without being told anything.

Each source is written with a sidecar entry in corpus/MANIFEST.json recording
the origin path, its sha256, its size, and how the text was extracted. A
corpus file with no manifest entry is not evidence, it is a note.
"""
from __future__ import annotations

import hashlib
import json
import pathlib
import re
import subprocess
import sys
from datetime import datetime, timezone

REPO = pathlib.Path(__file__).resolve().parent.parent
CORPUS = REPO / "corpus"
LAKEHOUSE = "/mnt/projects/Deathstar-Lakehouse/lance/Bartholdi"

# The primary artifacts, by the evidence key the requirement tree cites them by.
ORIGINS: dict[str, dict] = {
    "P": {
        "path": "/home/deathstar/taildrop-inbox/Bartholdi_Labs_Beta_France_Proposal_Build_Run_EN_V2.pptx",
        "out": "beta_deck.txt",
        "how": "pptx",
        "title": "Bartholdi Labs, Beta France proposal, Build and Run, EN V2",
        "authority": 1,
        "occurred_at": "2026-08-05",
        "note": "PROP BETA 2026 001. The client facing proposal. Where it and any other source disagree, it wins.",
    },
    "P9I": {
        "path": "/home/deathstar/Downloads/Bartholdi_Labs_Beta_France_Proposal_Build_Run_EN_V9_Internal.pptx",
        "out": "beta_deck_v9_internal.txt",
        "how": "pptx",
        "title": "Beta France proposal V9, internal",
        "authority": 1,
        "occurred_at": None,
        "note": "A later revision than the V2 the requirement tree is grounded in. Not yet reconciled.",
    },
    "P9N": {
        "path": "/home/deathstar/Downloads/Bartholdi_Labs_Beta_France_Proposal_Build_Run_EN_V9_NEWNOW.pptx",
        "out": "beta_deck_v9_newnow.txt",
        "how": "pptx",
        "title": "Beta France proposal V9, New Now",
        "authority": 1,
        "occurred_at": None,
        "note": "The New Now variant of the V9 revision. Not yet reconciled.",
    },
    "S": {
        "path": "/home/deathstar/taildrop-inbox/Bartholdi_Labs_Beta_Complete_Specification_EN_v2_20260803.docx",
        "out": "beta_spec.txt",
        "how": "docx",
        "title": "Beta complete project specification v2.0",
        "authority": 3,
        "occurred_at": "2026-08-03",
        "note": "Behaviour, data and constraints. Governed by the proposal where they disagree.",
    },
    "SP": {
        "path": "/home/deathstar/taildrop-inbox/\U0001f680 Top Product Development Tips for Startups \U0001f4a1.pdf",
        "out": "startup.txt",
        "how": "pdf",
        "title": "Product development standard, Gabriel Cruz",
        "authority": 5,
        "occurred_at": "2026-07-28",
        "note": "Arrived by Taildrop 5 Aug at 19:34. Published 28 July 2026.",
    },
    "T": {
        "path": "/home/deathstar/live-transcribe/sessions/20260805-131640/transcript.txt",
        "out": "call_transcript.txt",
        "how": "verbatim",
        "title": "Call, 5 August 2026, 13:16 to 13:29 CEST",
        "authority": 4,
        "occurred_at": "2026-08-05T13:16:40",
        "note": "Intent only. Line numbers are the citation, so this file is copied byte for byte.",
    },
    "BD": {
        "path": "/home/deathstar/live-transcribe/sessions/20260805-121642/transcript.txt",
        "out": "bizdev_05aug.txt",
        "how": "verbatim",
        "title": "Business development call, 5 August 2026, 12:16 CEST",
        "authority": 4,
        "occurred_at": "2026-08-05T12:16:42",
        "note": "Cited by the engineering specification.",
    },
    # Calls that mention Beta and were never in the corpus. The requirement tree
    # was frozen on 6 August, so the 17 August pair is the first material the
    # tree has never seen: it is here as evidence, not as scope.
    "C20260731-152042": {
        "path": "/home/deathstar/live-transcribe/sessions/20260731-152042/transcript.txt",
        "out": "call_31jul_1520.txt",
        "how": "verbatim",
        "title": "Call, 31 July 2026 15:20",
        "authority": 4,
        "occurred_at": "2026-07-31T15:20:46",
        "note": "Mentions Beta. Not previously in the corpus.",
    },
    "C20260817-134803": {
        "path": "/home/deathstar/live-transcribe/sessions/20260817-134803/transcript.txt",
        "out": "call_17aug_1348.txt",
        "how": "verbatim",
        "title": "MailFleur and Qytos B2B scoping call, 17 August 2026",
        "authority": 4,
        "occurred_at": "2026-08-17T13:48:03",
        "note": "Mentions Beta once, in passing.",
    },
    "C20260817-163549": {
        "path": "/home/deathstar/live-transcribe/sessions/20260817-163549/transcript.txt",
        "out": "call_17aug_1635.txt",
        "how": "verbatim",
        "title": "Planning the killer app demo for the Beta and Veda deal, 17 August 2026",
        "authority": 4,
        "occurred_at": "2026-08-17T16:35:49",
        "note": "After the tree was frozen. Not yet reflected in any requirement.",
    },
    "C20260817-170739": {
        "path": "/home/deathstar/live-transcribe/sessions/20260817-170739/transcript.txt",
        "out": "call_17aug_1707.txt",
        "how": "verbatim",
        "title": "Beta AI sales demo: reseller analysis, tender matching, rollout plan, 17 August 2026",
        "authority": 4,
        "occurred_at": "2026-08-17T17:07:39",
        "note": "The most recent Beta call on this machine. Names capabilities the V2 proposal does not.",
    },
    "WK": {
        "path": "/home/deathstar/live-transcribe/sessions/20260731-123114/transcript.txt",
        "out": "weekly_31jul.txt",
        "how": "verbatim",
        "title": "Weekly call, 31 July 2026",
        "authority": 4,
        "occurred_at": "2026-07-31T12:31:14",
        "note": "Carries the value figures: WK:254 the hundred thousand, WK:272 the five to ten percent.",
    },
}

# Sources that are not on this machine as bytes.
#
# The V9 FINAL proposal lives in the user's Google Drive and nowhere here. Its
# text was read through the Drive API, which returns a rendering rather than a
# byte level extraction, so the corpus file is what Drive returned and the
# provenance is the Drive file id, its size and its creation time. This is
# weaker evidence than a sha256 of bytes we hold, and the manifest says so
# rather than dressing it up as an extraction.
PROVIDED: dict[str, dict] = {
    "P9F": {
        "out": "beta_deck_v9_final.txt",
        "title": "Beta France proposal V9 FINAL, PROP BETA 2026 001 V9, 7 August 2026",
        "authority": 1,
        "occurred_at": "2026-08-07",
        "origin": "gdrive://11VFDknWTnxsprxO2P_d-sGhMFIH7waXJ/"
                  "Bartholdi_Labs_Beta_France_Proposal_Build_Run_EN_V9_Internal_FINAL.pdf",
        "note": "Read through the Google Drive API, not extracted from bytes held here. "
                "1,564,627 bytes, created 2026-08-08T11:02:13Z, owner "
                "travisedwarddayton@gmail.com. Issuer line reads Bartholdi Labs | New Now "
                "and the confidentiality line names New Now as a party.",
    },
}

# Sources that live in the lakehouse rather than on a path.
LAKEHOUSE_ORIGINS = {
    "W": {
        "out": "whatsapp_beta_proposal.txt",
        "title": "Beta Proposal group thread, WhatsApp, 5 August 2026",
        "authority": 4,
        "occurred_at": "2026-08-05T23:24:19",
        "note": "Transcribed from the 23:24 CEST screenshot. The tap never held this group.",
    },
    "E": {
        "out": "rafael_email.txt",
        "title": "Scope email, Rafael Zamora Riesco, 5 August 2026 16:13 CEST",
        "authority": 2,
        "occurred_at": "2026-08-05T16:13:28",
        "note": "Scope, where the proposal is silent. Sliced by its own numbered items.",
    },
    "WA": {
        "out": "whatsapp_yves_cabanac.txt",
        "title": "WhatsApp one to one thread with Yves Cabanac",
        "authority": 4,
        "occurred_at": None,
        "note": "The live capture held in the lakehouse. This is NOT the Beta Proposal group thread cited as W.",
    },
}


def sha256(path: pathlib.Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for block in iter(lambda: fh.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def text_sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


# ------------------------------------------------------------------ extractors
def from_pptx(path: pathlib.Path) -> str:
    """One block per slide, marked the way load_slides() splits on.

    Speaker notes are kept: a deck's notes are what the presenter said the slide
    means, and several commitments in this engagement live there rather than on
    the slide face.
    """
    from pptx import Presentation

    prs = Presentation(str(path))
    out: list[str] = []
    for n, slide in enumerate(prs.slides, start=1):
        out.append(f"===== SLIDE {n} =====")
        for shape in slide.shapes:
            if shape.has_text_frame:
                for para in shape.text_frame.paragraphs:
                    line = "".join(r.text for r in para.runs).strip()
                    if line:
                        out.append(line)
            if getattr(shape, "has_table", False) and shape.has_table:
                for row in shape.table.rows:
                    cells = [c.text.strip().replace("\n", " ") for c in row.cells]
                    if any(cells):
                        out.append(" | ".join(cells))
        if slide.has_notes_slide:
            notes = (slide.notes_slide.notes_text_frame.text or "").strip()
            if notes:
                out.append("--- NOTES ---")
                out.append(notes)
    return "\n".join(out) + "\n"


def from_docx(path: pathlib.Path) -> str:
    """Paragraphs and tables in document order, headings left as written.

    load_sections() keys on a leading "3.4." so the numbering the specification
    already carries is what slices it. Nothing is renumbered here.
    """
    from docx import Document
    from docx.table import Table
    from docx.text.paragraph import Paragraph

    doc = Document(str(path))
    out: list[str] = []
    body = doc.element.body
    for child in body.iterchildren():
        tag = child.tag.split("}")[-1]
        if tag == "p":
            text = Paragraph(child, doc).text.strip()
            if text:
                out.append(text)
        elif tag == "tbl":
            for row in Table(child, doc).rows:
                cells = [c.text.strip().replace("\n", " ") for c in row.cells]
                if any(cells):
                    out.append(" | ".join(cells))
    return "\n".join(out) + "\n"


def from_pdf(path: pathlib.Path) -> str:
    """pdftotext -layout, because a two column standard read in reading order
    interleaves the columns and the sentences stop being quotable."""
    res = subprocess.run(
        ["pdftotext", "-layout", "-enc", "UTF-8", str(path), "-"],
        capture_output=True, check=True,
    )
    return res.stdout.decode("utf-8", "replace")


def from_verbatim(path: pathlib.Path) -> str:
    return path.read_text("utf-8")


EXTRACTORS = {"pptx": from_pptx, "docx": from_docx, "pdf": from_pdf, "verbatim": from_verbatim}


# ------------------------------------------------------------------- lakehouse
def lake_rows(table: str) -> list[dict]:
    import lancedb

    return lancedb.connect(LAKEHOUSE).open_table(table).to_arrow().to_pylist()


def build_email() -> tuple[str, dict]:
    rows = [r for r in lake_rows("conversations")
            if str(r.get("occurred_at", "")).startswith("2026-08-05T16:13")
            and "rafael" in (r.get("from_addr") or "")]
    if len(rows) != 1:
        raise SystemExit(f"expected exactly one scope email, found {len(rows)}")
    r = rows[0]
    # Leading whitespace is stripped per line and nothing else is touched. The
    # mail client indented the fourth numbered item by one space, which is
    # invisible to a reader and fatal to load_email(): it splits on ^(\d)\) so
    # E4 silently vanished and every claim citing it read as unsourced.
    body = re.sub(r"(?m)^[ \t]+", "", r["body_clean"] or r["body"])
    # Field names uppercase because verify_claims.py reads the time out of a
    # DATE: header, and the time is checked against the 16:13 CEST in the prose.
    head = (f"FROM: {r['from_addr']}\nTO: {r['to_addrs']}\nCC: {r['cc_addrs']}\n"
            f"DATE: 5 August 2026 16:13 CEST\nSUBJECT: {r['subject']}\n\n")
    prov = {
        "origin": f"lakehouse Bartholdi.conversations conversation_id={r['conversation_id']}",
        "message_id": r.get("message_id"),
        "sha256_of_body": text_sha256(body),
    }
    return head + body, prov


BETA_WORDS = ("beta", "proclient", "cofaq", "new now", "newnow", "utensili",
              "mathias", "rafael", "field sales", "tool")


# The Beta Proposal group thread, cited as W. It is not in whatsapp-tap's
# capture: the tap holds the one to one thread with Yves and two other chats,
# and this group is in none of them. What exists is the screenshot taken at
# 23:24 CEST on 5 August, which is the capture the architecture document itself
# names as the source. The messages below are transcribed from that image, in
# the order they appear, and the image's sha256 is the provenance.
#
# The message above the first one here is cut off at the top of the screen and
# is therefore not transcribed: half a sentence is not a source. Numbering
# starts at the first fully visible message, which is what makes the New Now
# quote W7, the number the document already cites.
# Corroborated after the fact. Bartholdi.documents in the lakehouse holds a
# transcription of the same screenshot made on the day, keyed on the image's own
# sha256, and it agrees with this one message for message and in order. It also
# carries the participants' full names, which the screenshot abbreviates, so
# those are taken from it.
W_IMAGE = pathlib.Path("/home/deathstar/taildrop-inbox/2026-08-05 23.24.19.png")
W_MESSAGES = [
    ("17:03", "Yves Cabanac",
     "Travis and all, let's work on the number and fine tune of the proposal. "
     "Target architecture (conceptual, etc...)"),
    ("17:03", "Yves Cabanac", "and pricing"),
    ("17:30", "Francois Hoehlinger", "Sure, i'll have a look"),
    ("19:33", "Travis Dayton", "I'll be reading this and have something ready by the AM"),
    ("19:57", "Francois Hoehlinger", "We can discuss pricing all together"),
    ("20:02", "Yves Cabanac", "We need P&L and pricing from Barthholdi Tech with Travis"),
    ("20:03", "Yves Cabanac",
     "We asked new now for a quote also to benchmark and had two calls with them"),
    ("20:47", "Rafael Zamora",
     "We can as well counter check this 2 price tags with an estimation of the value "
     "created (main driver would be the 2 hours saved per sales rep per day)"),
]


def build_group_thread() -> tuple[str, dict]:
    if not W_IMAGE.exists():
        raise FileNotFoundError(f"the group thread screenshot is gone: {W_IMAGE}")
    head = ("Beta Proposal group thread, WhatsApp. Members: Rafael Zamora, "
            "Yves Cabanac, Francois Hoehlinger, Thomas, Travis Dayton.\n"
            "Transcribed from the screenshot of 5 August 2026, captured 23:24 CEST.\n"
            "One earlier message is cut off at the top of the capture and is not "
            "transcribed.\n\n")
    body = "\n".join(f"{n}) [{when}] {who}: {text}"
                     for n, (when, who, text) in enumerate(W_MESSAGES, start=1))
    return head + body + "\n", {
        "origin": str(W_IMAGE),
        "sha256_of_body": sha256(W_IMAGE),
        "messages": len(W_MESSAGES),
        "numbering": "first fully visible message is 1; the cut off message above it is excluded",
    }


def build_whatsapp() -> tuple[str, dict]:
    rows = [r for r in lake_rows("whatsapp_live") if r.get("chat_title") == "Yves Cabanac"]
    rows.sort(key=lambda r: (str(r.get("occurred_at") or ""), str(r.get("msg_id") or "")))
    out, kept = [], []
    for n, r in enumerate(rows, start=1):
        author = r.get("author") or ("Travis" if r.get("outgoing") else "Yves Cabanac")
        stamp = str(r.get("occurred_at") or r.get("raw_stamp") or "")
        body = (r.get("body") or "").strip()
        out.append(f"{n}) [{stamp}] {author}: {body}")
        kept.append(r.get("msg_id"))
    prov = {
        "origin": "lakehouse Bartholdi.whatsapp_live chat_title='Yves Cabanac'",
        "messages": len(kept),
        "numbering": "chronological, 1 based, whole thread, nothing filtered",
    }
    return "\n".join(out) + "\n", prov


def main() -> int:
    CORPUS.mkdir(exist_ok=True)
    manifest: dict[str, dict] = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "generator": "tools/corpus_build.py",
        "sources": {},
    }
    missing: list[str] = []

    for key, spec in ORIGINS.items():
        src = pathlib.Path(spec["path"])
        if not src.exists():
            missing.append(f"{key}: {src}")
            continue
        text = EXTRACTORS[spec["how"]](src)
        dest = CORPUS / spec["out"]
        dest.write_text(text, "utf-8")
        manifest["sources"][key] = {
            "corpus_file": spec["out"],
            "origin_path": str(src),
            "origin_sha256": sha256(src),
            "origin_bytes": src.stat().st_size,
            "extracted_by": spec["how"],
            "text_sha256": text_sha256(text),
            "text_chars": len(text),
            "title": spec["title"],
            "authority": spec["authority"],
            "occurred_at": spec["occurred_at"],
            "note": spec["note"],
        }

    for key, builder in (("E", build_email), ("W", build_group_thread),
                         ("WA", build_whatsapp)):
        spec = LAKEHOUSE_ORIGINS[key]
        try:
            text, prov = builder()
        except Exception as exc:  # a source that cannot be read is a gap, not a guess
            missing.append(f"{key}: {exc}")
            continue
        dest = CORPUS / spec["out"]
        dest.write_text(text, "utf-8")
        manifest["sources"][key] = {
            "corpus_file": spec["out"],
            "origin_path": prov["origin"],
            "origin_sha256": prov.get("sha256_of_body", ""),
            "origin_bytes": len(text.encode("utf-8")),
            "extracted_by": "lakehouse",
            "text_sha256": text_sha256(text),
            "text_chars": len(text),
            "title": spec["title"],
            "authority": spec["authority"],
            "occurred_at": spec["occurred_at"],
            "note": spec["note"] + " " + json.dumps({k: v for k, v in prov.items() if k != "origin"}),
        }

    for key, spec in PROVIDED.items():
        dest = CORPUS / spec["out"]
        if not dest.exists():
            missing.append(f"{key}: {dest} was never written")
            continue
        text = dest.read_text("utf-8")
        manifest["sources"][key] = {
            "corpus_file": spec["out"],
            "origin_path": spec["origin"],
            "origin_sha256": "",
            "origin_bytes": len(text.encode("utf-8")),
            "extracted_by": "google drive read_file_content",
            "text_sha256": text_sha256(text),
            "text_chars": len(text),
            "title": spec["title"],
            "authority": spec["authority"],
            "occurred_at": spec["occurred_at"],
            "note": spec["note"],
        }

    manifest["missing"] = missing
    (CORPUS / "MANIFEST.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), "utf-8")

    for key, entry in manifest["sources"].items():
        print(f"{key:4} {entry['corpus_file']:32} {entry['text_chars']:>8} chars  {entry['extracted_by']}")
    if missing:
        print("\nMISSING, and not invented:")
        for m in missing:
            print("  " + m)
        return 1
    print("\ncorpus complete")
    return 0


if __name__ == "__main__":
    sys.exit(main())
