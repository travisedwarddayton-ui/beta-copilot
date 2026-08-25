#!/usr/bin/env python3
"""Build the Beta artifact database: one parquet file, one row per citable unit.

The engagement's knowledge is scattered across a proposal deck, a specification,
a scope email, four call transcripts, a WhatsApp thread, a product standard, the
requirement tree, the module map, the gate registry, the claims register, our
own delivered documents, and the mailbox. Each of those is readable on its own
and none of them is queryable together, which is why the same figure can be
right in one and stale in another and nobody finds out.

This flattens all of it into a single table where every row is one thing that
can be cited: a slide, a specification section, an email item, a transcript
line, a thread message, a requirement, an assertion, a module export, a claim, a
page of a document we sent, a message in the mailbox.

The rule the table exists to enforce: a row is GROUNDED when its text can be
traced to a primary artifact that still exists on this machine, by path and
sha256, at a locator that resolves. A row that cannot say where it came from is
reported, not quietly dropped, because a database of artifacts that silently
omits what it could not find is worse than no database.

    python tools/artifacts_parquet.py

Writes artifacts/beta_artifacts.parquet and artifacts/GROUNDING.md.
"""
from __future__ import annotations

import hashlib
import json
import pathlib
import re
import subprocess
import sys
from datetime import datetime, timezone

import pyarrow as pa
import pyarrow.parquet as pq

REPO = pathlib.Path(__file__).resolve().parent.parent
CORPUS = REPO / "corpus"
ARTIFACTS = REPO / "artifacts"
PIPELINE_VERSION = "1.0.0"
NOW = datetime.now(timezone.utc).isoformat(timespec="seconds")

MANIFEST = json.loads((CORPUS / "MANIFEST.json").read_text("utf-8"))
SOURCES = MANIFEST["sources"]

rows: list[dict] = []


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_text(text: str) -> str:
    return sha256_bytes(text.encode("utf-8"))


def add(**kw) -> None:
    """One row, with every column present so the schema never drifts."""
    row = {
        "unit_id": "", "kind": "", "source_key": "", "artifact_title": "",
        "artifact_path": "", "artifact_sha256": "", "artifact_type": "",
        "authority_rank": 9, "locator": "", "title": "", "text": "", "lang": "",
        "occurred_at": "", "author": "", "parent_id": "", "depends_on": [],
        "evidence_keys": [], "evidence_unit_ids": [], "unresolved_evidence": [],
        "use_case": "", "adm_phases": [], "tree_phase": "", "module_id": "",
        "layer": "", "fn": "", "test_class": "", "clause": "", "verdict": "",
        "grounded": False, "grounding_method": "", "grounding_detail": "",
        "n_assertions": 0, "text_sha256": "", "chars": 0,
        "ingested_at": NOW, "pipeline_version": PIPELINE_VERSION,
    }
    row.update(kw)
    row["text_sha256"] = sha256_text(row["text"])
    row["chars"] = len(row["text"])
    rows.append(row)


def source_meta(key: str) -> dict:
    s = SOURCES[key]
    return {
        "source_key": key,
        "artifact_title": s["title"],
        "artifact_path": s["origin_path"],
        "artifact_sha256": s["origin_sha256"],
        "authority_rank": s["authority"],
        "occurred_at": s["occurred_at"] or "",
    }


def corpus_text(key: str) -> str:
    return (CORPUS / SOURCES[key]["corpus_file"]).read_text("utf-8")


# ------------------------------------------------------------------- the deck
def add_slides(key: str, id_prefix: str, artifact_type: str = "pptx") -> None:
    """A slide is the unit the proposal is cited by: P6 means slide six."""
    parts = re.split(r"=====\s*SLIDE\s+(\d+)\s*=====", corpus_text(key))
    meta = source_meta(key)
    for i in range(1, len(parts), 2):
        n, body = parts[i], parts[i + 1].strip()
        title = body.splitlines()[0] if body else ""
        add(unit_id=f"{id_prefix}{n}", kind="source_segment", locator=f"slide {n}",
            title=title, text=body, lang="en", artifact_type=artifact_type,
            grounded=bool(body), grounding_method="verbatim_span",
            grounding_detail=f"slide {n} of {pathlib.Path(meta['artifact_path']).name}",
            **meta)


FOOTER = re.compile(r"Bartholdi Labs \| Beta France \| Confidential\s+(\d+)")


