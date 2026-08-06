/**
 * Validation against the corpus, not against ourselves.
 *
 * The gate proves each function behaves as its requirement says. This proves
 * the system reproduces figures the SOURCES state, computed from the sponsor's
 * own client book. If the cadence model is wrong, these numbers will not come
 * out, and no amount of internal consistency would have told us.
 *
 * Every expected value below is quoted from S3.4 and carries the quotation.
 */
import {
  REQUIRED_VISITS, cadenceDebt, rankByDebt, complianceByClass,
  takeDayCandidates, computeSlack,
  heldKarpOrder, tourCost, assertFixedStopsHeld,
  dedupeAgainstBook,
  inferFrenchDueDate, assertFrenchCopyRule,
  windowText,
  assertLeastPrivilege, requireConditionalAccess, offboard, assertActive,
  applyRecipientLock,
  assertNoteDocument,
  extractNote,
  type Account,
} from "../packages/core/src/domain.js";

/** S3.4 four qualified contacts minimum per day, the floor the planner takes. */
const QUALIFIED_CONTACT_FLOOR = 4;
const VISITS_PER_YEAR = REQUIRED_VISITS;

let pass = 0, fail = 0;
const results: string[] = [];

function check(name: string, source: string, got: unknown, want: unknown): void {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  results.push(`${ok ? "PASS" : "FAIL"}  ${name}\n      source ${source}\n      got ${JSON.stringify(got)}  want ${JSON.stringify(want)}`);
}

function refuses(name: string, source: string, fn: () => unknown): void {
  try { fn(); fail++; results.push(`FAIL  ${name}\n      source ${source}\n      it returned instead of refusing`); }
  catch { pass++; results.push(`PASS  ${name}\n      source ${source}`); }
}

/** Build a book matching a sector's stated composition. */
// The domain's Account shape, klass and visitsYtd. Using the domain's own field
// names matters: an earlier version of this file invented `class` and
// `visitsThisYear`, so every arithmetic check below passed while cadenceDebt
// was reading undefined and returning NaN.
const acct = (repId: string, id: string, klass: "A" | "B" | "C", visitsYtd = 0) =>
  ({ id, repId, name: id, klass, visitsYtd } as unknown as Account);

const book = (repId: string, a: number, b: number, c: number): Account[] => [
  ...Array.from({ length: a }, (_, i) => acct(repId, `${repId}-a${i}`, "A")),
  ...Array.from({ length: b }, (_, i) => acct(repId, `${repId}-b${i}`, "B")),
  ...Array.from({ length: c }, (_, i) => acct(repId, `${repId}-c${i}`, "C")),
];

// Computed through the domain, so the figure below proves the domain and not
// this file's own arithmetic.
const visitsPerYear = (bk: Account[]) =>
  bk.reduce((n, x) => n + VISITS_PER_YEAR[(x as unknown as { klass: "A" | "B" | "C" }).klass], 0);

// ---------------------------------------------------------------- S3.4, cadence
// "sixty three active clients, twenty eight A, twelve B and twenty three C,
//  requiring four hundred two visits per year, or about one hundred one days"
const carlini = book("carlini", 28, 12, 23);
check("Carlini book size", "S3.4 sixty three active clients", carlini.length, 63);
check("Carlini visits per year", "S3.4 four hundred two visits per year", visitsPerYear(carlini), 402);
check("Carlini days at the floor", "S3.4 about one hundred one days at four visits per day",
  Math.round(visitsPerYear(carlini) / QUALIFIED_CONTACT_FLOOR), 101);

// "eighty active clients, twenty nine A, thirteen B and thirty eight C,
//  requiring four hundred forty seven visits per year, or about one hundred twelve days"
const guine = book("guine", 29, 13, 38);
check("Guine book size", "S3.4 eighty active clients", guine.length, 80);
check("Guine visits per year", "S3.4 four hundred forty seven visits per year", visitsPerYear(guine), 447);
check("Guine days at the floor", "S3.4 about one hundred twelve days",
  Math.round(visitsPerYear(guine) / QUALIFIED_CONTACT_FLOOR), 112);

check("class rates", "S3.4 eleven for A, four for B, two for C", VISITS_PER_YEAR, { A: 11, B: 4, C: 2 });

// -------------------------------------------------------- S6.1.3, late accounts first
const mid = new Date(Date.UTC(2026, 6, 2));
const mixed: Account[] = [acct("r", "seen", "A", 9), acct("r", "late", "A", 0)];
check("late accounts surface first", "S6.1.3 flags late accounts first",
  rankByDebt(mixed, mid).map((a) => a.id), ["late", "seen"]);
check("an over serviced account carries negative debt", "S3.4",
  cadenceDebt(acct("r", "x", "C", 5), mid) < 0, true);
check("compliance is reported per class", "S6.1.3 reports cadence compliance per class per month",
  complianceByClass([{ klass: "A", month: "2026-07" }], "2026-07").map((r) => r.klass), ["A", "B", "C"]);

// ------------------------------------------------------------- S3.4, the day floor
check("the day is taken at four", "S3.4 four qualified contacts minimum per day",
  takeDayCandidates(rankByDebt(carlini, mid), QUALIFIED_CONTACT_FLOOR).length, 4);
check("slack is what injection spends", "R2.3",
  computeSlack(
    [{ id: "s1", kind: "client", dwellMinutes: 45 }, { id: "s2", kind: "client", dwellMinutes: 45 }] as never,
    { workdayMinutes: 480 } as never, 120), 270);

