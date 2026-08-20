# Beta V1 requirement tree

A LangGraph whose **nodes are the software requirements**, decomposed into a
**tree** that reaches down to one implementable function per leaf, executed in
the product's **runtime order**, and gated on **100 percent coherence** between
every node and the function that implements it.

```bash
npm install
npm run gate          # typecheck, then the graph; this is the CI command
npm run verify        # tree in execution order, findings, coherence, assertions
npm run dot > t.dot   # graphviz: tree edges solid, execution edges dashed
```

<!-- generated:state -->
Current state: **PASS, coherence 100.0 percent, assertions 321 of 321 at 100.0 percent, ADM node 100.0, phase 100.0, source 100.0 percent** 202 nodes over 3 levels, 80 of them parents with children, 122 leaves each resolving to a real callable function, 123 exports across 41 modules, 321 assertions, typecheck clean, exit code 0.
<!-- /generated:state -->

## Two relations, deliberately not the same relation

| Relation | Field | Meaning |
| --- | --- | --- |
| Decomposition | `parent` | A node with sub functions **is** a parent node. Depth continues until a node names exactly one implementable function. That is the tree. |
| Execution | `dependsOn` | What must have run first at runtime inside the product. That is the DAG. |

The graph is built from both. Children roll up into their parent, so a parent is
coherent only if every descendant is; and a dependency releases the children of
whatever depends on it, so the traversal order is the representative's own day.
The root `V1` cannot report coherent unless every leaf did.

```
V1
├── P.boot      identity, adapters, data in memory
├── P.morning   cadence, route, injection, calendar, offline cache
├── P.visit     capture, turn machine, transcript, note, grounding, draft
├── P.followup  memo, orders, email, task, appointment, fallback, audit
└── P.cross     language, onboarding, sizing
```

## What coherence means here

A run is coherent when all seven hold, and the gate fails closed otherwise:

1. Every leaf names a module that exists and a function that module exports.
2. **Every leaf resolves through the implementation registry to a callable
   function.** Correspondence is a property of the code, not a claim in a table.
3. **Every leaf has a quality gate, and every assertion in it passes.** A leaf
   with no assertion fails: a new requirement cannot be added without stating how
   you would know it works.
4. Every parent has at least one child, and names no function itself.
5. Every export in the module map is claimed by at least one leaf.
6. Every node carries an evidence key, or a written derivation in its place.
7. The layer that owns a function is allowed to do that work. Only `outbound` may
   act outside the system; `pwa`, `graph` and `adapter` may never hold a
   credential.

## The quality gates

`src/gates.ts` holds one gate per leaf, with the assertion count reported by
every run and printed above. Each one **calls the
function** the node names and checks the behaviour its requirement asks for, and
each names the clause it is checking, so a red assertion points at a source line
rather than at a stack trace. The gate runs *inside* the graph node, not beside
it, so a parent rolls up the conjunction of its children and the root cannot
report coherent unless every one of them passed.

`src/impl/` holds what the assertions call. Two kinds, marked per module:

**Real.** Deterministic logic that needs no client data access and is the actual
phase zero deliverable: cadence debt and ranking, exact Held Karp tour ordering,
slack, prospect ranking and injection reasons, the deterministic plan key, the
five state turn machine, French date inference, the copy rule, note extraction in
the locked field order, grounding verification, approval binding. These are
implementations, not stubs. The Held Karp gate proves exactness by checking no
permutation beats the returned tour.

**Contract.** Boundaries we do not own yet: Microsoft Graph, ProClient, the
catalogue, OSRM, the outbound service. These enforce the invariant the requirement cares about and
return a shaped result. The invariants that are asserted rather than promised:

| Assertion | Clause |
| --- | --- |
| A draft can never report itself sent | S6.2.2, S11.6 |
| `Mail.Send` is refused at the token exchange | design section 10 |
| A write against ProClient throws in phase one | S12.4 |
| The outbound service refuses a payload with no approval id | S11.6 |
| An approval bound to one payload will not execute a tampered one | S11.6 |
| An unknown product reference resolves to null, never to a guess | S11.6 |
| An unrecognised French date expression throws rather than guessing | S11.6 |
| A price, a stock claim or a delivery promise is refused | S4.4 |
| A reordered note is refused at the persistence boundary | S6.2.1 |
| A replayed offline capture is a no operation | idempotency rule 1 |
| A harness sized to the acceptance bar alone is not proof | scalability rule 2 |

