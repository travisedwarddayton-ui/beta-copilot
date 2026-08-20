#!/usr/bin/env python3
"""Sweep the machine for Beta artifacts and check each one is in the parquet.

The grounding report answers "is every row traceable". It cannot answer "is
every artifact in the table", because a source nobody listed produces no row and
therefore no complaint. A database of artifacts that quietly omits an artifact
reads exactly like a complete one.

So this works the other way round: find every file and every lakehouse record on
this machine that is about Beta, then check the parquet holds it. Anything found
here and absent there is printed and the exit code is non zero.

Beta relevance is decided by content where the file can be read, and by name
where it cannot. Both tests are recorded per candidate so a judgement call can be
argued with rather than guessed at.

    python tools/artifact_inventory.py
"""
from __future__ import annotations

import hashlib
import json
import pathlib
import re
import subprocess
import sys

import pyarrow.parquet as pq

REPO = pathlib.Path(__file__).resolve().parent.parent
PARQUET = REPO / "artifacts" / "beta_artifacts.parquet"

# Where a Beta artifact could plausibly be. Deliberately wider than the corpus.
SEARCH_ROOTS = [
    pathlib.Path("/home/deathstar/clients/beta-copilot/documents"),
    pathlib.Path("/home/deathstar/clients/beta-copilot/data"),
    pathlib.Path("/home/deathstar/clients/bartholdi-cto"),
    pathlib.Path("/home/deathstar/taildrop-inbox"),
    pathlib.Path("/home/deathstar/Downloads"),
    pathlib.Path("/home/deathstar/Desktop"),
    pathlib.Path("/home/deathstar/live-transcribe/sessions"),
]
READABLE = {".pdf", ".docx", ".pptx", ".txt", ".md", ".json", ".html", ".vtt", ".srt"}
SKIP_DIRS = {"node_modules", "__pycache__", ".git", "superseded", "shots"}

# A word that only appears in this engagement. "beta" alone is a Greek letter and
# a release channel, so it is paired with a second term for anything outside the
# client folders.
STRONG = re.compile(r"beta\s*(france|utensili|tools?|proposal|copilot)|proclient|cofaq|"
                    r"gruppo\s*beta|beta[_-]?copilot|mathias\s*haudebert|la\s*ciotat",
                    re.I)
# A person's name is not a relevance test: Yves and Rafael are on every piece of
# mail this account receives, so matching on them pulled in a fitness contract
# and a corporate deck. The filter is the engagement's own vocabulary instead.
NAME_HINT = re.compile(r"beta[_\- ]?(france|tools?|copilot|proposal|engineering|togaf|"
                       r"execution|architecture|complete)", re.I)


def readable_text(path: pathlib.Path) -> str:
    suffix = path.suffix.lower()
    try:
        if suffix == ".pdf":
            return subprocess.run(["pdftotext", "-l", "8", "-enc", "UTF-8", str(path), "-"],
                                  capture_output=True, timeout=60
                                  ).stdout.decode("utf-8", "replace")
        if suffix == ".docx":
            from docx import Document
            return "\n".join(p.text for p in Document(str(path)).paragraphs[:400])
        if suffix == ".pptx":
            from pptx import Presentation
            out = []
            for slide in Presentation(str(path)).slides:
                for shape in slide.shapes:
                    if shape.has_text_frame:
                        out.append(shape.text_frame.text)
            return "\n".join(out)
        return path.read_text("utf-8", "replace")[:400_000]
    except Exception:
        return ""


def candidates() -> list[dict]:
    found: list[dict] = []
    for root in SEARCH_ROOTS:
        if not root.exists():
            continue
        for path in root.rglob("*"):
            if not path.is_file() or any(p in SKIP_DIRS for p in path.parts):
                continue
            if path.suffix.lower() not in READABLE:
                continue
            if path.stat().st_size > 40_000_000:
                continue
            text = readable_text(path)
            by_content = bool(STRONG.search(text))
            by_name = bool(NAME_HINT.search(path.name))
            if by_content or by_name:
                found.append({"path": str(path), "by_content": by_content,
                              "by_name": by_name, "chars": len(text)})
    return found


def lakehouse_candidates() -> list[dict]:
    try:
        import lancedb
    except ImportError:
        return []
    db = lancedb.connect("/mnt/projects/Deathstar-Lakehouse/lance/Bartholdi")
    out = []
    # documents and project_documents were outside this sweep until the staging
    # files under the lakehouse turned up a Beta document set nobody had checked.
    # The warehouse is a place an artifact can live, so it is a place to look.
    for table_name, id_col, text_cols in (
        ("conversations", "conversation_id", ("subject", "body_clean")),
        ("mail_attachments", "attachment_id", ("subject", "filename", "text")),
        ("documents", "doc_id", ("title", "text", "notes")),
        ("project_documents", "chunk_id", ("title", "text", "url")),
    ):
        try:
            rows = db.open_table(table_name).to_arrow().to_pylist()
        except Exception:
            continue
        for r in rows:
            blob = " ".join(str(r.get(c) or "") for c in text_cols)
            if STRONG.search(blob):
                out.append({"path": f"lakehouse://Bartholdi/{table_name}/{r[id_col]}",
                            "by_content": True, "by_name": False, "chars": len(blob)})
    return out


