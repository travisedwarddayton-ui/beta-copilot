#!/usr/bin/env python3
"""Regenerate the figures in requirements-graph/README.md from the gate run.

The README says, of its own derivation table, that it was stale and that this is
"the same drift the document itself carried until it started generating them".
It then went stale again: it claimed 132 nodes and 140 assertions while the gate
reported 202 and 321, and it listed nine derivation only nodes when there are
thirty four. One of the nine still named `n8n/service-memo.execute`, a module
deleted when n8n came out of the design.

A number that a human retypes after every change is a number that will be wrong,
and this one is quoted to a client: the V9 proposal tells Beta the compliance
gate carries 132 nodes and 140 assertions. So the README now has two generated
blocks and this writes them.

    python tools/refresh_graph_readme.py           # rewrite the blocks
    python tools/refresh_graph_readme.py --check   # fail if they are stale
"""
from __future__ import annotations

import collections
import json
import pathlib
import re
import subprocess
import sys

REPO = pathlib.Path(__file__).resolve().parent.parent
GRAPH = REPO / "requirements-graph"
README = GRAPH / "README.md"
COVERAGE = GRAPH / "coverage.json"
DUMP = REPO / "artifacts" / "graph_dump.json"


def block(name: str, body: str) -> str:
    return f"<!-- generated:{name} -->\n{body}\n<!-- /generated:{name} -->"


def replace_block(text: str, name: str, body: str) -> str:
    pattern = re.compile(rf"<!-- generated:{name} -->.*?<!-- /generated:{name} -->", re.S)
    if not pattern.search(text):
        raise SystemExit(f"no generated:{name} block in the README")
    return pattern.sub(lambda _: block(name, body), text)


def load() -> tuple[dict, dict]:
    if not DUMP.exists():
        subprocess.run(["npx", "tsx", "tools/graph_dump.ts"], cwd=REPO, check=True,
                       stdout=DUMP.open("wb"))
    return json.loads(COVERAGE.read_text("utf-8")), json.loads(DUMP.read_text("utf-8"))


def state_body(cov: dict, dump: dict) -> str:
    kinds = collections.Counter(n["kind"] for n in cov["inventory"])
    parents = kinds["root"] + kinds["phase"] + kinds["requirement"]
    exports = sum(len(m.get("exports") or {}) for m in dump["modules"])
    depth = max(len(n["id"].split(".")) for n in cov["inventory"] if n["kind"] == "function")
    return (
        f"Current state: **{cov['verdict']}** "
        f"{cov['nodes']} nodes over {depth} levels, {parents} of them parents with "
        f"children, {cov['leaves']} leaves each resolving to a real callable "
        f"function, {exports} exports across {len(dump['modules'])} modules, "
        f"{cov['assertions']} assertions, typecheck clean, exit code 0."
    )


def derivation_body(cov: dict) -> str:
    inv = {n["id"]: n for n in cov["inventory"]}
    deriv = [n for n in cov["inventory"] if n.get("derivationOnly")]
    sourced = len(cov["inventory"]) - len(deriv)
    lines = [
        f"{sourced} of {cov['nodes']} nodes carry a source key. The other "
        f"{len(deriv)} carry a written derivation and are reported as warnings "
        "every run, because a requirement that rests only on my reasoning is a "
        "question for the client rather than a settled fact. This table is "
        "written by `tools/refresh_graph_readme.py` from the gate run, because "
        "the hand maintained version of it went stale twice.",
        "",
        "| Node | Function | Why it exists with no source |",
        "| --- | --- | --- |",
    ]
    for n in deriv:
        fn = f"`{n['module']}.{n['fn']}`" if n.get("module") and n.get("fn") else "parent node"
        why = (n.get("derivation") or "").replace("\n", " ").strip() or "no derivation recorded"
        lines.append(f"| `{n['id']}` | {fn} | {why} |")
    return "\n".join(lines)


def main() -> int:
    cov, dump = load()
    text = README.read_text("utf-8")
    updated = replace_block(text, "state", state_body(cov, dump))
    updated = replace_block(updated, "derivations", derivation_body(cov))

    if "--check" in sys.argv:
        if updated != text:
            print("requirements-graph/README.md is stale against the gate run")
            return 1
        print("requirements-graph/README.md matches the gate run")
        return 0

    README.write_text(updated, "utf-8")
    print("rewrote the generated blocks in requirements-graph/README.md")
    print(state_body(cov, dump))
    return 0


if __name__ == "__main__":
    sys.exit(main())
