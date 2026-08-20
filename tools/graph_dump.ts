/**
 * Dump the requirement tree, the module map and the gate registry as JSON.
 *
 * coverage.json already carries the nodes, but it counts assertions rather than
 * naming them, and it does not carry the module map at all. The artifact
 * database needs both by name: an assertion whose clause nobody can read is not
 * evidence that the clause is met.
 *
 * Run:  npx tsx tools/graph_dump.ts > artifacts/graph_dump.json
 */
import { NODES, EXCLUDED } from "../requirements-graph/src/tree.js";
import { MODULES } from "../requirements-graph/src/modules.js";
import { GATES } from "../requirements-graph/src/gates.js";

const gates: Record<string, { name: string; clause: string }[]> = {};
for (const [node, list] of Object.entries(GATES)) {
  gates[node] = list.map((a) => ({ name: a.name, clause: a.clause }));
}

process.stdout.write(JSON.stringify({
  nodes: NODES,
  excluded: EXCLUDED,
  modules: MODULES,
  gates,
}, null, 2));
