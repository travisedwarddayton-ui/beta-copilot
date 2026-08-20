#!/usr/bin/env python3
"""Ask whether the working sessions hold Beta source material nothing else does.

Hivemind is cross session memory: every Claude session on this machine, user and
assistant turns, chunked. 879 of those chunks mention this engagement. They are
not Beta's artifacts, they are our conversation about them, and a database of
artifacts should not be a transcript of the people discussing the artifacts.

That is a scoping decision and it is only safe if it is checked, because a
session is also where a pasted email or a forwarded message can be the only copy
on the machine. That is not hypothetical here: the WhatsApp thread the
architecture document cites as W survives on this box as one screenshot and
nothing else.

So this does not ingest the sessions. It tests them. Every Beta bearing chunk is
shingled and each shingle looked for in the corpus. A chunk whose every shingle
is already in a primary source is our conversation quoting something we hold. A
chunk that matches nothing is content that exists only in a session, and it is
printed so somebody can decide what it is.

    python tools/session_probe.py
"""
from __future__ import annotations

import json
import pathlib
import re
import sys

REPO = pathlib.Path(__file__).resolve().parent.parent
CORPUS = REPO / "corpus"
RECORD = CORPUS / "SESSION_PROBE.json"
HIVEMIND = "/mnt/projects/Deathstar-Lakehouse/lance/Hivemind"

TERMS = ["beta france", "proclient", "cofaq", "beta tools", "beta utensili", "gruppo beta"]
SHINGLE_WORDS = 6
# A chunk needs a few independent hits before it counts as already held, because
# one shingle can match by chance on a common phrase.
MATCHES_NEEDED = 3


def normalise(text: str) -> str:
    """Digits and punctuation go, and so do the line numbers a paste carries.

    The first version of this kept digits and shingled on eight words, and it
    reported chunks as unheld that were plainly in the specification: a paste
    interleaves line numbers with the prose, so every shingle crossing one is a
    shingle that exists nowhere. Six of the first seven misses I checked by hand
    were in the corpus. A test whose failures are mostly its own formatting is
    not a test, it is noise with a number on it."""
    text = re.sub(r"\[[^\]]{0,20}\]", " ", text.lower())
    text = re.sub(r"[^a-z ]+", " ", text)
    return re.sub(r"\s+", " ", text)


def shingles(text: str, n: int = SHINGLE_WORDS) -> list[str]:
    words = normalise(text).split()
    if len(words) < n:
        return [" ".join(words)] if words else []
    step = max(1, len(words) // 20)
    return [" ".join(words[i:i + n]) for i in range(0, len(words) - n, step)]


def table_blob() -> str:
    """The haystack is the parquet, not the corpus directory.

    Searching only corpus/*.txt reported a session chunk as unheld when the
    content was a meeting summary that is in the table as a communication row.
    The question is whether the artifact database holds it, so the artifact
    database is what gets searched."""
    import pyarrow.parquet as pq

    parquet = REPO / "artifacts" / "beta_artifacts.parquet"
    if not parquet.exists():
        return "\n".join(normalise(p.read_text("utf-8", "replace"))
                         for p in sorted(CORPUS.glob("*.txt")))
    texts = pq.read_table(parquet, columns=["text"]).column("text").to_pylist()
    return "\n".join(normalise(x) for x in texts if x)


def main() -> int:
    import lance

    if not pathlib.Path(HIVEMIND).exists():
        print("no Hivemind database on this machine")
        return 0

    ds = lance.dataset(f"{HIVEMIND}/chat_messages.lance")
    cols = [f.name for f in ds.schema if str(f.type) in ("string", "large_string")]
    where = " OR ".join(f"lower({c}) LIKE '%{t}%'" for c in cols for t in TERMS)
    rows = []
    for batch in ds.scanner(filter=where).to_batches():
        rows.extend(batch.to_pylist())
    print(f"{len(rows)} session chunks mention this engagement")

    haystack = table_blob()
    print(f"table searched: {len(haystack):,} normalised characters")

    # A long tool result is split across chunks and only the first carries the
    # marker, so the whole message is judged by its first chunk rather than each
    # chunk on its own.
    mechanical_messages = {
        r.get("message_uuid") for r in rows
        if (r.get("text") or "").lstrip().startswith("[tool_result]")
        or "<command-message>" in (r.get("text") or "")
        or "<command-name>" in (r.get("text") or "")
    }

    unmatched, mechanics = [], []
    for r in rows:
        text = r.get("text") or ""
        if len(text) < 200:
            continue
        # Session mechanics are not sources. A tool result is this assistant
        # reading a file that is already in the corpus, and a command message is
        # the harness talking to itself. Counting either as unheld material
        # would bury the one thing this probe exists to find.
        if r.get("message_uuid") in mechanical_messages \
                or text.lstrip().startswith("<system-reminder>"):
            mechanics.append(r.get("id"))
            continue
        sh = shingles(text)
        if not sh:
            continue
        hits = sum(1 for s in sh if s and s in haystack)
        if hits < MATCHES_NEEDED:
            unmatched.append({
                "id": r.get("id"), "role": r.get("role"),
                "session_id": r.get("session_id"),
                "shingles": len(sh), "hits": hits,
                "excerpt": " ".join(text.split())[:400],
            })

    print(f"{len(mechanics)} chunks are session mechanics, tool results and command messages")
    print(f"{len(rows) - len(unmatched) - len(mechanics)} chunks quote material the corpus already holds")
    print(f"{len(unmatched)} chunks match nothing in the corpus")

    by_role = {}
    for u in unmatched:
        by_role[u["role"]] = by_role.get(u["role"], 0) + 1
    print("  by role:", by_role)

    RECORD.write_text(json.dumps({
        "chunks_examined": len(rows),
        "session_mechanics": len(mechanics),
        "unmatched": unmatched,
        "note": "Unmatched user turns are the ones worth reading: an assistant turn "
                "that matches nothing is our own prose, which is expected and is not "
                "a source. A user turn that matches nothing may be pasted material "
                "that exists nowhere else on this machine.",
    }, indent=2, ensure_ascii=False), "utf-8")
    print(f"\nwrote {RECORD.relative_to(REPO)}")

    users = [u for u in unmatched if u["role"] == "user"]
    for u in users[:15]:
        print(f"\n  user chunk {u['id'][:40]}  {u['hits']}/{u['shingles']} shingles found")
        print(f"    {u['excerpt'][:220]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
