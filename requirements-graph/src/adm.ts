/**
 * ADM coverage. The architecture document and the requirement database are the
 * same thing seen twice, so coverage between them is computed rather than
 * claimed.
 *
 * Three things are asserted, all at a one hundred percent threshold:
 *
 *   node coverage    every node in the tree belongs to at least one ADM phase.
 *                    A requirement no phase discusses is a requirement the
 *                    architecture did not address.
 *   phase coverage   every ADM phase carries at least one node. A phase with no
 *                    node is a section written from imagination.
 *   source coverage  every slide of the client facing proposal that carries a
 *                    requirement is claimed by at least one node. This is what
 *                    "grounded in the totality of the provided documents" means
 *                    operationally: no slide was skimmed.
 *
 * Assignment is by declared rule rather than by hand, so the mapping is
 * auditable in one place and cannot rot silently as nodes are added. Overrides
 * are explicit and each says why.
 */

import { NODES, childrenOf, isLeaf, type TreeNode } from "./tree.js";

export type AdmPhase =
  | "PRELIM" | "A" | "B" | "C_DATA" | "C_APP" | "D" | "E" | "F" | "G" | "H" | "RM";

export const ADM_TITLES: Record<AdmPhase, string> = {
  PRELIM: "Preliminary, framework and principles",
  A: "Architecture Vision",
  B: "Business Architecture",
  C_DATA: "Information Systems, data",
  C_APP: "Information Systems, application",
  D: "Technology Architecture",
  E: "Opportunities and Solutions",
  F: "Migration Planning",
  G: "Implementation Governance",
  H: "Architecture Change Management",
  RM: "Requirements Management",
};

/**
 * E and RM are universal by construction and are asserted as such rather than
 * assigned node by node: Phase E partitions every leaf into work packages, and
 * Requirements Management is the database itself. Saying so is more honest than
 * writing the same two labels onto every row.
 */
export const UNIVERSAL: AdmPhase[] = ["E", "RM"];

/**
 * Explicit overrides. Each adds a phase the rules below cannot infer from a
 * module path, and each states the reason.
 */
const OVERRIDE: Record<string, { phases: AdmPhase[]; why: string }> = {
  "R2.4":    { phases: ["PRELIM"], why: "the deterministic plan key is how the idempotency principle is enforced" },
  "X4.b":    { phases: ["PRELIM"], why: "replay safe enqueue is the same principle at the device boundary" },
  "R25.7":   { phases: ["PRELIM"], why: "the injectable store is how concurrent measurement stays deterministic" },
  "X1.a":    { phases: ["PRELIM", "G"], why: "identity from token claims only is the security principle, and the audit depends on it" },
  "R5.2.a":  { phases: ["PRELIM", "G"], why: "the approval identifier is the invariant the whole governance model rests on" },
  "X7.a":    { phases: ["G"], why: "the audit trail is the compliance surface for the IT director" },
  "R7.3":    { phases: ["PRELIM", "G"], why: "the layer rule that only the outbound service acts outbound is enforced here" },
  "R6.3.a":  { phases: ["G"], why: "the read only posture is a governance gate, released by acceptance" },
  "R15.1":   { phases: ["E", "F"], why: "the write back connector is the decisive work package and dates the plan" },
  "R15.2":   { phases: ["E", "F"], why: "the documented fallback is what keeps the pilot date off the connector" },
  "R11.1.a": { phases: ["F"], why: "ten users sizes the wider test rather than the architecture" },
  "X6.a":    { phases: ["F"], why: "onboarding material is a migration activity, not a runtime one" },
  "R28.1":   { phases: ["F", "G"], why: "acceptance closes a milestone and is the compliance review point" },
  "R26.1":   { phases: ["H"], why: "reversibility is what makes a future change of direction survivable" },
  "R13.3":   { phases: ["B"], why: "competitor equivalence is the selling moment capability, not just a lookup" },
  "R13.4":   { phases: ["B", "H"], why: "the coverage gap is recorded as a commercial opportunity" },
  "R29.1":   { phases: ["F", "G"], why: "metering is a Run obligation and the evidence behind the invoice" },
  "R29.3":   { phases: ["F", "G"], why: "the monthly cap is a contractual commitment the system has to hold" },
  "R30.1":   { phases: ["G", "H"], why: "the quarterly report is how the group sees usage before committing" },
  "R31.1":   { phases: ["H"], why: "per subsidiary sizing is what makes the rollout a decision rather than a project" },
};