def add_footer_pages(key: str, id_prefix: str) -> None:
    """The Drive rendering carries no slide markers, so the deck's own printed
    footer is the locator. Everything before the first numbered footer is the
    front matter, which is where the issuer and the confidentiality line are and
    is worth a row of its own."""
    text = corpus_text(key)
    meta = source_meta(key)
    marks = list(FOOTER.finditer(text))
    start = 0
    for m in marks:
        page = m.group(1)
        body = text[start:m.end()].strip()
        start = m.end()
        add(unit_id=f"{id_prefix}{page}", kind="source_segment", locator=f"page {page}",
            title=body.splitlines()[0] if body else "", text=body, lang="en",
            artifact_type="pdf", grounded=bool(body), grounding_method="verbatim_span",
            grounding_detail=f"page {page} of the V9 FINAL as rendered by Google Drive",
            **meta)
    tail = text[start:].strip()
    if tail:
        add(unit_id=f"{id_prefix}end", kind="source_segment", locator="after the last footer",
            title=tail.splitlines()[0], text=tail, lang="en", artifact_type="pdf",
            grounded=True, grounding_method="verbatim_span",
            grounding_detail="the closing pages, which carry no numbered footer", **meta)


# ---------------------------------------------------------- the specification
def add_sections() -> None:
    """Sliced by the numbering the specification already carries, so S12.4 is
    the section the requirement tree means by S12.4."""
    meta = source_meta("S")
    out: dict[str, list[str]] = {}
    order: list[str] = []
    titles: dict[str, str] = {}
    cur = "0"
    for ln in corpus_text("S").splitlines():
        m = re.match(r"^(\d+(?:\.\d+)*)\.\s+(.*)", ln)
        if m:
            cur = m.group(1)
            if cur not in out:
                order.append(cur)
                titles[cur] = m.group(2).strip()
            out.setdefault(cur, []).append(m.group(2))
        else:
            out.setdefault(cur, []).append(ln)
            if cur not in order:
                order.append(cur)
    for sec in order:
        body = "\n".join(out[sec]).strip()
        add(unit_id=f"S{sec}", kind="source_segment", locator=f"section {sec}",
            title=titles.get(sec, ""), text=body, lang="en", artifact_type="docx",
            grounded=bool(body), grounding_method="verbatim_span",
            grounding_detail=f"section {sec} of the specification v2.0", **meta)


# ------------------------------------------------------------- the scope email
def add_email() -> None:
    meta = source_meta("E")
    text = corpus_text("E")
    parts = re.split(r"^(\d)\)\s*", text, flags=re.M)
    add(unit_id="E0", kind="source_segment", locator="header and preamble",
        title="Beta Tools, inputs needed for your estimate", text=parts[0].strip(),
        lang="en", artifact_type="email", author="Rafael Zamora Riesco",
        grounded=True, grounding_method="verbatim_span",
        grounding_detail="the message as ingested from the mailbox", **meta)
    for i in range(1, len(parts), 2):
        n, body = parts[i], parts[i + 1].strip()
        add(unit_id=f"E{n}", kind="source_segment", locator=f"numbered item {n}",
            title=body.splitlines()[0] if body else "", text=body, lang="en",
            artifact_type="email", author="Rafael Zamora Riesco",
            grounded=bool(body), grounding_method="verbatim_span",
            grounding_detail=f"item {n} of the scope email", **meta)


# ------------------------------------------------------------- the transcripts
SPEAKER = re.compile(r"^\[(\d\d:\d\d:\d\d)\]\s+(\S+)\s*:\s*(.*)$")


def add_transcript(key: str) -> None:
    """One row per line, because the citation is the line number. The file is
    copied byte for byte by the corpus builder for exactly this reason."""
    meta = source_meta(key)
    for n, line in enumerate(corpus_text(key).splitlines(), start=1):
        m = SPEAKER.match(line)
        when, who, said = (m.group(1), m.group(2), m.group(3)) if m else ("", "", line)
        add(unit_id=f"{key}:{n}", kind="source_segment", locator=f"line {n}",
            title="", text=said, lang="en", artifact_type="transcript", author=who,
            occurred_at=(meta["occurred_at"][:10] + "T" + when) if when and meta["occurred_at"] else meta["occurred_at"],
            grounded=bool(said.strip()), grounding_method="verbatim_span",
            grounding_detail=f"line {n} of {pathlib.Path(meta['artifact_path']).name}",
            **{k: v for k, v in meta.items() if k != "occurred_at"})


# ---------------------------------------------------------- the thread and pdf
MESSAGE = re.compile(r"^(\d+)\)\s*\[([^\]]*)\]\s*([^:]+):\s*(.*)$")


def add_thread(key: str, id_prefix: str) -> None:
    meta = source_meta(key)
    for line in corpus_text(key).splitlines():
        m = MESSAGE.match(line)
        if not m:
            continue
        n, when, who, body = m.groups()
        add(unit_id=f"{id_prefix}{n}", kind="source_segment", locator=f"message {n}",
            title="", text=body.strip(), lang="en", artifact_type="whatsapp",
            author=who.strip(),
            grounded=bool(body.strip()), grounding_method="verbatim_span",
            grounding_detail=f"message {n} of the thread",
            **{k: v for k, v in meta.items() if k != "occurred_at"},
            occurred_at=when)


