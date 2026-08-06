# Beta France field sales copilot

Architecture and requirements for the Beta France engagement, Bartholdi Labs.

**Confidential.** Restricted to Beta France and Bartholdi Labs under mutual NDA.
This repository is private and must stay private: it carries client scope,
pricing structure and the proposal's own commitments.

```bash
cd requirements-graph && npm install && npm run gate   # the requirement gate
cd documents && python3 build_beta_togaf_pdf.py        # the architecture document
cd documents && python3 build_mobile_html.py           # the phone readable version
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
| `documents/build_beta_togaf_pdf.py` | The TOGAF ADM walkthrough, generated from the gate run. Title page, contents, then **one page per section**: each phase, plus the four things the group thread asked for by name. The detail every page refers to sits in the annex behind it, under the phase that owned it. |
| `documents/build_mobile_html.py` | Phone readable projection of the same build. Reflows `beta_togaf.html`, so it cannot say anything the PDF does not. |
| `documents/claims.py` | Every falsifiable token in the prose must resolve to a register entry. |
| `documents/verify_claims.py` | Every register entry must resolve to the source text it cites. |
| `documents/*.pdf` | What was actually sent. |

## Current state

```
PASS, coherence 100.0 percent, assertions 140 of 140 at 100.0 percent,
ADM node 100.0, phase 100.0, source 100.0 percent
```

132 nodes across four levels, 80 leaves each resolving to a real callable
function, 79 of 79 exports claimed, 80 of 80 leaves gated, typecheck clean,
exit code 0.

Alongside it, `documents/verify_claims.py` resolves every claim in the prose to
the actual text of the actual source and refuses the build if one is not there:

```
196 register entries, 103 verified in the cited slice, 58 derived and recomputed,
8 checked against the gate run, 16 recorded as our decisions, 6 external rates,
5 declared as estimates, 0 unsupported, 0 unmarked deferred scope
```

## The evidence hierarchy

Every requirement carries the source that produced it, and the type system
refuses one that carries neither a source key nor a written derivation.

| Key | Source | Authority |
| --- | --- | --- |
| `P n` | `Bartholdi_Labs_Beta_France_Proposal_Build_Run_EN_V2.pptx`, slide n. PROP BETA 2026 001, 5 Aug 2026, Yves Cabanac | **The client facing proposal. Where it and any other source disagree, it wins.** |
| `E1`..`E4` | Rafael Zamora Riesco, email of 5 Aug 2026 16:13 CEST | Scope, where the proposal is silent |
| `S n.n` | Complete project specification v2.0 of 3 Aug 2026 | Behaviour, data, constraints |
| `T:line` | Conversation of 5 Aug 2026, 13:16 to 13:29 CEST | Intent only |
| `W n` | Beta Proposal group thread, 5 Aug 2026, by message | Instruction about the document, never scope |
| `WK:line` | Weekly call of 31 Jul 2026, by line | Internal direction: subcontracting, IP, platformisation |
| `BD:line` | Business development call of 5 Aug 2026 12:16, by line | Internal, the Friday pricing deadline |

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
by at least one node, and it is the check that found two slides nobody had read
closely enough. **Read it as coverage of the document, not of its obligations.**
It is measured per slide and a slide counts the moment one node cites it: `P13`
and `P16` each clear it on a single citation, and `P13` is the Build investment
slide. `P15` counted as covered while the three month warranty and critical
security fixes without delay were carried in no node, no package and no figure.
Those were found by reading the slide sentence by sentence, which is what the
threshold cannot do.

## The two use cases

Version one is two use cases, and they are bullets one and two of the scope email
of 5 August 2026 at 16:13 CEST.

1. **Plan and route the day.** Visit cadence algorithm, geographic route
   optimisation, prospect injection into the route.
2. **Debrief the visit by voice.** Voice to text, a structured note, an automatic
   recap email.

Bullet two of that email excludes the product catalogue, the manager cockpit
including its pre visit briefs, and the voice receptionist. Those nodes stay in
the database because they are built and gated, and they are classified DEFERRED
so the gate refuses to count one inside a version one use case. The verifier
re fetches the email from the mailbox on every run and refuses any sentence that
names an excluded feature without marking it excluded, which is how the effort
tables came to be split into 121 to 178 person days for version one and 18 to 27
for the deferred packages.

## What the group thread asked for, and where it landed

Four requests on the evening of 5 August, each now a section of the architecture
document rather than a mail.

| Asked | Where it is | State |
| --- | --- | --- |
| The conceptual target architecture | `A.6b` | Four layers, scope drawn on every box, each box carrying the node that owns it |
| The number and the pricing | end of Phase E | Effort against a swept rate band. One input outstanding: the cost per person day |
| The profit and loss from Bartholdi Tech | Phase F | Build at cost by design, Run split into one computed line, two needing a quote, one derived sizing |
| Value created, counter checked against the price | Phase F | The two hour thesis of `S3` decomposed by lever, and cost per hour of selling time returned |

**The finding to read first.** `S3.3` decomposes the two hours into five levers.
Levers four and five are the pre visit brief and the voice receptionist, and `E2`
excludes both. **Version one therefore delivers 80 to 115 minutes, central 97.5,
against the 120 minute target of K1.** K1 is baselined with a signed definition,
so quoting the two hours as a version one figure sets up a miss at day ninety
against a number we wrote ourselves. The document quotes the full system figure
and the version one figure separately, exactly as the effort tables already
separate version one from the deferred packages.

## What has been verified by reading, not just by running

A green suite proves the tests pass. It does not prove they test the right
thing, and one of them did not: `R3.5` deduplicates the prospect list against
itself by identifier while `S9.3` requires deduplication against the client
book, and the document claimed the latter in two places. That is recorded in
Phase C and still needs a node, an assertion and days.

Because of that, the fixtures behind the load bearing claims were opened and
read. These prove what the document says they prove:

| Claim | Where it is actually proven |
| --- | --- |
| Held Karp is exact | All six permutations from the origin enumerated; none beats the returned tour |
| A tampered action cannot execute | `R7.3`, not `R5.2.a`: approval issued for one body, execution attempted with another, expects a throw |
| Grounding fails closed | Ungrounded product rejected **and named** in `ungrounded` |
| Offline replay is safe | Same capture id twice returns `duplicate: true` |
| `Mail.Send` is refused | Throws at the token exchange, not merely left unrequested |
| Read only until acceptance | All four connector states covered: unbuilt, in acceptance, accepted, read |
| The note contract is ordered | A key moved to the front is refused at the persistence boundary |

Every source reference inside an assertion clause resolves: 35 distinct refs
across the suite, plus both ADR references present in the design document.

Two fixtures were found rewriting or narrowing their own input, which is how a
test passes while proving something else. `R3.5` is above. `R9.1` was named
"dans trois jours" while the fixture replaced `trois` with `3` before the call,
so the spelled out form the voice loop will actually produce was never tested;
the assertion is renamed and the gap is recorded in Phase C. A mechanical sweep
of every remaining fixture found no third case.

Checked mechanically, and clean:

- **All 80 leaf assertion blocks call the function their node names.** None tests a neighbour.
- **Four assertions carry no explicit check.** They are the correct negative of a `throws` test: the runner counts a thrown error as failure, so `assertReadOnly("write", "accepted")` passes only by not throwing.
- **One assertion compares a function to itself**, `R1.2`, and it is the strongest test in the file rather than the weakest: two accounts tied on class and last visit, ranked once forward and once reversed, so an ordering that depended on input order would fail.

## Open items carried in the code

Nine nodes rest on a written derivation with no source key and are reported as
warnings on every run rather than passing silently. The load bearing ones are the
travel duration matrix and the working day in minutes, and neither route
optimisation nor prospect injection is computable without them. No source states
the matrix. The working day now has one datum: `WK:70` describes representatives
out from seven in the morning to eight at night, observed on a ride along.
**Thirteen hours is the condition the engagement exists to relieve, not a target
to plan against**, so it informs the question rather than answering it.
They are questions for framing, and they are visible every time the gate runs so
they cannot be forgotten.

## Relationship to the other repository

The same material was developed on the branch `beta/engineering-spec-05aug2026`
in the `bartholdi-cto` repository. **This repository is now the canonical copy.**
The branch there is history, not a second source of truth; nothing should be
edited in both places.
