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
import { readFileSync } from "node:fs";
import type { RepIdentity } from "../packages/core/src/domain.js";
import { Ledger } from "../services/bff/src/ledger/index.js";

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

// The routes take a verified identity, not a name in the body. They used to
// take repId from the request, so this argument is the fix as much as it is
// test setup: there is no longer a way to ask on somebody else's behalf.
const carlini: RepIdentity = { repId: "carlini", upn: "carlini@beta.fr" };
const solo: RepIdentity = { repId: "solo", upn: "solo@beta.fr" };

/**
 * A sector shaped like the specification's, S3.4: 28 A, 12 B, 23 C, spread over
 * a plausible Lyon territory so the tour has something to order.
 *
 * Loaded into the database, not handed to the route. The routes used to accept
 * a book in the request and the application used to carry one in its source;
 * neither is true now, so a test that wants a book has to load one the same way
 * a deployment does.
 */
const spread = (i: number) => ({ lat: 45.70 + (i % 9) * 0.018, lon: 4.78 + ((i * 7) % 11) * 0.017 });
const testBook = [
  ...Array.from({ length: 28 }, (_, i) => ({
    id: `a${i}`, repId: "carlini", name: `A${i}`, klass: "A", visitsYtd: i % 3, geo: spread(i) })),
  ...Array.from({ length: 12 }, (_, i) => ({
    id: `b${i}`, repId: "carlini", name: `B${i}`, klass: "B", visitsYtd: 0, geo: spread(i + 28) })),
  ...Array.from({ length: 23 }, (_, i) => ({
    id: `c${i}`, repId: "carlini", name: `C${i}`, klass: "C", visitsYtd: 0, geo: spread(i + 40) })),
  { id: "other", repId: "guine", name: "NotMine", klass: "A", visitsYtd: 0, geo: spread(3) },
  // An account the specification names as one of Carlini's anchors, S4.1, so
  // the debrief checks run against a real name rather than an invented one.
  { id: "technic", repId: "carlini", name: "Technic Pieces Auto", klass: "A", visitsYtd: 4, geo: spread(5) },
];
const testProspects = [
  { id: "p1", name: "Atelier Neuf", segment: "atelier", segmentPriority: 9, geo: { lat: 45.77, lon: 4.86 } },
  // Already a customer. It must never come back as a prospect, S9.3.
  { id: "a0", name: "A0", segment: "atelier", segmentPriority: 9, geo: { lat: 45.70, lon: 4.78 } },
];