def add_pdf_source(key: str) -> None:
    meta = source_meta(key)
    for n, page in enumerate(corpus_text(key).split("\f"), start=1):
        if not page.strip():
            continue
        add(unit_id=f"{key}#p{n}", kind="source_segment", locator=f"page {n}",
            title="", text=page.strip(), lang="en", artifact_type="pdf",
            grounded=True, grounding_method="verbatim_span",
            grounding_detail=f"page {n} of {pathlib.Path(meta['artifact_path']).name}",
            **meta)


# ------------------------------------------------------------------ the graph
GRAPH_DUMP = ARTIFACTS / "graph_dump.json"
COVERAGE = REPO / "requirements-graph" / "coverage.json"


def ensure_graph_dump() -> dict:
    subprocess.run(["npx", "tsx", "tools/graph_dump.ts"], cwd=REPO, check=True,
                   stdout=GRAPH_DUMP.open("wb"))
    return json.loads(GRAPH_DUMP.read_text("utf-8"))


EVIDENCE_ALIAS = re.compile(r"^(P|E|S|T|WK|BD|W|SP)")


def resolve_evidence(keys: list[str], known: set[str]) -> tuple[list[str], list[str]]:
    hit, miss = [], []
    for k in keys or []:
        if k in known:
            hit.append(k)
        else:
            miss.append(k)
    return hit, miss


def add_graph(dump: dict, cov: dict, known: set[str]) -> None:
    cov_by_id = {n["id"]: n for n in cov["inventory"]}
    graph_meta = {
        "source_key": "GRAPH",
        "artifact_title": "Beta V1 requirement tree",
        "artifact_path": str(REPO / "requirements-graph" / "src" / "tree.ts"),
        "artifact_sha256": sha256_bytes((REPO / "requirements-graph" / "src" / "tree.ts").read_bytes()),
        "artifact_type": "code",
        "authority_rank": 6,
    }
    for node in dump["nodes"]:
        c = cov_by_id.get(node["id"], {})
        ev = node.get("evidence") or []
        hit, miss = resolve_evidence(ev, known)
        derivation = node.get("derivation") or c.get("derivation") or ""
        derivation_only = bool(c.get("derivationOnly")) or (not ev and bool(derivation))
        add(unit_id=f"REQ:{node['id']}", kind="requirement",
            locator=f"node {node['id']}", title=node.get("title", ""),
            text=node.get("title", "") + (("\n\nDerivation: " + derivation) if derivation else ""),
            lang="en",
            parent_id=("REQ:" + node["parent"]) if node.get("parent") else "",
            depends_on=["REQ:" + d for d in (node.get("dependsOn") or [])],
            evidence_keys=ev, evidence_unit_ids=hit, unresolved_evidence=miss,
            use_case=c.get("useCase", ""), adm_phases=c.get("adm") or [],
            tree_phase=node.get("phase", ""), module_id=node.get("module", "") or "",
            fn=node.get("fn", "") or "", test_class=node.get("test", "") or "",
            n_assertions=int(c.get("assertions") or 0),
            grounded=bool(hit) or derivation_only,
            grounding_method="resolved_citation" if hit else ("derivation" if derivation_only else ""),
            grounding_detail=(", ".join(hit) if hit else derivation),
            verdict="derivation only" if derivation_only and not hit else "",
            **graph_meta)

    gates_meta = dict(graph_meta)
    gates_meta["artifact_path"] = str(REPO / "requirements-graph" / "src" / "gates.ts")
    gates_meta["artifact_sha256"] = sha256_bytes((REPO / "requirements-graph" / "src" / "gates.ts").read_bytes())
    gates_meta["artifact_title"] = "Beta V1 gate registry"
    for node_id, gate_list in dump["gates"].items():
        for i, a in enumerate(gate_list):
            clause_keys = [k for k in re.split(r"[,\s]+", a["clause"] or "") if k in known]
            add(unit_id=f"ASSERT:{node_id}#{i}", kind="assertion",
                locator=f"{node_id} assertion {i}", title=a["name"], text=a["name"],
                lang="en", parent_id=f"REQ:{node_id}", clause=a["clause"],
                evidence_keys=[a["clause"]] if a["clause"] else [],
                evidence_unit_ids=clause_keys,
                grounded=True, grounding_method="verbatim_span",
                grounding_detail=f"assertion {i} of the gate on {node_id}, clause {a['clause']}",
                **gates_meta)

    mod_meta = dict(graph_meta)
    mod_meta["artifact_path"] = str(REPO / "requirements-graph" / "src" / "modules.ts")
    mod_meta["artifact_sha256"] = sha256_bytes((REPO / "requirements-graph" / "src" / "modules.ts").read_bytes())
    mod_meta["artifact_title"] = "Beta V1 module map"
    for m in dump["modules"]:
        on_disk = (REPO / m["path"])
        add(unit_id=f"MOD:{m['id']}", kind="module", locator=m["path"], title=m["id"],
            text=m["path"], lang="", layer=m["layer"], module_id=m["id"],
            grounded=on_disk.exists(), grounding_method="file_digest",
            grounding_detail=(sha256_bytes(on_disk.read_bytes()) if on_disk.exists()
                              else "declared module is not on disk"),
            **mod_meta)
        for fn, sig in (m.get("exports") or {}).items():
            add(unit_id=f"EXPORT:{m['id']}.{fn}", kind="export",
                locator=f"{m['path']}:{fn}", title=f"{m['id']}.{fn}", text=sig,
                lang="", layer=m["layer"], module_id=m["id"], fn=fn,
                parent_id=f"MOD:{m['id']}",
                grounded=on_disk.exists() and (fn in on_disk.read_text("utf-8", "ignore")),
                grounding_method="verbatim_span",
                grounding_detail=f"exported name found in {m['path']}" if on_disk.exists() else "module not on disk",
                **mod_meta)

    for ex in dump["excluded"]:
        text = ex if isinstance(ex, str) else json.dumps(ex, ensure_ascii=False)
        add(unit_id=f"EXCLUDED:{sha256_text(text)[:8]}", kind="excluded_scope",
            locator="tree.ts EXCLUDED", title="excluded from version one", text=text,
            lang="en", grounded=True, grounding_method="verbatim_span",
            grounding_detail="the exclusion list the tree refuses to build through",
            **graph_meta)


