# Beta France field sales copilot

Architecture and requirements for the Beta France engagement, Bartholdi Labs.

**Confidential.** Restricted to Beta France and Bartholdi Labs under mutual NDA.
This repository is private and must stay private: it carries client scope,
pricing structure and the proposal's own commitments.

```bash
cd requirements-graph && npm install && npm run gate   # the requirement gate
cd documents && python3 build_beta_togaf_pdf.py        # the architecture document
```

The gate must be green before the document builds. That is deliberate: the
document is a projection of the database and refuses to be produced over a red
one, or over a coverage figure below one hundred percent.

## What is here

| Path | What it is |
| --- | --- |
| `requirements-graph/` | The requirement database. A LangGraph whose nodes are the requirements, decomposed into a tree, executed in the product's runtime order, with a quality gate of executable assertions on every leaf. |
| `documents/build_beta_engineering_pdf.py` | Engineering specification: the build contract, layers, contracts, tests, dates. |
| `documents/build_beta_design_pdf.py` | Engineering design: code level design, ADRs, the planner algorithm, the run cost model. |
| `documents/build_beta_togaf_pdf.py` | The TOGAF ADM walkthrough, every phase, generated from the gate run. |
| `documents/*.pdf` | What was actually sent. |

## Current state

```
PASS, coherence 100.0 percent, assertions 140 of 140 at 100.0 percent,
ADM node 100.0, phase 100.0, source 100.0 percent
```

132 nodes across four levels, 80 leaves each resolving to a real callable
function, 74 of 74 exports claimed, 80 of 80 leaves gated, typecheck clean,
exit code 0.

## The evidence hierarchy

Every requirement carries the source that produced it, and the type system
refuses one that carries neither a source key nor a written derivation.

| Key | Source | Authority |
| --- | --- | --- |
| `P n` | `Bartholdi_Labs_Beta_France_Proposal_Build_Run_EN_V2.pptx`, slide n. PROP BETA 2026 001, 5 Aug 2026, Yves Cabanac | **The client facing proposal. Where it and any other source disagree, it wins.** |
| `E1`..`E4` | Rafael Zamora Riesco, email of 5 Aug 2026 16:13 CEST | Scope, where the proposal is silent |
| `S n.n` | Complete project specification v2.0 of 3 Aug 2026 | Behaviour, data, constraints |
| `T:line` | Call transcript of 5 Aug 2026 13:16 to 13:29 CEST | Intent only |

## Four thresholds, all gated at one hundred percent

**Coherence.** Every leaf resolves through the implementation registry to a
callable function, every export is claimed by at least one leaf, every parent has
children, and no module sits in a layer that may not do its work.

**Assertions.** Every leaf carries a quality gate whose assertions call the
function the node names. A leaf with no assertion fails, so a requirement cannot
enter the build without someone stating how you would know it works.

**ADM coverage.** Every node belongs to at least one ADM phase, and every phase
carries at least one node. A requirement no phase discusses is one the
architecture did not address; a phase with no node is a section written from
imagination.

**Source coverage.** Every requirement bearing slide of the proposal is claimed
by at least one node. This is what grounding in the totality of the provided
documents means operationally, and it is the check that found two slides nobody
had read closely enough.

## Open items carried in the code

Eight nodes rest on a written derivation with no source key and are reported as
warnings on every run rather than passing silently. The load bearing ones are the
travel duration matrix and the working day in minutes: no source states either,
and neither route optimisation nor prospect injection is computable without them.
They are questions for framing, and they are visible every time the gate runs so
they cannot be forgotten.

## Relationship to the other repository

The same material was developed on the branch `beta/engineering-spec-05aug2026`
in the `bartholdi-cto` repository. **This repository is now the canonical copy.**
The branch there is history, not a second source of truth; nothing should be
edited in both places.
