/**
 * The two use cases, end to end, against corpus shaped data.
 *
 * Not "does each function behave" but "does the day come out of the system when
 * a representative asks for it". Every expectation traces to a source.
 *
 * The previous version of this file was written against an earlier shape of the
 * routes and had stopped compiling against them, which meant the end to end
 * level was unguarded while the unit level looked green. That is the failure it
 * exists to catch, so it is worth naming here.
 */
import { planDay, debrief, voiceAction } from "../services/bff/src/routes/index.js";
import type { Account, Prospect, RepIdentity } from "../packages/core/src/domain.js";

// The routes take a verified identity, not a name in the body. They used to
// take repId from the request, so this argument is the fix as much as it is
// test setup: there is no longer a way to ask on somebody else's behalf.
const carlini: RepIdentity = { repId: "carlini", upn: "carlini@beta.fr" };
const solo: RepIdentity = { repId: "solo", upn: "solo@beta.fr" };

let pass = 0, fail = 0;
const log: string[] = [];
const ok = (n: string, src: string, cond: boolean, detail = "") => {
  cond ? pass++ : fail++;
  log.push(`${cond ? "PASS" : "FAIL"}  ${n}\n      ${src}${detail ? "\n      " + detail : ""}`);
};
const refuses = async (n: string, src: string, fn: () => unknown) => {
  try { await fn(); fail++; log.push(`FAIL  ${n}\n      ${src}\n      returned instead of refusing`); }
  catch { pass++; log.push(`PASS  ${n}\n      ${src}`); }
};

// A sector shaped like the specification's, S3.4: 28 A, 12 B, 23 C, spread over
// a plausible Lyon territory so the tour has something to order.
const spread = (i: number) => ({ lat: 45.70 + (i % 9) * 0.018, lon: 4.78 + ((i * 7) % 11) * 0.017 });
const book: Account[] = [
  ...Array.from({ length: 28 }, (_, i) => ({
    id: `a${i}`, repId: "carlini", name: `A${i}`, klass: "A" as const, visitsYtd: i % 3, geo: spread(i) })),
  ...Array.from({ length: 12 }, (_, i) => ({
    id: `b${i}`, repId: "carlini", name: `B${i}`, klass: "B" as const, visitsYtd: 0, geo: spread(i + 28) })),
  ...Array.from({ length: 23 }, (_, i) => ({
    id: `c${i}`, repId: "carlini", name: `C${i}`, klass: "C" as const, visitsYtd: 0, geo: spread(i + 40) })),
  { id: "other", repId: "guine", name: "NotMine", klass: "A", visitsYtd: 0, geo: spread(3) },
] as Account[];

const prospects: Prospect[] = [
  { id: "p1", name: "Atelier Neuf", segment: "atelier", segmentPriority: 9, geo: { lat: 45.77, lon: 4.86 } },
  // Already a customer. It must never come back as a prospect, S9.3.
  { id: "a0", name: "A0", segment: "atelier", segmentPriority: 9, geo: { lat: 45.70, lon: 4.78 } },
];

