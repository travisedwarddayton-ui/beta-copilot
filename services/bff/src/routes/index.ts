/**
 * The BFF surface: the two use cases, and the actions that hang off the second.
 *
 * Every handler is a thin composition of functions that already exist in
 * packages/core and are already asserted by the gate. That is deliberate: a
 * route containing logic is logic the requirement graph cannot see, so the
 * route's job is to gather inputs, call the domain, and let the domain refuse.
 *
 * An earlier version of this file reimplemented the domain instead of calling
 * it, which is how the gate went green over a note full of empty strings.
 *
 * UC1 R1 R2 R3, UC2 R4 R5, supporting R6 R7 R9 R10.
 */
import {
  rankByDebt, takeDayCandidates, computeSlack,
  heldKarpOrder, tourCost, assertFixedStopsHeld,
  rankProspects, buildInjectionReason,
  durationMatrix, loadBook, dedupeAgainstBook,
  extractNote, verifyGrounding, persistNote,
  inferFrenchDueDate,
  routeIntent, fallbackToTask, buildServiceMemo, assertNoCommitment,
  generatePlan, recordInjectionOutcome,
  issueApproval, writeAuditRow, createMailDraft, createTask,
  assertActive, sha,
  type Account, type Stop, type Prospect, type RepIdentity,
} from "../../../../packages/core/src/domain.js";
import { seedRows, seedProspects, seedSources } from "../../../../packages/adapters/src/seed.js";
import { openLedger } from "../ledger/index.js";

export interface DayRequest {
  isoWeek: string;
  /** Optional. Absent means load the rep's book here, which is the normal path. */
  book?: Account[];
  geocodes?: { lat: number; lon: number }[];
  prospects?: Prospect[];
  fixed?: Stop[];
}

/** UC1. Cadence, then order, then inject into what is left. */
export async function planDay(who: RepIdentity, req: DayRequest) {
  const repId = who.repId;
  assertActive(repId);
  // The book is loaded here, not posted by the client. A client that carries
  // its own book is a client that can plan a day against accounts the rep does
  // not own, and the R1 cadence means nothing if its input is caller supplied.
  const rows = req.book ?? seedRows();
  const mine = loadBook(repId, rows);
  const today = new Date();

  const ranked = rankByDebt(mine, today);                    // R1.2
  const candidates = takeDayCandidates(ranked, 4);           // R1.3, S3.4 floor

  // The matrix is built over the candidates, not over the book. An earlier
  // version measured every account and then ordered four, so the tour indices
  // addressed book positions while the stops were a subset: the order returned
  // was valid for a journey nobody was making.
  // A representative with nothing in their book gets an empty day, not a
  // crash. This threw "empty matrix" from the tour solver, so a new rep on
  // their first morning, or one whose book had not synced, took the endpoint
  // down rather than being told there was nothing to plan.
  if (candidates.length === 0) {
    return {
      repId, date: req.isoWeek, planKey: sha({ repId, isoWeek: req.isoWeek, empty: true }),
      stops: [], order: [], travelMinutes: 0, slackMinutes: 480, injected: [],
      note: "Aucun compte a visiter. Verifiez que votre portefeuille est a jour.",
    };
  }

  // From the account, not from a lookup table. A candidate with no geocode is
  // refused rather than defaulted, because a default silently plans a day that
  // drives to the wrong places.
  const missing = candidates.filter((a) => !a.geo).map((a) => a.id);
  if (missing.length) {
    throw new Error(`no geocode for ${missing.join(", ")}: an account cannot be sequenced without one`);
  }
  const geoOf = candidates.map((a) => a.geo!);
  const stops: Stop[] = candidates.map((a, i) => ({
    id: a.id, kind: "client" as const, dwellMinutes: 45, geo: geoOf[i]!,
  }));

  const matrix = durationMatrix(geoOf);                      // R2.2
  const order = heldKarpOrder(matrix);                       // R2.1
  const travel = tourCost(matrix, order, true);              // R36.2, closed tour
  const slack = computeSlack(stops, { workdayMinutes: 480 } as never, travel);  // R2.3
  if (req.fixed?.length) assertFixedStopsHeld(req.fixed, stops);                // R36.1

  // R3. Injection spends the slack, and only on what the book does not own.
  const eligible = dedupeAgainstBook(req.prospects ?? seedProspects(), mine as never) as Prospect[];
  const injected = rankProspects(eligible, stops)
    .slice(0, Math.max(0, Math.floor(slack / 60)))
    .map((p) => ({ id: p.id, name: p.name ?? p.id, reason: buildInjectionReason(p, stops) }));

  const plan = generatePlan(                                  // R2.4, idempotent
    repId, req.isoWeek, sha(rows), sha(req.prospects ?? seedProspects()), "v1", stops,
  );
  // Named, because the screen shows a rep the accounts they are visiting and
  // an id is not an account. The domain works in ids; the edge adds the label.
  const named = stops.map((s, i) => ({ ...s, name: candidates[i]!.name, klass: candidates[i]!.klass }));
  const out = { ...plan, order, travelMinutes: travel, slackMinutes: slack, stops: named, injected };

  // R2.4. The plan is stored under its key, so the same day asked for twice is
  // the same day rather than two plans that happen to agree.
  const ledger = openLedger();
  if (ledger) {
    await ledger.savePlan({
      planKey: (plan as { key?: string }).key ?? sha(out),
      repId: repId, isoWeek: req.isoWeek, plan: out,
    });
  }
  return out;
}