/** Assignment rules, first match wins for the base set. Overrides are added on top. */
function baseFor(n: TreeNode): AdmPhase[] {
  if (n.kind === "root" || n.kind === "phase") return ["A"];
  if (!isLeaf(n)) {
    // A requirement inherits the union of what its children touch.
    const kids = childrenOf(n.id).flatMap(baseFor);
    return [...new Set(kids)];
  }
  const m = n.module ?? "";
  if (m.startsWith("ops/security") || m.startsWith("ops/compliance")) return ["D", "G"];
  if (m.startsWith("ops/metrics")) return ["B", "F", "G"];
  if (m.startsWith("ops/reversibility")) return ["H"];
  if (m.startsWith("ops/delivery")) return ["F", "G"];
  if (m.startsWith("ops/")) return ["F"];
  if (m === "bff/auth") return ["D"];
  if (m === "adapters/powerbi" || m === "adapters/sap") return ["C_DATA", "D"];
  if (m.startsWith("adapters/") || m.startsWith("prospection/")) return ["C_DATA"];
  if (m.startsWith("planner/")) return ["B", "C_APP"];
  if (m.startsWith("graph/")) return ["B", "C_APP"];
  if (m.startsWith("voice/") || m.startsWith("pwa/")) return ["C_APP"];
  if (m.startsWith("outbound/")) return ["C_APP"];
  if (m.startsWith("bff/")) return ["C_APP"];
  return [];
}

export function phasesFor(n: TreeNode): AdmPhase[] {
  const base = baseFor(n);
  const extra = OVERRIDE[n.id]?.phases ?? [];
  return [...new Set([...base, ...extra])];
}

/**
 * Proposal slides that carry a requirement, and therefore must be claimed by at
 * least one node. Slides 1 to 3 are cover, group structure and the partner
 * model: context for the reader, no requirement to implement, so they are
 * excluded here with the reason recorded rather than silently skipped.
 */
export const REQUIREMENT_BEARING_SLIDES = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
export const NON_REQUIREMENT_SLIDES: Record<number, string> = {
  1: "cover and issuer",
  2: "Letztec group structure",
  3: "partner model and verticals",
};

export interface AdmCoverage {
  byPhase: Record<AdmPhase, string[]>;
  unassigned: string[];
  emptyPhases: AdmPhase[];
  citedSlides: number[];
  uncitedSlides: number[];
  nodeCoveragePct: number;
  phaseCoveragePct: number;
  sourceCoveragePct: number;
}

export function computeCoverage(): AdmCoverage {
  const byPhase = Object.fromEntries(
    (Object.keys(ADM_TITLES) as AdmPhase[]).map((p) => [p, [] as string[]]),
  ) as Record<AdmPhase, string[]>;

  const unassigned: string[] = [];
  for (const n of NODES) {
    const ps = phasesFor(n);
    if (ps.length === 0) unassigned.push(n.id);
    for (const p of ps) byPhase[p].push(n.id);
    // E and RM are universal by construction.
    byPhase.E.push(n.id);
    byPhase.RM.push(n.id);
  }
  for (const p of Object.keys(byPhase) as AdmPhase[]) {
    byPhase[p] = [...new Set(byPhase[p])];
  }

  const emptyPhases = (Object.keys(byPhase) as AdmPhase[]).filter((p) => byPhase[p].length === 0);

  const cited = new Set<number>();
  for (const n of NODES) {
    for (const e of n.evidence) {
      const m = e.match(/^P(\d+)$/);
      if (m) cited.add(parseInt(m[1]!, 10));
    }
  }
  const citedSlides = [...cited].sort((a, b) => a - b);
  const uncitedSlides = REQUIREMENT_BEARING_SLIDES.filter((s) => !cited.has(s));

  const pct = (n: number, d: number) => (d === 0 ? 100 : (n / d) * 100);
  return {
    byPhase,
    unassigned,
    emptyPhases,
    citedSlides,
    uncitedSlides,
    nodeCoveragePct: pct(NODES.length - unassigned.length, NODES.length),
    phaseCoveragePct: pct(
      Object.keys(byPhase).length - emptyPhases.length, Object.keys(byPhase).length,
    ),
    sourceCoveragePct: pct(
      REQUIREMENT_BEARING_SLIDES.length - uncitedSlides.length,
      REQUIREMENT_BEARING_SLIDES.length,
    ),
  };
}