// ------------------------------------------------------ WK:214 and WK:217, routing
const m = [[0, 10, 20], [10, 0, 15], [20, 15, 0]];
check("an exact tour is returned for a real day", "E1 geographic route optimisation",
  heldKarpOrder(m).length, 3);
check("the closed tour costs the drive home", "WK:214 the representative has to get back home",
  tourCost(m, [0, 1, 2], true) - tourCost(m, [0, 1, 2], false), 20);
refuses("a fixed appointment cannot be moved", "WK:217 was the customer free and did he accept a meeting",
  () => assertFixedStopsHeld(
    [{ id: "fix", fixedAt: "10:00", dwellMinutes: 45 }, { id: "cold", dwellMinutes: 30 }],
    [{ id: "cold", dwellMinutes: 30 }, { id: "fix", fixedAt: "10:00", dwellMinutes: 45 }]));

// ---------------------------------------------- S9.3, a customer is not a prospect
check("an existing customer is not offered as a prospect", "S9.3 deduplication against the client book is mandatory",
  dedupeAgainstBook([{ id: "p1", name: "Technic Pieces Auto" }, { id: "p2", name: "Atelier Neuf" }],
    [{ id: "acc", name: "technic pieces auto" }]).map((p) => p.id), ["p2"]);

// ------------------------------------------------------ S6.4.1, French date inference
const from = new Date(Date.UTC(2026, 7, 6));
check("dans trois jours, spelled out", "S6.4.1 for example end of week or in three days",
  inferFrenchDueDate("dans trois jours", from).toISOString().slice(0, 10), "2026-08-09");
check("dans 3 jours, digits", "S6.4.1", inferFrenchDueDate("dans 3 jours", from).toISOString().slice(0, 10), "2026-08-09");
check("demain", "S6.4.1", inferFrenchDueDate("demain", from).toISOString().slice(0, 10), "2026-08-07");
refuses("an unrecognised phrase throws rather than guessing", "S11.6 nothing is invented",
  () => inferFrenchDueDate("un de ces jours", from));

// ---------------------------------------------------------------- S11.1, the copy rule
refuses("generated French carries no dash", "S11.1 contains no hyphen or dash characters",
  () => assertFrenchCopyRule("Le rendez-vous est confirme"));
check("clean French passes", "S11.1",
  (() => { assertFrenchCopyRule("Le rendez vous est confirme"); return true; })(), true);

// ------------------------------------------------- derived, the extraction window
check("a long transcript is not silently truncated", "derived, the extractor keeps only the prefix",
  windowText("x".repeat(2500), 500, 50).at(-1)!.end, 2500);

// --------------------------------------------- S14.1 and S11.6, the security posture
refuses("Mail.Send is never requested", "vision, requests no permission to send in a representative's name",
  () => assertLeastPrivilege(["User.Read", "Mail.Send"]));
refuses("a session without multi factor is refused", "S14.1 Conditional Access",
  () => requireConditionalAccess({ mfa: false, compliantDevice: true, managedApp: true, location: "FR" }));
offboard("gone", ["t1"]);
refuses("a departed representative is refused, not returned empty", "S14.1 offboarding",
  () => assertActive("gone"));
check("a serving representative is unaffected", "S14.1", assertActive("here"), "here");

// ------------------------------------------------------------- S15.2, recipient lock
check("a demonstration never reaches a real customer", "S15.2 mandatory and automated",
  applyRecipientLock({ to: "client@reel.fr", subject: "s", approvalId: "apr:1" },
    { locked: true, demonstrationAddress: "demo@bartholdi.eu" }).to, "demo@bartholdi.eu");
refuses("an unapproved payload never leaves", "S15.1 every send path proves approval",
  () => applyRecipientLock({ to: "a@b.fr", subject: "s", approvalId: "" },
    { locked: true, demonstrationAddress: "demo@bartholdi.eu" }));

// ------------------------------------------------- S6.2.1 and S11.6, the note contract
refuses("a note out of the locked order is refused", "S6.2.1 the locked ProClient field order",
  () => assertNoteDocument({ tenantId: "fr", visitId: "v", transcript: "t",
    fields: { interlocuteur: "M", compte: "A" }, provenance: { interlocuteur: "b", compte: "b" } }));
refuses("a populated field with no provenance is refused", "S11.6 nothing is invented",
  () => assertNoteDocument({ tenantId: "fr", visitId: "v", transcript: "t",
    fields: { compte: "Garage" }, provenance: {} }));

// ------------------------------------------- S6.2.1, what the visit produces
const note = extractNote(
  "Visite chez Technic Pieces Auto, tres interesse par la gamme freinage, objection sur le prix.",
  { accountId: "a0", accountName: "Technic Pieces Auto", today: "2026-08-06" });
check("the range discussed reaches the note", "S6.2.1 gammes et produits discutes",
  note.gammesEtProduitsDiscutes.some((g: string) => /freinage/i.test(g)), true);
check("the objection reaches the note", "S6.2.1 objections soulevees",
  note.objectionsSoulevees.some((o: string) => /prix/i.test(o)), true);
check("the stated interest is read", "S6.2.1 niveau d'interet", note.niveauDInteret, "eleve");
check("the account comes from the book, not the transcript", "S6.2.1, R4.6", note.compte, "Technic Pieces Auto");

console.log(results.join("\n"));
console.log(`\nCORPUS VALIDATION  ${pass} passed, ${fail} failed, ${pass + fail} checks`);
if (fail > 0) process.exit(1);