## Evidence keys

| Key | Source | Authority |
| --- | --- | --- |
| `P n` | `Bartholdi_Labs_Beta_France_Proposal_Build_Run_EN_V2.pptx`, slide n. PROP BETA 2026 001, 5 Aug 2026, Yves Cabanac | **The client facing proposal. It is truth: where it and any other source disagree, it wins.** |
| `E1`..`E4` | Rafael Zamora Riesco, email of 5 Aug 2026 16:13 CEST | Scope, where the proposal is silent |
| `S n.n` | Complete project specification v2.0 of 3 Aug 2026 | Behaviour, data, constraints |
| `T:line` | Call transcript of 5 Aug 2026 13:16 to 13:29 CEST | Intent only |
| `WK:line`, `BD:line` | Weekly call of 31 July and the business development call of 5 Aug | Intent only |
| `W n` | Beta Proposal WhatsApp group, 5 Aug, by message | Asks for a section, never creates a requirement |
| `SP` | Product development standard, Gabriel Cruz, 28 July 2026 | Method, not scope |

The proposal has since been revised. `P n` still resolves against the V2 deck
that the tree was built on, and the V9 FINAL of 7 August is in the artifact
database as `P9F`: all sixteen cited slides carry different content at their own
number there, so the keys cannot simply be re-pointed. See `artifacts/DELTAS.md`,
conflict D6.

## What the proposal changed

The deck landed after the tree was already at 100 percent against the scope
email, and it is the authority, so the tree absorbed it rather than arguing with
it. Four structural changes, 40 new nodes, 40 new assertions:

**The Catalogue space came back.** E2 had excluded it; P6 sells it as one of the
four spaces. `R13` now covers active promotions, filtering across the fifty seven
product families, and competitor equivalence against Facom, USAG, Wurth, Gedore
and Wera. `R13.4` asserts the coverage claim honestly: the roughly eighty percent
on core hand tools is reported with the Wera gaps named, because P7 sells that
gap as a commercial opportunity rather than hiding it.

**The pre visit brief came back.** E2 had excluded it inside the cockpit; P7
leads the AI assistant with it. `R14` builds it to the shape the deck promises
and the gate enforces that shape: **exactly** three discovery questions, **exactly**
two upsell paths, and a brief that exceeds the one minute budget throws rather
than shipping late.

**Read only stopped being absolute.** P8 and P11 make the ProClient write back
connector the decisive first workstream, not a phase two spike. `assertReadOnly`
now takes a connector state, and the gate proves a write is refused while the
connector is `unbuilt` or `in-acceptance`, permitted once `accepted`, and even
then only behind a real approval. `R15.2` holds the documented SharePoint
fallback so the pilot date is never hostage, and refuses a fallback that does not
record why the connector was not used.

**The prospect universe stopped being a guess.** It was the one derivation only
node I had flagged as unpriceable. P6 sources it directly: on route prospect
injection from COFAQ data and the business registry. `R3.5` now carries a `P6`
key and the open question is closed.

The deck also added the estate and the assurance work that was nowhere in the
scope email: Entra ID with MFA, Power BI extracts, the SAP master data interface,
encryption in transit and at rest, test and production separation, an external
penetration test gating production access, the DPIA with the Beta DPO, the five
indicator basket with its baseline rule, open format reversibility, and formal
acceptance per milestone. All are now nodes with gates. `R25.6` is the one worth
reading: **P12 says every indicator is baselined before the pilot, so reporting
one with no baseline throws.**

The deck's own numbers are pinned in code. `PRODUCT_FAMILIES = 57` and
`CATALOGUE_REFERENCES = 16000` are asserted by `R13.2`, so if the specification's
figures ever drift back in, the gate goes red.

<!-- generated:derivations -->
168 of 202 nodes carry a source key. The other 34 carry a written derivation and are reported as warnings every run, because a requirement that rests only on my reasoning is a question for the client rather than a settled fact. This table is written by `tools/refresh_graph_readme.py` from the gate run, because the hand maintained version of it went stale twice.

