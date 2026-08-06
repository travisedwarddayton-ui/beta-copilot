/**
 * Quality gates. One gate per leaf node; every gate is a set of assertions that
 * CALLS the function the node names and checks the behaviour the requirement
 * asks for.
 *
 * Three rules make this a gate rather than a test suite:
 *
 *   1  A leaf with no assertions FAILS. Coverage is not optional, so a new leaf
 *      cannot be added without stating how you would know it works.
 *   2  Every assertion names the requirement clause it is checking, so a red
 *      assertion points at a source line rather than at a stack trace.
 *   3  The gate runs inside the graph node, not beside it. A node reports
 *      coherent only when its correspondence holds AND its assertions pass,
 *      and a parent rolls up the conjunction of its children.
 */

import * as I from "./impl/index.js";

export interface Assertion {
  name: string;
  /** The clause being checked, in the evidence key vocabulary. */
  clause: string;
  run: () => void;
}

const eq = (actual: unknown, expected: unknown, what: string) => {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${what}: expected ${e}, got ${a}`);
};
const ok = (cond: boolean, what: string) => { if (!cond) throw new Error(what); };
const throws = (fn: () => unknown, what: string) => {
  try { fn(); } catch { return; }
  throw new Error(`${what}: expected a throw, got a return`);
};

// ---------------------------------------------------------------- fixtures

const TODAY = new Date(Date.UTC(2026, 6, 2)); // 2 July 2026, half the year elapsed
const acct = (id: string, klass: I.ClientClass, visitsYtd: number, lat = 43.3, lon = 5.4): I.Account =>
  ({ id, name: `Compte ${id}`, klass, repId: "rep-1", visitsYtd, geo: { lat, lon } });
const stop = (id: string, lat: number, lon: number, dwell = 45): I.Stop =>
  ({ id, kind: "client", dwellMinutes: dwell, geo: { lat, lon } });
const prospect = (id: string, seg: string, prio: number, lat: number, lon: number, signal?: string): I.Prospect =>
  ({ id, segment: seg, segmentPriority: prio, geo: { lat, lon }, signal });

// ==================================================================== gates

export const GATES: Record<string, Assertion[]> = {

  // ------------------------------------------------------------------ boot
  "X1.a": [
    { name: "identity comes from verified claims", clause: "S14.1", run: () => {
      const id = I.resolveRepFromToken({ claims: { oid: "o-1", upn: "a@beta.fr" } });
      eq(id.repId, "o-1", "repId from the token");
    }},
    { name: "a representative id in the body is never honoured", clause: "S14.1, design section 10", run: () => {
      throws(() => I.resolveRepFromToken({ body: { repId: "someone-else" } }),
        "identity taken from the request body");
    }},
  ],
  "X1.b": [
    { name: "exchanges a user token for a downstream token", clause: "derived, MSAL on behalf of", run: () => {
      ok(/^obo:/.test(I.onBehalfOf("u", "Calendars.ReadWrite")), "no downstream token returned");
    }},
    { name: "an absent user token is refused rather than exchanged", clause: "S14.1", run: () => {
      throws(() => I.onBehalfOf("", "Calendars.ReadWrite"), "an empty token was exchanged");
    }},
    { name: "Mail.Send is refused, the application drafts only", clause: "design section 10", run: () => {
      throws(() => I.onBehalfOf("u", "Mail.Send"), "Mail.Send was granted");
    }},
  ],
  "X5.a": [
    { name: "opens every declared source", clause: "S11.5", run: () => {
      const s = I.openAdapters("sample");
      ok(s.sources.length >= 5, "adapter set incomplete");
      eq(s.mode, "sample", "mode");
    }},
    { name: "sample mode is selectable so the product demonstrates with systems down", clause: "S11.5", run: () => {
      eq(I.openAdapters("live").mode, "live", "live mode");
    }},
  ],
  "R6.3.a": [
    { name: "a write is refused while the connector is unbuilt", clause: "P8, S12.4", run: () => {
      throws(() => I.assertReadOnly("write", "unbuilt"), "a write was permitted before the connector");
    }},
    { name: "a write is refused while the connector is still in acceptance", clause: "P8, P11", run: () => {
      throws(() => I.assertReadOnly("write", "in-acceptance"), "a write landed mid acceptance");
    }},
    { name: "an accepted connector opens the write path", clause: "P8", run: () => {
      I.assertReadOnly("write", "accepted");
    }},
    { name: "a read is allowed at every connector state", clause: "S12.4", run: () => { I.assertReadOnly("read"); }},
  ],
  "X2.a": [
    { name: "loads only the calling representative's book", clause: "S16.1, S14.1", run: () => {
      const rows = [acct("a", "A", 1), { ...acct("b", "B", 0), repId: "rep-2" }];
      eq(I.loadBook("rep-1", rows).map((a) => a.id), ["a"], "book scoping");
    }},
  ],

  // --------------------------------------------------------------- morning
  "R1.1": [
    { name: "class A owed eleven a year is half owed at midyear", clause: "S3.4", run: () => {
      const d = I.cadenceDebt(acct("a", "A", 0), TODAY);
      ok(Math.abs(d - 11 * I.yearFraction(TODAY)) < 1e-9, "debt formula");
    }},
    { name: "visits already made reduce the debt", clause: "S3.4", run: () => {
      ok(I.cadenceDebt(acct("a", "A", 5), TODAY) < I.cadenceDebt(acct("a", "A", 0), TODAY),
        "visits did not reduce debt");
    }},
    { name: "class rates are eleven, four and two", clause: "S3.4", run: () => {
      eq(I.REQUIRED_VISITS, { A: 11, B: 4, C: 2 }, "class rates");
    }},
  ],
  "R1.2": [
    { name: "late accounts surface before accounts merely due", clause: "S6.1.3", run: () => {
      const late = acct("late", "A", 0), current = acct("current", "A", 6);
      eq(I.rankByDebt([current, late], TODAY).map((a) => a.id), ["late", "current"], "ordering");
    }},
    { name: "the ordering is stable so a plan reproduces", clause: "ADR 6, idempotency", run: () => {
      const set = [acct("b", "B", 0), acct("a", "B", 0)];
      eq(I.rankByDebt(set, TODAY).map((a) => a.id), I.rankByDebt([...set].reverse(), TODAY).map((a) => a.id),
        "ranking not stable");
    }},
  ],
  "R1.4": [
    { name: "compliance is computed per class per month", clause: "S6.1.3", run: () => {
      const rows = I.complianceByClass([{ klass: "A", month: "2026-07" }], "2026-07");
      eq(rows.length, 3, "one row per class");
      ok(rows.some((r) => r.klass === "A" && r.done === 1), "class A count");
    }},
  ],
  "R1.3": [
    { name: "the day takes the floor of four qualified contacts", clause: "S3.4", run: () => {
      const ranked = ["a", "b", "c", "d", "e"].map((i) => acct(i, "A", 0));
      eq(I.takeDayCandidates(ranked, 4).length, 4, "day size");
    }},
    { name: "a floor below one is rejected", clause: "S3.4", run: () => {
      throws(() => I.takeDayCandidates([], 0), "a zero floor was accepted");
    }},
  ],
  "R2.1": [
    { name: "returns an exact tour visiting every stop once from the origin", clause: "E1, ADR 5", run: () => {
      const m = I.durationMatrix([
        { lat: 43.3, lon: 5.4 }, { lat: 43.5, lon: 5.4 },
        { lat: 43.7, lon: 5.4 }, { lat: 43.9, lon: 5.4 },
      ]);
      const order = I.heldKarpOrder(m);
      eq(order[0], 0, "tour must start at the origin");
      eq([...order].sort().join(","), "0,1,2,3", "every stop exactly once");
    }},
    { name: "no permutation beats it, which is what exact means", clause: "ADR 5", run: () => {
      const m = I.durationMatrix([
        { lat: 43.3, lon: 5.4 }, { lat: 43.9, lon: 5.4 },
        { lat: 43.4, lon: 5.4 }, { lat: 43.7, lon: 5.4 },
      ]);
      const best = I.routeCost(m, I.heldKarpOrder(m));
      const perms = [[0,1,2,3],[0,1,3,2],[0,2,1,3],[0,2,3,1],[0,3,1,2],[0,3,2,1]];
      for (const p of perms) ok(I.routeCost(m, p) >= best - 1e-9, `permutation ${p} beat the exact tour`);
    }},
    { name: "refuses a day larger than the exact method supports", clause: "ADR 5", run: () => {
      throws(() => I.heldKarpOrder(Array.from({ length: 13 }, () => new Array(13).fill(1))),
        "accepted a day beyond the exact bound");
    }},
  ],
  "R2.2": [
    { name: "matrix is square, zero on the diagonal and symmetric", clause: "derived, ADR 5", run: () => {
      const pts = [{ lat: 43.3, lon: 5.4 }, { lat: 43.5, lon: 5.6 }, { lat: 43.9, lon: 5.1 }];
      const m = I.durationMatrix(pts);
      eq(m.length, 3, "rows"); eq(m[0]!.length, 3, "columns");
      for (let i = 0; i < 3; i++) eq(m[i]![i], 0, "diagonal");
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) eq(m[i]![j], m[j]![i], "symmetry");
    }},
  ],
  "R2.3": [
    { name: "slack is the day budget less travel and dwell", clause: "derived, S6.1.4", run: () => {
      eq(I.computeSlack([stop("a", 43.3, 5.4, 45), stop("b", 43.5, 5.4, 45)], { workdayMinutes: 480 }, 120),
        480 - 120 - 90, "slack");
    }},
    { name: "an overfull day reports negative slack rather than clamping", clause: "derived", run: () => {
      ok(I.computeSlack([stop("a", 43.3, 5.4, 400)], { workdayMinutes: 480 }, 200) < 0,
        "an overfull day was silently clamped");
    }},
  ],
  "R2.4": [
    { name: "the same inputs yield the same plan key", clause: "derived, idempotency rule 1", run: () => {
      const a = I.generatePlan("rep-1", "2026-W28", "bsha", "psha", "v1", []);
      const b = I.generatePlan("rep-1", "2026-W28", "bsha", "psha", "v1", []);
      eq(a.planKey, b.planKey, "plan key is not deterministic");
    }},
    { name: "a changed book snapshot yields a different plan key", clause: "derived", run: () => {
      const a = I.generatePlan("rep-1", "2026-W28", "bsha", "psha", "v1", []);
      const b = I.generatePlan("rep-1", "2026-W28", "OTHER", "psha", "v1", []);
      ok(a.planKey !== b.planKey, "plan key ignored the book snapshot");
    }},
  ],
  "R3.5": [
    { name: "loads the region and deduplicates", clause: "S9.3", run: () => {
      const all = [
        { ...prospect("p1", "cycle", 3, 43.3, 5.4), region: "paca" },
        { ...prospect("p1", "cycle", 3, 43.3, 5.4), region: "paca" },
        { ...prospect("p2", "agri", 2, 43.3, 5.4), region: "ara" },
      ];
      eq(I.loadProspectUniverse("paca", all).map((p) => p.id), ["p1"], "dedup or region filter");
    }},
  ],
  "R3.1": [
    { name: "segment priority dominates, distance breaks the tie", clause: "E1, S6.1.4", run: () => {
      const route = [stop("s", 43.3, 5.4)];
      const near = prospect("near", "cycle", 1, 43.31, 5.4);
      const far = prospect("far", "cycle", 1, 44.5, 5.4);
      const top = prospect("top", "agri", 9, 45.0, 5.4);
      eq(I.rankProspects([far, near, top], route).map((p) => p.id), ["top", "near", "far"], "ranking");
    }},
  ],
  "R3.2": [
    { name: "every card carries segment and distance", clause: "S6.1.4", run: () => {
      const r = I.buildInjectionReason(prospect("p", "cycle", 3, 43.4, 5.4), [stop("s", 43.3, 5.4)]);
      eq(r.segment, "cycle", "segment"); ok(r.distanceKm > 0, "distance missing");
    }},
    { name: "a known signal rides on the card when there is one", clause: "S6.1.4", run: () => {
      const r = I.buildInjectionReason(prospect("p", "cycle", 3, 43.4, 5.4, "SOCODA inactif"), [stop("s", 43.3, 5.4)]);
      eq(r.signal, "SOCODA inactif", "signal");
    }},
  ],
  "R3.3": [
    { name: "accept and decline both return a decision", clause: "S6.1.4", run: () => {
      eq(I.onInjectionDecision("s1", "accept").decision, "accept", "accept");
      eq(I.onInjectionDecision("s1", "decline", "trop loin").reason, "trop loin", "decline reason");
    }},
    { name: "a blank decline reason is refused rather than stored empty", clause: "S6.1.4", run: () => {
      throws(() => I.onInjectionDecision("s1", "decline", "   "), "a blank reason was stored");
    }},
  ],
  "R3.6": [
    { name: "every rendered stop shows why it is there", clause: "S6.1.4", run: () => {
      const p: I.DayPlan = { repId: "rep-1", date: "2026-07-02", planKey: "k", stops: [
        { ...stop("s1", 43.3, 5.4), kind: "prospect", reason: { segment: "cycle", distanceKm: 4.2 } },
      ]};
      const rows = I.renderDay(p);
      ok(rows[0]!.reason.includes("cycle") && rows[0]!.reason.includes("4.2"), "reason not rendered");
    }},
  ],
  "R3.4": [
    { name: "accept and decline are both logged for K3", clause: "S3.6, S6.1.1", run: () => {
      const before = I.readInjectionLog().length;
      I.recordInjectionOutcome("rep-1", "s1", "accepted");
      I.recordInjectionOutcome("rep-1", "s2", "declined", "trop loin");
      eq(I.readInjectionLog().length - before, 2, "both outcomes must be logged");
    }},
  ],
  "R10.2.a": [
    { name: "accepted stops are written and Outlook stays the record", clause: "S6.1.2", run: () => {
      const r = I.syncCalendar("rep-1", { repId: "rep-1", date: "d", planKey: "k",
        stops: [stop("a", 43.3, 5.4), stop("b", 43.4, 5.4)] });
      eq(r.written, 2, "stops written");
      eq(r.calendarOfRecord, "outlook", "calendar of record");
    }},
  ],
  "X4.a": [
    { name: "the morning sync caches and drains what queued offline", clause: "S11.4", run: () => {
      I.enqueue({ id: "q1", payload: {} });
      const r = I.cacheDayAndDrainQueue("rep-1", "2026-07-02");
      ok(r.cached, "day not cached"); ok(r.drained >= 1, "queue not drained");
    }},
  ],
  "X4.b": [
    { name: "a capture made with no coverage is queued", clause: "derived, S11.4", run: () => {
      I.cacheDayAndDrainQueue("rep-1", "d");
      eq(I.enqueue({ id: "c1", payload: { note: "x" } }).queued, 1, "not queued");
    }},
    { name: "a replay of the same capture is a no operation", clause: "idempotency rule 1", run: () => {
      I.cacheDayAndDrainQueue("rep-1", "d");
      I.enqueue({ id: "c2", payload: {} });
      eq(I.enqueue({ id: "c2", payload: {} }).duplicate, true, "a replay created a second item");
    }},
  ],

  // ----------------------------------------------------------------- visit
  "R4.1.a": [
    { name: "a capture belongs to a visit", clause: "S6.2.1", run: () => {
      eq(I.startCapture("v1", "after").visitId, "v1", "visit binding");
      throws(() => I.startCapture("", "after"), "a capture with no visit was allowed");
    }},
    { name: "recording during the visit records the consent flag", clause: "S6.2.1", run: () => {
      eq(I.startCapture("v1", "during-with-consent").consent, "during-with-consent", "consent");
    }},
  ],
  "C7.a": [
    { name: "the five states and the happy path", clause: "S6.4.2", run: () => {
      let s: I.TurnState = "idle";
      s = I.reduceTurn(s, "TAP"); eq(s, "listening", "tap");
      s = I.reduceTurn(s, "SILENCE"); eq(s, "thinking", "silence");
      s = I.reduceTurn(s, "INTENT_OK"); eq(s, "speaking", "intent");
      s = I.reduceTurn(s, "AUDIO_ENDED"); eq(s, "idle", "audio ended");
    }},
    { name: "the microphone may reopen only after the audio ended event", clause: "S6.4.2", run: () => {
      ok(!I.micMayOpen("speaking"), "microphone could open while speaking");
      ok(!I.micMayOpen("thinking"), "microphone could open while thinking");
      ok(I.micMayOpen(I.reduceTurn("speaking", "AUDIO_ENDED")), "microphone did not reopen after audio ended");
    }},
    { name: "an external action routes through confirm, never straight to speaking", clause: "S11.6", run: () => {
      eq(I.reduceTurn("thinking", "NEEDS_CONFIRM"), "confirm", "confirm state");
      eq(I.reduceTurn("confirm", "REJECT"), "idle", "reject");
    }},
    { name: "barge in returns to listening with the loop intact", clause: "S6.4.2", run: () => {
      eq(I.reduceTurn("speaking", "BARGE_IN"), "listening", "barge in");
    }},
    { name: "the silence windows are the named constants", clause: "S6.4.2", run: () => {
      eq(I.SILENCE_COMPLETE_MS, 800, "complete phrase window");
      eq(I.SILENCE_INCOMPLETE_MS, 1500, "incomplete phrase window");
    }},
  ],
  "R4.2.a": [
    { name: "partials stream and the final transcript is the accumulation", clause: "S6.2.1", run: () => {
      const seen: string[] = [];
      const full = I.streamTranscript({ visitId: "v" }, ["bon", "jour"], (t) => seen.push(t));
      eq(seen, ["bon", "bonjour"], "partials did not stream incrementally");
      eq(full, "bonjour", "final transcript");
    }},
    { name: "an empty transcription is an error, never a simulated one", clause: "S6.2.1", run: () => {
      throws(() => I.streamTranscript({ visitId: "v" }, [], () => {}),
        "an empty transcription was accepted as a transcript");
    }},
  ],
  "R4.3.a": [
    { name: "the note is emitted in the locked ProClient field order", clause: "S6.2.1", run: () => {
      const note = I.extractNote("Rencontre M Dupont, acheteur. Gamme cle dynamometrique.",
        { accountId: "a1", accountName: "Quincaillerie", today: "2026-07-02" });
      const keys = Object.keys(note).filter((k) => k !== "provenance");
      eq(keys, [...I.NOTE_FIELD_ORDER], "field order");
    }},
    { name: "the note closes with a relance carrying a channel and a delay", clause: "S6.2.1", run: () => {
      const note = I.extractNote("Rencontre M Dupont, acheteur.",
        { accountId: "a1", accountName: "Q", today: "2026-07-02" });
      ok(["email", "telephone", "visite"].includes(note.relance.canal), "relance channel");
      ok(note.relance.delaiJours > 0, "relance delay");
    }},
    { name: "what was not said stays empty rather than being invented", clause: "S6.2.1, S11.6", run: () => {
      const note = I.extractNote("Rencontre M Dupont, acheteur.",
        { accountId: "a1", accountName: "Q", today: "2026-07-02" });
      eq(note.valeurEstimee, null, "a value was invented");
      eq(note.gammesEtProduitsDiscutes, [], "products were invented");
    }},
  ],
  "R4.5.a": [
    { name: "a spoken reference resolves to a catalogue code", clause: "S6.2.2", run: () => {
      const r = I.resolveReferences(["Cle dynamometrique"], { "cle dynamometrique": "606/12" });
      eq(r[0]!.code, "606/12", "resolution");
    }},
    { name: "an unknown reference resolves to null, never to a guess", clause: "S11.6", run: () => {
      eq(I.resolveReferences(["objet inconnu"], {})[0]!.code, null, "an unknown reference was guessed");
    }},
  ],
  "R4.6.a": [
    { name: "account fields carry provenance back to a book row", clause: "S6.2.2", run: () => {
      const note = I.extractNote("Rencontre X.", { accountId: "a", accountName: "Compte a", today: "d" });
      const g = I.groundAccountFields(note, [acct("a", "A", 0)]);
      eq(g.provenance["compte"], "book:a", "provenance");
    }},
    { name: "an account absent from the book is emptied, not asserted", clause: "S11.6", run: () => {
      const note = I.extractNote("Rencontre X.", { accountId: "z", accountName: "Inconnu", today: "d" });
      const g = I.groundAccountFields(note, []);
      eq(g.compte, "", "an unknown account was asserted");
    }},
  ],
  "R4.4.a": [
    { name: "a grounded note passes", clause: "S11.6", run: () => {
      const note = I.extractNote("Rencontre X. Gamme cliquet.",
        { accountId: "a", accountName: "Compte a", today: "d" });
      ok(I.verifyGrounding(note, ["cliquet"]).ok, "a grounded note was rejected");
    }},
    { name: "an ungrounded product fails closed and is named", clause: "S11.6", run: () => {
      const note = I.extractNote("Rencontre X. Gamme inventee.",
        { accountId: "a", accountName: "Compte a", today: "d" });
      const r = I.verifyGrounding(note, ["cliquet"]);
      ok(!r.ok, "an ungrounded claim passed");
      ok(r.ungrounded.includes("inventee"), "the ungrounded field was not named");
    }},
  ],
  "R4.7.a": [
    { name: "the note is persisted to SharePoint in phase one", clause: "S6.2.3", run: () => {
      const note = I.extractNote("Rencontre X.", { accountId: "a", accountName: "A", today: "d" });
      eq(I.persistNote("rep-1", note).store, "sharepoint", "holding pattern");
    }},
    { name: "a reordered note is refused at the boundary", clause: "S6.2.1", run: () => {
      const note = I.extractNote("Rencontre X.", { accountId: "a", accountName: "A", today: "d" });
      const { relance, ...rest } = note;
      const scrambled = { relance, ...rest } as unknown as I.VisitNote;
      throws(() => I.persistNote("rep-1", scrambled), "a reordered note was persisted");
    }},
  ],
  "R5.3.a": [
    { name: "clean French passes", clause: "S11.1", run: () => {
      I.assertFrenchCopyRule("Bonjour, suite a notre visite de ce jour.");
    }},
    { name: "a hyphen, an en dash, an em dash or a pipe fails", clause: "S11.1", run: () => {
      for (const c of ["-", "–", "—", "|"]) {
        throws(() => I.assertFrenchCopyRule(`texte ${c} suite`), `character ${c} was allowed`);
      }
    }},
  ],
  "R5.1.a": [
    { name: "a draft is created and is never sent", clause: "S6.2.2, S11.6", run: () => {
      const d = I.createMailDraft("rep-1", { to: "client@x.fr", body: "Bonjour, suite a notre visite." });
      eq(d.sent, false, "a draft reported itself sent");
    }},
    { name: "the copy rule is enforced at the draft boundary", clause: "S11.1", run: () => {
      throws(() => I.createMailDraft("rep-1", { to: "c@x.fr", body: "suite - visite" }),
        "a dash reached a draft");
    }},
  ],
  "R5.2.a": [
    { name: "an approval id is issued and binds to the payload", clause: "S11.6", run: () => {
      const action: I.ActionEnvelope = { intent: "service_memo", body: "memo", requiresApproval: true };
      const id = I.issueApproval("rep-1", action);
      ok(id.startsWith("apr:"), "no approval id");
      ok(!!I.approvalHash(id), "approval not bound to a payload hash");
    }},
    { name: "two different payloads never share an approval", clause: "S11.6", run: () => {
      const a = I.issueApproval("rep-1", { intent: "task", body: "a", requiresApproval: true });
      const b = I.issueApproval("rep-1", { intent: "task", body: "b", requiresApproval: true });
      ok(a !== b, "two payloads shared an approval id");
    }},
  ],

  // -------------------------------------------------------------- followup
  "R7.1": [
    { name: "a memo is built with no intermediate question", clause: "S6.4.1", run: () => {
      const m = I.buildServiceMemo("Merci de rappeler le client", "a1");
      eq(m.intent, "service_memo", "intent"); eq(m.accountId, "a1", "account");
    }},
    { name: "an empty memo is refused", clause: "S6.4.1", run: () => {
      throws(() => I.buildServiceMemo("   ", "a1"), "an empty memo was built");
    }},
  ],
  "R7.2": [
    { name: "an order utterance routes to the order intent", clause: "S10.2", run: () => {
      eq(I.routeIntent("ou en est la livraison de la commande"), "order_status", "order routing");
    }},
    { name: "unrecognised speech routes to unresolved, never to a guess", clause: "S6.4.1, S11.6", run: () => {
      eq(I.routeIntent("xyzzy"), "unresolved", "an unknown intent was guessed");
    }},
    { name: "a service utterance routes to customer service", clause: "S10.2", run: () => {
      eq(I.routeIntent("memo pour le service client"), "service_memo", "service routing");
    }},
  ],
  "R7.3": [
    { name: "the outbound service refuses a payload with no approval id", clause: "S11.6, design section 10", run: () => {
      throws(() => I.execute({ intent: "service_memo", body: "x", requiresApproval: true }),
        "an unapproved payload executed");
    }},
    { name: "an approval for a different payload is refused", clause: "S11.6", run: () => {
      const id = I.issueApproval("rep-1", { intent: "service_memo", body: "original", requiresApproval: true });
      throws(() => I.execute({ intent: "service_memo", body: "tampered", requiresApproval: true, approvalId: id }),
        "a tampered payload executed under a valid approval");
    }},
    { name: "the matching approval executes", clause: "S11.6", run: () => {
      const action: I.ActionEnvelope = { intent: "service_memo", body: "memo", requiresApproval: true };
      const id = I.issueApproval("rep-1", action);
      eq(I.execute({ ...action, approvalId: id }).sent, true, "an approved payload did not execute");
    }},
  ],
  "R6.1": [
    { name: "status is scoped to the calling representative", clause: "E1, S14.1", run: () => {
      const all = [{ repId: "rep-1", id: "o1", state: "expediee" }, { repId: "rep-2", id: "o2", state: "en cours" }];
      eq(I.portfolioOrderStatus("rep-1", all).map((o) => o.id), ["o1"], "portfolio scoping");
    }},
  ],
  "R6.2": [
    { name: "orders come from ProClient through the read only adapter", clause: "E3, S12.4", run: () => {
      const all = [{ repId: "rep-1", id: "o1", state: "expediee" }];
      eq(I.fetchOrders("rep-1", all).length, 1, "fetch");
    }},
  ],
  "R6.4": [
    { name: "a price, a stock claim or a delivery promise is refused", clause: "S4.4", run: () => {
      throws(() => I.assertNoCommitment("le prix est de 120 euros"), "a price was spoken");
      throws(() => I.assertNoCommitment("c'est en stock"), "a stock claim was spoken");
      throws(() => I.assertNoCommitment("livraison le 12"), "a delivery promise was spoken");
    }},
    { name: "a factual status without a commitment passes", clause: "S4.4", run: () => {
      I.assertNoCommitment("la commande figure comme expediee dans ProClient");
    }},
  ],
  "R8.1.a": [
    { name: "the client email reuses the draft path and is never sent", clause: "S6.4.1", run: () => {
      eq(I.createMailDraft("rep-1", { to: "c@x.fr", body: "Bonjour." }).sent, false, "sent");
    }},
  ],
  "R9.1": [
    { name: "dans 3 jours resolves to three days out, digits only today", clause: "S6.4.1", run: () => {
      // The name used to say "dans trois jours" while the fixture rewrote trois
      // to 3 before calling, so it never tested the spelled out form. The
      // implementation matches /^dans (\d+) jours?$/ and throws on the word.
      const d = I.inferFrenchDueDate("dans trois jours".replace("trois", "3"), TODAY);
      eq(d.toISOString().slice(0, 10), "2026-07-05", "relative days");
    }},
    { name: "fin de semaine resolves to the coming Friday", clause: "S6.4.1", run: () => {
      const d = I.inferFrenchDueDate("fin de semaine", TODAY); // 2 July 2026 is a Thursday
      eq(d.getUTCDay(), 5, "fin de semaine is not a Friday");
    }},
    { name: "an unrecognised expression throws rather than guessing a date", clause: "S11.6", run: () => {
      throws(() => I.inferFrenchDueDate("un de ces jours", TODAY), "a date was guessed");
    }},
  ],
  "R9.2": [
    { name: "the task lands in Microsoft 365, not in a local store", clause: "S6.1.2", run: () => {
      eq(I.createTask("rep-1", { title: "Relancer", dueAt: TODAY }).store, "m365", "store");
    }},
  ],
  "R10.1.a": [
    { name: "the appointment lands in Microsoft 365", clause: "S6.4.1, S6.1.2", run: () => {
      eq(I.createAppointment("rep-1", { subject: "Visite", startsAt: TODAY }).store, "m365", "store");
    }},
  ],
  "R12.1.a": [
    { name: "an unresolvable request becomes a follow up task", clause: "S6.4.1", run: () => {
      const e = I.fallbackToTask("quelque chose d'obscur");
      eq(e.intent, "task", "fallback intent");
      ok(e.body.includes("obscur"), "the original request was lost");
    }},
  ],
  "X7.a": [
    { name: "an audit row records the approval and the payload hash", clause: "S14.1", run: () => {
      const before = I.readAudit().length;
      I.writeAuditRow({ actor: "rep-1", action: "service_memo", approvalId: "apr:x",
        payloadHash: "h", outcome: "sent" });
      eq(I.readAudit().length - before, 1, "no audit row written");
    }},
    { name: "a row without an approval is refused, because it is not evidence", clause: "S11.6, S14.1", run: () => {
      throws(() => I.writeAuditRow({ actor: "a", action: "x", approvalId: "",
        payloadHash: "", outcome: "sent" }), "an unevidenced audit row was written");
    }},
  ],

  // ----------------------------------------------------------------- cross
  "X3.a": [
    { name: "the French locale is installed", clause: "S11.1", run: () => {
      eq(I.installFrenchLocale().locale, "fr-FR", "locale");
    }},
  ],
  "X6.a": [
    { name: "an onboarding page is produced per representative", clause: "S19.5", run: () => {
      ok(I.renderOnePager({ repId: "o1", upn: "sebastien@beta.fr" }).includes("sebastien@beta.fr"),
        "the page does not name the representative");
    }},
  ],

  // =========================================== reinstated by the proposal ===
  "R13.1": [
    { name: "only promotions live today are returned", clause: "P6", run: () => {
      const promos = [
        { ref: "a", from: "2026-07-01", to: "2026-07-31" },
        { ref: "b", from: "2026-01-01", to: "2026-01-31" },
      ];
      eq(I.activePromotions(TODAY, promos).map((p) => p.ref), ["a"], "expired promotion returned");
    }},
  ],
  "R13.2": [
    { name: "the family filter selects only that family", clause: "P6", run: () => {
      const refs = [
        { ref: "1", family: "cliquets", designation: "x" },
        { ref: "2", family: "cles", designation: "y" },
      ];
      eq(I.filterByFamily("cliquets", refs).map((r) => r.ref), ["1"], "family filter");
    }},
    { name: "a blank family is refused rather than returning everything", clause: "P6", run: () => {
      throws(() => I.filterByFamily("  ", []), "a blank filter returned the catalogue");
    }},
    { name: "the deck's fifty seven families is pinned in code", clause: "P6", run: () => {
      eq(I.PRODUCT_FAMILIES, 57, "family count drifted from the proposal");
      eq(I.CATALOGUE_REFERENCES, 16000, "reference count drifted from the proposal");
    }},
  ],
  "R13.3": [
    { name: "a known competitor reference resolves to a Beta reference", clause: "P7", run: () => {
      const e = I.findEquivalent("J.161", "Facom");
      ok(e !== null && e.betaRef === "606/12", "equivalence not found");
    }},
    { name: "an unknown reference returns null, never a guess", clause: "P7, S11.6", run: () => {
      eq(I.findEquivalent("inconnu", "Wera"), null, "an equivalence was invented");
    }},
  ],
  "R13.4": [
    { name: "coverage is reported with its gaps named", clause: "P7", run: () => {
      const r = I.coverageReport("Wera");
      ok(r.gaps.length > 0, "the Wera gap the deck names is not reported");
      ok(r.total >= r.covered, "coverage arithmetic");
    }},
  ],

  "R14.1": [
    { name: "an account with no visit this year is flagged as a challenge", clause: "P7", run: () => {
      ok(I.probableChallenges(acct("a", "A", 0), []).some((c) => c.includes("sans visite")),
        "an unvisited account raised no challenge");
    }},
  ],
  "R14.2": [
    { name: "exactly three discovery questions, as the deck promises", clause: "P7", run: () => {
      eq(I.discoveryQuestions(acct("a", "A", 0)).length, 3, "question count");
    }},
  ],
  "R14.3": [
    { name: "two upsell paths, and never one the customer already buys", clause: "P7", run: () => {
      const paths = I.upsellPaths(acct("a", "A", 0), [{ family: "equipement de protection", amount: 1 }]);
      eq(paths.length, 2, "upsell count");
      ok(!paths.includes("equipement de protection"), "an already bought family was upsold");
    }},
  ],
  "R14.4": [
    { name: "the Facom angle is the ownership argument the deck makes", clause: "P7, S6.3.2", run: () => {
      ok(I.differentiationAngle("Facom").includes("americain"), "the sovereignty angle is missing");
    }},
  ],
  "R14.5": [
    { name: "a brief inside the one minute budget assembles", clause: "P7", run: () => {
      const parts = { challenges: ["x"], questions: ["a", "b", "c"], upsells: ["u1", "u2"], angle: "z" };
      eq(I.assembleBrief(parts, 60000, 41000).elapsedMs, 41000, "brief did not assemble");
    }},
    { name: "a brief over one minute fails rather than shipping late", clause: "P7", run: () => {
      const parts = { challenges: ["x"], questions: ["a", "b", "c"], upsells: ["u1", "u2"], angle: "z" };
      throws(() => I.assembleBrief(parts, 60000, 61000), "a late brief was accepted");
    }},
    { name: "the shape the deck promised is enforced, three questions and two paths", clause: "P7", run: () => {
      throws(() => I.assembleBrief(
        { challenges: [], questions: ["a", "b"], upsells: ["u1", "u2"], angle: "z" }, 60000, 10),
        "a brief with two questions was accepted");
    }},
  ],

  // ============================== the decisive first workstream, P8 and P11
  "R15.1": [
    { name: "a write is refused while the connector is unaccepted", clause: "P8, S12.4", run: () => {
      const note = I.extractNote("Rencontre X.", { accountId: "a", accountName: "A", today: "d" });
      const id = I.issueApproval("rep-1", { intent: "task", body: "n", requiresApproval: true });
      throws(() => I.writeNote(note, id, "in-acceptance"), "a write landed before acceptance");
    }},
    { name: "an accepted connector writes, but only behind a real approval", clause: "P8, S11.6", run: () => {
      const note = I.extractNote("Rencontre X.", { accountId: "a", accountName: "A", today: "d" });
      const id = I.issueApproval("rep-1", { intent: "task", body: "n2", requiresApproval: true });
      eq(I.writeNote(note, id, "accepted").store, "proclient", "accepted write");
      throws(() => I.writeNote(note, "apr:forged", "accepted"), "a forged approval wrote to the CRM");
    }},
  ],
  "R15.2": [
    { name: "the fallback records why the connector was not used", clause: "P8, P11", run: () => {
      const note = I.extractNote("Rencontre X.", { accountId: "a", accountName: "A", today: "d" });
      eq(I.fallbackToSharePoint(note, "connector in acceptance").store, "sharepoint", "fallback store");
      throws(() => I.fallbackToSharePoint(note, "  "), "an unexplained fallback was accepted");
    }},
  ],

  // ================================================= the rest of the estate
  "R16.1": [
    { name: "a session without multi factor authentication is refused", clause: "P9", run: () => {
      throws(() => I.requireMfa({ amr: "pwd" }), "a single factor session was accepted");
      I.requireMfa({ amr: "pwd,mfa" });
    }},
  ],
  "R17.1": [
    { name: "Power BI extracts are read only", clause: "P8, P10", run: () => {
      eq(I.fetchExtract("ventes", "read").name, "ventes", "read");
      throws(() => I.fetchExtract("ventes", "write"), "a write against Power BI was allowed");
    }},
  ],
  "R19.1": [
    { name: "SAP is reached by API or structured extract, as scoped in framing", clause: "P8", run: () => {
      eq(I.fetchMasterData("product", "extract").via, "extract", "extract path");
      eq(I.fetchMasterData("order", "api").via, "api", "api path");
    }},
  ],

  // ================================================ security and compliance
  "R20.1": [
    { name: "a channel without transport encryption is refused", clause: "P9", run: () => {
      throws(() => I.assertEncryption({ tls: false, atRest: true }), "plaintext transport accepted");
    }},
    { name: "a store without encryption at rest is refused", clause: "P9", run: () => {
      throws(() => I.assertEncryption({ tls: true, atRest: false }), "unencrypted storage accepted");
    }},
  ],
  "R21.1": [
    { name: "production data may not reach a test environment", clause: "P9", run: () => {
      throws(() => I.assertEnvironmentSeparation("test", "production"),
        "production data reached test");
      I.assertEnvironmentSeparation("prod", "production");
    }},
  ],
  "R23.1": [
    { name: "production access without a penetration test is refused", clause: "P9", run: () => {
      throws(() => I.penTestGate(null), "production access granted with no test");
      throws(() => I.penTestGate({ passed: false, date: "2026-08-20" }), "a failed test opened access");
      I.penTestGate({ passed: true, date: "2026-08-20" });
    }},
  ],
  "R24.1": [
    { name: "a purpose absent from the register is refused", clause: "P9, P10", run: () => {
      throws(() => I.dpiaRecord("profilage non declare", ["visite", "relance"]),
        "an unregistered purpose was processed");
      I.dpiaRecord("visite", ["visite", "relance"]);
    }},
  ],

  // ============================================================ the basket
  "R25.6": [
    { name: "an indicator with no baseline cannot be reported", clause: "P12", run: () => {
      const store = I.newBaselineStore();
      throws(() => I.followUpDelay([], store), "an indicator reported with no baseline");
      I.captureBaseline("followUpDelay", 0, store);
      I.followUpDelay([], store);
    }},
    { name: "the store is injectable, so concurrent siblings cannot race", clause: "P12, rule 1", run: () => {
      const a = I.newBaselineStore(), b = I.newBaselineStore();
      I.captureBaseline("netSellingTime", 1, a);
      throws(() => I.netSellingTime([], b), "one gate's baseline leaked into another's store");
    }},
  ],
  "R25.1": [
    { name: "qualified appointments per representative per day", clause: "P12", run: () => {
      const store = I.newBaselineStore();
      I.captureBaseline("qualifiedAppointments", 1.5, store);
      const visits = [
        { repId: "rep-1", qualified: true }, { repId: "rep-1", qualified: true },
        { repId: "rep-2", qualified: true }, { repId: "rep-1", qualified: false },
      ];
      eq(I.qualifiedAppointments(visits, "rep-1", 1, store), 2, "rate");
    }},
    { name: "a zero day window is refused rather than dividing by zero", clause: "P12", run: () => {
      const store = I.newBaselineStore();
      I.captureBaseline("qualifiedAppointments", 1.5, store);
      throws(() => I.qualifiedAppointments([], "rep-1", 0, store), "divided by a zero window");
    }},
  ],
  "R25.2": [
    { name: "net selling time is the hours actually in front of the customer", clause: "P12", run: () => {
      const store = I.newBaselineStore();
      I.captureBaseline("netSellingTime", 2, store);
      eq(I.netSellingTime([{ minutesWithCustomer: 90 }, { minutesWithCustomer: 30 }], store), 2, "hours");
    }},
  ],
  "R25.3": [
    { name: "admin hours saved is measured against the captured baseline", clause: "P12", run: () => {
      const store = I.newBaselineStore();
      I.captureBaseline("adminHoursSaved", 10, store);
      eq(I.adminHoursSaved(10, 6, store), 4, "saving");
    }},
  ],
  "R25.4": [
    { name: "the share of notes landing in ProClient without retyping", clause: "P12", run: () => {
      const store = I.newBaselineStore();
      I.captureBaseline("notesWithoutRetyping", 0, store);
      eq(I.notesWithoutRetyping([{ store: "proclient" }, { store: "sharepoint" }], store), 0.5, "share");
    }},
  ],
  "R25.5": [
    { name: "average days between the visit and the follow up", clause: "P12", run: () => {
      const store = I.newBaselineStore();
      I.captureBaseline("followUpDelay", 5, store);
      eq(I.followUpDelay([{ visitAt: "2026-07-01", followUpAt: "2026-07-03" }], store), 2, "delay");
    }},
  ],

  // ============================================== reversibility and delivery
  "R25.7": [
    { name: "a fresh store starts empty", clause: "derived, rule 1", run: () => {
      throws(() => I.adminHoursSaved(1, 0, I.newBaselineStore()), "a fresh store already held a baseline");
    }},
    { name: "two stores are independent", clause: "derived, rule 3", run: () => {
      const a = I.newBaselineStore(), b = I.newBaselineStore();
      I.captureBaseline("adminHoursSaved", 1, a);
      eq(I.adminHoursSaved(3, 1, a), 2, "store a");
      throws(() => I.adminHoursSaved(3, 1, b), "store b saw store a's baseline");
    }},
  ],
  "R29.1": [
    { name: "usage accumulates against the subsidiary ledger", clause: "P14", run: () => {
      const store = I.newMeterStore();
      I.meterInference("FR", { tokensIn: 100, tokensOut: 10 }, store);
      const l = I.meterInference("FR", { tokensIn: 100, tokensOut: 10 }, store);
      eq([l.tokensIn, l.tokensOut, l.calls], [200, 20, 2], "ledger");
    }},
    { name: "a negative token count is refused rather than credited", clause: "P14", run: () => {
      throws(() => I.meterInference("FR", { tokensIn: -1, tokensOut: 0 }, I.newMeterStore()),
        "a negative usage was metered");
    }},
    { name: "subsidiaries are metered separately, which is what per subsidiary pricing needs", clause: "P14", run: () => {
      const store = I.newMeterStore();
      I.meterInference("FR", { tokensIn: 100, tokensOut: 0 }, store);
      I.meterInference("ES", { tokensIn: 5, tokensOut: 0 }, store);
      eq(I.usageReport("ES", "2026Q3", store).tokensIn, 5, "cross subsidiary leak");
    }},
  ],
  "R29.2": [
    { name: "a fresh meter store starts empty", clause: "derived, rule 1", run: () => {
      throws(() => I.usageReport("FR", "2026Q3", I.newMeterStore()), "a fresh store already held usage");
    }},
  ],
  "R29.3": [
    { name: "spend under the cap is returned", clause: "P14", run: () => {
      const spend = I.enforceMonthlyCap(
        { tokensIn: 1_000_000, tokensOut: 100_000, calls: 1 }, { inPerM: 5, outPerM: 25 }, 100);
      eq(spend, 7.5, "spend arithmetic");
    }},
    { name: "spend over the cap throws rather than billing quietly", clause: "P14", run: () => {
      throws(() => I.enforceMonthlyCap(
        { tokensIn: 100_000_000, tokensOut: 0, calls: 1 }, { inPerM: 5, outPerM: 25 }, 100),
        "the agreed monthly cap was exceeded without objection");
    }},
  ],
  "R30.1": [
    { name: "the quarterly report is built from the ledger", clause: "P14", run: () => {
      const store = I.newMeterStore();
      I.meterInference("FR", { tokensIn: 10, tokensOut: 2 }, store);
      const r = I.usageReport("FR", "2026Q3", store);
      eq([r.calls, r.tokensIn, r.tokensOut], [1, 10, 2], "report");
    }},
    { name: "a report with no ledger behind it is refused", clause: "P14", run: () => {
      throws(() => I.usageReport("IT", "2026Q3", I.newMeterStore()), "a report was invented");
    }},
  ],
  "R31.1": [
    { name: "a subsidiary is sized by its sales force", clause: "P14", run: () => {
      eq(I.subsidiaryProfile({ name: "Iberia", reps: 8, region: "ES", runsCockpitOnly: false }).seats, 8,
        "seat count");
    }},
    { name: "an agent based market takes the cockpit alone, which is one seat", clause: "P14, P15", run: () => {
      eq(I.subsidiaryProfile({ name: "Italia", reps: 20, region: "IT", runsCockpitOnly: true }).seats, 1,
        "cockpit only sizing");
    }},
    { name: "a subsidiary with no sales force size cannot be priced", clause: "P14", run: () => {
      throws(() => I.subsidiaryProfile({ name: "X", reps: 0, region: "X", runsCockpitOnly: false }),
        "an unsized subsidiary was priced");
    }},
  ],
  "R26.1": [
    { name: "every store is exported in an open format", clause: "P15", run: () => {
      const out = I.exportAll({ notes: [{ a: 1 }], plans: [] });
      ok("notes.json" in out && "plans.json" in out, "a store was not exported");
      JSON.parse(out["notes.json"]!);
    }},
  ],
  "R28.1": [
    { name: "acceptance against no criteria is refused", clause: "P15", run: () => {
      throws(() => I.acceptanceRecord("sprint-1", []), "an unqualified sign off was recorded");
    }},
    { name: "an unmet criterion blocks acceptance and is named", clause: "P13, P15", run: () => {
      throws(() => I.acceptanceRecord("sprint-1", [{ name: "connector", met: false }]),
        "a milestone with an unmet criterion was accepted");
      eq(I.acceptanceRecord("sprint-1", [{ name: "connector", met: true }]).accepted, true, "accepted");
    }},
  ],

  "R11.1.a": [
    { name: "a harness proving ten times the acceptance bar passes", clause: "E1, rule 2", run: () => {
      I.assertConcurrency(10, 100);
    }},
    { name: "a harness sized to the acceptance bar alone fails", clause: "rule 2, scalability", run: () => {
      throws(() => I.assertConcurrency(10, 10), "a ten user harness was accepted as proof");
    }},
  ],
};

export const assertionCount = () =>
  Object.values(GATES).reduce((n, a) => n + a.length, 0);