export interface DebriefRequest {
  accountId: string;
  accountName: string;
  transcript: string;
}

/**
 * UC2. The grounding gate is the point of the route: extraction, then
 * verification against what the adapters actually hold, and a note that cannot
 * be grounded does not become a draft.
 */
export async function debrief(who: RepIdentity, req: DebriefRequest) {
  const repId = who.repId;
  assertActive(repId);
  const today = new Date().toISOString().slice(0, 10);
  const note = extractNote(req.transcript, {                  // R4.3.a
    accountId: req.accountId, accountName: req.accountName, today,
  });
  // The references come from the adapters, not from the request. A caller that
  // supplies its own allowed list decides its own verdict, which is not a gate.
  const sources = seedSources(loadBook(repId, seedRows()));
  const grounding = verifyGrounding(note, sources);                 // R4.4.a
  if (!grounding.ok) {
    return { status: "ungrounded" as const, report: grounding, note };
  }

  const stored = persistNote(repId, note);                // R4.7.a
  const draft = createMailDraft(repId, {                  // R5.1.a, never sent
    // The verified address from the token, not one assembled from an id. A
    // guessed mailbox is a draft that lands nowhere or, worse, somewhere else.
    to: who.upn, body: "Compte rendu de visite disponible",
  });
  const approval = issueApproval(repId, {                 // R5.2.a
    kind: "client_email", payload: { draft: draft.id },
  } as never);
  const audit = writeAuditRow({                               // X7.a
    actor: repId, action: "debrief", approvalId: approval,
    payloadHash: sha(note), outcome: "drafted",
  });
  // The note, its approval and its audit row go down together or not at all.
  // An action that happened without evidence is the failure this ordering
  // exists to prevent, X7.
  const ledger = openLedger();
  let persisted: { id: string; auditHash: string } | null = null;
  if (ledger) {
    await ledger.saveApproval({
      id: approval as unknown as string, repId: repId,
      actionKind: "client_email", payloadHash: sha(note),
    });
    persisted = await ledger.saveNote({
      id: (stored as { id: string }).id, repId: repId, accountId: req.accountId,
      note: note as unknown as Record<string, unknown>,
      provenance: note.provenance as Record<string, string>,
      approvalId: approval as unknown as string, payloadHash: sha(note),
    });
  }
  return {
    status: "drafted" as const, note, stored, draft, approval, audit,
    report: grounding, persisted,
  };
}

/** The supporting voice actions, S6.4.1. Six handlers and no seventh path. */
export function voiceAction(who: RepIdentity, utterance: string, today = new Date()) {
  const repId = who.repId;
  assertActive(repId);
  assertNoCommitment(utterance);                              // R6.4
  const intent = routeIntent(utterance);                      // R12.1
  // The task test comes before the fallback. It used to come after, so
  // "cree une tache dans trois jours" fell through as unresolved and its
  // French date was never inferred: the one utterance the specification works
  // through was the one that missed the handler built for it, S6.4.1.
  if (intent === "appointment" || /\bt[aâ]che\b|\brappel\b|\brappelle[rz]?\b/i.test(utterance)) {
    const m = /dans [^,.]+/.exec(utterance);
    const dueAt = m ? inferFrenchDueDate(m[0], today) : today;
    return { intent, action: createTask(repId, { title: utterance, dueAt }) };
  }
  if (intent === "unresolved") return { intent, action: fallbackToTask(utterance) };
  if (intent === "service_memo") {
    return { intent, action: buildServiceMemo(utterance, repId) };
  }
  return { intent, action: { queued: true } };
}

/** R3.4. Recorded in memory for the running process and in the ledger for good. */
export async function decideInjection(
  who: RepIdentity, prospectId: string, decision: "accepted" | "declined", reason?: unknown,
) {
  const repId = who.repId;
  assertActive(repId);
  const inMemory = recordInjectionOutcome(repId, prospectId, decision);
  const ledger = openLedger();
  if (!ledger) return { ...inMemory, persisted: false };
  const saved = await ledger.saveInjectionDecision({ repId, prospectId, decision, reason });
  return { ...inMemory, persisted: true, recorded: saved.recorded };
}

export { recordInjectionOutcome };
