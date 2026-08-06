/**
 * The LangGraph, built from the tree.
 *
 * Every node in tree.ts becomes a node in the graph. Edges come from both
 * relations:
 *
 *   children -> parent    a parent runs only once every child has reported, so
 *                         a parent's coherence is the conjunction of its
 *                         children's. This is the roll up.
 *
 *   parent -> children    of anything that dependsOn it. Execution order is
 *   of a dependency        declared between requirements; the leaves inherit it
 *                          by sitting under their requirement.
 *
 * So the graph is the tree, executed in the product's own order, and the root
 * node V1 cannot report coherent unless every leaf beneath it did.
 *
 * Coherence, checked per leaf and rolled up:
 *   1  the module it names exists
 *   2  the function it names is exported by that module
 *   3  the layer is allowed to do that kind of work
 *   4  the node carries evidence, or an explicit written derivation
 *   5  no export anywhere in the map is left unclaimed
 *
 * The gate fails closed. A leaf with no function is not a to do item at the
 * bottom of a report, it stops the graph.
 */

import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import {
  EXCLUDED, NODES, NODE_BY_ID, childrenOf, depthOf, isLeaf, type TreeNode,
} from "./tree.js";
import { LAYER_RULES, MODULE_BY_ID, MODULES } from "./modules.js";
import { GATES } from "./gates.js";
import { IMPL } from "./impl/index.js";
import { ADM_TITLES, computeCoverage, type AdmPhase } from "./adm.js";
import { useCaseOf, useCaseReport } from "./usecases.js";

export interface TraceRow {
  order: number;
  id: string;
  depth: number;
  kind: string;
  title: string;
  phase: string;
  evidence: string;
  target: string;
  layer: string;
  test: string;
  assertions: number;
  passed: number;
  coherent: boolean;
}

export interface Finding {
  severity: "fail" | "warn";
  id: string;
  message: string;
}

const RunState = Annotation.Root({
  executed: Annotation<string[]>({ reducer: (a, b) => a.concat(b), default: () => [] }),
  trace: Annotation<TraceRow[]>({ reducer: (a, b) => a.concat(b), default: () => [] }),
  findings: Annotation<Finding[]>({ reducer: (a, b) => a.concat(b), default: () => [] }),
  incoherent: Annotation<string[]>({ reducer: (a, b) => a.concat(b), default: () => [] }),
  verdict: Annotation<string>({ reducer: (_a, b) => b, default: () => "pending" }),
});

export type RunStateType = typeof RunState.State;

/** LangGraph node ids must be plain; requirement ids carry dots. */
export const nodeId = (id: string) => id.replace(/\./g, "_");

/** Leaf level correspondence: does this node have a real function behind it. */
export function checkLeaf(n: TreeNode): Finding[] {
  const out: Finding[] = [];
  if (!n.module || !n.fn) {
    out.push({ severity: "fail", id: n.id, message: "is a leaf that names no module or function" });
    return out;
  }
  const mod = MODULE_BY_ID.get(n.module);
  if (!mod) {
    out.push({ severity: "fail", id: n.id, message: `names module "${n.module}", absent from the module map` });
    return out;
  }
  if (!(n.fn in mod.exports)) {
    out.push({ severity: "fail", id: n.id, message: `names ${n.module}.${n.fn}, which that module does not export` });
  }
  // Correspondence is a property of the code, not a claim in a table: resolve
  // the function through the implementation registry and require it callable.
  const impl = IMPL[n.module]?.[n.fn];
  if (impl === undefined) {
    out.push({ severity: "fail", id: n.id, message: `has no implementation registered at ${n.module}.${n.fn}` });
  } else if (typeof impl !== "function" && typeof impl !== "number") {
    out.push({ severity: "fail", id: n.id, message: `resolves ${n.module}.${n.fn} to a ${typeof impl}, which is not callable` });
  }
  if (mod.outbound && !LAYER_RULES.outboundLayers.has(mod.layer)) {
    out.push({
      severity: "fail", id: n.id,
      message: `module ${n.module} is outbound but sits in layer "${mod.layer}", which may not act outside the system`,
    });
  }
  if (mod.outbound && LAYER_RULES.neverOutbound.has(mod.layer)) {
    out.push({
      severity: "fail", id: n.id,
      message: `outbound work assigned to layer "${mod.layer}", which may never hold a credential`,
    });
  }
  return out;
}

