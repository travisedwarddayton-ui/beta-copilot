/**
 * The reasoning extractor, and the things it must not do.
 *
 * Replacing regular expressions with a model widens what can be extracted. The
 * risk it introduces is the opposite one: a model will happily fill a field
 * nobody mentioned, and S6.2.1 is explicit that only stated information is
 * filled. So most of what follows is not "does it extract" but "does it decline
 * to invent", which is the property that decides whether this is safe to run in
 * front of a customer.
 *
 * Needs an inference endpoint. Without REASONING_URL it says so and fails,
 * rather than passing quietly on nothing.
 */
import { extractNoteByReasoning, NoReasoningLayer } from "../services/reasoning/src/extract.js";
import { verifyGrounding, NOTE_FIELD_ORDER } from "../packages/core/src/domain.js";

let passed = 0, failed = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) passed++;
  else { failed++; console.log(`  FAIL ${name}${detail ? `\n    ${detail}` : ""}`); }
}

const CTX = { accountId: "c000", accountName: "Technic Pieces Auto", today: "2026-08-06" };
const PRODUCTS = [{ ref: "freinage" }, { ref: "outillage a main" }, { ref: "mobilier d atelier" }];

async function main() {
  if (!process.env["REASONING_URL"]) {
    console.log("REASONING  skipped, REASONING_URL is not set. Nothing was verified.");
    process.exitCode = 1;
    return;
  }

  // Everything stated is captured. This is the transcript that exposed the
  // pattern extractor: four of its ten fields came back empty.
  const full = await extractNoteByReasoning(
    "Visite chez Technic Pieces Auto, vu Monsieur Bernard le chef d atelier, tres interesse "
    + "par la gamme freinage, objection sur le prix, ils travaillent avec Facom, potentiel "
    + "autour de quinze mille euros, rappeler dans trois jours.", CTX);
  const n = full.note;
  check("the contact is captured however it was phrased",
    /bernard/i.test(n.interlocuteurEtFonction), `got "${n.interlocuteurEtFonction}"`);
  check("the competitor is captured however it was phrased",
    /facom/i.test(n.intelligenceConcurrentielle), `got "${n.intelligenceConcurrentielle}"`);
  check("a spoken amount becomes a number", n.valeurEstimee === 15000, `got ${n.valeurEstimee}`);
  check("the range is captured", n.gammesEtProduitsDiscutes.includes("freinage"));
  check("the objection is captured", n.objectionsSoulevees.some((o) => /prix/i.test(o)));
  check("high interest shortens the follow up", n.relance.delaiJours === 3, `got ${n.relance.delaiJours}`);
  check("the delay is returned as dictated, for the date parser to resolve",
    /trois jours/i.test((n.prochaineActionEtDate as { delai?: string }).delai ?? ""));

  // The locked order is ours, not the model's.
  const keys = Object.keys(n).filter((k) => k !== "provenance");
  check("the note is in the locked ProClient field order",
    JSON.stringify(keys) === JSON.stringify([...NOTE_FIELD_ORDER]),
    `got ${JSON.stringify(keys)}`);

  // The account and the date never come from the model.
  check("the account comes from the book, not the model",
    n.compte === CTX.accountName && n.provenance["compte"] === "book:c000");
  check("the date comes from the clock, not the model",
    n.dateDuJour === CTX.today && n.provenance["dateDuJour"] === "system:clock");

  // ------------------------------------------------- what it must not invent
  const sparse = await extractNoteByReasoning(
    "Passe voir Technic Pieces Auto, personne au comptoir, je repasse.", CTX);
  const s = sparse.note;
  check("no contact is invented when none was met", s.interlocuteurEtFonction === "",
    `got "${s.interlocuteurEtFonction}"`);
  check("no range is invented when none was discussed",
    s.gammesEtProduitsDiscutes.length === 0, JSON.stringify(s.gammesEtProduitsDiscutes));
  check("no competitor is invented", s.intelligenceConcurrentielle === "",
    `got "${s.intelligenceConcurrentielle}"`);
  check("no value is invented", s.valeurEstimee === null, `got ${s.valeurEstimee}`);
  check("no objection is invented", s.objectionsSoulevees.length === 0);
  // "inconnu" was unreachable in the pattern extractor, which returned "moyen"
  // for anything that was not enthusiastic.
  check("interest not expressed is inconnu, not guessed",
    s.niveauDInteret === "inconnu", `got "${s.niveauDInteret}"`);

  // A number in a transcript is not a deal value.
  const numbers = await extractNoteByReasoning(
    "Visite chez Technic Pieces Auto, ils ont quinze mecaniciens et trois ponts, "
    + "gamme freinage discutee.", CTX);
  check("a headcount does not become an estimated value",
    numbers.note.valeurEstimee === null, `got ${numbers.note.valeurEstimee}`);

  // A range the model does not recognise must still be reported. It silently
  // dropped "gamme inventee", so grounding had nothing to refuse, the note was
  // drafted, and the representative was never told that what they said about a
  // range had gone nowhere. Losing a claim is worse than refusing it.
  const unknownRange = await extractNoteByReasoning(
    "Visite chez Technic Pieces Auto, gamme inventee.", CTX);
  check("an unrecognised range is reported, not silently dropped",
    unknownRange.note.gammesEtProduitsDiscutes.includes("inventee"),
    JSON.stringify(unknownRange.note.gammesEtProduitsDiscutes));

  // ------------------------------------------------- the gate still decides
  const invented = await extractNoteByReasoning(
    "Visite chez Technic Pieces Auto, tres interesse par la gamme inventee.", CTX);
  const verdict = verifyGrounding(invented.note, { products: PRODUCTS });
  check("a range the master does not hold is still refused, whoever extracted it",
    !verdict.ok && verdict.ungrounded.includes("inventee"), JSON.stringify(verdict));
  const good = verifyGrounding(n, { products: PRODUCTS });
  check("a grounded note still passes", good.ok, JSON.stringify(good));

  // ------------------------------------------------------- operational facts
  check("extraction is within a usable latency", full.elapsedMs < 15_000, `${full.elapsedMs} ms`);
  const savedUrl = process.env["REASONING_URL"];
  delete process.env["REASONING_URL"];
  try {
    await extractNoteByReasoning("x", CTX);
    check("with no reasoning endpoint it refuses", false, "it returned a note");
  } catch (e) {
    check("with no reasoning endpoint it refuses rather than guessing",
      e instanceof NoReasoningLayer);
  }
  process.env["REASONING_URL"] = savedUrl;

  console.log(`\nREASONING  ${passed} passed, ${failed} failed, ${passed + failed} checks`);
  if (failed) process.exitCode = 1;
}

void main().catch((e) => { console.error(String(e)); process.exitCode = 1; });
