/**
 * Apply the schema, as the owner.
 *
 * Separate from boot because the application role deliberately cannot create
 * tables or roles. Running migrations from the serving process would mean
 * granting it exactly the privileges the isolation rule exists to withhold.
 *
 * Specification: R47.2, R54.
 */
import { Ledger } from "../services/bff/src/ledger/index.js";

const url = process.env["LEDGER_ADMIN_URL"] ?? process.env["LEDGER_URL"];
if (!url) { console.error("LEDGER_ADMIN_URL is not set"); process.exit(1); }

const l = new Ledger({ url, tenantId: "migrations" });
const v = await l.migrate();
console.log(`ledger schema at version ${v}`);
await l.close();