/** Every node, leaf or parent, must be traceable to a source or a derivation. */
export function checkEvidence(n: TreeNode): Finding[] {
  if (n.evidence.length > 0) return [];
  if (n.derivation && n.derivation.trim().length > 20) {
    return [{
      severity: "warn", id: n.id,
      message: "rests on a written derivation with no source key. Confirm with the client before it is priced",
    }];
  }
  return [{ severity: "fail", id: n.id, message: "carries neither an evidence key nor a written derivation" }];
}

/** A parent with no children is a requirement nobody decomposed. */
export function checkParent(n: TreeNode): Finding[] {
  const kids = childrenOf(n.id);
  const out: Finding[] = [];
  if (kids.length === 0) {
    out.push({ severity: "fail", id: n.id, message: `is a ${n.kind} with no children, so nothing implements it` });
  }
  if (n.module || n.fn) {
    out.push({ severity: "fail", id: n.id, message: "is a parent that also names a function; decompose or demote it" });
  }
  return out;
}

/** Runs the node's quality gate: every assertion calls the real function. */
export function runGate(nodeIdStr: string): { findings: Finding[]; total: number; passed: number } {
  const gate = GATES[nodeIdStr];
  if (!gate || gate.length === 0) {
    return {
      findings: [{
        severity: "fail", id: nodeIdStr,
        message: "has no quality gate. A leaf without an assertion is a claim nobody checked",
      }],
      total: 0, passed: 0,
    };
  }
  const findings: Finding[] = [];
  let passed = 0;
  for (const a of gate) {
    try { a.run(); passed += 1; }
    catch (e) {
      findings.push({
        severity: "fail", id: nodeIdStr,
        message: `assertion "${a.name}" (${a.clause}) failed: ${(e as Error).message}`,
      });
    }
  }
  return { findings, total: gate.length, passed };
}

/**
 * Which nodes a run executes.
 *
 * "all" is the whole tree and stays the default, because the gate has to prove
 * the database is coherent end to end including the scope it is not building.
 *
 * "v1" is the version one set: everything except what E2 defers. It exists
 * because the tree carries nine implemented leaves for the catalogue and the
 * pre visit brief, and a run that reports on them alongside the two use cases
 * cannot answer the only question that matters before the pilot, which is
 * whether version one is coherent on its own.
 */
export type Scope = "all" | "v1";

export function nodesInScope(scope: Scope): TreeNode[] {
  if (scope === "all") return NODES;
  return NODES.filter((n) => useCaseOf(n) !== "DEFERRED");
}