| Node | Function | Why it exists with no source |
| --- | --- | --- |
| `X1.b` | `bff/auth.onBehalfOf` | Delegated Graph calls need a downstream token. No source names the flow; MSAL on behalf of is the only shape that keeps the scope personal per S12.4. |
| `R2.2` | `adapters/osrm.durationMatrix` | R2.1 asks for an optimised order, which is not computable without a duration matrix, and no source names its origin. ADR 5 answers with self hosted OSRM to keep geography inside the European boundary. The scale it has to cover is stated at WK:214: driving between customers runs from thirty minutes to two hours when one is far away, which is why the route is worth optimising at all. |
| `R2.3` | `planner/assemble.computeSlack` | Injection needs slack and slack needs a working day budget. One source does state a day: the weekly call of 31 July at WK:70 describes representatives visiting customers from seven in the morning to eight at night, observed first hand on a ride along. That is thirteen hours, and it is the condition the engagement exists to relieve rather than a target to plan against, so adopting it as the budget would encode the overwork as the plan. The number stays configuration and an open question for Rafael, now with a datum beside it instead of nothing. Two more arrive from the same call: WK:209 puts a visit at thirty to forty five minutes, an hour door to door, and WK:207 puts the current day at five to six clients. Dwell and visit count are therefore sourced even while the day window is not. |
| `R2.4` | `bff/plan.generatePlan` | R1 through R3 produce a plan; something has to own generating and storing it. The key makes a repeat run return the same plan rather than a second one. |
| `R36` | parent node | WK:217 gives the two reasons a real day looked inefficient: was the customer free and did he accept a meeting, and the representative has to get back home. A stop carries no time, so a fixed appointment is as reorderable as a cold call, and the optimiser returns the cheapest OPEN path so the return leg is never costed on a day WK:214 says can end two hours from base. |
| `R36.1` | `planner/sequence.assertFixedStopsHeld` | Derived from WK:217. A route that moves a committed appointment is overridden once and not read again. |
| `R36.2` | `planner/sequence.tourCost` | Derived from WK:214. An open path understates a distant tour by the whole return leg. |
| `R3.6` | `pwa/plan.renderDay` | S6.1.4 requires the card carry its reason. A reason that is computed and never rendered does not satisfy the requirement, so the render is part of it. |
| `X4.b` | `pwa/offline.enqueue` | The drain in X4.a has nothing to drain unless captures are queued at the point of failure. Client generated ids make a replay a no operation. |
| `R7.3` | `outbound/service-memo.execute` | The memo is the one V1 path where the SYSTEM acts outbound. The recap email is sent by the representative in the evening ritual, S6.1.5, so no send workflow is needed for it. |
| `R25.7` | `ops/metrics.newBaselineStore` | The graph runs sibling leaves concurrently and P12 requires a baseline before any report. A module singleton would make a report pass or fail on scheduling, so the store is injected. |
| `R29.2` | `ops/run.newMeterStore` | The same reason the baseline store is injected: sibling nodes run concurrently and a shared ledger would make a cap breach depend on scheduling. |
| `R32` | parent node | No source names a runtime. The vision clause 'ships as containers, so it installs in the next subsidiary, and on any infrastructure that runs them, without a rebuild' is the commitment, and P14 prices the Run per subsidiary, which is only deliverable if installation is a deployment rather than a procurement. Derived, and the one clause the document previously recorded as carrying no node. |
| `R32.1` | `ops/packaging.assertSelfContained` | Derived from the portability clause: a managed dependency makes the next subsidiary a purchase. |
| `R32.2` | `ops/packaging.assertNoEmbeddedPlacement` | Derived. Configuration through environment is what makes the hosting choice a redeploy. |
| `R53` | parent node | One store per subsidiary put a file behind each deployment. That is defensible for a single pilot and indefensible for a group: it multiplies backup, migration and monitoring by the number of subsidiaries, and it leaves no view across them, which is the view P11 makes the group the audience for. The store discipline of R33 is unchanged; the ledger holds more than one tenant. |
| `R53.1` | `ops/stores.assertTenantIsolation` | Derived. An application that must remember to filter will forget, and that failure is silent and crosses tenants, which is the one failure a governance product cannot have. |
| `R53.2` | `ops/stores.scopeToTenant` | Derived. The read path refuses rather than widening, so a missing context is an error and never an accidental disclosure. |
| `R53.3` | `ops/stores.assertImageStillPortable` | Derived. The artefact stays one image; the ledger becomes a connection string, so the same build serves a single tenant install and the shared group install. |
| `R55.2` | `bff/notes.assertAtomicNoteCommit` | Derived. A note with no audit row, and an audit row for a note that never landed, both look like success and are worse than a failure. |
| `R50` | parent node | Derived from the store discipline. The stores travel inside the image, so their schema travels with it. A silent migration on the ledger is an edit to evidence. |
| `R50.1` | `ops/stores.assertStoreVersion` | Derived. A store newer than the code is a rollback in progress and its rows may not be readable; a store older than the code needs a migration, and doing that implicitly on the ledger edits evidence. Both are refused so the operator decides. |
| `R51` | parent node | Derived. R26 returns the data at contract end, which is reversibility rather than operations. A backup whose restore has never been exercised is a belief. |
| `R51.1` | `ops/stores.assertBackupUsable` | Derived. Three stores means a backup covering two is a backup that loses state, and a restore that has never been exercised is an assumption rather than a capability. |
| `R47` | parent node | R32 asserts properties of an image specification, which is an object a test builds. That proves the rule and not the artefact. Until a Dockerfile and a compose file exist, the portability clause of the vision is a design position rather than a deployable product, and nothing in the gate could tell the two apart. |
| `R47.1` | `ops/packaging.assertImageDefinition` | Derived. Each of the four is load bearing for the single image of Phase C. |
| `R47.2` | `ops/packaging.assertComposeBringsUpTheStack` | Derived from the claim that one compose file is a running system. |
| `R47.3` | `ops/packaging.readiness` | Derived. One boolean cannot say which of the three stores failed. |
| `R33` | parent node | Derived from the store discipline of the platform this build starts from. Evidence lives in the ledger and recomputable state in the analytical store. Object storage was dropped from version one because tracing the audio showed nothing needed it: the live path streams, the offline path queues on the device, and what is transcribed is deleted. |
| `R33.1` | `ops/stores.routeWrite` | Derived. Non deterministic or paid for is evidence; deterministic and recomputable is not. |
| `R33.3` | `ops/stores.assertNoServerSideAudio` | Derived. This is what stops a third store returning quietly: the only reason to add object storage back would be audio needing somewhere to live, and it does not. |
| `R33.2` | `ops/stores.assertRebuildable` | Derived. Losing the analytical store must cost a rebuild, not the record. |
| `R34.1` | `graph/ner.windowText` | Derived from a known silent failure: past its limit the extractor keeps the prefix and returns nothing from the rest, which reaches a client note as a plausible omission. |
| `R34.2` | `graph/ner.assertLabelsAreArguments` | Derived. A tenant vocabulary change must be an inference argument, never a retrain. |
<!-- /generated:derivations -->