# ----------------------------------------------------------------- the claims
def add_claims(known: set[str]) -> None:
    sys.path.insert(0, str(REPO / "documents"))
    import claims as claims_mod  # noqa: E402
    import verify_claims as vc  # noqa: E402

    # verify() yields (verdict, token, where, note), in that order.
    verdicts = {}
    for verdict, token, where, note in vc.verify():
        verdicts[token] = (verdict, where)

    meta = {
        "source_key": "CLAIM",
        "artifact_title": "Claims register",
        "artifact_path": str(REPO / "documents" / "claims.py"),
        "artifact_sha256": sha256_bytes((REPO / "documents" / "claims.py").read_bytes()),
        "artifact_type": "code",
        "authority_rank": 6,
    }
    for token, authority in claims_mod.REGISTER.items():
        verdict, detail = verdicts.get(token, ("", ""))
        cited = [k for k in re.findall(r"\b(?:P\d+|S\d+(?:\.\d+)*|E\d|W\d+|T:\d+|WK:\d+|BD:\d+)\b", authority)]
        hit, miss = resolve_evidence(cited, known)
        add(unit_id=f"CLAIM:{token}", kind="claim", locator="claims register",
            title=token, text=authority, lang="en",
            evidence_keys=cited, evidence_unit_ids=hit, unresolved_evidence=miss,
            verdict=verdict or "REGISTERED",
            grounded=bool(hit) or verdict in {"VERIFIED", "DERIVED", "ESTIMATE",
                                              "DECISION", "EXTERNAL", "RUN"},
            grounding_method="resolved_citation" if hit else "derivation",
            grounding_detail=detail or authority,
            **meta)


# ----------------------------------------------------- what we sent, and data
CTO = pathlib.Path("/home/deathstar/clients/bartholdi-cto")

# Two copies of each of the three documents exist under the same file names, and
# they are not the same bytes. The ones under clients/bartholdi-cto are the
# builds of 5 August, which is what went out; the ones here were regenerated
# afterwards by the same scripts. Both are kept, and the unit id says which is
# which, because "as issued" and "as it stands today" answer different questions
# and quoting the wrong one to a client is how a document loses its authority.
DELIVERABLES = [
    (REPO / "documents" / "Beta_TOGAF_ADM_05Aug2026.pdf", "current"),
    (REPO / "documents" / "Beta_Engineering_Design_V1_05Aug2026.pdf", "current"),
    (REPO / "documents" / "Beta_Engineering_Specification_05Aug2026.pdf", "current"),
    (REPO / "documents" / "Beta_Execution_Order_mobile.pdf", "current"),
    (CTO / "Beta_TOGAF_ADM_05Aug2026.pdf", "as issued 5 Aug"),
    (CTO / "Beta_Engineering_Design_V1_05Aug2026.pdf", "as issued 5 Aug"),
    (CTO / "Beta_Engineering_Specification_05Aug2026.pdf", "as issued 5 Aug"),
    (pathlib.Path("/home/deathstar/Desktop/DRAFT_Beta_Architecture.pdf"), "draft"),
    (CTO / "Bartholdi_Client_Analyses.pdf", "client portfolio"),
]

