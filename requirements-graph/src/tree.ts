/**
 * The requirement TREE for Beta V1.
 *
 * Two relations live on every node and they are not the same relation:
 *
 *   parent      DECOMPOSITION. A node with sub functions is a parent node; its
 *               children are the sub functions. Depth continues until a node
 *               names exactly one implementable function. That is the tree.
 *
 *   dependsOn   EXECUTION ORDER. What must have run before this can run, at
 *               runtime, inside the product. That is the DAG.
 *
 * The LangGraph is built from both: children run, then roll up into their
 * parent, and a parent releases the children of whatever depends on it. So the
 * graph is the tree, executed in the product's own order.
 *
 * Levels
 *   root         V1
 *   phase        boot, morning, visit, followup, cross
 *   requirement  a requirement, decomposed where it has sub functions
 *   function     a leaf. Exactly one module.fn. Nothing below it.
 *
 * Coherence is 100 percent when every leaf resolves to a real export, every
 * export is claimed by at least one leaf, every parent has children, and every
 * node carries evidence or a written derivation.
 *
 * Evidence keys, in order of authority
 *   P n     Bartholdi_Labs_Beta_France_Proposal_Build_Run_EN_V2.pptx, slide n.
 *           PROP BETA 2026 001, 5 Aug 2026, Yves Cabanac. THE CLIENT FACING
 *           PROPOSAL. It is truth: where it and any other source disagree, it
 *           wins, and the other source is corrected rather than reconciled.
 *   E1..E4  Rafael Zamora Riesco, email of 5 Aug 2026 16:13 CEST. Scope, where
 *           the proposal is silent.
 *   S n.n   Complete project specification v2.0 of 3 Aug 2026. Behaviour.
 *   T:line  Call transcript of 5 Aug 2026 13:16 to 13:29 CEST. Intent only.
 *
 * The proposal reinstated two things E2 had excluded, the Catalogue space and
 * the pre visit brief, made the ProClient write back connector the decisive
 * first workstream rather than a phase two spike, and sourced the prospect
 * universe that was previously derivation only. Those changes are carried
 * below with P keys, and EXCLUDED is reduced to what the proposal still
 * excludes from the base package.
 */

export type Phase = "boot" | "morning" | "visit" | "followup" | "cross";
export type Kind = "root" | "phase" | "requirement" | "function";

export type TestClass =
  | "T1-approval" | "T2-contract" | "T3-grounding" | "T4-planning"
  | "T5-m365" | "T6-voice" | "T7-load" | "T8-security" | "T9-offline";

interface NodeBase {
  id: string;
  title: string;
  kind: Kind;
  phase: Phase;
  /** Tree edge. Absent only on the root. */
  parent?: string;
  /** Execution edge. Declared on requirement nodes; leaves inherit their parent's. */
  dependsOn?: string[];
  evidence: string[];
  /** Mandatory when evidence is empty. The type below enforces it. */
  derivation?: string;
  /** Leaves only. */
  module?: string;
  fn?: string;
  test?: TestClass;
}

export type TreeNode =
  | (NodeBase & { kind: "root" | "phase" })
  | (NodeBase & { kind: "requirement" })
  | (NodeBase & { kind: "function"; module: string; fn: string; test: TestClass });

const R = (
  id: string, title: string, phase: Phase, parent: string,
  evidence: string[], dependsOn: string[] = [], derivation?: string,
): TreeNode => ({ id, title, kind: "requirement", phase, parent, evidence, dependsOn, derivation });

const F = (
  id: string, title: string, phase: Phase, parent: string,
  module: string, fn: string, test: TestClass, evidence: string[], derivation?: string,
): TreeNode => ({ id, title, kind: "function", phase, parent, module, fn, test, evidence, derivation });