async function main() {
  const url = process.env["LEDGER_TEST_URL"];
  if (!url) {
    console.log("USE CASE VALIDATION  skipped, LEDGER_TEST_URL is not set. Nothing was verified.");
    process.exitCode = 1;
    return;
  }

  // A tenant of this suite's own, so a run cannot read or disturb another's.
  const tenantId = "test-routes";
  process.env["LEDGER_URL"] = url;
  process.env["TENANT_ID"] = tenantId;

  const owner = new Ledger({ url, tenantId });
  await owner.migrate("probe-pw");
  await owner.rawForTest("DELETE FROM account");
  await owner.rawForTest("DELETE FROM prospect");
  await owner.rawForTest("DELETE FROM product");

  // The product master comes from the demonstration extract, which is a file
  // on disk rather than a list inside the application.
  const demo = JSON.parse(readFileSync("data/demo-rhone-alpes-sud-est.json", "utf8")) as {
    products: { ref: string; family?: string }[];
  };
  await owner.importReference({
    accounts: testBook as never, prospects: testProspects as never,
    products: demo.products, source: "test",
  });

  const counts = await owner.referenceCounts();
  ok("the book is loaded from the database, not from the application", "X2.a",
     counts.accounts === testBook.length, `${counts.accounts} accounts, ${counts.products} products`);

  // Imported after the environment is set, so the routes open the ledger this
  // suite just prepared.
  const { planDay, debrief, voiceAction } = await import("../services/bff/src/routes/index.js");

  // ------------------------------------------------------------------- UC1
  const day = await planDay(carlini, { isoWeek: "2026-W32" });

  ok("a day comes out of the system", "E1 planning and route", day.stops.length === 4,
     `${day.stops.length} stops, ${day.travelMinutes} min travel, ${day.slackMinutes} min slack`);
  ok("only the calling representative's accounts", "X1, S14.1",
     day.stops.every((s) => s.id !== "other"));

  // This check used to be vacuous: the caller named itself in the body, so it
  // asserted that the book we asked for is the book we got.
  const asSomebodyElse = await planDay(solo, { isoWeek: "2026-W32" });
  ok("another identity gets its own book, which here is empty", "X1, S14.1",
     asSomebodyElse.stops.length === 0, `solo got ${asSomebodyElse.stops.length} stops`);
  ok("and an empty book is explained rather than crashing", "R2.2",
     (asSomebodyElse as { empty?: string }).empty !== undefined,
     `empty: ${(asSomebodyElse as { empty?: string }).empty}`);

  const again = await planDay(carlini, { isoWeek: "2026-W32" });
  ok("the same request twice is the same plan", "R2.4 keyed, not regenerated",
     again.planKey === day.planKey, `key ${String(day.planKey).slice(0, 16)}`);
  const nextWeek = await planDay(carlini, { isoWeek: "2026-W33" });
  ok("a different week is a different plan", "R2.4", nextWeek.planKey !== day.planKey);
  ok("the plan carries a key", "R2.4",
     typeof day.planKey === "string" && day.planKey.length === 64);

  ok("a customer is never injected as a prospect", "S9.3",
     !day.injected.some((i) => i.id === "a0"),
     `injected ${day.injected.map((i) => i.id).join(", ") || "none"}`);
  ok("every injection carries its reason", "R3.2, R3.6",
     day.injected.every((i) => typeof i.reason?.segment === "string"
       && typeof i.reason?.distanceKm === "number"));
  ok("the tour is closed so the drive home is costed", "WK:214, R36.2", day.travelMinutes > 0);
  ok("the tour visits every stop exactly once", "R2.1",
     new Set(day.order).size === day.stops.length, `order ${JSON.stringify(day.order)}`);
  ok("the day fits inside the working day", "R2.3, S3.4",
     day.slackMinutes >= 0 && day.slackMinutes < 480);
  ok("every stop is timed, so the screen can show a schedule", "S6.1.1",
     day.stops.every((s) => typeof s.arriveMinutes === "number" && s.departMinutes > s.arriveMinutes));

  // ------------------------------------------------------------------- UC2
  const d = await debrief(carlini, { accountId: "technic", accountName: "Technic Pieces Auto",
    transcript: "Visite chez Technic Pieces Auto, tres interesse par la gamme freinage, objection sur le prix." });
  ok("a debrief produces a note and a draft", "E1 post visit voice debrief",
     d.status === "drafted", `status ${d.status}`);
  if (d.status === "drafted") {
    ok("the note follows the locked field order", "S6.2.1", Object.keys(d.note)[0] === "compte");
    ok("the account comes from the book, not the transcript", "S6.2.2, R4.6",
       d.note.provenance["compte"] === "book:technic");
    ok("what was discussed is extracted", "S6.2.1",
       d.note.gammesEtProduitsDiscutes.includes("freinage"));
    ok("the objection is captured", "S6.2.1", d.note.objectionsSoulevees.includes("prix"));
    ok("an approval is issued and is not the draft", "R5.2.a",
       Boolean(d.approval) && d.approval !== d.draft.id);
    ok("the note is persisted with its evidence", "R4.7.a, X7.a",
       Boolean((d as { persisted?: unknown }).persisted));
  }

  // R4.4. The gate is the point: an unsupported range must not become a draft,
  // and it is checked against the product master in the database.
  const bad = await debrief(carlini, { accountId: "technic", accountName: "Technic Pieces Auto",
    transcript: "Visite chez Technic Pieces Auto, gamme inventee." });
  ok("an unsupported range refuses instead of drafting", "S11.6, R4.4.a",
     bad.status === "ungrounded", `status ${bad.status}`);
  ok("and the refusal names what it could not support", "S11.6",
     bad.status === "ungrounded" && bad.report.ungrounded.includes("inventee"));

  // With no product master nothing can be grounded, which is the safe
  // direction and worth proving rather than assuming.
  await owner.rawForTest("DELETE FROM product");
  const noMaster = await debrief(carlini, { accountId: "technic", accountName: "Technic Pieces Auto",
    transcript: "Visite chez Technic Pieces Auto, gamme freinage." });
  ok("with no product master loaded, every range is refused", "R4.4.a fail closed",
     noMaster.status === "ungrounded");
  await owner.importReference({ products: demo.products, source: "test" });

  // ---------------------------------------------------------- supporting
  const t = await voiceAction(carlini, "cree une tache dans trois jours", new Date(Date.UTC(2026, 7, 6)));
  ok("a spoken task infers a French date written as a word", "S6.4.1",
     t.action !== undefined && "dueAt" in (t.action as object), `intent ${t.intent}`);
  const unresolved = await voiceAction(carlini, "quelque chose d'incomprehensible");
  ok("an unresolvable request becomes a task rather than being lost", "S6.4.1",
     unresolved.intent === "unresolved" && unresolved.action !== undefined);
  await refuses("a spoken commitment is refused before it is spoken", "S4.4, S10.3",
     () => voiceAction(carlini, "je vous garantis que ce sera livre demain"));

  // S6.4.1 lists six guided actions. Three returned { queued: true } and a
  // fourth built a task when the rep asked for an appointment, so only task
  // capture did what it said.
  const appt = await voiceAction(carlini, "prends un rendez vous jeudi prochain",
    new Date(Date.UTC(2026, 7, 6)));
  ok("an appointment is a calendar entry, not a task", "S6.4.1, R10.2",
     appt.intent === "appointment" && String((appt.action as { id?: string }).id).startsWith("event:"),
     `got ${JSON.stringify(appt.action)}`);
  const memo = await voiceAction(carlini, "note pour le service client, palette abimee a la livraison");
  ok("a memo naming its recipient is not routed by a topic word", "S6.4.1, R12.1",
     memo.intent === "service_memo", `intent ${memo.intent}`);
  const orders = await voiceAction(carlini, "ou en est la commande de Technic Pieces Auto");
  ok("order status answers from the portfolio rather than queueing", "S6.4.1, R9.2",
     orders.intent === "order_status" && "orders" in (orders.action as object),
     `got ${JSON.stringify(orders.action)}`);
  const mail = await voiceAction(carlini, "prepare un mail pour le client sur la gamme freinage");
  ok("a client email is drafted and never sent", "S6.4.1, R5.1.a",
     mail.intent === "client_email" && (mail.action as { sent?: boolean }).sent === false,
     `got ${JSON.stringify(mail.action)}`);

  await owner.close();
  console.log(log.join("\n"));
  console.log(`\nUSE CASE VALIDATION  ${pass} passed, ${fail} failed, ${pass + fail} checks`);
  if (fail > 0) process.exitCode = 1;
}

void main().catch((e) => { console.error(e); process.exitCode = 1; });