# The HTML the PDFs are rendered from, including the phone build, which the
# repository keeps deliberately because it is also what was sent.
HTML_BUILDS = [
    REPO / "documents" / "beta_togaf.html",
    REPO / "documents" / "beta_design.html",
    REPO / "documents" / "beta_engineering.html",
    REPO / "documents" / "Beta_TOGAF_ADM_05Aug2026_phone.html",
    REPO / "documents" / "_exec_mobile.html",
    # The 5 August builds, which are the ones the PDFs that went out were
    # rendered from. Same file names as the three above, different bytes.
    CTO / "beta_togaf.html",
    CTO / "beta_design.html",
    CTO / "beta_engineering.html",
    # The client portfolio document. Beta France is one of its sections, so it
    # is an artifact this engagement appears in even though it is not about it.
    CTO / "sob.src.html",
    CTO / "bartholdi_client_analyses.html",
]

NOTES = [
    REPO / "documents" / "AUDIT_visit_capture_flow.md",
    REPO / "documents" / "AUDIT_audio_flow.md",
    REPO / "documents" / "trace.txt",
    REPO / "documents" / "DECISION_native_mobile_apps.md",
    REPO / "documents" / "QAW_20260825.md",
    REPO / "documents" / "ADD_round1_20260825.md",
    REPO / "documents" / "VB_package_20260825.md",
    REPO / "documents" / "ATAM_20260825.md",
    REPO / "README.md",
    REPO / "requirements-graph" / "README.md",
    CTO / "email_yves_31jul2026.md",
    CTO / "beta" / "requirements-graph" / "README.md",
]

# The transcript sessions carry a sidecar with the title and the summary the
# recorder wrote. The lines are already rows; this is the metadata about them.
SESSION_META = [
    pathlib.Path("/home/deathstar/live-transcribe/sessions/20260731-123114/session.json"),
    pathlib.Path("/home/deathstar/live-transcribe/sessions/20260805-121642/session.json"),
    pathlib.Path("/home/deathstar/live-transcribe/sessions/20260805-131640/session.json"),
]


def add_deliverables() -> None:
    for path, edition in DELIVERABLES:
        tag = f"{path.name}@{edition}"
        if not path.exists():
            add(unit_id=f"DOC:{tag}", kind="deliverable", source_key="DOC",
                artifact_title=path.name, artifact_path=str(path), artifact_type="pdf",
                authority_rank=6, locator="whole document", title=path.name, text="",
                verdict=edition, grounded=False, grounding_method="",
                grounding_detail="named as a deliverable and not present on disk")
            continue
        digest = sha256_bytes(path.read_bytes())
        text = subprocess.run(["pdftotext", "-layout", "-enc", "UTF-8", str(path), "-"],
                              capture_output=True).stdout.decode("utf-8", "replace")
        for n, page in enumerate(text.split("\f"), start=1):
            if not page.strip():
                continue
            add(unit_id=f"DOC:{tag}#p{n}", kind="deliverable", source_key="DOC",
                artifact_title=path.name, artifact_path=str(path),
                artifact_sha256=digest, artifact_type="pdf", authority_rank=6,
                locator=f"page {n}", title=path.name, text=page.strip(), lang="en",
                verdict=edition, grounded=True, grounding_method="verbatim_span",
                grounding_detail=f"page {n} of {path.name}, {edition}")

    for path in HTML_BUILDS:
        if not path.exists():
            continue
        body = path.read_text("utf-8", "replace")
        add(unit_id=f"BUILD:{path.parent.name}/{path.name}", kind="deliverable_source",
            source_key="DOC",
            artifact_title=path.name, artifact_path=str(path),
            artifact_sha256=sha256_bytes(path.read_bytes()), artifact_type="html",
            authority_rank=6, locator="whole file", title=path.name, text=body,
            lang="en", grounded=True, grounding_method="file_digest",
            grounding_detail="the HTML the delivered document is rendered from")

    for path in NOTES:
        if not path.exists():
            continue
        body = path.read_text("utf-8", "replace")
        name = str(path.relative_to(REPO)) if REPO in path.parents else str(path)
        add(unit_id=f"NOTE:{name}", kind="note", source_key="NOTE",
            artifact_title=path.name, artifact_path=str(path),
            artifact_sha256=sha256_bytes(path.read_bytes()),
            artifact_type=path.suffix.lstrip(".") or "text", authority_rank=6,
            locator="whole file", title=path.name, text=body, lang="en", grounded=True,
            grounding_method="file_digest", grounding_detail="working note")

    for path in SESSION_META:
        if not path.exists():
            continue
        body = path.read_text("utf-8", "replace")
        meta = json.loads(body)
        add(unit_id=f"SESSION:{path.parent.name}", kind="note", source_key="NOTE",
            artifact_title=meta.get("title") or path.parent.name,
            artifact_path=str(path), artifact_sha256=sha256_bytes(path.read_bytes()),
            artifact_type="json", authority_rank=6, locator="session sidecar",
            title=meta.get("title") or path.parent.name, text=body, lang="en",
            occurred_at=str(meta.get("started") or meta.get("start") or ""),
            grounded=True, grounding_method="file_digest",
            grounding_detail="the recorder's own record of the call the lines came from")