## What reaching 100 percent changed in the design

Driving the unclaimed exports to zero forced two real decisions rather than two
bookkeeping edits.

**`n8n/send-approved-email` was deleted from the module map.** No leaf could claim
it, because nothing in the written scope asks the *system* to send the recap
email. S6.1.5 puts the send with the representative in the evening ritual.
Keeping an unused outbound workflow would have widened the credential surface for
no requirement. V1 needs outbound capability for the customer service memo only,
which is a smaller build and a shorter security conversation with the IT director.

**Four helpers became requirements with their own evidence.** `onBehalfOf`,
`renderDay`, `enqueue` and `generatePlan` were sitting in the module map unclaimed.
Each is now a leaf with a written derivation, which means each is now visible in
the estimate instead of hiding inside somebody's day rate.

## Files

| File | What it holds |
| --- | --- |
| `src/tree.ts` | The tree: nodes, parents, execution dependencies, evidence |
| `src/modules.ts` | The Node and React module map, layers, paths, exported signatures |
| `src/impl/index.ts` | Reference implementations and contract doubles, plus the registry the graph resolves through |
| `src/gates.ts` | One gate per leaf, every assertion naming its clause |
| `src/graph.ts` | Graph construction from both relations, the checks, the gate |
| `src/index.ts` | Runner: tree render, findings, coherence, assertions, exit code |

Changing a requirement means changing `tree.ts`, and the run tells you
immediately whether the implementation still satisfies it.