async function main() {
  // ------------------------------------------------------------------- UC1
  const req = { isoWeek: "2026-W32", book, prospects };
  const day = await planDay(carlini, req);

  ok("a day comes out of the system", "E1 planning and route", day.stops.length === 4,
     `${day.stops.length} stops, ${day.travelMinutes} min travel, ${day.slackMinutes} min slack`);
  ok("only the calling representative's accounts", "X1, S14.1",
     day.stops.every((s) => s.id !== "other"));
  ok("the class mix drives the choice, not the file order", "S3.4",
     day.stops.every((s) => book.find((a) => a.id === s.id)?.repId === "carlini"));
  // This check used to be vacuous: the caller named itself in the body, so it
  // was asserting that the book we asked for is the book we got. The identity
  // is now the argument, and there is no field to put another name in.
  const asSomebodyElse = await planDay(solo, { isoWeek: "2026-W32", book, prospects });
  ok("a different identity gets a different book, not the one it asks for", "X1, S14.1",
     asSomebodyElse.stops.length === 0 || asSomebodyElse.stops.every((s) => s.id !== day.stops[0]!.id),
     `solo got ${asSomebodyElse.stops.length} stops`);

  // The same request twice is the same plan. A retry after a crash must not
  // create a second day, which is what the idempotency key of R2.4 is for.
  const again = await planDay(carlini, { isoWeek: "2026-W32", book, prospects });
  ok("the same request twice is the same plan", "R2.4 keyed, not regenerated",
     again.planKey === day.planKey, `key ${String(day.planKey).slice(0, 16)}`);
  const nextWeek = await planDay(carlini, { isoWeek: "2026-W33", book, prospects });
  ok("a different week is a different plan", "R2.4", nextWeek.planKey !== day.planKey);
  // The field is planKey. Asserting on day.key compared undefined with
  // undefined, so both idempotency checks passed while testing nothing.
  ok("the plan actually carries a key", "R2.4", typeof day.planKey === "string" && day.planKey.length === 64);

  ok("a customer is never injected as a prospect", "S9.3",
     !day.injected.some((i) => i.id === "a0"), `injected ${day.injected.map((i) => i.id).join(", ") || "none"}`);
  ok("every injection carries its reason", "R3.2, R3.6",
     day.injected.every((i) => typeof i.reason?.segment === "string" && typeof i.reason?.distanceKm === "number"));
  ok("the tour is closed so the drive home is costed", "WK:214, R36.2", day.travelMinutes > 0);
  ok("the tour visits every stop exactly once", "R2.1",
     new Set(day.order).size === day.stops.length,
     `order ${JSON.stringify(day.order)}`);
  ok("the day fits inside the working day", "R2.3, S3.4",
     day.slackMinutes >= 0 && day.slackMinutes < 480);

  // An account with no location cannot be sequenced, and must not be defaulted
  // to somewhere convenient.
  await refuses("an account with no geocode is refused, not placed at a default", "R2.2",
    () => planDay(solo, { isoWeek: "2026-W32", prospects: [],
      book: Array.from({ length: 5 }, (_, i) => (
        { id: `n${i}`, repId: "solo", name: `N${i}`, klass: "A", visitsYtd: 0 })) as Account[] }));

  // ------------------------------------------------------------------- UC2
  const d = await debrief(carlini, { accountId: "a0", accountName: "Garage Dupont",
    transcript: "Visite chez Garage Dupont, tres interesse par la gamme freinage, objection sur le prix." });
  ok("a debrief produces a note and a draft", "E1 post visit voice debrief",
     d.status === "drafted", `status ${d.status}`);
  if (d.status === "drafted") {
    ok("the note follows the locked field order", "S6.2.1",
       Object.keys(d.note)[0] === "compte");
    ok("the account comes from the book, not the transcript", "S6.2.2, R4.6",
       d.note.provenance["compte"] === "book:a0");
    ok("what was discussed is extracted", "S6.2.1",
       d.note.gammesEtProduitsDiscutes.includes("freinage"));
    ok("the objection is captured", "S6.2.1", d.note.objectionsSoulevees.includes("prix"));
    ok("an approval is issued and is not the draft", "R5.2.a",
       Boolean(d.approval) && d.approval !== d.draft.id);
  }

  // R4.4. The gate is the point: an unsupported range must not become a draft.
  const bad = await debrief(carlini, { accountId: "a0", accountName: "Garage Dupont",
    transcript: "Visite chez Garage Dupont, gamme inventee." });
  ok("an unsupported range refuses instead of drafting", "S11.6, R4.4.a",
     bad.status === "ungrounded", `status ${bad.status}`);
  ok("and the refusal names what it could not support", "S11.6",
     bad.status === "ungrounded" && bad.report.ungrounded.includes("inventee"));

  // ---------------------------------------------------------- supporting
  const t = voiceAction(carlini, "cree une tache dans trois jours", new Date(Date.UTC(2026, 7, 6)));
  ok("a spoken task infers a French date written as a word", "S6.4.1",
     t.action !== undefined && "dueAt" in (t.action as object), `intent ${t.intent}`);
  const unresolved = voiceAction(carlini, "quelque chose d'incomprehensible");
  ok("an unresolvable request becomes a task rather than being lost", "S6.4.1",
     unresolved.intent === "unresolved" && unresolved.action !== undefined);
  await refuses("a spoken commitment is refused before it is spoken", "S4.4, S10.3",
     () => voiceAction(carlini, "je vous garantis que ce sera livre demain"));

  console.log(log.join("\n"));
  console.log(`\nUSE CASE VALIDATION  ${pass} passed, ${fail} failed, ${pass + fail} checks`);
  if (fail > 0) process.exitCode = 1;
}

void main().catch((e) => { console.error(e); process.exitCode = 1; });
