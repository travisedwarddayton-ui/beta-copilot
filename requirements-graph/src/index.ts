/**
 * Runner. Invokes the graph, prints the tree in execution order with the
 * implementation target beside every node, then the findings, the coherence
 * arithmetic, and the verdict. Exit code is non zero on a fail, so this sits in
 * a pipeline as a gate rather than in a folder as a report.
 */

import { buildGraph, nodesInScope, toDot, type Finding, type TraceRow } from "./graph.js";
import { NODES, childrenOf, isLeaf } from "./tree.js";
import { GATES, assertionCount } from "./gates.js";
import { readiness } from "./build.js";
import { MODULES } from "./modules.js";
import { ADM_TITLES, NON_REQUIREMENT_SLIDES, computeCoverage, phasesFor, type AdmPhase } from "./adm.js";
import { USE_CASE_TITLES, useCaseOf, useCaseReport, type UseCase } from "./usecases.js";
import { writeFileSync } from "node:fs";

const pad = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s.padEnd(n));

async function main() {
  if (process.argv.includes("--dot")) {
    console.log(toDot());
    return;
  }

  // --scope=v1 verifies version one on its own, without the nine implemented
  // leaves E2 defers. The default stays the whole tree.
  const scope = process.argv.includes("--scope=v1") ? "v1" : "all";
  const app = buildGraph(scope);
  if (scope === "v1") {
    const skipped = NODES.length - nodesInScope("v1").length;
    console.log(`\nSCOPE  version one only, ${skipped} deferred node(s) excluded from this run`);
  }
  const result = await app.invoke({}, { recursionLimit: NODES.length + 20 });

  const trace = (result.trace as TraceRow[]).sort((a, b) => a.order - b.order);
  const findings = result.findings as Finding[];

  console.log("\nBETA V1 REQUIREMENT TREE, EXECUTION ORDER");
  console.log("=".repeat(132));
  console.log(
    pad("#", 4) + pad("NODE", 46) + pad("KIND", 12) + pad("EVIDENCE", 17) +
    pad("IMPLEMENTED BY", 40) + pad("TEST", 13) + pad("GATE", 9) + "OK",
  );
  console.log("-".repeat(132));
  for (const t of trace) {
    const indent = "  ".repeat(t.depth);
    console.log(
      pad(String(t.order), 4) + pad(indent + t.id, 46) + pad(t.kind, 12) +
      pad(t.evidence, 17) + pad(t.target, 40) + pad(t.test, 13) +
      pad(t.assertions ? `${t.passed}/${t.assertions}` : "", 9) +
      (t.coherent ? "yes" : "NO"),
    );
  }

  const fails = findings.filter((f) => f.severity === "fail");
  const warns = findings.filter((f) => f.severity === "warn");

  console.log("\nFINDINGS");
  console.log("=".repeat(132));
  if (!fails.length && !warns.length) console.log("  none");
  for (const f of fails) console.log(`  FAIL  ${pad(f.id, 30)} ${f.message}`);
  for (const f of warns) console.log(`  warn  ${pad(f.id, 30)} ${f.message}`);

  const leaves = NODES.filter(isLeaf);
  const parents = NODES.filter((n) => !isLeaf(n));
  const claimed = new Set(leaves.map((l) => `${l.module}.${l.fn}`));
  const exportedFns = MODULES.flatMap((m) =>
    Object.keys(m.exports).filter((k) => k !== k.toUpperCase()).map((k) => `${m.id}.${k}`),
  );
  const unclaimed = exportedFns.filter((e) => !claimed.has(e));
  const maxDepth = Math.max(...trace.map((t) => t.depth));
  const withEvidence = NODES.filter((n) => n.evidence.length > 0).length;

  console.log("\nCOHERENCE");
  console.log("=".repeat(132));
  console.log(`  nodes executed              ${trace.length} of ${NODES.length}`);
  console.log(`  tree depth                  ${maxDepth + 1} levels (root, phase, requirement, function)`);
  console.log(`  parent nodes                ${parents.length}`);
  console.log(`  leaf nodes, one function    ${leaves.length}`);
  console.log(`  parents with children       ${parents.filter((p) => childrenOf(p.id).length > 0).length} of ${parents.length}`);
  console.log(`  leaves resolving to code    ${leaves.length - fails.filter((f) => leaves.some((l) => l.id === f.id)).length} of ${leaves.length}`);
  console.log(`  exports claimed by a leaf   ${exportedFns.length - unclaimed.length} of ${exportedFns.length}`);
  console.log(`  nodes with a source key     ${withEvidence} of ${NODES.length}, remainder carry a written derivation`);
  const leafRows = trace.filter((t) => t.kind === "function");
  const totalA = leafRows.reduce((n, r) => n + r.assertions, 0);
  const passA = leafRows.reduce((n, r) => n + r.passed, 0);
  const gated = leafRows.filter((r) => r.assertions > 0).length;
  console.log(
    `  node to function coherence  ${(((exportedFns.length - unclaimed.length) / exportedFns.length) * 100).toFixed(1)} percent`,
  );

  console.log("\nQUALITY GATES");
  console.log("=".repeat(132));
  console.log(`  leaves with a gate          ${gated} of ${leaves.length}`);
  console.log(`  assertions declared         ${assertionCount()}`);
  console.log(`  assertions executed         ${totalA}`);
  console.log(`  assertions passed           ${passA}`);
  console.log(`  assertion success           ${totalA ? ((passA / totalA) * 100).toFixed(1) : "0.0"} percent`);
  const perNode = leafRows.map((r) => r.assertions);
  console.log(`  assertions per leaf         min ${Math.min(...perNode)}, max ${Math.max(...perNode)}`);

  const cov = computeCoverage();
  const uc = useCaseReport();
  console.log("\nUSE CASES, VERSION ONE");
  console.log("=".repeat(132));
  for (const u of Object.keys(USE_CASE_TITLES) as UseCase[]) {
    console.log(pad(u, 14) + pad(USE_CASE_TITLES[u], 62) + pad(String(uc.counts[u]), 8) + "nodes");
  }
  console.log(`\n  version one use cases       UC1 and UC2, from E1 bullets one and two`);
  console.log(`  deferred by E2              ${uc.counts.DEFERRED} nodes, catalogue and pre visit brief`);
  const rd = readiness();
  console.log("\nIMPLEMENTATION READINESS, which is not coherence");
  console.log(`  modules on disk             ${rd.modulesOnDisk} of ${rd.modulesDeclared}  (${rd.modulePct} percent)`);
  console.log(`  leaves with a built module  ${rd.leavesBuilt} of ${rd.leavesTotal}  (${rd.leafPct} percent)`);
  for (const [layer, v] of Object.entries(rd.byLayer)) {
    console.log(`    ${layer.padEnd(10)} ${v.onDisk} of ${v.declared}`);
  }
  console.log(`  looked for the monorepo in  ${rd.root}`);
  console.log("  a coherent specification over an empty repository is a true statement about the");
  console.log("  design and a false one about the product, which is why this is a second number.\n");
  console.log(`  scope leaks                 ${uc.leaks.length}` +
    (uc.leaks.length ? `  ${uc.leaks.join(", ")}` : "  none, no version one node depends on deferred scope"));

  console.log("\nADM COVERAGE");
  console.log("=".repeat(132));
  console.log(pad("PHASE", 8) + pad("TITLE", 44) + pad("NODES", 8) + "SHARE OF THE TREE");
  console.log("-".repeat(132));
  for (const p of Object.keys(ADM_TITLES) as AdmPhase[]) {
    const n = cov.byPhase[p].length;
    console.log(
      pad(p, 8) + pad(ADM_TITLES[p], 44) + pad(String(n), 8) +
      `${((n / NODES.length) * 100).toFixed(1)} percent`,
    );
  }
  console.log(`\n  nodes assigned to a phase   ${NODES.length - cov.unassigned.length} of ${NODES.length}  (${cov.nodeCoveragePct.toFixed(1)} percent)`);
  console.log(`  phases carrying a node      ${Object.keys(ADM_TITLES).length - cov.emptyPhases.length} of ${Object.keys(ADM_TITLES).length}  (${cov.phaseCoveragePct.toFixed(1)} percent)`);
  console.log(`  proposal slides claimed     ${cov.citedSlides.length} cited: ${cov.citedSlides.map((s) => "P" + s).join(", ")}`);
  console.log(`  requirement bearing slides  ${cov.sourceCoveragePct.toFixed(1)} percent claimed` +
    (cov.uncitedSlides.length ? `, missing ${cov.uncitedSlides.map((s) => "P" + s).join(", ")}` : ""));
  console.log(`  slides excluded on purpose  ${Object.entries(NON_REQUIREMENT_SLIDES).map(([k, v]) => `P${k} ${v}`).join("; ")}`);

  writeFileSync("coverage.json", JSON.stringify({
    generatedFrom: "requirements-graph",
    // Published so the architecture document cannot print coherence without
    // printing what is actually built beside it.
    implementationReadiness: rd,
    // Full node inventory, so the architecture document can render the database
    // rather than describe it. Every table in that document is built from here.
    inventory: NODES.map((n) => ({
      id: n.id,
      title: n.title,
      kind: n.kind,
      phase: n.phase,
      parent: n.parent ?? null,
      dependsOn: n.dependsOn ?? [],
      evidence: n.evidence,
      derivationOnly: n.evidence.length === 0,
      derivation: n.derivation ?? null,
      module: n.module ?? null,
      fn: n.fn ?? null,
      test: n.test ?? null,
      adm: phasesFor(n),
      useCase: useCaseOf(n),
      assertions: (GATES[n.id] ?? []).length,
    })),
    nodes: NODES.length,
    leaves: leaves.length,
    assertions: totalA,
    byPhase: Object.fromEntries(
      (Object.keys(ADM_TITLES) as AdmPhase[]).map((p) => [p, {
        title: ADM_TITLES[p],
        count: cov.byPhase[p].length,
        share: Number(((cov.byPhase[p].length / NODES.length) * 100).toFixed(1)),
        nodes: cov.byPhase[p],
      }]),
    ),
    useCases: Object.fromEntries(
      (Object.keys(USE_CASE_TITLES) as UseCase[]).map((u) => [u, {
        title: USE_CASE_TITLES[u],
        count: useCaseReport().counts[u],
        nodes: useCaseReport().nodes[u],
      }]),
    ),
    useCaseLeaks: useCaseReport().leaks,
    citedSlides: cov.citedSlides,
    uncitedSlides: cov.uncitedSlides,
    nodeCoveragePct: cov.nodeCoveragePct,
    phaseCoveragePct: cov.phaseCoveragePct,
    sourceCoveragePct: cov.sourceCoveragePct,
    verdict: result.verdict,
  }, null, 2) + "\n");

  console.log(`\nVERDICT  ${result.verdict}\n`);
  if (String(result.verdict).startsWith("FAIL")) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
