/**
 * The ledger, against a real database.
 *
 * Persistence that has only been reasoned about is persistence nobody has seen
 * work. These checks run against Postgres, and they exercise the two properties
 * that are easy to claim and hard to hold: that a tenant cannot read another
 * tenant's rows even when the query forgets to filter, and that the audit chain
 * detects an edit rather than absorbing it.
 *
 * Set LEDGER_TEST_URL to run. Without it these are skipped and say so, because
 * a skipped check that prints nothing reads as a passing one.
 */
import { Ledger } from "../services/bff/src/ledger/index.js";
import { Client } from "pg";

let passed = 0, failed = 0;
function check(name: string, got: unknown, want: unknown) {
  if (JSON.stringify(got) === JSON.stringify(want)) passed++;
  else { failed++; console.log(`  FAIL ${name}\n    got ${JSON.stringify(got)}  want ${JSON.stringify(want)}`); }
}

async function main() {
  const url = process.env["LEDGER_TEST_URL"];
  if (!url) {
    console.log("LEDGER  skipped, LEDGER_TEST_URL is not set. Nothing was verified.");
    process.exitCode = 1;
    return;
  }

  // Migrations run as the owner; the application never does. Connecting the
  // application as the owner is what made every isolation policy inert.
  const owner = new Ledger({ url, tenantId: "migrations" });
  const version = await owner.migrate("probe-pw");
  // The version is read rather than hardcoded: pinning it here meant every
  // schema change failed this check for the wrong reason, which trains a
  // reader to expect a red line and ignore it.
  check("the schema applies and reports a version", version >= 1, true);
  check("migrating twice is not an error and does not move the version",
    await owner.migrate("probe-pw"), version);

  const appUrl = url.replace(/\/\/[^@]*@/, "//beta_app:probe-pw@");
  const beta = new Ledger({ url: appUrl, tenantId: "beta-fr" });
  const other = new Ledger({ url: appUrl, tenantId: "autre-sa" });

  // Clean slate for this run, using a privileged connection that bypasses RLS.
  const admin = new Client({ connectionString: url });
  await admin.connect();
  await admin.query("TRUNCATE visit_note, approval, audit_row, injection_decision, day_plan");

  // Reference data belongs to whoever imported it, and this suite does not.
  check("reference data is readable and starts where the import left it",
    typeof (await beta.referenceCounts()).accounts, "number");

  const note = { compte: "Technic Pieces Auto", gammesEtProduitsDiscutes: ["freinage"] };
  await beta.saveApproval({ id: "ap:1", repId: "carlini", actionKind: "client_email", payloadHash: "h1" });
  const saved = await beta.saveNote({
    id: "note:1", repId: "carlini", accountId: "a0", note,
    provenance: { compte: "book:a0" }, approvalId: "ap:1", payloadHash: "h1",
  });
  check("the note is stored and returns its id", saved.id, "note:1");
  check("storing a note writes its audit row", (await beta.verifyAuditChain()).rows, 1);

  // R54. The other tenant writes its own row and must not see beta's.
  await other.saveNote({
    id: "note:2", repId: "autre", accountId: "z9", note,
    provenance: {}, payloadHash: "h2",
  });
  // R54, tested against the database rather than against our own WHERE clause.
  // Both rows exist; each tenant must see exactly one of them from a query that
  // does not mention tenant_id at all.
  const total = await admin.query<{ n: string }>("SELECT count(*) AS n FROM visit_note");
  check("both tenants' rows are really in the table", Number(total.rows[0]!.n), 2);
  check("an unfiltered read still sees only its own tenant",
    [await beta.countAllVisible("visit_note"), await other.countAllVisible("visit_note")], [1, 1]);

  // R3.4.
  const dec = await beta.saveInjectionDecision({
    repId: "carlini", prospectId: "p1", decision: "accepted", reason: { segment: "atelier" },
  });
  check("an injection decision is recorded", dec.recorded, 1);
  check("the decision extends the same chain", (await beta.verifyAuditChain()).rows, 2);

  // R2.4. The same key twice is one plan.
  check("a new plan is stored", (await beta.savePlan({
    planKey: "k1", repId: "carlini", isoWeek: "2026-W32", plan: { stops: [] } })).reused, false);
  check("the same plan key is reused, not duplicated", (await beta.savePlan({
    planKey: "k1", repId: "carlini", isoWeek: "2026-W32", plan: { stops: [] } })).reused, true);

  check("the chain verifies before tampering", (await beta.verifyAuditChain()).ok, true);

  // X7. Edit a row behind the application's back and confirm it is caught.
  await admin.query(
    "UPDATE audit_row SET outcome = 'altered' WHERE tenant_id = 'beta-fr' AND seq = (SELECT min(seq) FROM audit_row WHERE tenant_id = 'beta-fr')");
  const after = await beta.verifyAuditChain();
  check("an edited audit row breaks the chain", after.ok, false);
  check("and the break is located", typeof after.brokenAtSeq, "number");

  // The boot check itself: it must pass for the application role and refuse
  // for the owner, because the owner is exactly the case that went unnoticed.
  let appOk = "refused";
  try { await beta.assertIsolationEnforced(); appOk = "enforced"; }
  catch (e) { appOk = (e as Error).message; }
  check("isolation is enforced for the application role", appOk, "enforced");

  let ownerVerdict = "allowed";
  try { await owner.assertIsolationEnforced(); }
  catch (e) { ownerVerdict = (e as Error).message.includes("bypasses row level security") ? "refused" : "wrong reason"; }
  check("a superuser connection is refused at boot", ownerVerdict, "refused");

  // The audit chain may be extended by the application and never rewritten.
  let rewrite = "allowed";
  try {
    await beta.rawForTest("UPDATE audit_row SET outcome = 'x' WHERE tenant_id = 'beta-fr'");
  } catch (e) { rewrite = /permission denied/i.test((e as Error).message) ? "denied" : (e as Error).message; }
  check("the application cannot rewrite the audit chain", rewrite, "denied");

  await admin.end();
  await owner.close();
  await beta.close();
  await other.close();

  console.log(`\nLEDGER  ${passed} passed, ${failed} failed, ${passed + failed} checks`);
  if (failed) process.exitCode = 1;
}

void main().catch((e) => { console.error(e); process.exitCode = 1; });
