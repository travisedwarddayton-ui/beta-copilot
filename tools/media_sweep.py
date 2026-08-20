#!/usr/bin/env python3
"""Read the screenshots and the voice memos, so "no Beta content" is a finding.

The file sweep reads text formats. Everything else was outside it, which was not
safe: the WhatsApp thread the architecture document cites as W exists on this
machine only as a screenshot, and it was found by reading an image. An artifact
database whose completeness check cannot open a picture has a blind spot exactly
where this engagement already put a primary source.

So every image and every audio file in the search roots is read once, by OCR or
by local transcription, and the result is recorded in corpus/MEDIA_SWEEP.json
keyed by sha256: what it is, whether it carries Beta content, and the line that
decided it. A file already in the record is not read again, so this is cheap
after the first run and the record is the evidence that the negative was checked
rather than assumed.

Transcription is faster-whisper large v3 on CPU, the same engine and settings
live-transcribe uses, because the 4090 is serving Qwen and a two minute memo does
not need it.

    python tools/media_sweep.py           # read anything new, update the record
    python tools/media_sweep.py --recheck # read everything again
"""
from __future__ import annotations

import hashlib
import json
import pathlib
import re
import subprocess
import sys
import tempfile

REPO = pathlib.Path(__file__).resolve().parent.parent
RECORD = REPO / "corpus" / "MEDIA_SWEEP.json"
WHISPER_PYTHON = "/mnt/projects/Deathstar-Lakehouse/.venv/bin/python"

ROOTS = [
    pathlib.Path("/home/deathstar/taildrop-inbox"),
    pathlib.Path("/home/deathstar/Desktop"),
    pathlib.Path("/home/deathstar/Downloads"),
]
IMAGES = {".png", ".jpg", ".jpeg", ".webp"}
AUDIO = {".m4a", ".mp3", ".wav", ".ogg", ".opus"}

BETA = re.compile(r"beta\s*(france|utensili|tools?|proposal|copilot)|proclient|cofaq|"
                  r"gruppo\s*beta|haudebert|la\s*ciotat", re.I)


def sha256(path: pathlib.Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for block in iter(lambda: fh.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def ocr(path: pathlib.Path, psm: str | None = None) -> str:
    with tempfile.TemporaryDirectory() as tmp:
        stem = pathlib.Path(tmp) / "out"
        cmd = ["tesseract", str(path), str(stem), "-l", "eng"]
        if psm:
            cmd += ["--psm", psm]
        subprocess.run(cmd, capture_output=True, timeout=300)
        got = stem.with_suffix(".txt")
        return got.read_text("utf-8", "replace") if got.exists() else ""


def read_image(path: pathlib.Path) -> tuple[str, str]:
    """Two passes, because the default mode assumes a page of text and a photo
    is not one. A photograph with no legible text is a real answer; an OCR mode
    that was the wrong tool for the picture is not."""
    text = ocr(path)
    if text.strip():
        return text, "tesseract"
    sparse = ocr(path, psm="11")
    if sparse.strip():
        return sparse, "tesseract sparse"
    return "", "tesseract, no legible text in either mode"


TRANSCRIBE = """
import json, sys
from faster_whisper import WhisperModel
m = WhisperModel("large-v3", device="cpu", compute_type="int8", cpu_threads=8)
segs, info = m.transcribe(sys.argv[1], vad_filter=True)
print(json.dumps({"language": info.language,
                  "text": " ".join(s.text.strip() for s in segs)}))
"""


def transcribe(path: pathlib.Path) -> str:
    if not pathlib.Path(WHISPER_PYTHON).exists():
        return ""
    res = subprocess.run([WHISPER_PYTHON, "-c", TRANSCRIBE, str(path)],
                         capture_output=True, timeout=1800,
                         env={"HF_HOME": "/mnt/projects/cache/huggingface",
                              "HF_HUB_OFFLINE": "1", "OMP_NUM_THREADS": "8",
                              "PATH": "/usr/bin:/bin"})
    if res.returncode != 0:
        return ""
    try:
        return json.loads(res.stdout.decode("utf-8", "replace").strip().splitlines()[-1])["text"]
    except Exception:
        return ""


def main() -> int:
    recheck = "--recheck" in sys.argv
    record = json.loads(RECORD.read_text("utf-8")) if RECORD.exists() and not recheck else {}

    files = [p for root in ROOTS if root.exists()
             for p in root.iterdir()
             if p.is_file() and p.suffix.lower() in IMAGES | AUDIO]

    read_now, beta_hits = 0, []
    for path in sorted(files):
        digest = sha256(path)
        # An entry written before the sparse pass existed recorded a photo as
        # unread. Re-read those once rather than carrying the old verdict.
        if digest in record and not (record[digest]["chars"] == 0
                                     and "no legible text" not in record[digest]["read_by"]):
            entry = record[digest]
        else:
            kind = "image" if path.suffix.lower() in IMAGES else "audio"
            if kind == "image":
                text, how = read_image(path)
            else:
                text, how = transcribe(path), "faster-whisper large-v3 int8 cpu"
            m = BETA.search(text)
            entry = {
                "path": str(path),
                "kind": kind,
                "read_by": how,
                "chars": len(text),
                "beta": bool(m),
                "evidence": " ".join(text[max(0, m.start() - 60):m.end() + 100].split()) if m else "",
            }
            record[digest] = entry
            read_now += 1
        if entry["beta"]:
            beta_hits.append((digest, entry))

    RECORD.parent.mkdir(exist_ok=True)
    RECORD.write_text(json.dumps(record, indent=2, ensure_ascii=False, sort_keys=True), "utf-8")

    images = sum(1 for e in record.values() if e["kind"] == "image")
    audio = sum(1 for e in record.values() if e["kind"] == "audio")
    print(f"{len(record)} media files in the record: {images} images, {audio} audio")
    print(f"{read_now} read on this run, {len(beta_hits)} carry Beta content")
    for digest, entry in beta_hits:
        print(f"\n  {entry['path']}")
        print(f"    sha256 {digest[:16]}  {entry['read_by']}")
        print(f"    {entry['evidence'][:150]}")
    unread = [e for e in record.values()
              if e["chars"] == 0 and "no legible text" not in e["read_by"]]
    illegible = [e for e in record.values() if "no legible text" in e["read_by"]]
    if illegible:
        print(f"\n{len(illegible)} images carry no legible text in either OCR mode, "
              f"which is a verdict rather than a gap")
    if unread:
        print(f"\n{len(unread)} files could not be read at all:")
        for e in unread[:10]:
            print("  " + e["path"])
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
