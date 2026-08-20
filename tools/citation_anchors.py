#!/usr/bin/env python3
"""Pin every citation to the text it was made against, not to a slide number.

`P6` means slide six. It does not mean the slide about the four spaces, it means
whatever is in position six. The V9 deck inserts slides ahead of the ones the
requirement tree cites, so the same key now lands one to six slides further down
and every check that only asks whether slide six exists still passes. That is
conflict D6, and it is the failure mode of positional citation in general: it
never breaks, it just quietly starts meaning something else.

This records, for every unit id that anything in the table cites, the sha256 of
the text it resolved to when the anchor was taken, with the first words in
readable form beside it. `--check` recomputes them and reports every citation
whose content has moved.

    python tools/citation_anchors.py           # take or refresh the anchors
    python tools/citation_anchors.py --check   # fail if a citation has moved

An anchor that breaks is not automatically an error. A specification revision
legitimately changes what S12.4 says. What it must never do is change silently,
which is the whole of the argument.
"""
from __future__ import annotations

import hashlib
import json
import pathlib
import re
import sys

import pyarrow.parquet as pq

REPO = pathlib.Path(__file__).resolve().parent.parent
PARQUET = REPO / "artifacts" / "beta_artifacts.parquet"
ANCHORS = REPO / "corpus" / "CITATION_ANCHORS.json"


def normalise(text: str) -> str:
    """Whitespace only. Everything else is content, including the numbers, which
    is the point: a slide that keeps its wording and changes its price has moved."""
    return re.sub(r"\s+", " ", text).strip()


def digest(text: str) -> str:
    return hashlib.sha256(normalise(text).encode("utf-8")).hexdigest()


def cited_ids(rows: list[dict]) -> set[str]:
    out: set[str] = set()
    for r in rows:
        out.update(r["evidence_unit_ids"] or [])
    return out


def take(rows: list[dict]) -> dict:
    by_id = {r["unit_id"]: r for r in rows}
    cited = cited_ids(rows)
    citers: dict[str, int] = {}
    for r in rows:
        for uid in r["evidence_unit_ids"] or []:
            citers[uid] = citers.get(uid, 0) + 1

    anchors = {}
    for uid in sorted(cited):
        row = by_id.get(uid)
        if row is None:
            continue
        text = row["text"] or ""
        anchors[uid] = {
            "text_sha256": digest(text),
            "chars": len(normalise(text)),
            "opening": normalise(text)[:120],
            "artifact_path": row["artifact_path"],
            "artifact_sha256": row["artifact_sha256"],
            "locator": row["locator"],
            "cited_by": citers.get(uid, 0),
        }
    return anchors


def main() -> int:
    if not PARQUET.exists():
        print("no parquet, run tools/artifacts_parquet.py first")
        return 1
    rows = pq.read_table(PARQUET, columns=[
        "unit_id", "text", "artifact_path", "artifact_sha256", "locator",
        "evidence_unit_ids"]).to_pylist()
    current = take(rows)

    if "--check" not in sys.argv:
        ANCHORS.write_text(json.dumps(current, indent=2, ensure_ascii=False,
                                      sort_keys=True), "utf-8")
        total_citations = sum(a["cited_by"] for a in current.values())
        print(f"anchored {len(current)} cited units, carrying {total_citations} citations")
        by_prefix: dict[str, int] = {}
        for uid in current:
            key = re.match(r"[A-Za-z0-9]+", uid).group(0)[:12]
            by_prefix[key] = by_prefix.get(key, 0) + 1
        print("  " + ", ".join(f"{k} {v}" for k, v in sorted(by_prefix.items())))
        print(f"wrote {ANCHORS.relative_to(REPO)}")
        return 0

    if not ANCHORS.exists():
        print("no anchors on record, run without --check first")
        return 1
    recorded = json.loads(ANCHORS.read_text("utf-8"))

    moved, gone, new = [], [], []
    for uid, was in recorded.items():
        now = current.get(uid)
        if now is None:
            gone.append(uid)
        elif now["text_sha256"] != was["text_sha256"]:
            moved.append((uid, was, now))
    for uid in current:
        if uid not in recorded:
            new.append(uid)

    print(f"{len(recorded)} anchors on record, {len(current)} cited units in the table")
    print(f"moved {len(moved)}, no longer cited or missing {len(gone)}, newly cited {len(new)}")
    for uid, was, now in moved:
        print(f"\n  {uid} cited by {now['cited_by']} rows has different content")
        print(f"    was: {was['opening'][:100]}")
        print(f"    now: {now['opening'][:100]}")
    for uid in gone:
        print(f"\n  {uid} is cited by the record and is not in the table")
    if new:
        print("\n  newly cited, not yet anchored: " + ", ".join(sorted(new)[:20]))
    return 1 if moved or gone else 0


if __name__ == "__main__":
    sys.exit(main())