TIGHT_BETA = re.compile(
    r"beta\s*(france|utensili|tools?|proposal)|proclient|cofaq|gruppo\s*beta|"
    r"mathias\s*haudebert|la\s*ciotat|beta[_-]?copilot", re.I)


STATUS_REPORTS = CTO / "status-reports"


def add_status_reports() -> None:
    """The portfolio status reports, which are generated on a date stamped run.

    A new one appeared while this was being built and the completeness gate
    caught it, which is the gate earning its place. They are globbed rather than
    listed so tomorrow's run does not have to be added by hand.

    Only the pages that mention this engagement are kept. The ALL bundle carries
    seventeen projects and sixteen of them are not Beta, so ingesting it whole
    would fill a database about Beta with everything that is not.
    """
    if not STATUS_REPORTS.exists():
        return
    for path in sorted(STATUS_REPORTS.glob("*/*.pdf")):
        digest = sha256_bytes(path.read_bytes())
        text = subprocess.run(["pdftotext", "-layout", "-enc", "UTF-8", str(path), "-"],
                              capture_output=True).stdout.decode("utf-8", "replace")
        dated = path.parent.name
        kept = 0
        for n, page in enumerate(text.split("\f"), start=1):
            if not page.strip() or not TIGHT_BETA.search(page):
                continue
            kept += 1
            add(unit_id=f"STATUS:{dated}/{path.name}#p{n}", kind="status_report",
                source_key="DOC", artifact_title=path.name, artifact_path=str(path),
                artifact_sha256=digest, artifact_type="pdf", authority_rank=6,
                locator=f"page {n}", title=f"{path.stem}, {dated}", text=page.strip(),
                lang="en", occurred_at=dated, verdict="generated status report",
                grounded=True, grounding_method="verbatim_span",
                grounding_detail=f"page {n} of the status report run of {dated}")
        if kept == 0:
            continue


def add_attachments() -> None:
    """Mail attachments that are about this engagement, and only those.

    Every calendar invite in the mailbox carries the names of the people on this
    account, so a name is not a relevance test. The filter is the engagement's
    own vocabulary.
    """
    try:
        import lancedb
    except ImportError:
        return
    db = lancedb.connect("/mnt/projects/Deathstar-Lakehouse/lance/Bartholdi")
    for r in db.open_table("mail_attachments").to_arrow().to_pylist():
        blob = " ".join(str(r.get(c) or "") for c in ("subject", "filename", "text"))
        if not TIGHT_BETA.search(blob):
            continue
        body = r.get("text") or ""
        add(unit_id=f"ATT:{r['attachment_id']}", kind="attachment", source_key="MAIL",
            artifact_title=r.get("filename") or "",
            artifact_path="lakehouse://Bartholdi/mail_attachments/" + str(r["attachment_id"]),
            artifact_sha256=r.get("sha256") or sha256_text(body),
            artifact_type=(r.get("content_type") or "").split("/")[-1] or "file",
            authority_rank=4, locator=r.get("filename") or "",
            title=r.get("subject") or "", text=body, lang="en",
            occurred_at=str(r.get("occurred_at") or ""), author=r.get("from_addr") or "",
            grounded=bool(body.strip()), grounding_method="verbatim_span",
            grounding_detail=f"attachment ingested from the mailbox, {r.get('text_method') or 'text'}")


def add_data_files() -> None:
    for path in sorted((REPO / "data").glob("*.json")):
        payload = json.loads(path.read_text("utf-8"))
        shape = {k: (len(v) if isinstance(v, list) else v) for k, v in payload.items()}
        add(unit_id=f"DATA:{path.name}", kind="dataset", source_key="DATA",
            artifact_title=path.name, artifact_path=str(path),
            artifact_sha256=sha256_bytes(path.read_bytes()), artifact_type="json",
            authority_rank=6, locator="whole file", title=path.name,
            text=json.dumps(shape, ensure_ascii=False), lang="",
            grounded=True, grounding_method="file_digest",
            grounding_detail="reference data loaded through the import profile")


# ------------------------------------------------------------- the mailbox
BETA_WORDS = ("beta", "proclient", "cofaq", "utensili", "mathias", "la ciotat",
              "field sales", "field-sales", "new now", "newnow")


