/**
 * Implementation readiness, which is a different claim from coherence.
 *
 * The gate proves the SPECIFICATION is coherent: every requirement names a
 * module that exists in the map, every function is exported by the right layer,
 * every leaf carries an assertion. It has never proved that a single line of the
 * product exists, because a module in modules.ts is a declaration and the gate
 * only ever read the declaration.
 *
 * That gap is invisible in a verdict that says "coherence 100 percent", and a
 * reader is entitled to hear that as "built". So readiness is measured here,
 * reported beside coherence, and deliberately NOT folded into it: a green
 * specification over an empty repository is a true statement about the design
 * and a false one about the product.
 *
 * IMPL_ROOT is where the monorepo is expected to live. Override it when the
 * application is checked out somewhere other than beside this graph.
 */
import fs from "node:fs";
import path from "node:path";

import { MODULES } from "./modules.js";
import { NODES, isLeaf } from "./tree.js";

export const IMPL_ROOT = process.env["IMPL_ROOT"]
  ?? path.resolve(process.cwd(), "..");

export interface ModuleBuildState {
  id: string;
  layer: string;
  declaredPath: string;
  exists: boolean;
  /** Exports the map promises, checked against the file when it is there. */
  missingExports: string[];
}

function readIfPresent(abs: string): string | null {
  try {
    return fs.readFileSync(abs, "utf8");
  } catch {
    return null;
  }
}

export function moduleBuildState(): ModuleBuildState[] {
  return MODULES.map((m) => {
    const abs = path.resolve(IMPL_ROOT, m.path);
    const src = readIfPresent(abs);
    const missing = src === null
      ? Object.keys(m.exports)
      : Object.keys(m.exports).filter(
          (fn) => !new RegExp(`\\b(export\\s+(async\\s+)?(function|const)\\s+)?${fn}\\b`).test(src),
        );
    return {
      id: m.id, layer: m.layer, declaredPath: m.path,
      exists: src !== null, missingExports: missing,
    };
  });
}

export interface Readiness {
  modulesDeclared: number;
  modulesOnDisk: number;
  modulePct: number;
  leavesTotal: number;
  leavesBuilt: number;
  leafPct: number;
  byLayer: Record<string, { declared: number; onDisk: number }>;
  root: string;
}

export function readiness(): Readiness {
  const states = moduleBuildState();
  const onDisk = new Set(states.filter((s) => s.exists).map((s) => s.id));
  const leaves = NODES.filter(isLeaf);
  const built = leaves.filter((l) => onDisk.has((l as { module: string }).module));
  const byLayer: Record<string, { declared: number; onDisk: number }> = {};
  for (const s of states) {
    byLayer[s.layer] ??= { declared: 0, onDisk: 0 };
    byLayer[s.layer]!.declared += 1;
    if (s.exists) byLayer[s.layer]!.onDisk += 1;
  }
  const pct = (a: number, b: number) => (b === 0 ? 0 : Math.round((a / b) * 1000) / 10);
  return {
    modulesDeclared: states.length,
    modulesOnDisk: onDisk.size,
    modulePct: pct(onDisk.size, states.length),
    leavesTotal: leaves.length,
    leavesBuilt: built.length,
    leafPct: pct(built.length, leaves.length),
    byLayer,
    root: IMPL_ROOT,
  };
}
