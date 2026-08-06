/**
 * The portable SHA-256 against node:crypto.
 *
 * The domain dropped node:crypto so the pwa layer could load it in a browser,
 * which means the hash is now our code rather than the platform's. Approvals
 * bind to a payload hash, so a wrong digest here is a wrong approval binding.
 * The lengths chosen straddle the 64 byte block and the 55/56 byte padding
 * boundary, where a hand written implementation fails if it fails at all.
 */
import { sha256, sha } from "../packages/core/src/domain.js";
import { createHash } from "node:crypto";

const node = (s: string) => createHash("sha256").update(s).digest("hex");
const cases = ["abc", "", "a".repeat(55), "a".repeat(56), "a".repeat(63), "a".repeat(64),
  "a".repeat(65), "a".repeat(119), "a".repeat(1000), "Technic Pieces Auto, freinage, eleve",
  JSON.stringify({ repId: "carlini", isoWeek: "2026-W32", configVersion: "v1" })];

let ok = 0;
for (const c of cases) {
  if (sha256(c) === node(c)) ok++;
  else console.log(`  MISMATCH at length ${c.length}\n    ours ${sha256(c)}\n    node ${node(c)}`);
}
console.log(`sha256 matches node:crypto  ${ok}/${cases.length} cases, incl. block boundaries 55, 56, 63, 64, 65`);
console.log(`sha() is stable and order dependent  ${sha({ a: 1, b: 2 }) !== sha({ b: 2, a: 1 })
  ? "yes, distinct digests for distinct key order" : "NO"}`);
if (ok !== cases.length) process.exitCode = 1;