export const NODES: TreeNode[] = [
  { id: "V1", title: "Beta France field sales copilot, version one", kind: "root",
    phase: "boot", evidence: ["E1"] },

  // ===================================================================== boot
  { id: "P.boot", title: "Boot: identity, adapters, data in memory", kind: "phase",
    phase: "boot", parent: "V1", evidence: ["E3", "S11.5", "S16.1"] },

  R("X1", "Authenticate and scope every read to one representative", "boot", "P.boot",
    ["E3", "S14.1"], [],
    "E3 names Microsoft 365, S14.1 names Entra ID B2B. Without identity R5.1 cannot write a mailbox and R6.1 cannot scope a portfolio."),
  F("X1.a", "Resolve the representative from the bearer token, never from the body", "boot", "X1",
    "bff/auth", "resolveRepFromToken", "T8-security", ["S14.1"]),
  F("X1.b", "Exchange the user token for a Graph token, on behalf of flow", "boot", "X1",
    "bff/auth", "onBehalfOf", "T8-security", [],
    "Delegated Graph calls need a downstream token. No source names the flow; MSAL on behalf of is the only shape that keeps the scope personal per S12.4."),

  R("X5", "One adapter per source, sample data plus a real wiring stub", "boot", "P.boot",
    ["S11.5"], ["X1"],
    "S11.5 requires the product stay demonstrable with any live system down, which is what keeps phase zero alive while data access is gated."),
  F("X5.b", "Refuse sample data for pilot use, because the pilot runs on real data", "boot", "X5",
    "adapters/registry", "assertPilotUsesLiveData", "T8-security", ["S11.5"]),
  F("X5.a", "Open the adapter set in sample or live mode", "boot", "X5",
    "adapters/registry", "openAdapters", "T8-security", ["S11.5"]),

  R("R6.3", "Read only toward ProClient until the write back connector passes acceptance", "boot", "P.boot",
    ["P8", "P11", "S12.4"], ["X5"]),
  F("R6.3.a", "Refuse a write while the connector is unaccepted, allow it once it is", "boot", "R6.3",
    "adapters/proclient", "assertReadOnly", "T8-security", ["P8", "S12.4"]),

  R("X2", "Ingest and normalise the client book and sales extracts", "boot", "P.boot",
    ["S16.1"], ["X5"],
    "S16.1 states phase zero runs on the files already provided. Every planner node reads that data, so somebody shapes it first."),
  F("X2.a", "Load the class book for one representative", "boot", "X2",
    "adapters/book", "loadBook", "T4-planning", ["S16.1"]),

  // ================================================================== morning
  { id: "P.morning", title: "Morning: the plan, the route, the injections", kind: "phase",
    phase: "morning", parent: "V1", evidence: ["E1"] },

  R("R1", "Cadence: who is owed a visit, and how badly", "morning", "P.morning",
    ["E1", "S3.4", "S6.1.3"], ["X2"]),
  F("R1.1", "Visit debt per account: eleven a year for A, four for B, two for C", "morning", "R1",
    "planner/cadence", "cadenceDebt", "T4-planning", ["E1", "S3.4"]),
  F("R1.2", "Rank the book so late accounts surface before accounts merely due", "morning", "R1",
    "planner/cadence", "rankByDebt", "T4-planning", ["S6.1.3"]),
  F("R1.4", "Cadence compliance per class per month, stored not shown in V1", "morning", "R1",
    "planner/cadence", "complianceByClass", "T4-planning", ["S6.1.3"]),

  R("R2", "Route: order the day and know how much room is left", "morning", "P.morning",
    ["E1"], ["R1"]),
  F("R2.2", "Travel duration matrix between geocoded stops", "morning", "R2",
    "adapters/osrm", "durationMatrix", "T4-planning", [],
    "R2.1 asks for an optimised order, which is not computable without a duration matrix, and no source names its origin. ADR 5 answers with self hosted OSRM to keep geography inside the European boundary. The scale it has to cover is stated at WK:214: driving between customers runs from thirty minutes to two hours when one is far away, which is why the route is worth optimising at all."),
  F("R1.3", "Take the day's candidates at the floor of four qualified contacts", "morning", "R2",
    "planner/assemble", "takeDayCandidates", "T4-planning", ["S3.4"]),
  F("R2.1", "Exact tour order over the matrix, Held Karp at four to eight stops", "morning", "R2",
    "planner/sequence", "heldKarpOrder", "T4-planning", ["E1"]),
  F("R2.3", "Slack remaining in the day after travel and dwell", "morning", "R2",
    "planner/assemble", "computeSlack", "T4-planning", [],
    "Injection needs slack and slack needs a working day budget. One source does state a day: the weekly call of 31 July at WK:70 describes representatives visiting customers from seven in the morning to eight at night, observed first hand on a ride along. That is thirteen hours, and it is the condition the engagement exists to relieve rather than a target to plan against, so adopting it as the budget would encode the overwork as the plan. The number stays configuration and an open question for Rafael, now with a datum beside it instead of nothing. Two more arrive from the same call: WK:209 puts a visit at thirty to forty five minutes, an hour door to door, and WK:207 puts the current day at five to six clients. Dwell and visit count are therefore sourced even while the day window is not."),
  F("R2.4", "Assemble and persist the week's plan under an idempotency key", "morning", "R2",
    "bff/plan", "generatePlan", "T4-planning", [],
    "R1 through R3 produce a plan; something has to own generating and storing it. The key makes a repeat run return the same plan rather than a second one."),

  R("R35", "The representative modifies the plan: refuse a stop, move an appointment, add one", "morning", "P.morning",
    ["S6.1.1"], ["R2"]),
  F("R35.1", "Apply a refuse, a move or an add, refusing an edit that names no stop in the plan", "morning", "R35",
    "pwa/plan", "applyPlanEdit", "T4-planning", ["S6.1.1"]),

  R("R36", "A stop the customer fixed is not reorderable, and the tour is closed", "morning", "P.morning",
    [], ["R2"],
    "WK:217 gives the two reasons a real day looked inefficient: was the customer free and did he " +
    "accept a meeting, and the representative has to get back home. A stop carries no time, so a fixed " +
    "appointment is as reorderable as a cold call, and the optimiser returns the cheapest OPEN path so " +
    "the return leg is never costed on a day WK:214 says can end two hours from base."),
  F("R36.1", "Refuse an order that moved a stop the customer fixed", "morning", "R36",
    "planner/sequence", "assertFixedStopsHeld", "T4-planning", [],
    "Derived from WK:217. A route that moves a committed appointment is overridden once and not read again."),
  F("R36.2", "Cost the tour closed, so the leg back to base is counted", "morning", "R36",
    "planner/sequence", "tourCost", "T4-planning", [],
    "Derived from WK:214. An open path understates a distant tour by the whole return leg."),

  R("R3", "Injection: convert free capacity into qualified prospect visits", "morning", "P.morning",
    ["E1", "S6.1.4"], ["R2"]),
  F("R3.5", "Load the prospect universe from COFAQ and the business registry, deduplicated within the list", "morning", "R3",
    "prospection/engine", "loadProspectUniverse", "T4-planning", ["P6", "S9.2"]),
  F("R3.7", "Deduplicate against the client book, so an existing customer is never offered as a prospect", "morning", "R3",
    "prospection/engine", "dedupeAgainstBook", "T4-planning", ["S9.3"]),
  F("R3.1", "Rank prospects by segment priority and distance to the active route", "morning", "R3",
    "planner/inject", "rankProspects", "T4-planning", ["E1", "S6.1.4"]),
  F("R3.2", "Attach the reason to each injection: segment, distance, known signal", "morning", "R3",
    "planner/inject", "buildInjectionReason", "T4-planning", ["S6.1.4"]),
  F("R3.3", "One tap accept, one tap decline with an optional reason", "morning", "R3",
    "pwa/plan", "onInjectionDecision", "T4-planning", ["S6.1.4"]),
  F("R3.6", "Render the day with each stop's reason visible", "morning", "R3",
    "pwa/plan", "renderDay", "T4-planning", [],
    "S6.1.4 requires the card carry its reason. A reason that is computed and never rendered does not satisfy the requirement, so the render is part of it."),
  F("R3.4", "Log accept and decline; the acceptance rate is the K3 adoption signal", "morning", "R3",
    "bff/plan", "recordInjectionOutcome", "T4-planning", ["S3.6", "S6.1.1"]),

  R("R10.2", "Outlook is the calendar of record and changes flow both ways", "morning", "P.morning",
    ["S6.1.2"], ["R3"]),
  F("R10.2.a", "Write accepted stops out and reconcile Outlook edits back", "morning", "R10.2",
    "bff/graph", "syncCalendar", "T5-m365", ["S6.1.2"]),

  R("X4", "Survive a coverage hole: cache the day, queue what happens offline", "morning", "P.morning",
    ["S11.4"], ["R10.2"],
    "S11.4 requires the daily payload survive network gaps. A debrief lost to a coverage hole ends adoption."),
  F("X4.a", "Cache the day at morning sync and drain the queue on reconnection", "morning", "X4",
    "pwa/offline", "cacheDayAndDrainQueue", "T9-offline", ["S11.4"]),
  F("X4.b", "Enqueue a capture made with no connectivity, replay safe", "morning", "X4",
    "pwa/offline", "enqueue", "T9-offline", [],
    "The drain in X4.a has nothing to drain unless captures are queued at the point of failure. Client generated ids make a replay a no operation."),

  // ==================================================================== visit
  { id: "P.visit", title: "Visit: capture, structure, ground, draft", kind: "phase",
    phase: "visit", parent: "V1", evidence: ["E1", "S6.2"] },

  R("R4.1", "Record the debrief after the visit, or during it with consent", "visit", "P.visit",
    ["E1", "S6.2.1"], ["X4"]),
  F("R4.1.a", "Start a capture against a visit, carrying the consent flag", "visit", "R4.1",
    "voice/capture", "startCapture", "T6-voice", ["S6.2.1"]),

  R("C7", "Five state turn machine, outside React render state", "visit", "P.visit",
    ["S6.4.2"], ["R4.1"]),
  F("C7.a", "Reduce a turn event: idle, listening, thinking, speaking, confirm", "visit", "C7",
    "voice/machine", "reduceTurn", "T6-voice", ["S6.4.2"]),

  R("C7b", "The voice interaction contract around the turn machine", "visit", "P.visit",
    ["S6.4.2"], ["C7"]),
  F("C7b.a", "Refuse a wake word, and require barge in, echo cancellation and pre cached prompts", "visit", "C7b",
    "voice/machine", "assertVoiceContract", "T6-voice", ["S6.4.2"]),
  F("C7b.b", "Shorten end of speech on a complete phrase and hold it on an incomplete one", "visit", "C7b",
    "voice/machine", "endOfSpeechMs", "T6-voice", ["S6.4.2"]),

  R("R37", "Text is the fallback where noise defeats voice", "visit", "P.visit",
    ["S11.3"], ["C7"]),
  F("R37.1", "Select text over voice above the noise floor, or when voice is unavailable", "visit", "R37",
    "voice/capture", "selectInputMode", "T6-voice", ["S11.3"]),

  R("R38", "A debrief is recorded against a client or a prospect", "visit", "P.visit",
    ["S6.2.1"], ["R4.1"]),
  F("R38.1", "Refuse a capture that names no client or prospect, and mark whether it is groundable", "visit", "R38",
    "voice/capture", "startCaptureFor", "T6-voice", ["S6.2.1"]),

  R("R4.2", "Transcription is real and streams", "visit", "P.visit",
    ["S6.2.1"], ["C7"]),
  F("R4.2.a", "Stream partial transcript, resolve on the audio ended event", "visit", "R4.2",
    "voice/transcribe", "streamTranscript", "T6-voice", ["S6.2.1"]),

  R("R4.3", "Structure the transcript into the locked ProClient note", "visit", "P.visit",
    ["S6.2.1"], ["R4.2"]),
  F("R4.3.a", "Extract the note in the locked field order, closed by a relance", "visit", "R4.3",
    "graph/debrief", "extractNote", "T2-contract", ["S6.2.1"]),

  R("R4.5", "Resolve spoken product references to real catalogue codes", "visit", "P.visit",
    ["S6.2.2"], ["R4.3"]),
  F("R4.5.a", "Resolve short and long designations against the full catalogue", "visit", "R4.5",
    "adapters/catalogue", "resolveReferences", "T3-grounding", ["S6.2.2"]),

  R("R4.6", "Ground the account fields in the book, not in the transcript", "visit", "P.visit",
    ["S6.2.2"], ["R4.5"]),
  F("R4.6.a", "Overwrite account fields from the class book", "visit", "R4.6",
    "adapters/book", "groundAccountFields", "T3-grounding", ["S6.2.2"]),

  R("R4.4", "Nothing is invented; missing data is stated plainly", "visit", "P.visit",
    ["S6.2.1", "S11.6"], ["R4.6"]),
  F("R4.4.a", "Verify every populated field against its adapter row, fail closed", "visit", "R4.4",
    "graph/debrief", "verifyGrounding", "T3-grounding", ["S11.6"]),

  R("R4.7", "Persist the note where the manager keeps visibility", "visit", "P.visit",
    ["S6.2.3"], ["R4.4"]),
  F("R4.7.a", "Write to SharePoint until the ProClient connector exists", "visit", "R4.7",
    "bff/notes", "persistNote", "T2-contract", ["S6.2.3"]),

  R("R5.3", "Formal professional French, no dash or hyphen characters", "visit", "P.visit",
    ["S1.3", "S11.1"], ["R4.4"]),
  F("R5.3.a", "Assert the French copy rule over generated prose", "visit", "R5.3",
    "graph/french", "assertFrenchCopyRule", "T2-contract", ["S11.1"]),

  R("R5.1", "Recap email drafted into the representative's own mailbox", "visit", "P.visit",
    ["E1", "S6.2.2"], ["R5.3", "R4.7"]),
  F("R5.1.a", "Create the draft through delegated Graph, never send", "visit", "R5.1",
    "bff/graph", "createMailDraft", "T5-m365", ["S6.2.2"]),

  R("R5.2", "Nothing leaves in the representative's name without one tap approval", "visit", "P.visit",
    ["S6.1.5", "S11.6"], ["R5.1"]),
  F("R5.2.a", "Issue an approval id bound to the payload hash", "visit", "R5.2",
    "bff/approvals", "issueApproval", "T1-approval", ["S11.6"]),

  // ================================================================= followup
  { id: "P.followup", title: "Follow up: the guided voice actions", kind: "phase",
    phase: "followup", parent: "V1", evidence: ["E1", "S6.4.1"] },

  R("R7", "Message to customer service, captured by voice", "followup", "P.followup",
    ["E1", "S6.4.1", "S10.2"], ["R5.2"]),
  F("R7.1", "Build the memo with no intermediate questions", "followup", "R7",
    "graph/action", "buildServiceMemo", "T6-voice", ["S6.4.1"]),
  F("R7.2", "Route order intents to customer service rather than actioning them", "followup", "R7",
    "graph/action", "routeIntent", "T1-approval", ["S10.2"]),
  F("R7.3", "Execute the approved memo outbound, refusing any payload with no approval id", "followup", "R7",
    "outbound/service-memo", "execute", "T1-approval", [],
    "The memo is the one V1 path where the SYSTEM acts outbound. The recap email is sent by the representative in the evening ritual, S6.1.5, so no send workflow is needed for it."),

  R("R6", "Order status from the representative's own portfolio", "followup", "P.followup",
    ["E1", "E3", "S6.4.1"], ["R6.3", "R7"]),
  F("R6.1", "Return status with delivery state, scoped to the caller", "followup", "R6",
    "bff/orders", "portfolioOrderStatus", "T3-grounding", ["E1", "S6.4.1"]),
  F("R6.2", "Fetch from ProClient as the module on SAP", "followup", "R6",
    "adapters/proclient", "fetchOrders", "T3-grounding", ["E3"]),
  F("R6.4", "Refuse any spoken commitment on price, stock, availability or delivery", "followup", "R6",
    "graph/action", "assertNoCommitment", "T3-grounding", ["S4.4"]),

  R("R8.1", "Client email drafted by voice", "followup", "P.followup",
    ["E1", "S6.4.1"], ["R6"]),
  F("R8.1.a", "Reuse the draft path; the send stays with the representative", "followup", "R8.1",
    "bff/graph", "createMailDraft", "T1-approval", ["S6.4.1"]),

  R("R9", "Task capture with French date inference", "followup", "P.followup",
    ["E1", "S6.4.1", "S6.1.2"], ["R8.1"]),
  F("R9.1", "Infer the due date from fin de semaine, dans trois jours and similar", "followup", "R9",
    "graph/french", "inferFrenchDueDate", "T5-m365", ["S6.4.1"]),
  F("R9.2", "Create the task in Microsoft 365 natively, not in a local store", "followup", "R9",
    "bff/graph", "createTask", "T5-m365", ["S6.1.2"]),

  R("R10.1", "Appointment creation by voice", "followup", "P.followup",
    ["E1", "S6.4.1"], ["R9"]),
  F("R10.1.a", "Create the event in Microsoft 365, Outlook remains the record", "followup", "R10.1",
    "bff/graph", "createAppointment", "T5-m365", ["S6.4.1"]),

  R("R12.1", "Unresolvable requests never dead end", "followup", "P.followup",
    ["S6.4.1"], ["R10.1"]),
  F("R12.1.a", "Fall back to a follow up task so nothing is lost", "followup", "R12.1",
    "graph/action", "fallbackToTask", "T6-voice", ["S6.4.1"]),

  R("R39", "The recipient lock, so a demonstration never reaches a real customer", "followup", "P.followup",
    ["S15.2"], ["R7"]),
  F("R39.1", "Redirect any approved payload to the locked demonstration address while the lock is on", "followup", "R39",
    "outbound/service-memo", "applyRecipientLock", "T1-approval", ["S15.2"]),

  R("R40", "Message to the manager, the sixth guided voice action", "followup", "P.followup",
    ["S6.4.1"], ["R7"]),
  F("R40.1", "Refuse an unapproved, empty or unaddressed message to the manager", "followup", "R40",
    "outbound/service-memo", "messageToManager", "T1-approval", ["S6.4.1"]),

  R("R41", "Credentials live server side only, so the browser holds none", "followup", "P.followup",
    ["S11.6"], ["R7"]),
  F("R41.1", "Refuse a client bundle carrying a secret, token or key", "followup", "R41",
    "ops/security", "assertNoClientCredential", "T8-security", ["S11.6"]),

  R("X7", "Append only audit of every external action", "followup", "P.followup",
    ["S11.6", "S14.1"], ["R12.1"],
    "S11.6 makes the gate absolute and S14.1 promises audit trails to the IT director. An absolute gate with no record is not evidence of anything."),
  F("X7.a", "Write actor, action, approval id, payload hash, target, outcome", "followup", "X7",
    "bff/approvals", "writeAuditRow", "T8-security", ["S14.1"]),

  // ==================================================================== cross
  { id: "P.cross", title: "Cross cutting: language, onboarding, sizing", kind: "phase",
    phase: "cross", parent: "V1", evidence: ["S11.1", "S19.5", "E1"] },

  R("X3", "French interface and French artifacts throughout", "cross", "P.cross",
    ["S11.1"], ["X1"],
    "S11.1. The working language of the engagement is English; the product is not."),
  F("X3.a", "Install the French locale at boot", "cross", "X3",
    "pwa/i18n", "installFrenchLocale", "T2-contract", ["S11.1"]),

  R("X6", "Onboarding material, one page per representative", "cross", "P.cross",
    ["S19.5", "S4.1"], ["X3"],
    "S19.5 requires it for the end of August wider test, and R11.1's ten users is that wider population rather than the two representative pilot."),
  F("X6.a", "Render the one page onboarding sheet", "cross", "X6",
    "ops/onboarding", "renderOnePager", "T7-load", ["S19.5"]),


  // ============================================ reinstated by the proposal ===
  // P6 sells the Catalogue space and P7 leads the assistant with the pre visit
  // brief. E2 had excluded both. The proposal is truth, so both are base scope.

  R("R13", "Catalogue space: promotions, families, competitor equivalences", "visit", "P.visit",
    ["P5", "P6", "P7"], ["R4.1"]),
  F("R13.1", "Active promotions, the first of the two catalogue entries", "visit", "R13",
    "adapters/catalogue", "activePromotions", "T3-grounding", ["P6"]),
  F("R13.2", "Full catalogue filtered across the fifty seven product families", "visit", "R13",
    "adapters/catalogue", "filterByFamily", "T3-grounding", ["P6"]),
  F("R13.3", "Competitor equivalence against Facom, USAG, Wurth, Gedore and Wera", "visit", "R13",
    "adapters/equivalence", "findEquivalent", "T3-grounding", ["P7"]),
  F("R13.4", "Coverage stated honestly: about eighty percent on core hand tools, gaps named", "visit", "R13",
    "adapters/equivalence", "coverageReport", "T3-grounding", ["P7"]),

  R("R14", "Pre visit brief, delivered in under one minute", "morning", "P.morning",
    ["P7"], ["R2"]),
  F("R14.1", "Probable customer challenges for this account", "morning", "R14",
    "graph/brief", "probableChallenges", "T3-grounding", ["P7"]),
  F("R14.2", "Three high impact discovery questions", "morning", "R14",
    "graph/brief", "discoveryQuestions", "T3-grounding", ["P7"]),
  F("R14.3", "Two concrete upsell paths for the customer's trade", "morning", "R14",
    "graph/brief", "upsellPaths", "T3-grounding", ["P7"]),
  F("R14.4", "One differentiation angle against the installed competitor", "morning", "R14",
    "graph/brief", "differentiationAngle", "T3-grounding", ["P7"]),
  F("R14.5", "Assemble the brief and hold the one minute budget", "morning", "R14",
    "graph/brief", "assembleBrief", "T3-grounding", ["P7"]),

  // ================================ the decisive first workstream, P8 and P11

  R("R15", "ProClient write back so no field note is ever retyped", "followup", "P.followup",
    ["P5", "P8", "P11"], ["R6.3", "X7"]),
  F("R15.1", "Write the accepted note back into ProClient behind the approval gate", "followup", "R15",
    "adapters/proclient", "writeNote", "T1-approval", ["P8"]),
  F("R15.2", "Documented SharePoint fallback so the pilot date is never hostage", "followup", "R15",
    "bff/notes", "fallbackToSharePoint", "T2-contract", ["P8", "P11"]),

  // ============================================ the rest of the Beta estate

  R("X8", "Graph application registration declares least privilege, and no send scope", "boot", "P.boot",
    ["S14.1", "P9"], ["X1"]),
  F("X8.a", "Refuse a scope beyond the declaration, and refuse Mail.Send by name", "boot", "X8",
    "bff/auth", "assertLeastPrivilege", "T8-security", ["S14.1"]),

  R("X9", "Conditional Access satisfied before a session is issued", "boot", "P.boot",
    ["S14.1"], ["X1"]),
  F("X9.a", "Refuse a session failing multi factor or device and application control", "boot", "X9",
    "bff/auth", "requireConditionalAccess", "T8-security", ["S14.1"]),

  R("X10", "Offboarding ends access, and a later read fails rather than returning nothing", "boot", "P.boot",
    ["S14.1"], ["X1"]),
  F("X10.a", "Revoke every live token on departure", "boot", "X10",
    "bff/auth", "offboard", "T8-security", ["S14.1"]),
  F("X10.b", "Refuse a read for a departed representative, rather than returning nothing", "boot", "X10",
    "bff/auth", "assertActive", "T8-security", ["S14.1"]),

  R("R16", "Entra ID single sign on with multi factor authentication", "boot", "P.boot",
    ["P8", "P9"], ["X1"]),
  F("R16.1", "Refuse a session that did not satisfy multi factor authentication", "boot", "R16",
    "bff/auth", "requireMfa", "T8-security", ["P9"]),

  R("R17", "Power BI extracts for management analytics", "boot", "P.boot",
    ["P8", "P10"], ["X5"]),
  F("R17.1", "Read the agreed Power BI extract, read only", "boot", "R17",
    "adapters/powerbi", "fetchExtract", "T8-security", ["P8", "P10"]),

  R("R19", "SAP interface for product master data and orders", "boot", "P.boot",
    ["P8"], ["X5"]),
  F("R19.1", "Fetch master data by API or structured extract, scoped in framing", "boot", "R19",
    "adapters/sap", "fetchMasterData", "T3-grounding", ["P8"]),

  // ===================================== security and compliance, P9 and P10

  R("R20", "Encryption in transit and at rest", "cross", "P.cross",
    ["P9"], ["X1"]),
  F("R20.1", "Refuse any channel or store that is not encrypted", "cross", "R20",
    "ops/security", "assertEncryption", "T8-security", ["P9"]),

  R("R21", "Separated test and production environments", "cross", "P.cross",
    ["P9"], ["R20"]),
  F("R21.1", "Refuse production data reaching a test environment", "cross", "R21",
    "ops/security", "assertEnvironmentSeparation", "T8-security", ["P9"]),

  R("R23", "External penetration test before production data access", "cross", "P.cross",
    ["P9"], ["R21"]),
  F("R23.1", "Gate production access on a passed penetration test", "cross", "R23",
    "ops/security", "penTestGate", "T8-security", ["P9"]),

  R("R24", "Data protection impact assessment run with the Beta DPO", "cross", "P.cross",
    ["P9", "P10", "P16"], ["R23"]),
  F("R24.1", "Record the assessment and refuse processing that is not registered", "cross", "R24",
    "ops/compliance", "dpiaRecord", "T8-security", ["P9", "P10"]),

  // ==================================================== the KPI basket, P12

  R("R25", "The indicator basket, baselined before the pilot and tracked weekly", "cross", "P.cross",
    ["P12"], ["R24"]),
  F("R25.1", "Qualified appointments per representative per day", "cross", "R25",
    "ops/metrics", "qualifiedAppointments", "T7-load", ["P4", "P12"]),
  F("R25.2", "Net selling time, hours actually in front of the customer", "cross", "R25",
    "ops/metrics", "netSellingTime", "T7-load", ["P12"]),
  F("R25.3", "Administrative hours saved per representative per week", "cross", "R25",
    "ops/metrics", "adminHoursSaved", "T7-load", ["P12"]),
  F("R25.4", "Share of visit notes landing in ProClient without retyping", "cross", "R25",
    "ops/metrics", "notesWithoutRetyping", "T7-load", ["P12"]),
  F("R25.5", "Average days between the visit and the customer follow up", "cross", "R25",
    "ops/metrics", "followUpDelay", "T7-load", ["P12"]),
  F("R25.6", "Refuse to report an indicator with no baseline captured before the pilot", "cross", "R25",
    "ops/metrics", "captureBaseline", "T7-load", ["P12"]),
  F("R25.7", "An injectable baseline store, so concurrent measurement cannot race", "cross", "R25",
    "ops/metrics", "newBaselineStore", "T7-load", [],
    "The graph runs sibling leaves concurrently and P12 requires a baseline before any report. A module singleton would make a report pass or fail on scheduling, so the store is injected."),

  // ============================================== reversibility and delivery

  R("R29", "Inference metered on actuals and held under the agreed monthly cap", "cross", "P.cross",
    ["P14"], ["R25"]),
  F("R29.1", "Meter every inference call against the subsidiary ledger", "cross", "R29",
    "ops/run", "meterInference", "T7-load", ["P14"]),
  F("R29.2", "An injectable meter store, so concurrent metering cannot race", "cross", "R29",
    "ops/run", "newMeterStore", "T7-load", [],
    "The same reason the baseline store is injected: sibling nodes run concurrently and a shared ledger would make a cap breach depend on scheduling."),
  F("R29.3", "Refuse to bill past the cap the proposal agreed", "cross", "R29",
    "ops/run", "enforceMonthlyCap", "T7-load", ["P14"]),

  R("R30", "Supervision, alerting and the quarterly usage report", "cross", "P.cross",
    ["P14"], ["R29"]),
  F("R30.1", "Produce the quarterly usage report from the ledger, never from an estimate", "cross", "R30",
    "ops/run", "usageReport", "T7-load", ["P14"]),

  R("R31", "Run operable and priced per subsidiary, so the group scales without a rebuild", "cross", "P.cross",
    ["P4", "P14", "P15"], ["R30"]),
  F("R31.1", "Size a subsidiary profile, including the cockpit only case for agent based markets", "cross", "R31",
    "ops/run", "subsidiaryProfile", "T7-load", ["P14"]),

  R("R32", "Version one ships as one self contained image on Docker compatible infrastructure", "cross", "P.cross",
    [], ["R20"],
    "No source names a runtime. The vision clause 'ships as containers, so it installs in the next " +
    "subsidiary, and on any infrastructure that runs them, without a rebuild' is the commitment, and " +
    "P14 prices the Run per subsidiary, which is only deliverable if installation is a deployment " +
    "rather than a procurement. Derived, and the one clause the document previously recorded as " +
    "carrying no node."),
  F("R32.1", "Refuse an image that depends on a managed service or more than one volume", "cross", "R32",
    "ops/packaging", "assertSelfContained", "T8-security", [],
    "Derived from the portability clause: a managed dependency makes the next subsidiary a purchase."),
  F("R32.2", "Refuse a hostname, region or tenant baked into the image", "cross", "R32",
    "ops/packaging", "assertNoEmbeddedPlacement", "T8-security", [],
    "Derived. Configuration through environment is what makes the hosting choice a redeploy."),

  R("R48", "Canonical objects are declared, and a new one needs a data contracts delta", "boot", "P.boot",
    ["S13.1", "S13.2"], ["X5"]),
  F("R48.1", "Refuse an object outside the canonical set, and a Client missing a declared field", "boot", "R48",
    "adapters/registry", "assertCanonicalObject", "T2-contract", ["S13.2"]),

  R("R49", "An adapter fails in a declared way: bounded retry, permanent faults surfaced", "boot", "P.boot",
    ["S11.5", "S13.1"], ["X5"],
    "Derived. An adapter reaches a system we do not own, so it fails; retrying a refusal only delays " +
    "the truth, and an unbounded retry turns one slow source into a stalled morning."),
  F("R49.1", "Retry a transient fault to the bound, surface a permanent one at once", "boot", "R49",
    "adapters/registry", "callAdapterWithRetry", "T2-contract", ["S11.5"]),

  R("R53", "One ledger, many tenants, isolated by the database rather than by the caller", "cross", "P.cross",
    [], ["R33"],
    "One store per subsidiary put a file behind each deployment. That is defensible for a single pilot " +
    "and indefensible for a group: it multiplies backup, migration and monitoring by the number of " +
    "subsidiaries, and it leaves no view across them, which is the view P11 makes the group the " +
    "audience for. The store discipline of R33 is unchanged; the ledger holds more than one tenant."),
  F("R53.1", "Refuse isolation left to the caller, and refuse a query with no tenant context", "cross", "R53",
    "ops/stores", "assertTenantIsolation", "T8-security", [],
    "Derived. An application that must remember to filter will forget, and that failure is silent and " +
    "crosses tenants, which is the one failure a governance product cannot have."),
  F("R53.2", "Scope every read to the calling tenant, refusing when there is no context", "cross", "R53",
    "ops/stores", "scopeToTenant", "T8-security", [],
    "Derived. The read path refuses rather than widening, so a missing context is an error and never " +
    "an accidental disclosure."),
  F("R53.3", "Keep the image portable: only the ledger may live outside it, and by environment", "cross", "R53",
    "ops/stores", "assertImageStillPortable", "T8-security", [],
    "Derived. The artefact stays one image; the ledger becomes a connection string, so the same build " +
    "serves a single tenant install and the shared group install."),

  R("R55", "The transcript and the note are documents in the ledger, and they are evidence", "visit", "P.visit",
    ["S6.2.1"], ["R4.7"],
    "Derived from the store rule. A transcript is a paid, non deterministic model output and so is the " +
    "note extracted from it, which makes both evidence rather than recomputable state. Held as " +
    "documents in the ledger they keep the locked field order and their provenance, and they commit " +
    "with the audit row that accounts for them."),
  F("R55.1", "Refuse a note document that breaks the locked order or populates a field with no provenance", "visit", "R55",
    "bff/notes", "assertNoteDocument", "T3-grounding", ["S6.2.1"],
    "Derived. A document store is not a licence to lose the contract R4.3 and R4.4 depend on."),
  F("R55.2", "Refuse a note, transcript and audit row written apart, or in separate transactions", "visit", "R55",
    "bff/notes", "assertAtomicNoteCommit", "T8-security", [],
    "Derived. A note with no audit row, and an audit row for a note that never landed, both look like " +
    "success and are worse than a failure."),

  R("R54", "The audit chain appends inside one database transaction", "followup", "P.followup",
    ["S14.1"], ["X7"],
    "Derived, and from a defect already met in production on the platform this build starts from: the " +
    "chain read the previous sequence and hash, computed, then inserted, serialised only by an in " +
    "process mutex. A process local guard stops meaning anything at the second worker, which is " +
    "exactly what leaving one instance introduces."),
  F("R54.1", "Refuse an append outside a transaction, or one guarded by a process local lock", "followup", "R54",
    "ops/stores", "assertChainAppend", "T8-security", ["S14.1"]),

  R("R50", "The stores carry a version, and a mismatch is refused rather than migrated silently", "cross", "P.cross",
    [], ["R33"],
    "Derived from the store discipline. The stores travel inside the image, so their schema travels " +
    "with it. A silent migration on the ledger is an edit to evidence."),
  F("R50.1", "Refuse a store newer than the build, and refuse an implicit migration", "cross", "R50",
    "ops/stores", "assertStoreVersion", "T8-security", [],
    "Derived. A store newer than the code is a rollback in progress and its rows may not be readable; " +
    "a store older than the code needs a migration, and doing that implicitly on the ledger edits " +
    "evidence. Both are refused so the operator decides."),

  R("R51", "A backup exists and its restore has been verified", "cross", "P.cross",
    [], ["R50"],
    "Derived. R26 returns the data at contract end, which is reversibility rather than operations. A " +
    "backup whose restore has never been exercised is a belief."),
  F("R51.1", "Refuse a backup omitting a store, or one with no verified restore", "cross", "R51",
    "ops/stores", "assertBackupUsable", "T7-load", [],
    "Derived. Three stores means a backup covering two is a backup that loses state, and a restore " +
    "that has never been exercised is an assumption rather than a capability."),

  R("R52", "Secrets arrive from the platform at start up, never inline in configuration", "cross", "P.cross",
    ["S14.2", "S12.6"], ["R41"]),
  F("R52.1", "Refuse a literal secret in configuration", "cross", "R52",
    "ops/security", "assertSecretsFromEnvironment", "T8-security", ["S14.2", "S12.6"]),

  R("R47", "The artefacts a deployment needs actually exist", "cross", "P.cross",
    [], ["R32"],
    "R32 asserts properties of an image specification, which is an object a test builds. That proves " +
    "the rule and not the artefact. Until a Dockerfile and a compose file exist, the portability clause " +
    "of the vision is a design position rather than a deployable product, and nothing in the gate " +
    "could tell the two apart."),
  F("R47.1", "Refuse a container definition with no base, copy, start command or volume", "cross", "R47",
    "ops/packaging", "assertImageDefinition", "T8-security", [],
    "Derived. Each of the four is load bearing for the single image of Phase C."),
  F("R47.2", "Refuse a compose file that declares no volume or exposes no port", "cross", "R47",
    "ops/packaging", "assertComposeBringsUpTheStack", "T8-security", [],
    "Derived from the claim that one compose file is a running system."),
  F("R47.3", "Report readiness per store, never as a bare boolean", "cross", "R47",
    "ops/packaging", "readiness", "T7-load", [],
    "Derived. One boolean cannot say which of the three stores failed."),

  R("R33", "Two stores, one rule each, so the analytical layer is rebuildable", "cross", "P.cross",
    [], ["R32"],
    "Derived from the store discipline of the platform this build starts from. Evidence lives in the " +
    "ledger and recomputable state in the analytical store. Object storage was dropped from version " +
    "one because tracing the audio showed nothing needed it: the live path streams, the offline path " +
    "queues on the device, and what is transcribed is deleted."),
  F("R33.1", "Route every write by determinism and cost, refusing a misplaced one", "cross", "R33",
    "ops/stores", "routeWrite", "T8-security", [],
    "Derived. Non deterministic or paid for is evidence; deterministic and recomputable is not."),
  F("R33.3", "Refuse audio at rest on the server, and audio that neither streams nor queues", "cross", "R33",
    "ops/stores", "assertNoServerSideAudio", "T8-security", [],
    "Derived. This is what stops a third store returning quietly: the only reason to add object " +
    "storage back would be audio needing somewhere to live, and it does not."),
  F("R33.2", "Refuse analytical state that cannot be rebuilt from the ledger", "cross", "R33",
    "ops/stores", "assertRebuildable", "T8-security", [],
    "Derived. Losing the analytical store must cost a rebuild, not the record."),

  R("R34", "Entity extraction resident in the image, windowed and argument driven", "visit", "P.visit",
    ["S6.2.1"], ["R4.2"],
    "Derived. S6.2.1 requires the transcript to be structured into the locked note; extraction on the " +
    "box narrows what crosses the boundary at all and gives the grounding gate a local candidate."),
  F("R34.1", "Window long text with overlap and map spans back to absolute offsets", "visit", "R34",
    "graph/ner", "windowText", "T3-grounding", [],
    "Derived from a known silent failure: past its limit the extractor keeps the prefix and returns " +
    "nothing from the rest, which reaches a client note as a plausible omission."),
  F("R34.2", "Refuse a label set that would require a retrain rather than an argument", "visit", "R34",
    "graph/ner", "assertLabelsAreArguments", "T3-grounding", [],
    "Derived. A tenant vocabulary change must be an inference argument, never a retrain."),

  R("R42", "Intellectual property: a perpetual licence to Beta, generic components retained", "cross", "P.cross",
    ["P15"], ["R28"]),
  F("R42.1", "Refuse a position where full payment grants no perpetual licence, or the components are not retained", "cross", "R42",
    "ops/compliance", "assertLicencePosition", "T7-load", ["P15"]),

  R("R43", "Data posture: minimised, no audio kept, every transfer documented, hosted in the Union", "cross", "P.cross",
    ["S14.3", "S12.2"], ["R24"]),
  F("R43.1", "Refuse retained audio, personal data in prospection, an undocumented transfer or a host outside the Union", "cross", "R43",
    "ops/compliance", "assertDataPosture", "T8-security", ["S14.3", "S12.2"]),

  R("R44", "The sponsor's personal number never reaches a public artefact", "cross", "P.cross",
    ["S14.2"], ["R20"]),
  F("R44.1", "Scan the bundle, client code and committed files, and refuse the number in any of them", "cross", "R44",
    "ops/compliance", "assertNoSponsorNumber", "T8-security", ["S14.2"]),

  R("R45", "Three support commitments, and they are not the same commitment", "cross", "P.cross",
    ["P14", "P15", "P9"], ["R31"]),
  F("R45.1", "Refuse a response beyond twenty four business hours, a warranty under three months, or a delayed security fix", "cross", "R45",
    "ops/compliance", "assertSupportCommitments", "T7-load", ["P14", "P15", "P9"]),

  R("R46", "The European stack meets the voice contract latency budget before cutover", "cross", "P.cross",
    ["S18.5"], ["R43"]),
  F("R46.1", "Refuse a budget proven on the demonstration stack, or a measurement over budget", "cross", "R46",
    "ops/compliance", "assertLatencyBudget", "T6-voice", ["S18.5"]),

  R("R26", "Reversibility: data returned in open formats at contract end", "cross", "P.cross",
    ["P9", "P15"], ["R31"]),
  F("R26.1", "Export every store in an open format with no proprietary residue", "cross", "R26",
    "ops/reversibility", "exportAll", "T8-security", ["P15"]),

  R("R28", "Formal acceptance closes each milestone", "cross", "P.cross",
    ["P5", "P13", "P15"], ["R26"]),
  F("R28.1", "Record acceptance against named criteria, refuse an unqualified sign off", "cross", "R28",
    "ops/delivery", "acceptanceRecord", "T7-load", ["P15"]),

  R("R11.1", "Ten users in version one", "cross", "P.cross",
    ["E1"], ["X6", "R28"]),
  F("R11.1.a", "Assert concurrency: acceptance at ten, harness at one hundred", "cross", "R11.1",
    "ops/sizing", "assertConcurrency", "T7-load", ["E1"]),
];