def main() -> int:
    if not PARQUET.exists():
        print("no parquet yet, run tools/artifacts_parquet.py first")
        return 1
    table = pq.read_table(PARQUET, columns=["artifact_path", "unit_id", "kind"]).to_pylist()
    covered = {r["artifact_path"] for r in table}
    # A corpus file stands in for the artifact it was extracted from, and the
    # manifest is what ties the two together.
    manifest = json.loads((REPO / "corpus" / "MANIFEST.json").read_text("utf-8"))
    for entry in manifest["sources"].values():
        covered.add(entry["origin_path"])

    # A second copy of a file we already hold is not a gap, but saying so
    # requires proving it rather than assuming it from the name: two files
    # called Beta_TOGAF_ADM_05Aug2026.pdf on this machine are different builds.
    covered_digests = {}
    for path in covered:
        p = pathlib.Path(path)
        if p.exists() and p.is_file():
            covered_digests[hashlib.sha256(p.read_bytes()).hexdigest()] = path

    # Images and voice memos are read by tools/media_sweep.py, which records a
    # verdict per file keyed by sha256. Anything it judged Beta bearing has to be
    # in the table, and the record is also the proof that the negatives were read
    # rather than assumed.
    media_record = REPO / "corpus" / "MEDIA_SWEEP.json"
    media = json.loads(media_record.read_text("utf-8")) if media_record.exists() else {}
    if not media:
        print("no media sweep on record, run tools/media_sweep.py first")
    media_beta = [{"path": e["path"], "by_content": True, "by_name": False,
                   "chars": e["chars"]} for e in media.values() if e["beta"]]
    print(f"media swept          {len(media)} images and recordings, "
          f"{len(media_beta)} Beta bearing")

    # Google Drive is off this machine and the Drive API is not reachable from a
    # script, so the sweep is run by hand in a session and recorded with a date.
    # Treat the record as evidence that expires: a stale sweep is reported, not
    # silently trusted, because the one Beta artifact found there so far was
    # found nowhere else.
    drive_record = REPO / "corpus" / "DRIVE_SWEEP.json"
    drive_missing = []
    if drive_record.exists():
        drive = json.loads(drive_record.read_text("utf-8"))
        swept = drive.get("swept_at", "")
        beta_files = [f for f in drive.get("beta_files", []) if f.get("beta")]
        held = {r["unit_id"].split("#")[0] for r in table}
        for f in beta_files:
            if f.get("in_table_as") not in held:
                drive_missing.append(f)
        age = ""
        try:
            from datetime import date
            days = (date.today() - date.fromisoformat(swept)).days
            age = f", {days} days old" + (" (STALE, re-run the queries)" if days > 14 else "")
        except ValueError:
            age = ", date unreadable"
        print(f"drive sweep          {len(beta_files)} Beta files on record, swept {swept}{age}")
    else:
        print("drive sweep          NO RECORD. Google Drive has not been swept.")
        drive_missing = [{"title": "the whole of Google Drive", "in_table_as": None}]

    found = candidates() + lakehouse_candidates() + media_beta
    missing = []
    aliases = []
    for c in found:
        if c["path"] in covered:
            continue
        p = pathlib.Path(c["path"])
        if p.exists() and p.is_file():
            digest = hashlib.sha256(p.read_bytes()).hexdigest()
            if digest in covered_digests:
                aliases.append((c["path"], covered_digests[digest]))
                continue
        # A warehouse row keyed on the digest of the file it was made from is
        # the same artifact in another store, and the key says so.
        keyed = re.search(r"/(?:doc|att):([0-9a-f]{16,64})", c["path"])
        if keyed:
            for digest, held in covered_digests.items():
                if digest.startswith(keyed.group(1)):
                    aliases.append((c["path"], held))
                    break
            else:
                missing.append(c)
            continue
        missing.append(c)
    strong_missing = [c for c in missing if c["by_content"]]

    print(f"candidates found      {len(found)}")
    print(f"already in the table  {len(found) - len(missing) - len(aliases)}")
    print(f"duplicate copies      {len(aliases)}, identical by sha256 to one already held")
    print(f"missing               {len(missing)}, of which {len(strong_missing)} match on content")
    if aliases:
        print("\nSAME BYTES AS SOMETHING ALREADY HELD")
        for dup, orig in sorted(aliases):
            print(f"  {dup}\n    == {orig}")
    if missing:
        print("\nNOT IN THE PARQUET")
        for c in sorted(missing, key=lambda c: (not c["by_content"], c["path"])):
            how = "content" if c["by_content"] else "name only"
            print(f"  [{how:10}] {c['path']}")
    if drive_missing:
        print("\nDRIVE FILES NOT IN THE PARQUET")
        for f in drive_missing:
            print(f"  {f.get('title')} -> expected as {f.get('in_table_as')}")
    return 1 if strong_missing or drive_missing else 0


if __name__ == "__main__":
    sys.exit(main())
