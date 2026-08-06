/**
 * Load reference data into a tenant.
 *
 * The book, the prospect universe and the product master used to live in a
 * TypeScript file that the plan route imported, which meant the application
 * carried its own customers and always had a day to show whether or not any
 * client data existed. Data now arrives here, deliberately, as an operation
 * somebody runs and can point at.
 *
 * This is one of the three read modalities the proposal puts to the Beta IT
 * meeting: "available API, read replica or scheduled extracts". Which one is
 * used is not decided, and cannot be decided by us. ProClient is Beta's own in
 * house portal on SAP, not a product with published documentation, so there is
 * no API to design against until group IT provides the technical documentation
 * the proposal asks for.
 *
 * Scheduled extracts is the modality that needs nothing from them beyond a
 * file, so it is the one built. If the IT meeting produces an API or a read
 * replica, that connector writes into these same tables and everything above
 * is unchanged: the connector replaces the file, not the destination.
 *
 * Runs as the owner, because the serving role deliberately cannot write the
 * book. An application that can rewrite its own reference data can quietly
 * disagree with the system of record.
 *
 * Usage:
 *   node dist/ops/import.js <file.json> [--tenant beta] [--source proclient]
 *
 * Specification: R19.1, R54, X2.a. Evidence: S16.1, P8.
 */
import { readFileSync } from "node:fs";
import { Ledger } from "../services/bff/src/ledger/index.js";
import type { CatalogueEntry } from "../packages/core/src/domain.js";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
const flag = (name: string, fallback?: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};

if (!file) {
  console.error("usage: import <file.json> [--tenant <id>] [--source <name>]");
  process.exit(1);
}

const url = process.env["LEDGER_ADMIN_URL"] ?? process.env["LEDGER_URL"];
if (!url) {
  console.error("LEDGER_ADMIN_URL is not set: the import writes reference data and runs as the owner");
  process.exit(1);
}

const tenantId = flag("tenant", process.env["TENANT_ID"] ?? "beta")!;
const payload = JSON.parse(readFileSync(file, "utf8")) as {
  source?: string;
  accounts?: unknown[];
  prospects?: unknown[];
  products?: CatalogueEntry[];
};
const source = flag("source", payload.source ?? "import")!;

// A demonstration extract loaded into a client tenant is the failure this
// warning exists to make loud. It is not blocked, because a demonstration
// tenant is a legitimate thing to have; it is named, every time.
if (source === "demo") {
  console.warn(
    `WARNING: loading a demonstration extract into tenant "${tenantId}". ` +
    "This is not client data. Do not do this in a client installation.",
  );
}

const ledger = new Ledger({ url, tenantId });

const counts = await ledger.importReference({
  accounts: (payload.accounts ?? []) as never,
  prospects: (payload.prospects ?? []) as never,
  products: payload.products ?? [],
  source,
});

const after = await ledger.referenceCounts();
console.log(
  `imported into ${tenantId} from ${file} as source "${source}": ` +
  `${counts.accounts} accounts, ${counts.prospects} prospects, ${counts.products} products`,
);
console.log(
  `tenant now holds ${after.accounts} accounts, ${after.prospects} prospects, ${after.products} products`,
);

// The grounding gate consults the product master, so an empty one refuses every
// range a rep dictates. Better said here than discovered on a visit screen.
if (after.products === 0) {
  console.warn("no products loaded: every range dictated on a visit will be refused as ungrounded");
}

await ledger.close();
