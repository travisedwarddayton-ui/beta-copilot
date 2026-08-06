/**
 * Which "implemented" functions actually do the work.
 *
 * The gate proves a function behaves as its requirement says, and readiness
 * proves the file exists with the declared export. Neither catches a function
 * that satisfies its assertions while doing nothing, and extractNote is exactly
 * that: it honours the locked field order, validates, and returns ten empty
 * strings.
 *
 * So this asks a third question, statically: does the body use its inputs, and
 * does what it returns depend on them.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { MODULES } from "../requirements-graph/src/modules.js";

const ROOT = path.resolve(process.cwd());

/**
 * Where a function's body actually lives.
 *
 * The module files are layer boundaries that re export the domain, so reading
 * them finds a re export line and no body. An earlier version of this audit did
 * exactly that and reported every function NOT FOUND, which reads as "nothing
 * is implemented" about a product that was serving both use cases at the time.
 * A tool that cannot find the code must say so, not score it zero.
 */
const DOMAIN = path.resolve(ROOT, "packages/core/src/domain.ts");
const domainSrc = fs.readFileSync(DOMAIN, "utf8");

/** The parameter list, balanced across generics, objects and nested calls. */
function paramsOf(decl: string): string[] {
  const open = decl.indexOf("(");
  if (open < 0) return [];
  let depth = 0;
  const parts: string[] = [];
  let cur = "";
  for (let i = open; i < decl.length; i++) {
    const ch = decl[i]!;
    if ("([{<".includes(ch)) { depth++; if (depth === 1) continue; }
    if (")]}>".includes(ch)) { depth--; if (depth === 0) { parts.push(cur); return parts.map((x) => x.trim()).filter(Boolean); } }
    if (ch === "," && depth === 1) { parts.push(cur); cur = ""; continue; }
    cur += ch;
  }
  return parts.map((x) => x.trim()).filter(Boolean);
}

interface Verdict { module: string; fn: string; flags: string[] }
const verdicts: Verdict[] = [];
const missingFiles: string[] = [];
const notFound: string[] = [];

for (const m of MODULES) {
  const file = path.resolve(ROOT, m.path);
  let src: string;
  try { src = fs.readFileSync(file, "utf8"); } catch { missingFiles.push(m.id); continue; }
  // Follow the boundary through to the implementation it re exports.
  if (/^\s*export \{[^}]*\} from|^\s*export \* from/m.test(src)) src = domainSrc;

  for (const fn of Object.keys(m.exports)) {
    // Grab the declaration and a generous slice of the body.
    const re = new RegExp(`export (?:async )?(?:function|const) ${fn}\\b([\\s\\S]{0,2200}?)\\n(?=export |$)`, "m");
    const hit = re.exec(src);
    if (!hit) { notFound.push(`${m.id}.${fn}`); continue; }
    const body = hit[1] ?? "";
    const flags: string[] = [];

    // Parameters the signature declares.
    //
    // Taken by balancing brackets rather than by the first close paren, and
    // split on top level commas only. The naive version read Promise<string>
    // as a parameter named "string>" and then reported every function that
    // returns a promise as ignoring an argument it never had.
    const sig = paramsOf(body);
    const params = sig
      .map((p) => p.replace(/^\.\.\./, "").split(":")[0]!.split("=")[0]!.trim())
      .filter((p) => /^[a-zA-Z_$][\w$]*$/.test(p));
    const afterSig = body.slice(body.indexOf("{"));

    const unused = params.filter((p) => {
      const uses = (afterSig.match(new RegExp(`\\b${p}\\b`, "g")) ?? []).length;
      return uses === 0;
    });
    if (unused.length) flags.push(`ignores ${unused.join(",")}`);

    // An explicit discard is the author admitting the input is unused.
    const voided = [...afterSig.matchAll(/\bvoid (\w+)/g)].map((x) => x[1]);
    if (voided.length) flags.push(`discards ${voided.join(",")}`);

    // Returns only empty strings, empty arrays, zeroes or a fixed shape.
    //
    // Derivation is traced one level through locals. Without that, any function
    // that computes into a variable and returns the variable looked constant,
    // which flagged ten real implementations and buried the two stubs among
    // them. An audit whose noise hides its own findings is not an audit.
    const locals = new Map<string, string>();
    for (const m of afterSig.matchAll(/\b(?:const|let|var)\s+([\w$]+)\s*=\s*([^;\n]{0,200})/g)) {
      locals.set(m[1]!, m[2] ?? "");
    }
    const derivesFromInput = (expr: string, depth = 0): boolean => {
      if (params.some((p) => new RegExp(`\\b${p}\\b`).test(expr))) return true;
      if (depth > 2) return false;
      for (const [name, init] of locals) {
        if (new RegExp(`\\b${name}\\b`).test(expr) && derivesFromInput(init, depth + 1)) return true;
      }
      // Mutation counts too: a local pushed to inside a loop over a parameter.
      for (const name of locals.keys()) {
        if (!new RegExp(`\\b${name}\\b`).test(expr)) continue;
        const mutated = new RegExp(`\\b${name}\\.(push|set|add|concat)\\b|\\b${name}\\s*[+]?=`, "g");
        for (const m of afterSig.matchAll(mutated)) {
          const line = afterSig.slice(m.index, m.index + 160);
          if (derivesFromInput(line.replace(new RegExp(`\\b${name}\\b`, "g"), ""), depth + 1)) return true;
        }
      }
      return false;
    };
    const returns = [...afterSig.matchAll(/return ([^;]{0,160});/g)].map((x) => (x[1] ?? "").trim());
    const constantish = returns.filter((r) => /^\{[^}]*\}$/.test(r) && r.length > 2 && !derivesFromInput(r));
    if (constantish.length) flags.push("returns a shape not derived from input");

    // A body that fills a structure with "" is a placeholder by construction.
    if (/=\s*""/.test(afterSig) && /for \(const .* of [A-Z_]+/.test(afterSig)) {
      flags.push("fills every field with an empty string");
    }
    if (/\brows: \[\] as unknown\[\]|rows: 0\b|sources: \[/.test(afterSig) && returns.length) {
      flags.push("returns fixed placeholder data");
    }

    if (flags.length) verdicts.push({ module: m.id, fn, flags });
  }
}

const total = MODULES.reduce((n, m) => n + Object.keys(m.exports).length, 0);
console.log(`AUDITED ${total} declared exports across ${MODULES.length} modules\n`);
console.log(`SUSPECT: ${verdicts.length}\n`);
for (const v of verdicts.sort((a, b) => a.module.localeCompare(b.module))) {
  console.log(`  ${v.module}.${v.fn}`.padEnd(48) + v.flags.join("; "));
}
// Not found is a gap in this audit's reach, not a verdict about the code, and
// it is reported separately so it can never be read as a stub count.
if (missingFiles.length) console.log(`\nmodule file absent: ${missingFiles.join(", ")}`);
if (notFound.length) {
  console.log(`\nCOULD NOT LOCATE A BODY (${notFound.length}), audit reach not a verdict:`);
  for (const n of notFound) console.log(`  ${n}`);
}
const inspected = total - notFound.length;
console.log(`\ninspected ${inspected} of ${total} declared exports`);
console.log(`clean: ${inspected - verdicts.length} of ${inspected} inspected`);
if (verdicts.length) process.exitCode = 0;