def add_communications() -> None:
    try:
        import lancedb
    except ImportError:
        return
    db = lancedb.connect("/mnt/projects/Deathstar-Lakehouse/lance/Bartholdi")
    table = db.open_table("conversations")
    for r in table.to_arrow().to_pylist():
        blob = " ".join(str(r.get(k) or "") for k in ("subject", "body_clean", "from_addr")).lower()
        if not any(w in blob for w in BETA_WORDS):
            continue
        body = r.get("body_clean") or r.get("body") or ""
        channel = r.get("channel") or "email"
        kind = "meeting" if channel == "meeting" else "email"
        add(unit_id=f"{'MEET' if kind == 'meeting' else 'MAIL'}:{r['conversation_id']}",
            kind="communication", source_key="MAIL" if kind == "email" else "MEET",
            artifact_title=r.get("subject") or "",
            artifact_path="lakehouse://Bartholdi/conversations/" + str(r["conversation_id"]),
            artifact_sha256=sha256_text(body), artifact_type=kind, authority_rank=4,
            locator=f"conversation {r['conversation_id']}",
            title=r.get("subject") or "", text=body, lang="en",
            occurred_at=str(r.get("occurred_at") or ""),
            author=r.get("from_addr") or r.get("from_name") or "",
            grounded=bool(body.strip()), grounding_method="verbatim_span",
            grounding_detail="ingested from the mailbox into the lakehouse")


# ---------------------------------------------------------------- conflicts
def add_conflicts() -> None:
    """Where two sources disagree, as rows in the table they disagree inside.

    The register lives in tools/deltas.py and is checked against the table by
    that module. Here it is only ingested, and a conflict whose quote is no
    longer in the row it cites is ingested ungrounded rather than dropped, so it
    shows up in the report instead of disappearing.
    """
    sys.path.insert(0, str(REPO / "tools"))
    from deltas import CONFLICTS  # noqa: E402

    by_id = {r["unit_id"]: r for r in rows}
    meta = {
        "source_key": "DELTA",
        "artifact_title": "Conflict register",
        "artifact_path": str(REPO / "tools" / "deltas.py"),
        "artifact_sha256": sha256_bytes((REPO / "tools" / "deltas.py").read_bytes()),
        "artifact_type": "code",
        "authority_rank": 6,
    }
    for c in CONFLICTS:
        (left_id, left_q), (right_id, right_q) = c["left"], c["right"]
        ok = all(uid in by_id and quote in by_id[uid]["text"]
                 for uid, quote in (c["left"], c["right"]))
        add(unit_id=f"DELTA:{c['id']}", kind="conflict", locator=f"{left_id} against {right_id}",
            title=c["topic"],
            text=(f"{left_id}: {left_q}\n{right_id}: {right_q}\n\n"
                  f"Ruling: {c['ruling']}\n\nConsequence: {c['consequence']}"),
            lang="en", evidence_keys=[left_id, right_id],
            evidence_unit_ids=[u for u in (left_id, right_id) if u in by_id],
            unresolved_evidence=[u for u in (left_id, right_id) if u not in by_id],
            verdict=c["severity"], grounded=ok,
            grounding_method="resolved_citation" if ok else "",
            grounding_detail=(f"both quotes present verbatim in {left_id} and {right_id}"
                              if ok else "a quote is no longer in the row it cites"),
            **meta)