/**
 * Scope exclusions, restated against the proposal. A module serving one of
 * these fails the gate.
 *
 * The catalogue and the pre visit brief are NO LONGER excluded: P6 sells the
 * Catalogue space and P7 leads the assistant with the brief. The cockpit
 * dashboard is not sold in the base package either, but its two field facing
 * outputs, the brief and the equivalences, are, so only the manager dashboard
 * itself stays out. Inbound capture is a priced OPTION on P14, not base scope,
 * so it stays out of the base tree and is built on its branch.
 */
export const EXCLUDED = [
  { area: "cockpit-dashboard", evidence: "P13, P14", note: "The manager dashboard is not in the base Build package. The brief and the equivalences it would have fed ARE, under R14 and R13." },
  { area: "inbound-capture", evidence: "P14", note: "Voice receptionist is a priced option, activated after telecom provisioning and DPO validation. Not base scope." },
  { area: "sap-realtime", evidence: "P14", note: "Live SAP interface for stock and order tracking is a priced option. The master data interface, R19, is base scope." },
] as const;

// ---------------------------------------------------------------- helpers ---

export const NODE_BY_ID = new Map(NODES.map((n) => [n.id, n]));
export const childrenOf = (id: string) => NODES.filter((n) => n.parent === id);
export const isLeaf = (n: TreeNode) => n.kind === "function";

/** Depth from the root, for rendering the tree. */
export function depthOf(id: string): number {
  let d = 0;
  let cur = NODE_BY_ID.get(id);
  while (cur?.parent) {
    d += 1;
    cur = NODE_BY_ID.get(cur.parent);
  }
  return d;
}
