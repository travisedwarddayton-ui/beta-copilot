# The Beta artifact database

One parquet file, `beta_artifacts.parquet`, holding every citable unit of this
engagement in one table: the proposal slides, the specification sections, the
scope email items, the transcript lines of every call that mentions Beta, the
WhatsApp thread messages, the product standard pages, the requirement tree, the
gate assertions, the module map and its exports, the claims register, the pages
of every document we issued, the mailbox, and the attachments.

    python tools/corpus_build.py        # primary artifacts  -> corpus/
    python tools/media_sweep.py         # screenshots and voice memos, read once
    python tools/artifacts_parquet.py   # corpus + graph     -> this parquet
    python tools/deltas.py              # where two sources disagree -> DELTAS.md
    python tools/citation_anchors.py    # pin each citation to the text it cites
    python tools/artifact_inventory.py  # the other direction: what is missing
    python tools/session_probe.py       # does anything live only in a session?

Run them in that order. The extracts are idempotent; the last three are gates.

## Citations are anchored to text, not to position

`P6` means slide six, and a deck revision that inserts a slide makes it mean
something else without breaking anything. That is not hypothetical: all sixteen
cited slides carry different content at their own number in V9, and the offset
runs from zero to seven, so no single correction repoints them.
`tools/citation_anchors.py` records the sha256 of the text each of the 93 cited
units resolved to, covering 676 citations, and `--check` reports any citation
whose content has moved. `corpus/DECK_V2_TO_V9.json` holds the slide by slide
mapping onto both V9 revisions, with a similarity score that separates a slide
that moved from a slide that was rewritten.

## Off this machine

Google Drive is not the disk and not the lakehouse, and the V9 FINAL proposal was
found there and nowhere else, so a completeness check that stops at the disk is
not complete. The Drive API is reachable from an interactive session and not from
a script, so `corpus/DRIVE_SWEEP.json` records the queries run, the date they
were run, and what they returned. `tools/artifact_inventory.py` reads it, fails
if a Drive file marked Beta is not in the table, and reports the record as stale
after fourteen days. The known limits are written into the record rather than
left to be discovered: Drive does not index scanned PDFs without a text layer or
the contents of video and audio, and this is one account rather than a Workspace
estate.

## The working sessions

`tools/session_probe.py` answers a scoping question rather than ingesting
anything. Hivemind holds every Claude session on this machine and 879 chunks of
it mention this engagement, but those are our conversation about the artifacts
rather than the artifacts, and a database of sources should not become a
transcript of the people reading them. The probe checks that decision is safe:
every Beta bearing chunk is shingled against the parquet, and anything matching
nothing is printed. On the current run, 377 chunks are session mechanics, the
rest resolve to material the table already holds or to our own earlier drafts,
and 27 user turns needed reading by hand. None was client material. The one
thing that would change this verdict is a pasted message that exists nowhere
else, which is exactly how the W thread nearly went missing.

## Why it exists

Every one of those sources is readable on its own and none of them was queryable
with the others, which is how the same figure ends up right in one document and
stale in another with nobody finding out. A single table makes the question
"what does every source say about the ProClient connector" a query instead of an
afternoon.

The second reason is that the corpus itself had already been lost once. The
claim verifier read its sources from a session scratchpad under `/tmp`, and when
that session ended the one machine that could check a claim against the document
it cites stopped being runnable. `tools/corpus_build.py` rebuilds it from the
primary artifacts into `corpus/`, which is in the repository, with a manifest
carrying the sha256 of every origin file.

## What grounded means

A row is grounded when its text traces to a primary artifact that still exists
on this machine, by path and sha256, at a locator that resolves: slide 6,
section 12.4, line 254, message 7, node R13.4, page 12. Requirements are
grounded through their evidence keys, and every key must resolve to a row that
is actually in the table. Nine nodes carry a written derivation instead of a
source and are marked as such, which is the same warning the requirement gate
has always printed.

`GROUNDING.md` is regenerated on every build and is the report to read.

## Two gates, pointing in opposite directions

`GROUNDING.md` answers "is every row traceable". It cannot answer "is every
artifact in the table", because a source nobody listed produces no row and
therefore no complaint. `tools/artifact_inventory.py` sweeps the machine for
Beta artifacts and fails if it finds one the parquet does not hold. A second
copy of a file already held is not a gap, but the tool proves that by sha256
rather than assuming it from the file name, which matters here: three documents
exist twice under the same name with different bytes, the 5 August builds that
went to the client and the later rebuilds.

## The pictures and the recordings

`tools/media_sweep.py` reads every screenshot and voice memo in the search roots
by OCR or by local transcription, once, and records the verdict per file keyed by
sha256 in `corpus/MEDIA_SWEEP.json`. This is not optional thoroughness: the
WhatsApp thread the architecture document cites as W exists on this machine only
as a screenshot, so a completeness check that cannot open a picture has its blind
spot exactly where this engagement already put a primary source. Images are read
in two OCR modes before being called illegible, because a photograph is not a
page of text and the default mode assumes it is.

Current record: 78 files, 73 images and 5 recordings, one of which carries Beta
content and is in the table.

## Where the sources disagree

`tools/deltas.py` holds a register of the places two sources say different
things, each side pinned to a unit id and quoted. The register is written by
hand, because noticing that a framing fee moved is reading rather than string
matching, but the checking is mechanical: the tool fails if a unit id is missing
from the table or a quote is not present verbatim in the row it claims. Entries
become rows of kind `conflict`, so the disagreement sits in the same table as the
things disagreeing, and `DELTAS.md` is generated from it.

## The columns worth knowing

| Column | What it is for |
| --- | --- |
| `unit_id` | The citation. `P6`, `S12.4`, `E2`, `T:59`, `W7`, `REQ:R13.4` |
| `kind` | source_segment, requirement, assertion, module, export, claim, deliverable, note, communication, attachment, dataset |
| `authority_rank` | 1 proposal, 2 scope email, 3 specification, 4 calls and thread, 5 the standard, 6 ours |
| `evidence_unit_ids` | Resolved references into this same table |
| `unresolved_evidence` | Anything cited that does not resolve. Empty is the only acceptable value |
| `grounded`, `grounding_method`, `grounding_detail` | Why the row is believed |
| `artifact_sha256` | The origin file, so a changed source shows up as a changed digest |

## What is in it and what is not

The four calls of 17 August are in the table as transcript lines. They happened
after the requirement tree was frozen on 6 August, and no requirement reflects
them yet. The same is true of the two V9 proposal decks: they are ingested, and
the tree is still grounded in V2. Both are visible in the table rather than
being quietly reconciled, because a reconciliation is a decision for the
engagement rather than a step in an extract.