export function buildGraph(scope: Scope = "all") {
  let counter = 0;
  const g = new StateGraph(RunState);
  const SCOPED = nodesInScope(scope);
  const inScope = new Set(SCOPED.map((n) => n.id));

  for (const n of SCOPED) {
    g.addNode(nodeId(n.id), async (state: RunStateType) => {
      let assertions = 0, passed = 0;
      let findings: Finding[];
      if (isLeaf(n)) {
        const corr = checkLeaf(n);
        const gate = corr.length === 0 ? runGate(n.id) : { findings: [], total: 0, passed: 0 };
        assertions = gate.total; passed = gate.passed;
        findings = [...corr, ...gate.findings, ...checkEvidence(n)];
      } else {
        findings = [...checkParent(n), ...checkEvidence(n)];
        for (const k of kidsOf(n.id)) {
          const kr = state.trace.find((t) => t.id === k.id);
          if (kr) { assertions += kr.assertions; passed += kr.passed; }
        }
      }

      // Roll up: a parent is coherent only if no descendant reported incoherent.
      const kids = kidsOf(n.id).map((k) => k.id);
      const brokenKid = kids.some((k) => state.incoherent.includes(k));
      const selfBroken = findings.some((f) => f.severity === "fail");
      const coherent = !selfBroken && !brokenKid;
      if (!coherent && !selfBroken) {
        findings.push({
          severity: "fail", id: n.id,
          message: "is incoherent because a child beneath it is incoherent",
        });
      }

      const mod = n.module ? MODULE_BY_ID.get(n.module) : undefined;
      const row: TraceRow = {
        order: ++counter,
        id: n.id,
        depth: depthOf(n.id),
        kind: n.kind,
        title: n.title,
        phase: n.phase,
        evidence: n.evidence.length ? n.evidence.join(", ") : "derivation only",
        target: isLeaf(n) ? `${n.module}.${n.fn}` : `${kids.length} child node(s)`,
        layer: mod?.layer ?? "",
        test: n.test ?? "",
        assertions,
        passed,
        coherent,
      };
      return {
        executed: [n.id],
        trace: [row],
        findings,
        incoherent: coherent ? [] : [n.id],
      };
    });
  }

  // --- tree edges: children roll up into their parent ----------------------
  const kidsOf = (id: string) => childrenOf(id).filter((k) => inScope.has(k.id));
  const parents = SCOPED.filter((n) => kidsOf(n.id).length > 0);
  for (const p of parents) {
    const kids = kidsOf(p.id).map((k) => nodeId(k.id));
    g.addEdge(kids as never, nodeId(p.id) as never);
  }

  // --- execution edges: a dependency releases the dependent's children ------
  // A requirement's children may not start until everything it dependsOn has
  // rolled up. Requirements with no dependency start from their phase's entry.
  const entryFor = (n: TreeNode): string[] => {
    const kids = kidsOf(n.id);
    return kids.length ? kids.map((k) => nodeId(k.id)) : [nodeId(n.id)];
  };

  for (const n of SCOPED) {
    if (n.kind !== "requirement") continue;
    const deps = n.dependsOn ?? [];
    const entries = entryFor(n);
    if (deps.length === 0) {
      for (const e of entries) g.addEdge(START, e as never);
      continue;
    }
    for (const d of deps) {
      if (!NODE_BY_ID.has(d)) throw new Error(`${n.id} dependsOn ${d}, which is not a node`);
    }
    for (const e of entries) g.addEdge(deps.map(nodeId) as never, e as never);
  }

  // --- whole map scans ------------------------------------------------------
  g.addNode("mapScan", async () => {
    const findings: Finding[] = [];
    const claimed = new Map<string, string[]>();
    for (const n of NODES) {
      if (!isLeaf(n) || !n.module || !n.fn) continue;
      const key = `${n.module}.${n.fn}`;
      claimed.set(key, [...(claimed.get(key) ?? []), n.id]);
    }
    for (const m of MODULES) {
      for (const fn of Object.keys(m.exports)) {
        if (fn === fn.toUpperCase()) continue; // named constants, not functions
        const key = `${m.id}.${fn}`;
        if (!claimed.has(key)) {
          findings.push({
            severity: "fail", id: key,
            message: "is exported but no leaf claims it. Either a requirement is missing, or the export is scope nobody asked for",
          });
        }
      }
    }
    for (const [key, owners] of claimed) {
      if (owners.length > 1) {
        findings.push({
          severity: "warn", id: key,
          message: `is shared by ${owners.join(" and ")}. Legitimate reuse, recorded so it is a decision rather than an accident`,
        });
      }
    }
    for (const ex of EXCLUDED) {
      for (const n of NODES.filter((x) => x.module?.includes(ex.area))) {
        findings.push({
          severity: "fail", id: n.id,
          message: `is served by a module in excluded area "${ex.area}" (${ex.evidence})`,
        });
      }
    }
    return { findings };
  });

  // ADM coverage: the architecture document and the database are the same thing
  // seen twice, so the match between them is computed and gated at 100 percent.
  g.addNode("admScan", async () => {
    const c = computeCoverage();
    const findings: Finding[] = [];
    for (const id of c.unassigned) {
      findings.push({
        severity: "fail", id,
        message: "belongs to no ADM phase, so no part of the architecture addresses it",
      });
    }
    for (const p of c.emptyPhases) {
      findings.push({
        severity: "fail", id: `ADM:${p}`,
        message: `${ADM_TITLES[p as AdmPhase]} carries no node, so that section is written from imagination`,
      });
    }
    for (const leak of useCaseReport().leaks) {
      findings.push({
        severity: "fail", id: leak,
        message: "is deferred by E2 yet sits inside a version one use case, which is a scope leak",
      });
    }
    for (const slide of c.uncitedSlides) {
      findings.push({
        severity: "fail", id: `P${slide}`,
        message: "is a requirement bearing slide of the proposal that no node claims",
      });
    }
    return { findings };
  });

  g.addEdge(nodeId("V1") as never, "admScan" as never);
  g.addEdge("admScan" as never, "mapScan" as never);

  g.addNode("gate", async (state: RunStateType) => {
    const fails = state.findings.filter((f) => f.severity === "fail");
    const covered = new Set(state.executed);
    const missed = SCOPED.filter((n) => !covered.has(n.id)).map((n) => n.id);
    const leaves = SCOPED.filter(isLeaf);
    const coherentLeaves = leaves.filter((l) => !state.incoherent.includes(l.id)).length;
    const pct = ((coherentLeaves / leaves.length) * 100).toFixed(1);
    const leafRows = state.trace.filter((t) => t.kind === "function");
    const total = leafRows.reduce((n, r) => n + r.assertions, 0);
    const passedA = leafRows.reduce((n, r) => n + r.passed, 0);
    const apct = total ? ((passedA / total) * 100).toFixed(1) : "0.0";
    const cov = computeCoverage();
    const covOk =
      cov.nodeCoveragePct === 100 && cov.phaseCoveragePct === 100 && cov.sourceCoveragePct === 100;
    const covTxt =
      `ADM node ${cov.nodeCoveragePct.toFixed(1)}, phase ${cov.phaseCoveragePct.toFixed(1)}, ` +
      `source ${cov.sourceCoveragePct.toFixed(1)} percent`;
    const verdict =
      fails.length === 0 && missed.length === 0 && covOk
        ? `PASS, coherence ${pct} percent, assertions ${passedA} of ${total} at ${apct} percent, ${covTxt}`
        : `FAIL, coherence ${pct} percent, assertions ${passedA} of ${total} at ${apct} percent, ${covTxt}: ${fails.length} failure(s), ${missed.length} node(s) never executed`;
    return { verdict };
  });

  g.addEdge("mapScan" as never, "gate" as never);
  g.addEdge("gate" as never, END);

  return g.compile();
}

/** Graphviz of the tree, with execution edges dashed. */
export function toDot(): string {
  const colour: Record<string, string> = {
    boot: "#6b7280", morning: "#2f6b4f", visit: "#8a6234",
    followup: "#16233f", cross: "#8a6a2f",
  };
  const lines = [
    "digraph beta_v1_requirement_tree {",
    "  rankdir=LR; compound=true;",
    '  node [shape=box, style=rounded, fontname=Helvetica, fontsize=8];',
  ];
  for (const n of NODES) {
    const shape = n.kind === "function" ? "box" : "folder";
    const label = isLeaf(n) ? `${n.id}\\n${n.module}.${n.fn}` : `${n.id}\\n${n.title}`;
    lines.push(`  "${n.id}" [label="${label}", shape=${shape}, color="${colour[n.phase]}"];`);
  }
  for (const n of NODES) {
    if (n.parent) lines.push(`  "${n.parent}" -> "${n.id}";`);
  }
  for (const n of NODES) {
    for (const d of n.dependsOn ?? []) {
      lines.push(`  "${d}" -> "${n.id}" [style=dashed, color="#b0b6c0", constraint=false];`);
    }
  }
  lines.push("}");
  return lines.join("\n");
}