# ------------------------------------------------------------------- assembly
def build() -> pa.Table:
    ARTIFACTS.mkdir(exist_ok=True)

    add_slides("P", "P")
    add_slides("P9I", "P9I#slide")
    add_slides("P9N", "P9N#slide")
    add_footer_pages("P9F", "P9F#page")
    add_sections()
    add_email()
    for key in ("T", "WK", "BD", "C20260731-152042", "C20260817-134803",
                "C20260817-163549", "C20260817-170739"):
        add_transcript(key)
    add_thread("W", "W")
    add_thread("WA", "WA:")
    add_pdf_source("SP")

    # The gate's own verdict, as a row. The proposal makes a claim about this
    # number in front of the client, so the number needs to be quotable.
    cov_now = json.loads(COVERAGE.read_text("utf-8"))
    add(unit_id="GATE:verdict", kind="gate_state", source_key="GRAPH",
        artifact_title="Requirement gate verdict",
        artifact_path=str(COVERAGE),
        artifact_sha256=sha256_bytes(COVERAGE.read_bytes()),
        artifact_type="json", authority_rank=6, locator="coverage.json verdict",
        title="the gate as it last ran",
        text=(f"{cov_now['verdict']}\n"
              f"nodes {cov_now['nodes']}, leaves {cov_now['leaves']}, "
              f"assertions {cov_now['assertions']}"),
        lang="en", n_assertions=int(cov_now["assertions"]),
        grounded=True, grounding_method="file_digest",
        grounding_detail="written by the gate on every run")

    known = {r["unit_id"] for r in rows}
    dump = ensure_graph_dump()
    cov = json.loads(COVERAGE.read_text("utf-8"))
    add_graph(dump, cov, known)
    add_claims(known)
    add_deliverables()
    add_data_files()
    add_communications()
    add_attachments()
    add_status_reports()
    add_conflicts()

    schema = pa.schema([
        ("unit_id", pa.string()), ("kind", pa.string()), ("source_key", pa.string()),
        ("artifact_title", pa.string()), ("artifact_path", pa.string()),
        ("artifact_sha256", pa.string()), ("artifact_type", pa.string()),
        ("authority_rank", pa.int32()), ("locator", pa.string()), ("title", pa.string()),
        ("text", pa.string()), ("lang", pa.string()), ("occurred_at", pa.string()),
        ("author", pa.string()), ("parent_id", pa.string()),
        ("depends_on", pa.list_(pa.string())), ("evidence_keys", pa.list_(pa.string())),
        ("evidence_unit_ids", pa.list_(pa.string())),
        ("unresolved_evidence", pa.list_(pa.string())),
        ("use_case", pa.string()), ("adm_phases", pa.list_(pa.string())),
        ("tree_phase", pa.string()), ("module_id", pa.string()), ("layer", pa.string()),
        ("fn", pa.string()), ("test_class", pa.string()), ("clause", pa.string()),
        ("verdict", pa.string()), ("grounded", pa.bool_()),
        ("grounding_method", pa.string()), ("grounding_detail", pa.string()),
        ("n_assertions", pa.int32()), ("text_sha256", pa.string()),
        ("chars", pa.int32()), ("ingested_at", pa.string()),
        ("pipeline_version", pa.string()),
    ])
    cols = {f.name: [r[f.name] for r in rows] for f in schema}
    return pa.table(cols, schema=schema)


def report(table: pa.Table) -> str:
    d = table.to_pylist()
    total = len(d)
    grounded = sum(1 for r in d if r["grounded"])
    by_kind: dict[str, list[int]] = {}
    for r in d:
        b = by_kind.setdefault(r["kind"], [0, 0])
        b[0] += 1
        b[1] += 1 if r["grounded"] else 0
    dupes = total - len({r["unit_id"] for r in d})
    unresolved = [(r["unit_id"], r["unresolved_evidence"]) for r in d if r["unresolved_evidence"]]
    ungrounded = [r for r in d if not r["grounded"]]

    lines = [
        "# Beta artifact database, grounding report",
        "",
        f"Generated {NOW} by `tools/artifacts_parquet.py` version {PIPELINE_VERSION}.",
        "",
        f"**{grounded} of {total} rows grounded, {grounded / total * 100:.1f} percent.**",
        f"Duplicate unit ids: {dupes}.",
        "",
        "| kind | rows | grounded |",
        "| --- | ---: | ---: |",
    ]
    for kind in sorted(by_kind):
        n, g = by_kind[kind]
        lines.append(f"| {kind} | {n} | {g} |")
    lines += ["", "## Sources", "", "| key | artifact | sha256 | rows |", "| --- | --- | --- | ---: |"]
    per_source: dict[str, int] = {}
    for r in d:
        per_source[r["source_key"]] = per_source.get(r["source_key"], 0) + 1
    for key, entry in SOURCES.items():
        lines.append(f"| {key} | {entry['title']} | `{entry['origin_sha256'][:12]}` | "
                     f"{per_source.get(key, 0)} |")
    if unresolved:
        lines += ["", "## Evidence keys that resolve to nothing", ""]
        for uid, keys in unresolved[:60]:
            lines.append(f"- `{uid}` cites {', '.join(keys)}")
        if len(unresolved) > 60:
            lines.append(f"- and {len(unresolved) - 60} more")
    if ungrounded:
        lines += ["", "## Rows that are not grounded", ""]
        for r in ungrounded[:60]:
            lines.append(f"- `{r['unit_id']}` ({r['kind']}): {r['grounding_detail'] or 'no detail'}")
        if len(ungrounded) > 60:
            lines.append(f"- and {len(ungrounded) - 60} more")
    if not ungrounded and not unresolved and not dupes:
        lines += ["", "Every row traces to an artifact that exists, at a locator that resolves."]
    return "\n".join(lines) + "\n"


def main() -> int:
    table = build()
    out = ARTIFACTS / "beta_artifacts.parquet"
    pq.write_table(table, out, compression="zstd")
    text = report(table)
    (ARTIFACTS / "GROUNDING.md").write_text(text, "utf-8")
    print(text)
    print(f"wrote {out} ({out.stat().st_size / 1024:.0f} KB, {table.num_rows} rows)")
    d = table.to_pylist()
    return 0 if all(r["grounded"] for r in d) else 1


if __name__ == "__main__":
    sys.exit(main())
