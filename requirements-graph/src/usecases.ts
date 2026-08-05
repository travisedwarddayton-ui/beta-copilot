/**
 * Use cases.
 *
 * The first version has TWO use cases, and they come from the written scope for
 * Friday's proposal, E1:
 *
 *   UC1  Plan and route the day.  Visit cadence algorithm, geographic route
 *        optimisation, prospect injection into the route.
 *   UC2  Debrief the visit by voice.  Voice to text, a structured note, an
 *        automatic recap email.
 *
 * The other two bullets of E1, simple follow up and voice guided actions, are
 * actions that hang off UC2 rather than use cases in their own right, so they
 * are classified SUPPORTING. Identity, adapters and data ingest are FOUNDATION,
 * needed by both and owned by neither. Security, measurement and delivery are
 * ASSURANCE.
 *
 * DEFERRED is the category that matters commercially. E2 excludes the product
 * catalogue and the pre visit briefs from this first version, and the proposal
 * of the same day sells both. Those nodes stay in the database because they are
 * built and gated, but they are not part of the version one use case set, and
 * the gate refuses to let a deferred node be counted inside one.
 */

import { NODES, type TreeNode } from "./tree.js";

export type UseCase = "UC1" | "UC2" | "SUPPORTING" | "FOUNDATION" | "ASSURANCE" | "DEFERRED";

export const USE_CASE_TITLES: Record<UseCase, string> = {
  UC1: "Plan and route the day",
  UC2: "Debrief the visit by voice",
  SUPPORTING: "Voice actions hanging off the visit",
  FOUNDATION: "Identity, adapters and data, needed by both",
  ASSURANCE: "Security, measurement, delivery and Run",
  DEFERRED: "Excluded from version one by E2, and sold by the proposal",
};

/** E1 bullet one, and E1 bullet two. Everything else is classified against them. */
const UC1_ROOTS = ["R1", "R2", "R3", "R10.2", "X4"];
const UC2_ROOTS = ["R4.1", "C7", "R4.2", "R4.3", "R4.5", "R4.6", "R4.4", "R4.7",
                   "R5.3", "R5.1", "R5.2", "R15"];
const SUPPORTING_ROOTS = ["R7", "R6", "R8.1", "R9", "R10.1", "R12.1"];
const DEFERRED_ROOTS = ["R13", "R14"];
const FOUNDATION_ROOTS = ["X1", "X5", "X2", "R6.3", "R16", "R17", "R19", "X3"];

const ancestry = (n: TreeNode): string[] => {
  const out: string[] = [];
  let cur: TreeNode | undefined = n;
  while (cur) {
    out.push(cur.id);
    cur = NODES.find((x) => x.id === cur!.parent);
  }
  return out;
};

export function useCaseOf(n: TreeNode): UseCase {
  const line = ancestry(n);
  const hit = (roots: string[]) => line.some((id) => roots.includes(id));
  if (hit(DEFERRED_ROOTS)) return "DEFERRED";
  if (hit(UC1_ROOTS)) return "UC1";
  if (hit(UC2_ROOTS)) return "UC2";
  if (hit(SUPPORTING_ROOTS)) return "SUPPORTING";
  if (hit(FOUNDATION_ROOTS)) return "FOUNDATION";
  return "ASSURANCE";
}

export interface UseCaseReport {
  counts: Record<UseCase, number>;
  nodes: Record<UseCase, string[]>;
  /** A deferred node counted inside a version one use case is a scope leak. */
  leaks: string[];
}

export function useCaseReport(): UseCaseReport {
  const nodes = Object.fromEntries(
    (Object.keys(USE_CASE_TITLES) as UseCase[]).map((u) => [u, [] as string[]]),
  ) as Record<UseCase, string[]>;
  for (const n of NODES) {
    if (n.kind === "root" || n.kind === "phase") continue;
    nodes[useCaseOf(n)].push(n.id);
  }
  const counts = Object.fromEntries(
    (Object.keys(nodes) as UseCase[]).map((u) => [u, nodes[u].length]),
  ) as Record<UseCase, number>;

  // A deferred requirement must not appear beneath a version one use case.
  const v1 = new Set([...nodes.UC1, ...nodes.UC2, ...nodes.SUPPORTING]);
  const leaks = nodes.DEFERRED.filter((id) => v1.has(id));
  return { counts, nodes, leaks };
}
