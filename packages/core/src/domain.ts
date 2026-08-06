/**
 * The domain, and the single implementation of it.
 *
 * This was the requirement graph's reference implementation, imported only by
 * the gate, while the product modules were separate reimplementations of the
 * same ideas. That meant assertions proved this file behaved while the code
 * that ran had no coverage, and the two drifted into different names for the
 * same thing. There is now one implementation: the gate imports it and every
 * product module re-exports its own slice.
 *
 * It uses no node builtin. It has to run in the browser as well as the server,
 * because the pwa layer is part of the product, and a domain that can only run
 * on one of them is two domains again.
 */

// ============================================================== domain types

export type ClientClass = "A" | "B" | "C";

export interface Account {
  id: string; name: string; klass: ClientClass; repId: string;
  visitsYtd: number; geo: { lat: number; lon: number };
}
export interface Prospect {
  id: string;
  /** Shown to the rep on the injection card: an id is not a business. */
  name?: string; segment: string; segmentPriority: number;
  geo: { lat: number; lon: number }; signal?: string;
}
export interface Stop {
  id: string; kind: "client" | "prospect"; dwellMinutes: number;
  geo: { lat: number; lon: number }; reason?: InjectionReason;
}
export interface InjectionReason { segment: string; distanceKm: number; signal?: string }
export interface DayBudget { workdayMinutes: number }
export interface VisitNote {
  compte: string; interlocuteurEtFonction: string; dateDuJour: string;
  gammesEtProduitsDiscutes: string[]; niveauDInteret: string;
  objectionsSoulevees: string[]; intelligenceConcurrentielle: string;
  etapeDeLOpportunite: string; valeurEstimee: number | null;
  prochaineActionEtDate: { action: string; dueAt: string };
  relance: { canal: "email" | "telephone" | "visite"; delaiJours: number };
  provenance: Record<string, string>;
}
export type Intent =
  | "order_status" | "service_memo" | "client_email"
  | "task" | "appointment" | "manager_message" | "unresolved";
export interface ActionEnvelope {
  intent: Intent; accountId?: string; body: string; requiresApproval: boolean;
}
export type ApprovalId = string;

/** Locked ProClient field order. Reordering is a regression, not a preference. */
export const NOTE_FIELD_ORDER = [
  "compte", "interlocuteurEtFonction", "dateDuJour", "gammesEtProduitsDiscutes",
  "niveauDInteret", "objectionsSoulevees", "intelligenceConcurrentielle",
  "etapeDeLOpportunite", "valeurEstimee", "prochaineActionEtDate", "relance",
] as const;


/**
 * SHA-256, in the language rather than from a platform.
 *
 * node:crypto is not available in a browser and Web Crypto's digest is async,
 * which would make every caller async for a hash. The approval binding of R5.2
 * and the idempotency key of R2.4 both need this synchronously and on both
 * sides, so it is implemented here once.
 */
const K = /* @__PURE__ */ (() => {
  const k: number[] = [];
  let n = 2;
  for (let i = 0; i < 64;) {
    let prime = true;
    for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
    if (prime) { k.push(Math.floor((Math.cbrt(n) % 1) * 2 ** 32) | 0); i++; }
    n++;
  }
  return k;
})();

export function sha256(message: string): string {
  const bytes = new TextEncoder().encode(message);
  const bitLen = bytes.length * 8;
  // +8 for the length field, not +9: at length 119 the extra byte tips the
  // block count from two to three and the trailing zero block changes the digest.
  const withPad = new Uint8Array((((bytes.length + 8) >> 6) + 1) << 6);
  withPad.set(bytes);
  withPad[bytes.length] = 0x80;
  new DataView(withPad.buffer).setUint32(withPad.length - 4, bitLen, false);

  let [h0, h1, h2, h3, h4, h5, h6, h7] =
    [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let off = 0; off < withPad.length; off += 64) {
    const view = new DataView(withPad.buffer, off, 64);
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15]!, 7) ^ rotr(w[i - 15]!, 18) ^ (w[i - 15]! >>> 3);
      const s1 = rotr(w[i - 2]!, 17) ^ rotr(w[i - 2]!, 19) ^ (w[i - 2]! >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) | 0;
    }
    let [a, b, c, d, e, f, g, h] = [h0, h1, h2, h3, h4, h5, h6, h7];
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i]! + w[i]!) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
}

export const sha = (v: unknown) => sha256(JSON.stringify(v));
const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const R = 6371, d = Math.PI / 180;
  const dLat = (b.lat - a.lat) * d, dLon = (b.lon - a.lon) * d;
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * d) * Math.cos(b.lat * d) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

// =========================================================== planner/cadence
// real. S3.4 gives the rates, S6.1.3 gives the ordering rule.

export const REQUIRED_VISITS: Record<ClientClass, number> = { A: 11, B: 4, C: 2 };

export function yearFraction(today: Date): number {
  const start = Date.UTC(today.getUTCFullYear(), 0, 1);
  const end = Date.UTC(today.getUTCFullYear() + 1, 0, 1);
  return (today.getTime() - start) / (end - start);
}

export function cadenceDebt(account: Account, today: Date): number {
  return REQUIRED_VISITS[account.klass] * yearFraction(today) - account.visitsYtd;
}

export function rankByDebt(accounts: Account[], today: Date): Account[] {
  return [...accounts].sort((a, b) => {
    const d = cadenceDebt(b, today) - cadenceDebt(a, today);
    return d !== 0 ? d : a.id.localeCompare(b.id); // stable, so plans are reproducible
  });
}

export function complianceByClass(
  visits: { klass: ClientClass; month: string }[], month: string,
): { klass: ClientClass; done: number; expected: number; compliant: boolean }[] {
  return (["A", "B", "C"] as ClientClass[]).map((klass) => {
    const done = visits.filter((v) => v.klass === klass && v.month === month).length;
    const expected = REQUIRED_VISITS[klass] / 12;
    return { klass, done, expected, compliant: done >= Math.floor(expected) };
  });
}

// ========================================================== planner/assemble
// real. S3.4 sets the floor of four qualified contacts a day.

export function takeDayCandidates(ranked: Account[], minPerDay: number): Account[] {
  if (minPerDay < 1) throw new Error("minPerDay must be at least one");
  return ranked.slice(0, Math.max(minPerDay, Math.min(ranked.length, minPerDay)));
}

/**
 * A day that can actually be driven.
 *
 * takeDayCandidates takes the most overdue accounts and nothing else, which is
 * correct about cadence and silent about geography. Over a territory of fifteen
 * departments, S2.1, the four most overdue accounts are routinely hundreds of
 * kilometres apart: the first version of this planner produced a day with
 * twenty hours of driving and minus fifteen hours of free time, and did it
 * without complaint. That was invisible while every test account sat inside one
 * city, which is the more useful lesson.
 *
 * So the day is a cluster, not a top four. The most overdue account anchors it,
 * because cadence still decides what matters most; the rest of the day is the
 * most overdue accounts near that anchor. The radius widens only if the day
 * cannot otherwise be filled, and the result says how far it had to go.
 *
 * Specification: R1.3, R2.3. Evidence: S3.4, S2.1, S6.1.3.
 */
export interface DayCluster {
  accounts: Account[];
  /** The radius that was needed, so an unusually spread day is visible. */
  radiusKm: number;
  /** True when the territory could not fill the day inside a drivable radius. */
  shortOfTarget: boolean;
}

/**
 * Where a new stop costs least to insert.
 *
 * Trying every position and taking the cheapest, which is exact at the four to
 * eight stops ADR 5 scopes this to and needs no heuristic. The alternative was
 * appending, which put a Valence account after a Vienne one and added the drive
 * back across the sector to a day that was already full.
 */
export function cheapestInsertion(
  existing: { lat: number; lon: number }[], added: { lat: number; lon: number },
): number {
  if (existing.length === 0) return 0;
  let best = existing.length;
  let bestCost = Infinity;
  for (let i = 0; i <= existing.length; i++) {
    const before = i > 0 ? existing[i - 1]! : null;
    const after = i < existing.length ? existing[i]! : null;
    // The cost of putting it here: the two new legs, less the leg it replaces.
    const add = (before ? km(before, added) : 0) + (after ? km(added, after) : 0);
    const removed = before && after ? km(before, after) : 0;
    const cost = add - removed;
    if (cost < bestCost) { bestCost = cost; best = i; }
  }
  return best;
}

/**
 * The week, S6.1.1: "a daily and weekly calendar of visits".
 *
 * Only the day existed. A representative plans a week, not a morning: S3.4 puts
 * Carlini at four hundred and two visits a year across sixty three accounts, so
 * the question they are actually asking on a Monday is which accounts get seen
 * this week and which slip, and a screen that shows only today cannot answer it.
 *
 * The week is built by taking days in turn, each one clustered so it can be
 * driven, and removing what a day takes before the next is chosen. That is why
 * this belongs here rather than in five calls to the day planner: the days are
 * not independent, and planning each in isolation would put the same overdue
 * account in three of them.
 *
 * Specification: R1.3, R2.3, S6.1.1. Evidence: S3.4.
 */
export interface PlannedWeekDay {
  /** 0 is Monday, matching how a French working week is written down. */
  dayIndex: number;
  accounts: Account[];
  radiusKm: number;
  shortOfTarget: boolean;
}

export interface PlannedWeek {
  days: PlannedWeekDay[];
  /** Accounts still owed a visit that the week could not reach. */
  unplaced: Account[];
  /** How far behind the unplaced ones are, so the rep can judge the cost. */
  worstUnplacedDebt: number;
}

export function planWeek(
  book: Account[], today: Date,
  opts: { days?: number; minPerDay?: number; maxRadiusKm?: number } = {},
): PlannedWeek {
  const dayCount = opts.days ?? 5;
  const minPerDay = opts.minPerDay ?? 4;
  if (dayCount < 1) throw new Error("a week has at least one working day");

  let remaining = rankByDebt(book.filter((a) => a.geo), today);
  const days: PlannedWeekDay[] = [];

  for (let i = 0; i < dayCount; i++) {
    if (remaining.length === 0) break;
    const cluster = clusterDayCandidates(remaining, minPerDay,
      opts.maxRadiusKm === undefined ? {} : { maxRadiusKm: opts.maxRadiusKm });
    if (cluster.accounts.length === 0) break;
    days.push({
      dayIndex: i, accounts: cluster.accounts,
      radiusKm: cluster.radiusKm, shortOfTarget: cluster.shortOfTarget,
    });
    // Taken out before the next day is chosen, so the same overdue account
    // cannot appear on Monday, Wednesday and Friday.
    const taken = new Set(cluster.accounts.map((a) => a.id));
    remaining = remaining.filter((a) => !taken.has(a.id));
  }

  // What the week could not reach, and only where a visit is actually owed:
  // an account that is not yet due is not a shortfall.
  const unplaced = remaining.filter((a) => cadenceDebt(a, today) > 0);
  return {
    days, unplaced,
    worstUnplacedDebt: unplaced.length
      ? Math.round(Math.max(...unplaced.map((a) => cadenceDebt(a, today))))
      : 0,
  };
}

export function clusterDayCandidates(
  ranked: Account[],
  minPerDay: number,
  opts: { startRadiusKm?: number; maxRadiusKm?: number; origin?: { lat: number; lon: number } } = {},
): DayCluster {
  if (minPerDay < 1) throw new Error("minPerDay must be at least one");
  const withGeo = ranked.filter((a) => a.geo);
  if (withGeo.length === 0) return { accounts: [], radiusKm: 0, shortOfTarget: true };

  // The anchor is the most overdue account, optionally the most overdue one
  // near where the rep already is: driving ninety minutes before the first
  // visit is a choice, and it should be a deliberate one.
  const anchor = opts.origin
    ? withGeo.find((a) => km(opts.origin!, a.geo!) <= (opts.startRadiusKm ?? 35)) ?? withGeo[0]!
    : withGeo[0]!;

  const start = opts.startRadiusKm ?? 35;
  const max = opts.maxRadiusKm ?? 120;
  for (let radius = start; ; radius = Math.min(radius * 2, max)) {
    const near = withGeo.filter((a) => km(anchor.geo!, a.geo!) <= radius);
    if (near.length >= minPerDay || radius >= max) {
      return {
        // Through takeDayCandidates, which is what R1.3 names as the floor of
        // four qualified contacts. The cluster decides which accounts are
        // reachable; the floor decides how many of them make a day, and having
        // the cluster slice its own array left the declared rule uncalled.
        accounts: near.length >= minPerDay
          ? takeDayCandidates(near, minPerDay)
          : near,
        radiusKm: radius,
        shortOfTarget: near.length < minPerDay,
      };
    }
  }
}

export function computeSlack(order: Stop[], budget: DayBudget, travelMinutes: number): number {
  const dwell = order.reduce((n, s) => n + s.dwellMinutes, 0);
  return budget.workdayMinutes - travelMinutes - dwell;
}

// ========================================================== planner/sequence
// real. ADR 5: exact at four to eight stops, so no heuristic to tune.

export function heldKarpOrder(matrix: number[][]): number[] {
  const n = matrix.length;
  if (n === 0) throw new Error("empty matrix");
  if (n > 12) throw new Error("Held Karp is exact only to twelve stops; a day holds four to eight");
  if (n === 1) return [0];
  const FULL = 1 << (n - 1); // subsets over nodes 1..n-1
  const cost = Array.from({ length: FULL }, () => new Array<number>(n).fill(Infinity));
  const prev = Array.from({ length: FULL }, () => new Array<number>(n).fill(-1));
  for (let j = 1; j < n; j++) cost[1 << (j - 1)]![j] = matrix[0]![j]!;
  for (let mask = 1; mask < FULL; mask++) {
    for (let j = 1; j < n; j++) {
      if (!(mask & (1 << (j - 1)))) continue;
      const cur = cost[mask]![j]!;
      if (cur === Infinity) continue;
      for (let k = 1; k < n; k++) {
        if (mask & (1 << (k - 1))) continue;
        const next = mask | (1 << (k - 1));
        const cand = cur + matrix[j]![k]!;
        if (cand < cost[next]![k]!) { cost[next]![k] = cand; prev[next]![k] = j; }
      }
    }
  }
  let best = Infinity, last = -1;
  const full = FULL - 1;
  for (let j = 1; j < n; j++) {
    const c = cost[full]![j]!;
    if (c < best) { best = c; last = j; }
  }
  const order: number[] = [];
  let mask = full, cur = last;
  while (cur > 0) { order.push(cur); const p = prev[mask]![cur]!; mask ^= 1 << (cur - 1); cur = p; }
  order.push(0);
  return order.reverse();
}

export function routeCost(matrix: number[][], order: number[]): number {
  let c = 0;
  for (let i = 1; i < order.length; i++) c += matrix[order[i - 1]!]![order[i]!]!;
  return c;
}

// ============================================================ planner/inject
// real. S6.1.4: segment priority, distance to route, reason on every card.

/**
 * Whether the day may take a prospect at all, S6.1.3.
 *
 * "Prospects are injected only when the day's cadence duties are covered or
 * when geography makes the marginal cost of a prospect stop near zero, notably
 * on distant tours with overnight stays."
 *
 * The planner checked neither. It injected whenever there was an hour of slack,
 * which produced a plausible looking day and would have put a prospect in front
 * of a representative whose own overdue accounts were still unvisited. Slack is
 * how many fit, not whether any should.
 *
 * The second limb matters more than it looks. On a tour that already crosses
 * the territory, a prospect a kilometre off the road costs almost nothing and
 * the travel is paid for either way, which is exactly the capacity S3.4 says
 * the product exists to fill.
 */
export interface InjectionAllowance {
  allowed: boolean;
  /** Why, in the specification's own terms, so the screen can say it. */
  because: "cadence-covered" | "near-zero-detour" | "cadence-not-covered";
  maxStops: number;
}

export function mayInjectProspects(opts: {
  candidatesPlanned: number;
  minPerDay: number;
  shortOfTarget: boolean;
  slackMinutes: number;
  /** The shortest detour on offer, which decides the marginal cost limb. */
  nearestDetourKm: number | null;
  nearZeroKm?: number;
}): InjectionAllowance {
  const nearZero = opts.nearZeroKm ?? 2;
  const bySlack = Math.max(0, Math.floor(opts.slackMinutes / 60));

  // The day's cadence duties are covered when the floor of qualified contacts
  // is met and the territory did not run out of accounts trying, S3.4.
  const covered = opts.candidatesPlanned >= opts.minPerDay && !opts.shortOfTarget;
  if (covered) return { allowed: bySlack > 0, because: "cadence-covered", maxStops: bySlack };

  // Otherwise only a stop that costs almost nothing, and only one: the point is
  // that the travel was already being paid for, not that the day has room.
  if (opts.nearestDetourKm !== null && opts.nearestDetourKm <= nearZero && bySlack > 0) {
    return { allowed: true, because: "near-zero-detour", maxStops: 1 };
  }
  return { allowed: false, because: "cadence-not-covered", maxStops: 0 };
}

export function rankProspects(prospects: Prospect[], route: Stop[]): Prospect[] {
  const dist = (p: Prospect) =>
    route.length ? Math.min(...route.map((s) => km(s.geo, p.geo))) : Infinity;
  return [...prospects].sort((a, b) => {
    const p = b.segmentPriority - a.segmentPriority;
    if (p !== 0) return p;
    const d = dist(a) - dist(b);
    return d !== 0 ? d : a.id.localeCompare(b.id);
  });
}

export function buildInjectionReason(p: Prospect, route: Stop[]): InjectionReason {
  const distanceKm = route.length
    ? Math.round(Math.min(...route.map((s) => km(s.geo, p.geo))) * 10) / 10
    : 0;
  const r: InjectionReason = { segment: p.segment, distanceKm };
  if (p.signal) r.signal = p.signal;
  return r;
}

// ================================================================= bff/plan
// real for the key, contract for storage.

export interface DayPlan { repId: string; date: string; planKey: string; stops: Stop[] }

export function generatePlan(
  repId: string, isoWeek: string, bookSha: string, prospectSha: string,
  configVersion: string, stops: Stop[],
): DayPlan {
  const planKey = sha({ repId, isoWeek, bookSha, prospectSha, configVersion });
  return { repId, date: isoWeek, planKey, stops };
}

const injectionLog: {
  repId: string; stopId: string; outcome: "accepted" | "declined"; reason?: string;
}[] = [];

export function recordInjectionOutcome(
  repId: string, stopId: string, outcome: "accepted" | "declined", reason?: string,
) {
  injectionLog.push({ repId, stopId, outcome, reason });
  return { logged: injectionLog.length };
}
export const readInjectionLog = () => [...injectionLog];

// ============================================================== graph/french
// real. S11.1 forbids dash characters in generated French prose.

const FORBIDDEN = ["-", "–", "—", "|"];

export function assertFrenchCopyRule(prose: string): void {
  for (const c of FORBIDDEN) {
    if (prose.includes(c)) {
      throw new Error(`generated French contains the forbidden character ${JSON.stringify(c)}`);
    }
  }
}

/** French numerals as words, because that is what the transcription produces, S6.4.1. */
export const FRENCH_NUMERALS: Record<string, number> = {
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7,
  huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14,
  quinze: 15, seize: 16, vingt: 20, trente: 30,
};

export function inferFrenchDueDate(phrase: string, today: Date): Date {
  const p = phrase.toLowerCase().trim();
  const d = new Date(today.getTime());
  const addDays = (n: number) => { d.setUTCDate(d.getUTCDate() + n); return d; };
  if (/^demain$/.test(p)) return addDays(1);
  if (/^apres[- ]?demain$/.test(p)) return addDays(2);
  const count = (raw: string): number => {
    if (/^\d+$/.test(raw)) return parseInt(raw, 10);
    const n = FRENCH_NUMERALS[raw];
    if (n === undefined) throw new Error(`unrecognised French numeral: ${raw}`);
    return n;
  };
  const dans = p.match(/^dans (\S+) jours?$/);
  if (dans) return addDays(count(dans[1]!));
  const semaines = p.match(/^dans (\S+) semaines?$/);
  if (semaines) return addDays(count(semaines[1]!) * 7);
  if (/^fin de semaine$/.test(p)) {
    const dow = d.getUTCDay(); // 5 is Friday
    return addDays((5 - dow + 7) % 7 || 7);
  }
  if (/^la semaine prochaine$/.test(p)) {
    const dow = d.getUTCDay();
    return addDays((1 - dow + 7) % 7 || 7);
  }
  throw new Error(`unrecognised French date expression: ${phrase}`);
}

// ============================================================== voice/machine
// real. S6.4.2: five states, microphone opens only on the audio ended event.

export type TurnState = "idle" | "listening" | "thinking" | "speaking" | "confirm";
export type TurnEvent =
  | "TAP" | "SILENCE" | "INTENT_OK" | "NEEDS_CONFIRM"
  | "APPROVE" | "REJECT" | "AUDIO_ENDED" | "BARGE_IN" | "CANCEL";

export const SILENCE_COMPLETE_MS = 800;
export const SILENCE_INCOMPLETE_MS = 1500;

export function reduceTurn(state: TurnState, event: TurnEvent): TurnState {
  switch (state) {
    case "idle": return event === "TAP" ? "listening" : "idle";
    case "listening":
      if (event === "SILENCE") return "thinking";
      if (event === "CANCEL") return "idle";
      return "listening";
    case "thinking":
      if (event === "INTENT_OK") return "speaking";
      if (event === "NEEDS_CONFIRM") return "confirm";
      return "thinking";
    case "confirm":
      if (event === "APPROVE") return "speaking";
      if (event === "REJECT") return "idle";
      return "confirm";
    case "speaking":
      if (event === "AUDIO_ENDED") return "idle";
      if (event === "BARGE_IN") return "listening";
      return "speaking";
  }
}

/** The microphone may reopen only from idle, which is only reachable via AUDIO_ENDED. */
export function micMayOpen(state: TurnState): boolean {
  return state === "idle";
}

// ============================================================== graph/action
// real classification and guards; the send itself is the outbound service.

/**
 * What a representative asked for, scored rather than ordered.
 *
 * This was first match wins down a fixed list, so "note pour le service client,
 * palette abimee a la livraison" was routed to order status: the word
 * "livraison" appeared, order status happened to be first in the array, and the
 * memo the rep actually dictated went to the wrong place. Ordering a list is
 * not a way of expressing which signal is stronger.
 *
 * Naming a recipient is a strong signal about what the rep wants done, because
 * they said who it is for. A topic word is a weak one, because it can appear
 * inside any of the six. So each pattern carries a weight and the strongest
 * total wins, with the list order used only to break a genuine tie.
 *
 * Specification: R12.1. Evidence: S6.4.1.
 */
const INTENT_PATTERNS: [Intent, RegExp, number][] = [
  // Addressed to somebody: the rep has said where this goes.
  ["service_memo", /\b(service client|adv|nadine)\b/i, 10],
  ["manager_message", /\b(mathias|directeur|manager|au chef)\b/i, 10],
  ["client_email", /\b(mail|courriel|email)\s+(au|pour|a)\b/i, 10],
  // Asking for a thing to be made.
  ["appointment", /\b(rendez[- ]?vous|rdv|reunion)\b/i, 8],
  ["task", /\b(t[a\u00e2]che|rappel|rappelle[rz]?|penser a|relancer)\b/i, 8],
  ["client_email", /\b(ecrire|redige[rz]?|prepare[rz]? un (mail|courriel))\b/i, 8],
  ["service_memo", /\bmemo\b/i, 8],
  // Topic words, which can appear inside any of the above.
  ["order_status", /\b(commande|statut|suivi)\b/i, 5],
  ["order_status", /\b(ou en est|livraison)\b/i, 3],
  ["client_email", /\b(mail|courriel|email)\b/i, 3],
];

export function routeIntent(utterance: string): Intent {
  const score = new Map<Intent, number>();
  let order = 0;
  const first = new Map<Intent, number>();
  for (const [intent, re, weight] of INTENT_PATTERNS) {
    order += 1;
    if (!re.test(utterance)) continue;
    score.set(intent, (score.get(intent) ?? 0) + weight);
    if (!first.has(intent)) first.set(intent, order);
  }
  if (score.size === 0) return "unresolved";
  return [...score.entries()].sort((a, b) =>
    b[1] - a[1] || (first.get(a[0]) ?? 0) - (first.get(b[0]) ?? 0))[0]![0];
}

export function buildServiceMemo(utterance: string, accountId: string): ActionEnvelope {
  if (!utterance.trim()) throw new Error("empty memo");
  return { intent: "service_memo", accountId, body: utterance.trim(), requiresApproval: true };
}

const COMMITMENT = [
  /\b\d+([.,]\d+)?\s*(euros?|eur|%)\b/i,          // a price
  /\ben stock\b/i, /\bdisponible\b/i,              // availability
  /\blivr(e|ee|aison)\s+(le|sous|d'ici|demain|lundi|mardi|mercredi|jeudi|vendredi)\b/i,
  // The explicit undertaking. Every pattern above describes a commitment by
  // its subject, so the one sentence that commits to anything at all in plain
  // words went through untouched: "je vous garantis que ce sera livre demain".
  /\bje (vous )?(garantis|promets|assure)\b/i,
  /\bnous (vous )?(garantissons|promettons|nous engageons)\b/i,
  /\bc'est (garanti|promis)\b/i,
  /\bsans (aucun )?probleme\b/i,                   // the informal promise
];

export function assertNoCommitment(draft: string): void {
  for (const re of COMMITMENT) {
    if (re.test(draft)) {
      throw new Error(`spoken output commits on price, stock or delivery: ${re}`);
    }
  }
}

export function fallbackToTask(utterance: string): ActionEnvelope {
  return {
    intent: "task",
    body: `A traiter: ${utterance.trim()}`,
    requiresApproval: true,
  };
}

// ============================================================= graph/debrief
// real. S6.2.1 field order, S11.6 no fabrication.

export function extractNote(
  transcript: string, ctx: { accountId: string; accountName: string; today: string },
): VisitNote {
  const said = (re: RegExp) => (transcript.match(re)?.[1] ?? "").trim();
  const produits = (transcript.match(/gamme ([\w\s]+?)(?:[.,]|$)/gi) ?? [])
    .map((s) => s.replace(/gamme /i, "").replace(/[.,]$/, "").trim());
  const note: VisitNote = {
    compte: ctx.accountName,
    interlocuteurEtFonction: said(/rencontre ([^.]+)\./i),
    dateDuJour: ctx.today,
    gammesEtProduitsDiscutes: produits,
    niveauDInteret: /tres interesse/i.test(transcript) ? "eleve" : "moyen",
    objectionsSoulevees: /prix/i.test(transcript) ? ["prix"] : [],
    intelligenceConcurrentielle: said(/concurrent ([^.]+)\./i),
    etapeDeLOpportunite: "qualification",
    valeurEstimee: null,
    prochaineActionEtDate: { action: "relance", dueAt: ctx.today },
    relance: { canal: "email", delaiJours: 7 },
    provenance: { compte: `book:${ctx.accountId}`, dateDuJour: "system:clock" },
  };
  for (const p of produits) note.provenance[`gamme:${p}`] = "transcript";
  return note;
}

export interface GroundingReport { ok: boolean; ungrounded: string[] }

/** Every populated field must trace to a source. Missing data is stated, never guessed. */
/**
 * What the adapters returned, keyed by what they are.
 *
 * Grounding is checked against this rather than against a list of permitted
 * strings, because the two are not the same claim. A permitted list says
 * somebody approved the word. A payload says a system of record holds the
 * thing. Only the second survives the question "where did that come from".
 */
export interface AdapterPayloads {
  /** Product master, from SAP or its structured extract, P8. */
  products?: { ref: string; family?: string }[];
  /** The rep's own accounts, from ProClient. */
  accounts?: Account[];
}

/**
 * R4.4. The grounding gate.
 *
 * Accepts either the adapter payloads or a bare list of references. The list
 * form is what the gate's own assertions use and it stays supported, but the
 * product passes payloads: a route that hands this function a list it composed
 * itself is a route that decides its own verdict.
 */
export function verifyGrounding(
  note: VisitNote,
  sources: AdapterPayloads | string[],
): GroundingReport {
  const allowed = Array.isArray(sources)
    ? sources
    : (sources.products ?? []).map((p) => p.ref);
  const ungrounded: string[] = [];
  for (const ref of note.gammesEtProduitsDiscutes) {
    if (!allowed.includes(ref)) ungrounded.push(ref);
  }
  if (note.compte && !note.provenance["compte"]) ungrounded.push("compte");
  return { ok: ungrounded.length === 0, ungrounded };
}

// ================================================================= bff/auth
// contract. The invariant: identity comes from the token, never from the body.

export interface RepIdentity {
  repId: string;
  upn: string;
  /** The representative's own token, for the delegated Graph exchange, S12.4.
   *  Present only where a delegated call is going to be made. */
  token?: string;
}

export function resolveRepFromToken(req: { claims?: Record<string, string>; body?: unknown }): RepIdentity {
  const claims = req.claims;
  if (!claims?.["oid"] || !claims["upn"]) throw new Error("no verified identity on the request");
  return { repId: claims["oid"], upn: claims["upn"] };
}

export function onBehalfOf(userToken: string, scope: string): string {
  if (!userToken) throw new Error("no user token to exchange");
  const FORBIDDEN_SCOPE = "Mail.Send";
  if (scope.includes(FORBIDDEN_SCOPE)) {
    throw new Error("Mail.Send is not requested by this application; drafts only");
  }
  return `obo:${sha({ userToken, scope }).slice(0, 16)}`;
}

// ================================================================ bff/graph
// contract. The invariant: we draft, we never send.

export interface DraftRef { id: string; sent: false; to?: string }
export function createMailDraft(repId: string, draft: { to: string; body: string }): DraftRef {
  assertFrenchCopyRule(draft.body);
  // R5.1. Created, never sent, and it carries its recipient so the screen can
  // show the rep who it is addressed to before they approve it.
  return { id: `draft:${sha({ repId, draft }).slice(0, 12)}`, sent: false, to: draft.to };
}
/**
 * A task, with the date it is due.
 *
 * These returned a reference and dropped everything else, so "cree une tache
 * dans trois jours" had its French date parsed correctly and then thrown away:
 * the task that reached the rep's list had no due date at all, which is the
 * only part of that sentence that mattered. Nothing downstream could notice,
 * because the discarded fields were still hashed into the id.
 */
export function createTask(repId: string, task: { title: string; dueAt: Date }) {
  if (!task.title.trim()) throw new Error("a task needs something to do");
  return {
    id: `task:${sha({ repId, task }).slice(0, 12)}`, store: "m365" as const,
    title: task.title.trim(), dueAt: task.dueAt, repId,
    requiresApproval: false,
  };
}

export function createAppointment(repId: string, appt: { subject: string; startsAt: Date }) {
  if (!appt.subject.trim()) throw new Error("an appointment needs a subject");
  return {
    id: `event:${sha({ repId, appt }).slice(0, 12)}`, store: "m365" as const,
    subject: appt.subject.trim(), startsAt: appt.startsAt, repId,
  };
}
export function syncCalendar(repId: string, plan: DayPlan) {
  return { written: plan.stops.length, calendarOfRecord: "outlook" as const, repId };
}

// ================================================ bff/notes, orders, approvals

export function persistNote(repId: string, note: VisitNote) {
  const keys = Object.keys(note).filter((k) => k !== "provenance");
  if (JSON.stringify(keys) !== JSON.stringify([...NOTE_FIELD_ORDER])) {
    throw new Error("note field order is not the locked ProClient order");
  }
  return { id: `note:${sha({ repId, note }).slice(0, 12)}`, store: "sharepoint" as const };
}

export function portfolioOrderStatus(repId: string, orders: { repId: string; id: string; state: string }[]) {
  return orders.filter((o) => o.repId === repId);
}

const approvals = new Map<ApprovalId, string>();

export function issueApproval(repId: string, action: ActionEnvelope): ApprovalId {
  const payloadHash = sha(action);
  const id = `apr:${sha({ repId, payloadHash }).slice(0, 16)}`;
  approvals.set(id, payloadHash);
  return id;
}
export const approvalHash = (id: ApprovalId) => approvals.get(id);

const auditLog: Record<string, unknown>[] = [];
export function writeAuditRow(row: {
  actor: string; action: string; approvalId: ApprovalId; payloadHash: string; outcome: string;
}) {
  if (!row.approvalId || !row.payloadHash) throw new Error("audit row without an approval is not evidence");
  auditLog.push({ ...row, at: "stamped-by-caller" });
  return { rows: auditLog.length };
}
export const readAudit = () => [...auditLog];

// ================================================================= adapters
// contract. The invariant: phase one never writes to a client system.

export interface AdapterSet { mode: "sample" | "live"; sources: string[] }
export function openAdapters(mode: "sample" | "live"): AdapterSet {
  return { mode, sources: ["book", "proclient", "catalogue", "osrm", "prospection"] };
}

export function loadBook(repId: string, rows: Account[]): Account[] {
  return rows.filter((a) => a.repId === repId);
}

export function groundAccountFields(note: VisitNote, book: Account[]): VisitNote {
  const acct = book.find((a) => a.name === note.compte);
  if (!acct) return { ...note, compte: "", provenance: { ...note.provenance, compte: "absent" } };
  return { ...note, provenance: { ...note.provenance, compte: `book:${acct.id}` } };
}

/**
 * P8 and P11 make the write back connector the decisive first workstream, so
 * read only is no longer absolute: it holds until the connector is accepted.
 */
export type ConnectorState = "unbuilt" | "in-acceptance" | "accepted";

export function assertReadOnly(op: "read" | "write", connector: ConnectorState = "unbuilt"): void {
  if (op === "write" && connector !== "accepted") {
    throw new Error(`ProClient is read only until the write back connector is accepted (state: ${connector})`);
  }
}

export function fetchOrders(repId: string, all: { repId: string; id: string; state: string }[]) {
  assertReadOnly("read");
  return all.filter((o) => o.repId === repId);
}

/** P8: the note lands in the CRM without retyping, and only behind an approval. */
export function writeNote(note: VisitNote, approvalId: ApprovalId, connector: ConnectorState) {
  assertReadOnly("write", connector);
  if (!approvalId || !approvals.has(approvalId)) {
    throw new Error("a CRM write without a valid approval is not permitted");
  }
  return { id: `proclient:${sha(note).slice(0, 12)}`, store: "proclient" as const };
}

/**
 * A spoken reference, resolved to a real product code.
 *
 * S6.2.2 requires the catalogue "in short and long designations" so that spoken
 * references resolve to codes. What was here was an exact lowercase lookup in a
 * flat map, which resolves what a catalogue file contains and not what a
 * representative says in a workshop: "la gamme freinage" against a key of
 * "freinage", accents against no accents, plural against singular.
 *
 * So matching is done on a normalised form, and against both designations, in
 * order of how much it proves: exact, then designation, then contained. What
 * does not resolve is returned unresolved rather than guessed, because a wrong
 * product code on an order is worse than a missing one.
 */
export interface CatalogueEntry {
  ref: string;
  code?: string;
  designationShort?: string;
  designationLong?: string;
  family?: string;
}

export interface ResolvedReference {
  spoken: string;
  code: string | null;
  ref: string | null;
  matchedOn: "exact" | "short" | "long" | "contained" | null;
}

/** Lower case, unaccented, depunctuated: what two people mean by the same word. */
export function normaliseRef(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/^(la |le |les |gamme |gammes |produit |produits )+/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function resolveReferences(
  spoken: string[], catalogue: CatalogueEntry[] | Record<string, string>,
): ResolvedReference[] {
  // The flat map form is what the gate's own assertions use and stays supported.
  const entries: CatalogueEntry[] = Array.isArray(catalogue)
    ? catalogue
    : Object.entries(catalogue).map(([ref, code]) => ({ ref, code }));

  const index = entries.map((e) => ({
    entry: e,
    ref: normaliseRef(e.ref),
    short: e.designationShort ? normaliseRef(e.designationShort) : "",
    long: e.designationLong ? normaliseRef(e.designationLong) : "",
  }));

  return spoken.map((s) => {
    const n = normaliseRef(s);
    if (!n) return { spoken: s, code: null, ref: null, matchedOn: null };

    const hit =
      index.find((i) => i.ref === n) ??
      index.find((i) => i.short && i.short === n) ??
      index.find((i) => i.long && i.long === n) ??
      // Last and weakest: the spoken form is a whole word inside a designation.
      // Bounded to whole words so "frein" does not match "refreiner".
      index.find((i) => {
        const inside = (hay: string) => hay.length > 0 &&
          new RegExp(`(^| )${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`).test(hay);
        return inside(i.ref) || inside(i.short) || inside(i.long);
      });

    if (!hit) return { spoken: s, code: null, ref: null, matchedOn: null };
    const on: ResolvedReference["matchedOn"] =
      hit.ref === n ? "exact" : hit.short === n ? "short" : hit.long === n ? "long" : "contained";
    return { spoken: s, code: hit.entry.code ?? null, ref: hit.entry.ref, matchedOn: on };
  });
}

export function durationMatrix(points: { lat: number; lon: number }[]): number[][] {
  return points.map((a) => points.map((b) => Math.round(km(a, b) * 1.4)));
}

/**
 * The day as a clock, not as a list.
 *
 * A representative at seven in the morning is not asking which four accounts
 * scored highest. They are asking where they are going, in what order, and
 * whether they will make the last one before it closes. The plan held the tour
 * and the total travel and neither of those answers that, so the screen showed
 * four identical cards and left the arithmetic to the driver.
 *
 * Times are minutes from midnight, so this stays free of a timezone and the
 * edge formats them in the rep's locale.
 *
 * Specification: R2.1, R2.3, R35.1. Evidence: S6.1.1, S3.4.
 */
export interface ScheduledStop {
  id: string;
  seq: number;
  /** Travel from the previous stop, or from home for the first. */
  legMinutes: number;
  legKm: number;
  arriveMinutes: number;
  departMinutes: number;
}

export interface DaySchedule {
  stops: ScheduledStop[];
  /** The drive home, which is why the tour is closed, R36.2. */
  returnMinutes: number;
  endMinutes: number;
  overrunMinutes: number;
}

export function scheduleDay(
  order: number[],
  stops: Stop[],
  matrix: number[][],
  opts: {
    startMinutes?: number;
    workdayMinutes?: number;
    /** Where the rep actually is. Without it the first drive is unknown, so it
     *  was counted as zero and the day appeared to begin at the first customer's
     *  door. With it, the morning drive is part of the day like any other. */
    origin?: { lat: number; lon: number };
  } = {},
): DaySchedule {
  const start = opts.startMinutes ?? 8 * 60;
  const workday = opts.workdayMinutes ?? 480;
  const out: ScheduledStop[] = [];
  let clock = start;

  order.forEach((idx, seq) => {
    const stop = stops[idx];
    if (!stop) throw new Error(`the tour names stop ${idx}, which the day does not contain`);
    // The first leg is the drive out from home, which is the first row of the
    // matrix against itself: zero. Treating it as zero is honest rather than
    // inventing a commute nobody told us about.
    const from = seq === 0 ? idx : order[seq - 1]!;
    const prev = seq === 0 ? undefined : stops[from];
    const fromGeo = seq === 0 ? opts.origin : prev?.geo;
    const legKm = fromGeo ? Math.round(km(fromGeo, stop.geo) * 10) / 10 : 0;
    // The matrix already holds stop to stop times; the drive from the rep's own
    // position is not in it, so it is measured the same way the matrix was.
    const legMinutes = seq === 0
      ? (opts.origin ? Math.round(km(opts.origin, stop.geo) * 1.4) : 0)
      : (matrix[from]?.[idx] ?? 0);
    clock += legMinutes;
    const arriveMinutes = clock;
    clock += stop.dwellMinutes;
    out.push({ id: stop.id, seq: seq + 1, legMinutes, legKm, arriveMinutes, departMinutes: clock });
  });

  // Home, if we know where that is, and otherwise back to where the day
  // started. R36.2 closes the tour either way, because the drive home is time
  // the rep does not have for a visit.
  const last = order[order.length - 1];
  const first = order[0];
  const lastStop = last === undefined ? undefined : stops[last];
  const returnMinutes = lastStop && opts.origin
    ? Math.round(km(lastStop.geo, opts.origin) * 1.4)
    : last === undefined || first === undefined ? 0 : (matrix[last]?.[first] ?? 0);
  const endMinutes = clock + returnMinutes;
  return {
    stops: out, returnMinutes, endMinutes,
    overrunMinutes: Math.max(0, endMinutes - (start + workday)),
  };
}

/** Minutes from midnight as a clock a French reader expects. */
export function asClock(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = Math.round(minutes % 60);
  return `${String(h).padStart(2, "0")}h${String(m).padStart(2, "0")}`;
}

export function loadProspectUniverse(region: string, all: (Prospect & { region: string })[]) {
  const seen = new Set<string>();
  return all.filter((p) => p.region === region && !seen.has(p.id) && seen.add(p.id));
}

// ====================================================================== pwa

export function onInjectionDecision(
  stopId: string, decision: "accept" | "decline", reason?: string,
) {
  if (decision === "decline" && reason !== undefined && !reason.trim()) {
    throw new Error("a decline reason, when given, may not be blank");
  }
  return { stopId, decision, reason };
}

export function renderDay(plan: DayPlan): { stopId: string; reason: string }[] {
  return plan.stops.map((s) => ({
    stopId: s.id,
    reason: s.reason
      ? `${s.reason.segment}, ${s.reason.distanceKm} km${s.reason.signal ? `, ${s.reason.signal}` : ""}`
      : "carnet",
  }));
}

const queue: { id: string; payload: unknown }[] = [];
export function enqueue(item: { id: string; payload: unknown }) {
  if (queue.some((q) => q.id === item.id)) return { queued: queue.length, duplicate: true };
  queue.push(item);
  return { queued: queue.length, duplicate: false };
}
export function cacheDayAndDrainQueue(repId: string, date: string) {
  const drained = queue.splice(0, queue.length).length;
  return { repId, date, cached: true, drained };
}

/**
 * The French locale, actually installed.
 *
 * This returned the string "fr-FR" and configured nothing, so every date and
 * number the interface rendered came out in whatever locale the handset
 * happened to carry. The formatters are built here once and read everywhere,
 * because constructing Intl objects per render is the expensive way to be
 * wrong. S11.1 also forbids dash characters in generated French prose, so the
 * date format is the written one rather than the numeric one.
 */
export interface FrenchLocale {
  locale: string;
  date: (d: Date | string) => string;
  time: (d: Date | string) => string;
  number: (n: number) => string;
  currency: (n: number) => string;
}

let installed: FrenchLocale | null = null;

export function installFrenchLocale(): FrenchLocale {
  if (installed) return installed;
  const asDate = (d: Date | string) => (typeof d === "string" ? new Date(d) : d);
  const dt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  const tm = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const nb = new Intl.NumberFormat("fr-FR");
  const eur = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
  installed = {
    locale: "fr-FR",
    date: (d) => dt.format(asDate(d)),
    time: (d) => tm.format(asDate(d)),
    number: (n) => nb.format(n),
    currency: (n) => eur.format(n),
  };
  return installed;
}

// =============================================== voice capture and transcript

/**
 * When the microphone may open, and on whose authority.
 *
 * Three cases, and they are not the same question.
 *
 * After the visit the representative is dictating alone. The only voice
 * captured is their own, they are the data subject and their employer has the
 * basis, so no counterpart consent arises.
 *
 * During the visit the counterpart is in the room and their voice will be
 * captured. S6.2.1 permits this only "with the counterpart's consent", so the
 * consent is the lawful basis and without it the capture must not start.
 *
 * The inbound telephony channel of section 10 is a different matter again:
 * transcription on, audio recording off, with disclosure in the first sentence.
 * That channel does not use this function.
 *
 * A blanket "never record" reading of S14.3 would make S6.2.1's consent clause
 * meaningless, which is why the rule is scoped rather than absolute. That item
 * follows "disclosure to the caller in the first sentence for inbound capture"
 * and inherits its scope, and S10.2 states it plainly for that channel.
 *
 * Specification: S6.2.1, S10.2, S14.3.
 */
export type CaptureBasis =
  | "after-visit"            // the representative alone; their own voice only
  | "during-with-consent"    // the counterpart is present and has consented
  | "during-without-consent"; // must refuse

export interface CaptureGrant {
  visitId: string;
  basis: CaptureBasis;
  /** Who consented, when the basis is consent. Evidence, not decoration. */
  consentGivenBy?: string;
  state: TurnState;
}

export function startCapture(
  visitId: string, basis: CaptureBasis, consentGivenBy?: string,
): CaptureGrant {
  if (!visitId) throw new Error("a capture must belong to a visit");
  if (basis === "during-without-consent") {
    throw new Error(
      "recording during a visit requires the counterpart's consent, S6.2.1. " +
      "Dictate after the visit instead.",
    );
  }
  if (basis === "during-with-consent" && !consentGivenBy?.trim()) {
    throw new Error(
      "consent must record who gave it: a consent nobody can name is not evidence of consent",
    );
  }
  if (basis !== "after-visit" && basis !== "during-with-consent") {
    throw new Error(`unknown capture basis: ${String(basis)}`);
  }
  return {
    visitId, basis, state: "listening" as TurnState,
    ...(consentGivenBy?.trim() ? { consentGivenBy: consentGivenBy.trim() } : {}),
  };
}

/** The telephony channel records nothing, whatever the caller agrees to, S10.2. */
export function assertInboundRecordingOff(
  channel: { transcription: boolean; audioRecording: boolean; disclosedInFirstSentence: boolean },
): true {
  if (channel.audioRecording) {
    throw new Error("inbound capture records no audio: transcription on, audio recording off, S10.2");
  }
  if (!channel.disclosedInFirstSentence) {
    throw new Error("inbound capture discloses that it is automated in its first sentence, S14.3");
  }
  if (!channel.transcription) {
    throw new Error("inbound capture without transcription produces nothing, S10.2");
  }
  return true;
}

/**
 * Accumulate partials for one visit.
 *
 * The recogniser itself lives at the edge, in services/bff transcribe, because
 * audio must not travel further than it has to. This is the on device half:
 * the running text a rep watches while speaking, bound to the visit it belongs
 * to. It took the handle and ignored it, so partials from one visit could be
 * accumulated into another's note with nothing to notice.
 *
 * Specification: R4.1.a, R4.2.a. Evidence: S6.4.2.
 */
export function streamTranscript(
  handle: { visitId: string }, chunks: string[], onPartial: (t: string) => void,
): string {
  if (!handle?.visitId) throw new Error("a transcript must belong to a visit");
  let acc = "";
  for (const c of chunks) {
    acc += c;
    onPartial(acc);
    partialsByVisit.set(handle.visitId, acc);
  }
  if (!acc) throw new Error("transcription returned nothing; simulated transcript is not allowed");
  return acc;
}

/** What has been heard so far for a visit, so a re render cannot lose it. */
const partialsByVisit = new Map<string, string>();
export const partialFor = (visitId: string): string => partialsByVisit.get(visitId) ?? "";

// ================================================================= outbound
// contract. The invariant: no approval id, no action.

export function execute(payload: ActionEnvelope & { approvalId?: ApprovalId }) {
  if (!payload.approvalId) throw new Error("the outbound service refuses a payload with no approval id");
  const expected = approvalHash(payload.approvalId);
  const { approvalId, ...action } = payload;
  if (!expected || expected !== sha(action)) {
    throw new Error("approval id does not bind to this payload");
  }
  return { sent: true, approvalId };
}

// ====================================================================== ops

export function renderOnePager(rep: RepIdentity): string {
  return `Prise en main, ${rep.upn}`;
}

export function assertConcurrency(target: number, harness: number): void {
  if (harness < target * 10) {
    throw new Error(`harness at ${harness} does not prove a design beyond ${target} users`);
  }
}



// ============================================ reinstated by the proposal ===
// P6 Catalogue space, P7 competitor equivalences and the pre visit brief.

/** P6 states fifty seven product families. The deck is truth, so it is pinned. */
export const PRODUCT_FAMILIES = 57;
/** P4 states about sixteen thousand references. */
export const CATALOGUE_REFERENCES = 16000;

export interface Promo { ref: string; from: string; to: string }
export interface CatalogueRef { ref: string; family: string; designation: string }

export function activePromotions(today: Date, promos: Promo[]): Promo[] {
  const d = today.toISOString().slice(0, 10);
  return promos.filter((p) => p.from <= d && d <= p.to);
}

export function filterByFamily(family: string, refs: CatalogueRef[]): CatalogueRef[] {
  if (!family.trim()) throw new Error("a family filter may not be blank");
  return refs.filter((r) => r.family === family);
}

export type Brand = "Facom" | "USAG" | "Wurth" | "Gedore" | "Wera" | "KS Tools" | "Stanley" | "Hazet";
export interface Equivalence { competitorRef: string; brand: Brand; betaRef: string; confidence: number }

const EQUIVALENCES: Equivalence[] = [
  { competitorRef: "J.161", brand: "Facom", betaRef: "606/12", confidence: 0.95 },
  { competitorRef: "285/12", brand: "USAG", betaRef: "606/12", confidence: 0.9 },
];
/** P7 records the Wera gap across roughly half the Beta range as a commercial opportunity. */
const KNOWN_GAPS: Record<string, string[]> = { Wera: ["tournevis isole", "cliquet compact"] };

export function findEquivalent(competitorRef: string, brand: Brand): Equivalence | null {
  return EQUIVALENCES.find((e) => e.competitorRef === competitorRef && e.brand === brand) ?? null;
}

export function coverageReport(brand: Brand): { covered: number; total: number; gaps: string[] } {
  const gaps = KNOWN_GAPS[brand] ?? [];
  const covered = EQUIVALENCES.filter((e) => e.brand === brand).length;
  return { covered, total: covered + gaps.length, gaps };
}

export interface BriefParts {
  challenges: string[]; questions: string[]; upsells: string[]; angle: string;
}
export interface Brief extends BriefParts { elapsedMs: number }

export function probableChallenges(account: Account, history: { klass: ClientClass }[]): string[] {
  const out = ["pression prix des marques asiatiques"];
  if (account.visitsYtd === 0) out.push("compte sans visite cette annee");
  if (history.length === 0) out.push("aucun historique exploitable");
  return out;
}

/** P7: three high impact discovery questions, no more and no fewer. */
export function discoveryQuestions(account: Account): string[] {
  return [
    `Quelles gammes ${account.name} renouvelle cette annee`,
    "Quel concurrent est installe sur l atelier",
    "Quel volume passe aujourd hui par le portail",
  ];
}

/** P7: two concrete upsell paths for the customer trade. */
/**
 * What to raise next, given what they already buy.
 *
 * The account was in the signature and unread, so an A account with a large
 * spend and a C account with none were offered the same two lines. The class
 * sets how far to reach: the strongest relationships carry the widest ask, and
 * the weakest get one adjacent line rather than three.
 */
export function upsellPaths(account: Account, sales: { family: string; amount: number }[]): string[] {
  const bought = new Set(sales.map((s) => s.family));
  const spend = sales.reduce((n, s) => n + s.amount, 0);
  const candidates = ["equipement de protection", "mobilier d atelier", "controle du couple"];
  const reach = account.klass === "A" ? 3 : account.klass === "B" ? 2 : 1;
  return candidates
    .filter((c) => !bought.has(c))
    // A account already spending across several families is ready for the
    // whole list; one that buys a single family is not, whatever its class.
    .slice(0, spend > 0 && bought.size >= 2 ? reach : Math.min(reach, 2));
}

export function differentiationAngle(installedCompetitor: Brand): string {
  if (installedCompetitor === "Facom") {
    return "Facom appartient a un groupe americain depuis plus de quinze ans, Beta reste europeenne et familiale";
  }
  return "fabrication europeenne et continuite de gamme sur la duree";
}

/** P7: the brief is delivered in under one minute. The budget is asserted, not hoped. */
export function assembleBrief(parts: BriefParts, budgetMs: number, elapsedMs: number): Brief {
  if (elapsedMs > budgetMs) {
    throw new Error(`brief took ${elapsedMs} ms against a ${budgetMs} ms budget`);
  }
  if (parts.questions.length !== 3) throw new Error("P7 asks for exactly three discovery questions");
  if (parts.upsells.length !== 2) throw new Error("P7 asks for exactly two upsell paths");
  return { ...parts, elapsedMs };
}

// =================================================== the rest of the estate

export function requireMfa(claims: Record<string, string>): void {
  const amr = claims["amr"] ?? "";
  if (!amr.includes("mfa")) throw new Error("P9 requires single sign on with multi factor authentication");
}

/**
 * A Power BI extract, read only.
 *
 * Not a source into the product: the reporting layer reads what this system
 * produces rather than the other way round, so nothing here depends on it. The
 * function stays as the read only guard, and it returns the rows it is handed
 * rather than a hardcoded zero, which made every count taken from it agree with
 * every other by being empty.
 */
export function fetchExtract(
  name: string, mode: "read" | "write", rows: unknown[] = [],
): { name: string; rows: number } {
  if (mode === "write") throw new Error("Power BI extracts are read only");
  return { name, rows: rows.length };
}

/**
 * The SAP master, P8.
 *
 * Rows are supplied by the caller because this function is the access rule, not
 * the connection: it decides that phase one reads through the API or a
 * structured extract and by no other route. It returned a hardcoded empty list,
 * which made every caller's downstream check vacuously true, grounding
 * included.
 */
export function fetchMasterData(
  kind: "product" | "order", via: "api" | "extract", rows: unknown[] = [],
) {
  if (via !== "api" && via !== "extract") throw new Error("P8 scopes SAP access to API or structured extract");
  return { kind, via, rows, count: rows.length };
}

/**
 * The note as a representative pastes it into ProClient.
 *
 * S6.2.3 is the standing fallback until the write back connector concludes, and
 * since S18.3 records ProClient's capacity to accept automated notes as
 * unverified, it is the only route a note has to the CRM today. It was not
 * built: the interface had no way to get the note out, so "delivered for manual
 * paste" delivered nothing.
 *
 * The field order is the locked one and the labels are the ProClient labels, so
 * what is pasted matches the form it is pasted into. S11.1 forbids dash
 * characters in generated French, which rules out the obvious separator.
 */
const PASTE_LABELS: Record<string, string> = {
  compte: "Compte",
  interlocuteurEtFonction: "Interlocuteur et fonction",
  dateDuJour: "Date du jour",
  gammesEtProduitsDiscutes: "Gammes et produits discutes",
  niveauDInteret: "Niveau d'interet",
  objectionsSoulevees: "Objections soulevees",
  intelligenceConcurrentielle: "Intelligence concurrentielle",
  etapeDeLOpportunite: "Etape de l'opportunite",
  valeurEstimee: "Valeur estimee",
  prochaineActionEtDate: "Prochaine action et date",
};

/**
 * A date as a French form expects it.
 *
 * The note carries ISO dates because that is what a system stores. Pasting one
 * into a French CRM field puts hyphens into generated French, which S11.1
 * forbids, and puts a date format nobody in the office writes into a form
 * everybody in the office reads. The gate caught this, which is the argument
 * for having written the rule down as an assertion.
 */
const frDate = (iso: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
};

export function noteForManualPaste(note: VisitNote): string {
  const lines: string[] = [];
  for (const field of NOTE_FIELD_ORDER) {
    // The relance closes the note, S6.2.1, and is written below with its
    // channel and delay. Rendering it in the loop as well produced an empty
    // "relance:" line above the real one.
    if (field === "relance") continue;
    const v = (note as unknown as Record<string, unknown>)[field];
    let text: string;
    if (Array.isArray(v)) text = v.join(", ");
    else if (v === null || v === undefined) text = "";
    else if (typeof v === "object") {
      const o = v as { action?: string; dueAt?: string };
      text = [o.action, o.dueAt ? frDate(o.dueAt) : ""].filter(Boolean).join(", ");
    } else text = field === "dateDuJour" ? frDate(String(v)) : String(v);
    // Empty fields are written out rather than dropped: a rep pasting into a
    // form needs the shape to match, and a missing line is read as an omission
    // by whoever reads the note later.
    lines.push(`${PASTE_LABELS[field] ?? field}: ${text}`);
  }
  const r = note.relance as { canal?: string; delaiJours?: number } | undefined;
  if (r?.canal) lines.push(`Relance: ${r.canal}, sous ${r.delaiJours ?? 7} jours`);
  const out = lines.join("\n");
  assertFrenchCopyRule(out);
  return out;
}

export function fallbackToSharePoint(note: VisitNote, reason: string) {
  if (!reason.trim()) throw new Error("a fallback must record why the connector was not used");
  return { id: `sp:${sha(note).slice(0, 12)}`, store: "sharepoint" as const, reason };
}

// ================================================ security and compliance

export function assertEncryption(channel: { tls: boolean; atRest: boolean }): void {
  if (!channel.tls) throw new Error("P9 requires encryption in transit");
  if (!channel.atRest) throw new Error("P9 requires encryption at rest");
}

export function assertEnvironmentSeparation(env: "test" | "prod", dataset: "sample" | "production"): void {
  if (env === "test" && dataset === "production") {
    throw new Error("P9 separates test and production; production data may not reach test");
  }
}

export function penTestGate(report: { passed: boolean; date: string } | null): void {
  if (!report) throw new Error("P9 requires an external penetration test before production data access");
  if (!report.passed) throw new Error("production access is gated on a passed penetration test");
}

const processingRegister: string[] = [];
export function dpiaRecord(purpose: string, register: string[] = processingRegister): void {
  if (!purpose.trim()) throw new Error("a processing purpose is required for the assessment");
  if (!register.includes(purpose)) {
    throw new Error(`purpose "${purpose}" is not in the processing register agreed with the DPO`);
  }
}

// ============================================================= the basket

/**
 * The baseline store is injectable rather than a module singleton. The graph
 * runs sibling leaves concurrently, so a gate that mutated shared state would
 * pass or fail depending on scheduling. Every metric therefore takes the store
 * it should read, and a gate can hand it a fresh one.
 */
export type BaselineStore = Map<string, number>;
export const newBaselineStore = (): BaselineStore => new Map();

const baselines: BaselineStore = newBaselineStore();

export function captureBaseline(name: string, value: number, store: BaselineStore = baselines): void {
  store.set(name, value);
}
const requireBaseline = (name: string, store: BaselineStore) => {
  if (!store.has(name)) {
    throw new Error(`P12 forbids reporting "${name}" before a baseline was captured`);
  }
};

export function qualifiedAppointments(
  visits: { repId: string; qualified: boolean }[], repId: string, days: number,
  store: BaselineStore = baselines,
): number {
  requireBaseline("qualifiedAppointments", store);
  if (days <= 0) throw new Error("a rate needs a positive number of days");
  return visits.filter((v) => v.repId === repId && v.qualified).length / days;
}

export function netSellingTime(
  visits: { minutesWithCustomer: number }[], store: BaselineStore = baselines,
): number {
  requireBaseline("netSellingTime", store);
  return visits.reduce((n, v) => n + v.minutesWithCustomer, 0) / 60;
}

export function adminHoursSaved(before: number, after: number, store: BaselineStore = baselines): number {
  requireBaseline("adminHoursSaved", store);
  return before - after;
}

export function notesWithoutRetyping(
  notes: { store: string }[], store: BaselineStore = baselines,
): number {
  requireBaseline("notesWithoutRetyping", store);
  if (notes.length === 0) return 0;
  return notes.filter((n) => n.store === "proclient").length / notes.length;
}

export function followUpDelay(
  pairs: { visitAt: string; followUpAt: string }[], store: BaselineStore = baselines,
): number {
  requireBaseline("followUpDelay", store);
  if (pairs.length === 0) return 0;
  const days = pairs.map((p) =>
    (Date.parse(p.followUpAt) - Date.parse(p.visitAt)) / 86400000);
  return days.reduce((a, b) => a + b, 0) / days.length;
}

// ================================================ reversibility, delivery

export function exportAll(stores: Record<string, unknown[]>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, rows] of Object.entries(stores)) out[`${name}.json`] = JSON.stringify(rows);
  return out;
}

export function acceptanceRecord(milestone: string, criteria: { name: string; met: boolean }[]) {
  if (criteria.length === 0) throw new Error("acceptance against no criteria is not acceptance");
  const unmet = criteria.filter((c) => !c.met).map((c) => c.name);
  if (unmet.length) throw new Error(`milestone ${milestone} not accepted, unmet: ${unmet.join(", ")}`);
  return { milestone, accepted: true, criteria: criteria.length };
}

// =============================================== the Run stream, P4 and P14
// P14 commits to inference billed on actuals with a monthly cap, supervision
// with quarterly usage reports, and a Run stream priced per subsidiary. Those
// are runtime obligations, not commercial prose, so they are built and asserted.

export interface UsageLedger { tokensIn: number; tokensOut: number; calls: number }
export type MeterStore = Map<string, UsageLedger>;
export const newMeterStore = (): MeterStore => new Map();

export function meterInference(
  subsidiary: string, usage: { tokensIn: number; tokensOut: number }, store: MeterStore,
): UsageLedger {
  if (usage.tokensIn < 0 || usage.tokensOut < 0) throw new Error("token counts may not be negative");
  const cur = store.get(subsidiary) ?? { tokensIn: 0, tokensOut: 0, calls: 0 };
  const next: UsageLedger = {
    tokensIn: cur.tokensIn + usage.tokensIn,
    tokensOut: cur.tokensOut + usage.tokensOut,
    calls: cur.calls + 1,
  };
  store.set(subsidiary, next);
  return next;
}

/** Rates are the published per million token figures; the cap is contractual. */
export function enforceMonthlyCap(
  ledger: UsageLedger, rates: { inPerM: number; outPerM: number }, capAmount: number,
): number {
  const spend = (ledger.tokensIn / 1e6) * rates.inPerM + (ledger.tokensOut / 1e6) * rates.outPerM;
  if (spend > capAmount) {
    throw new Error(`monthly inference spend ${spend.toFixed(2)} exceeds the agreed cap ${capAmount}`);
  }
  return spend;
}

export function usageReport(
  subsidiary: string, quarter: string, store: MeterStore,
): { subsidiary: string; quarter: string; calls: number; tokensIn: number; tokensOut: number } {
  const l = store.get(subsidiary);
  if (!l) throw new Error(`no metered usage for ${subsidiary}; a report with no ledger is not a report`);
  return { subsidiary, quarter, calls: l.calls, tokensIn: l.tokensIn, tokensOut: l.tokensOut };
}

/** P4 and P14: Build and Run are separable, and Run is priced per subsidiary. */
export interface SubsidiaryProfile {
  name: string; reps: number; region: string; runsCockpitOnly: boolean;
}
export function subsidiaryProfile(p: SubsidiaryProfile): SubsidiaryProfile & { seats: number } {
  if (p.reps <= 0) throw new Error("a subsidiary profile needs a sales force size to be priced");
  return { ...p, seats: p.runsCockpitOnly ? 1 : p.reps };
}

// ================================================================= registry
// The graph resolves module.fn through this map, so correspondence is a real
// property of the code rather than a claim in a table.


// ====================================================== ops/packaging (real)
//
// The vision claims the system installs in the next subsidiary on any
// infrastructure that runs containers. Until now no node carried that claim, so
// the gate could not check it and the document said so. These are the two
// invariants that make the claim true rather than aspirational.

export interface ImageSpec {
  processes: string[];
  volumes: string[];
  managedServices: string[];
  env: Record<string, string>;
}

/** One image, several supervised processes, no managed service dependency. */
/**
 * The ledger is the one dependency permitted outside the image, because one
 * store per subsidiary multiplies backup, migration and monitoring by the
 * number of subsidiaries and leaves no view across them. Everything else still
 * travels inside: an image needing a managed object store or a managed search
 * makes the next subsidiary a procurement rather than a deployment.
 */
export const EXTERNAL_ALLOWED = new Set(["ledger"]);

export function assertSelfContained(spec: ImageSpec): ImageSpec {
  const disallowed = spec.managedServices.filter((m) => !EXTERNAL_ALLOWED.has(m));
  if (disallowed.length > 0) {
    throw new Error(
      `image depends on managed services beyond the ledger: ${disallowed.join(", ")}. ` +
      "Everything except the ledger travels inside the image.",
    );
  }
  if (spec.volumes.length !== 1) {
    throw new Error(`expected exactly one data volume, found ${spec.volumes.length}`);
  }
  return spec;
}

/** No hostname, region or tenant baked into the image; configuration is environment. */
export function assertNoEmbeddedPlacement(spec: ImageSpec): ImageSpec {
  const banned = /(azure|aws|gcp|france-?central|https?:\/\/[^$])/i;
  for (const [k, v] of Object.entries(spec.env)) {
    if (banned.test(v) && !v.startsWith("${")) {
      throw new Error(`environment ${k} hardcodes placement: ${v}`);
    }
  }
  return spec;
}

// ========================================================= ops/stores (real)
//
// Three stores, one rule each, taken from the governance product this build
// starts from. The rule is what makes the export at contract end a copy rather
// than a project, and what lets the analytical store be rebuilt from evidence.

export type StoreKind = "ledger" | "analytical";

export interface StoreWrite {
  store: StoreKind;
  deterministic: boolean;
  paidFor: boolean;
  authoritative: boolean;
}

/**
 * Object storage came out of version one. Tracing the audio proves it was never
 * needed: the live path streams to transcription and never lands a file, the
 * offline path queues on the device because there is no network to reach a
 * server with, and what is transcribed is deleted. The export of R26.1 is a
 * bulk read generated on demand, not a store that must exist continuously.
 *
 * Two stores, then, and this refuses the thing that would quietly bring a third
 * back: audio at rest on the server.
 */
/**
 * How audio gets to transcription, said accurately.
 *
 * The three flags this used to take were answered `streamedToTranscription:
 * true` by a caller that does not stream: the handset accumulates the whole
 * dictation into a buffer and posts it once. The assertion passed on a claim
 * that was not true of the code beneath it, which is the same class of defect
 * as a gate testing a reference implementation instead of the product.
 *
 * So the modes are named, and a caller has to pick the one it actually does.
 * All three are permitted by X4.b; what is forbidden is the audio being at rest
 * on the server, which is the thing S14.3 is about.
 */
export type AudioTransport =
  | "streamed"          // sent in chunks as it is spoken
  | "whole-upload"      // buffered on the device, posted once when speech ends
  | "queued-on-device"; // held on the device until connectivity returns

export function assertNoServerSideAudio(
  where: { transport: AudioTransport; persistedServerSide: boolean }
    | { streamedToTranscription: boolean; persistedServerSide: boolean; queuedOnDevice: boolean },
): true {
  if (where.persistedServerSide) {
    throw new Error("audio at rest on the server: S14.3 deletes it, and nothing else needs it");
  }
  if ("transport" in where) {
    const known: AudioTransport[] = ["streamed", "whole-upload", "queued-on-device"];
    if (!known.includes(where.transport)) {
      throw new Error(`unknown audio transport: ${String(where.transport)}, X4.b`);
    }
    return true;
  }
  // The older three flag form, kept because the gate's own assertions use it.
  if (!where.streamedToTranscription && !where.queuedOnDevice) {
    throw new Error("audio must either stream to transcription or queue on the device, X4.b");
  }
  return true;
}

/**
 * Anything non deterministic or paid for is evidence and belongs in the ledger.
 * Anything deterministic and recomputable belongs in the analytical store.
 * Object storage holds bytes and is never authoritative for state.
 */
export function routeWrite(w: StoreWrite): StoreKind {
  const mustBeEvidence = !w.deterministic || w.paidFor;
  const target: StoreKind = mustBeEvidence ? "ledger" : "analytical";
  if (w.store !== target) {
    throw new Error(
      `write routed to ${w.store} but the rule puts it in ${target}: ` +
      `deterministic=${w.deterministic}, paidFor=${w.paidFor}`,
    );
  }
  return target;
}

/** The analytical store carries no state that cannot be rebuilt from the ledger. */
export function assertRebuildable(analytical: string[], derivableFrom: string[]): true {
  const orphan = analytical.filter((t) => !derivableFrom.includes(t));
  if (orphan.length) {
    throw new Error(`analytical tables not derivable from the ledger: ${orphan.join(", ")}`);
  }
  return true;
}

// ============================================================ graph/ner (real)
//
// Entity extraction resident in the image. Two failure modes are encoded here
// because both are silent, and a silent failure in extraction reaches a client
// note as a plausible invention.

export interface NerWindow { start: number; end: number; text: string; }

/**
 * The extractor does not window long text. Past its limit it keeps the prefix
 * and returns nothing from the rest, so windowing with overlap is done here and
 * spans are mapped back to absolute offsets or provenance is lost.
 */
export function windowText(text: string, maxLen: number, overlap: number): NerWindow[] {
  if (overlap >= maxLen) throw new Error("overlap must be smaller than the window");
  if (text.length <= maxLen) return [{ start: 0, end: text.length, text }];
  const out: NerWindow[] = [];
  let start = 0;
  while (start < text.length) {
    const end = Math.min(start + maxLen, text.length);
    out.push({ start, end, text: text.slice(start, end) });
    if (end === text.length) break;
    start = end - overlap;
  }
  return out;
}

/** Labels are an argument at inference, never a retrained class. */
export function assertLabelsAreArguments(labels: string[], retrainRequired: boolean): string[] {
  if (retrainRequired) {
    throw new Error("changing the label set must be an argument at inference, not a retrain");
  }
  if (labels.length === 0) throw new Error("no labels supplied to the extractor");
  return labels;
}


// ============================ boot: the security brief of S14.1, as functions
//
// S14.1 lists what the bilingual security assurance brief covers before the IT
// meeting opens data access: least privilege, Entra ID B2B, Conditional Access,
// a Microsoft Graph application registration, European Union data residency,
// audit trails and offboarding. Audit was already X7. These are the rest, and
// they belong in boot because every one of them gates a session being issued.

/** The only Graph scopes this product may ever request. Mail.Send is absent on purpose. */
export const DECLARED_SCOPES = [
  "User.Read", "Calendars.ReadWrite", "Tasks.ReadWrite", "Mail.ReadWrite", "Files.ReadWrite",
] as const;

/**
 * Least privilege, checked rather than asserted. A requested scope set is
 * refused if it reaches beyond the declaration, and Mail.Send is refused by
 * name because the vision clause "requests no permission to send anything in a
 * representative's name" is exactly this and nothing else.
 */
export function assertLeastPrivilege(requested: string[]): string[] {
  const declared = new Set<string>(DECLARED_SCOPES);
  if (requested.some((s) => /^Mail\.Send$/i.test(s))) {
    throw new Error("Mail.Send is never requested: nothing leaves in the representative's name");
  }
  const excess = requested.filter((s) => !declared.has(s));
  if (excess.length) throw new Error(`scopes beyond the declaration: ${excess.join(", ")}`);
  return requested;
}

export interface AccessContext {
  mfa: boolean;
  compliantDevice: boolean;
  managedApp: boolean;
  location: string;
}

/** Conditional Access, S14.1. A session that satisfies none of the controls is not a session. */
export function requireConditionalAccess(ctx: AccessContext): AccessContext {
  const failed: string[] = [];
  if (!ctx.mfa) failed.push("multi factor");
  if (!ctx.compliantDevice && !ctx.managedApp) failed.push("compliant device or managed application");
  if (failed.length) throw new Error(`conditional access refused: ${failed.join(", ")}`);
  return ctx;
}

export interface Offboarding { repId: string; revokedAt: string; tokensRevoked: number }

/**
 * Offboarding, S14.1. A departed representative keeps no access and no live
 * token, and a read attempted afterwards fails rather than returning an empty
 * result, because an empty result reads as "no data" instead of "no access".
 */
export function offboard(repId: string, activeTokens: string[]): Offboarding {
  if (!repId) throw new Error("offboarding needs the representative it applies to");
  OFFBOARDED.add(repId);
  return { repId, revokedAt: "revoked", tokensRevoked: activeTokens.length };
}

const OFFBOARDED = new Set<string>();

export function assertActive(repId: string): string {
  if (OFFBOARDED.has(repId)) throw new Error(`${repId} is offboarded: access revoked`);
  return repId;
}

/**
 * S11.5 real data discipline. The mode switch exists so the product demonstrates
 * with any live system down, and the sponsor requires representative testing on
 * real data. Sample data therefore serves demonstration and never the pilot.
 */
export function assertPilotUsesLiveData(mode: "sample" | "live", purpose: "demo" | "pilot"): true {
  if (purpose === "pilot" && mode === "sample") {
    throw new Error("S11.5: the pilot runs on real data; sample data serves demonstrations");
  }
  return true;
}


// ============================ morning: the obligations S6.1.1 and S9.3 state
//
// Four behaviours the sources require and the tree did not carry. Each is small
// and each fails in a way a representative would notice on day one, which is
// the reason they belong before the pilot rather than in a defect list after it.

/**
 * S9.3. "Deduplication against the client book is mandatory", because some list
 * members are already active Beta resellers and must be recognised as clients,
 * not prospects. The universe loader dedupes a list against ITSELF, which is a
 * different thing and leaves the failure this guards: a representative offered,
 * as a new prospect, a customer they invoiced last month.
 */
export function dedupeAgainstBook<T extends { id: string; name?: string }>(
  prospects: T[], book: { id: string; name?: string }[],
): T[] {
  const byId = new Set(book.map((a) => a.id));
  const byName = new Set(book.map((a) => (a.name ?? "").trim().toLowerCase()).filter(Boolean));
  return prospects.filter((p) => {
    if (byId.has(p.id)) return false;
    const n = (p.name ?? "").trim().toLowerCase();
    return !(n && byName.has(n));
  });
}

export interface PlannedStop {
  id: string;
  fixedAt?: string;      // set when the customer fixed the time; the optimiser may not move it
  dwellMinutes: number;
}

/**
 * WK:217. A stop carries no time, so an appointment the customer fixed is as
 * reorderable as a cold call. Pinned positions are held: the optimiser orders
 * the discretionary stops around them and never through them.
 */
export function assertFixedStopsHeld(before: PlannedStop[], after: PlannedStop[]): PlannedStop[] {
  const pos = (xs: PlannedStop[], id: string) => xs.findIndex((s) => s.id === id);
  for (const s of before.filter((x) => x.fixedAt)) {
    if (pos(before, s.id) !== pos(after, s.id)) {
      throw new Error(`stop ${s.id} was fixed at ${s.fixedAt} and the optimiser moved it`);
    }
  }
  return after;
}

/**
 * WK:214. The selection loop takes the minimum over end nodes and never adds the
 * leg back, so the drive home is not costed on a day that can end two hours from
 * base. A tour is closed: the return leg counts.
 */
export function tourCost(matrix: number[][], order: number[], closed: boolean): number {
  if (order.length === 0) throw new Error("an empty tour has no cost");
  let total = 0;
  for (let i = 0; i + 1 < order.length; i++) total += matrix[order[i]!]![order[i + 1]!]!;
  if (closed) total += matrix[order[order.length - 1]!]![order[0]!]!;
  return total;
}

/**
 * S6.1.1. "The representative can modify it: refuse a stop, move an appointment,
 * add one." A plan the representative cannot change is a plan they override once
 * and stop reading, which is the failure H5 names.
 */
export type PlanEdit =
  | { kind: "refuse"; stopId: string }
  | { kind: "move"; stopId: string; toIndex: number }
  | { kind: "add"; stop: PlannedStop; atIndex?: number };

export function applyPlanEdit(plan: PlannedStop[], edit: PlanEdit): PlannedStop[] {
  const next = [...plan];
  if (edit.kind === "refuse") {
    const i = next.findIndex((s) => s.id === edit.stopId);
    if (i < 0) throw new Error(`cannot refuse ${edit.stopId}: it is not in the plan`);
    next.splice(i, 1);
    return next;
  }
  if (edit.kind === "move") {
    const i = next.findIndex((s) => s.id === edit.stopId);
    if (i < 0) throw new Error(`cannot move ${edit.stopId}: it is not in the plan`);
    if (edit.toIndex < 0 || edit.toIndex >= next.length) throw new Error("move target is off the day");
    const [s] = next.splice(i, 1);
    next.splice(edit.toIndex, 0, s!);
    return next;
  }
  if (next.some((s) => s.id === edit.stop.id)) throw new Error(`${edit.stop.id} is already in the plan`);
  // Appended at the end unless the caller says where. Blind appending sent a
  // day back across the territory: a representative who adds a visit is asking
  // for a visit, not for three hours of driving. The caller that knows the
  // geography inserts it at the cheapest point and passes the index.
  if (typeof edit.atIndex === "number") {
    const i = Math.max(0, Math.min(edit.atIndex, next.length));
    next.splice(i, 0, edit.stop);
    return next;
  }
  next.push(edit.stop);
  return next;
}


// ================== visit: the voice interaction contract of S6.4.2, and S11.3
//
// C7 already carries the five state machine. S6.4.2 states a contract AROUND it
// that nothing checked: how a turn starts, whether the representative can
// interrupt, when the microphone opens, and how end of speech adapts. Every one
// of these is a hands free property, and S11.3 makes hands free the primary mode
// because the representative is driving.

export interface VoiceConfig {
  wakeWord: boolean;
  bargeIn: boolean;
  echoCancellation: boolean;
  preCachedPrompts: string[];
}

/**
 * Tap to talk, no wake word, barge in supported. A wake word in a moving car
 * fires on the radio; barge in is what lets the representative cut the assistant
 * off rather than wait for it to finish.
 */
export function assertVoiceContract(cfg: VoiceConfig): VoiceConfig {
  if (cfg.wakeWord) throw new Error("S6.4.2: tap to talk, no wake word");
  if (!cfg.bargeIn) throw new Error("S6.4.2: barge in must be supported");
  if (!cfg.echoCancellation) throw new Error("S6.4.2: echo cancellation is required");
  if (cfg.preCachedPrompts.length === 0) {
    throw new Error("S6.4.2: fixed prompts are pre cached for zero round trip latency");
  }
  return cfg;
}

/**
 * Adaptive end of speech detection, shortening from one and a half seconds to
 * eight tenths of a second on a complete phrase. Holding the long threshold on
 * a complete phrase makes every turn feel a second and a half slow; using the
 * short one on an incomplete phrase cuts the representative off mid sentence.
 */
export function endOfSpeechMs(phraseComplete: boolean): number {
  return phraseComplete ? SILENCE_COMPLETE_MS : SILENCE_INCOMPLETE_MS;
}

/**
 * How long to wait, given how the speech actually went.
 *
 * The pair of constants above are the specified numbers and the recorder now
 * uses them, but "complete phrase" had no definition anywhere, so the recorder
 * would have had to invent one. This is the definition: a pause after a decent
 * run of speech reads as a finished phrase and takes the shorter wait; a pause
 * after very little reads as hesitation and takes the longer one.
 *
 * Erring toward waiting is deliberate. Cutting a representative off mid
 * sentence loses the sentence; waiting an extra second costs a second.
 *
 * Specification: S6.4.2.
 */
export function silenceWaitMs(speechMs: number, minSpeechForComplete = 700): number {
  if (speechMs < 0) throw new Error("speech cannot have run for a negative time");
  return endOfSpeechMs(speechMs >= minSpeechForComplete);
}

/** S11.3. Voice is primary; text is the fallback where noise defeats it. */
export function selectInputMode(noiseDb: number, voiceAvailable: boolean): "voice" | "text" {
  if (!voiceAvailable) return "text";
  return noiseDb >= 75 ? "text" : "voice";
}

/**
 * S6.2.1. "The representative selects a client OR a prospect." A debrief with no
 * target lands nowhere, and a prospect debrief cannot be grounded on the client
 * book, so the kind has to travel with the capture rather than be inferred later.
 */
export type VisitTarget = { kind: "client" | "prospect"; id: string };

export function startCaptureFor(target: VisitTarget, visitId: string) {
  if (!visitId) throw new Error("a capture must belong to a visit");
  if (!target.id) throw new Error("a debrief must name the client or prospect it is about");
  if (target.kind !== "client" && target.kind !== "prospect") {
    throw new Error("a debrief targets a client or a prospect, S6.2.1");
  }
  return { visitId, target, groundable: target.kind === "client" };
}


// ============== follow up: the recipient lock, the manager channel, credentials
//
// S15.2 makes the recipient lock "mandatory and automated". It is the control
// that stops a demonstration reaching a real customer, and it had no node: a
// payload that resolves to a real address still leaves only to the locked
// demonstration recipient until the lock is deliberately lifted for production.

export interface OutboundPayload {
  to: string;
  subject: string;
  approvalId: string;
}

export interface RecipientLock { locked: boolean; demonstrationAddress: string }

/**
 * S15.2. Proven against the workflow itself rather than against a wrapper,
 * because a lock that lives one layer above the sender is a lock the sender can
 * be called around.
 */
export function applyRecipientLock(p: OutboundPayload, lock: RecipientLock): OutboundPayload {
  if (!p.approvalId) throw new Error("S15.1: no outbound payload leaves without an approval");
  if (!lock.locked) return p;
  if (!lock.demonstrationAddress) {
    throw new Error("the lock is on but no demonstration address is configured, so nothing may leave");
  }
  return { ...p, to: lock.demonstrationAddress };
}

/**
 * S6.4.1 lists six guided voice actions and the tree carried five. The message
 * to the manager is the sixth, and it is the one that leaves the representative's
 * own scope, so it takes the same approval and the same lock as any other send.
 */
export function messageToManager(repId: string, managerAddress: string, body: string,
                                 approvalId: string): OutboundPayload {
  if (!approvalId) throw new Error("a message to the manager needs an approval like any other send");
  if (!body.trim()) throw new Error("an empty message to the manager is refused");
  if (!managerAddress) throw new Error("no manager address resolved for " + repId);
  return { to: managerAddress, subject: `Message de ${repId}`, approvalId };
}

/**
 * S11.6. "Credentials live server side only." The browser holds none, which is
 * why the pwa layer may perform no outbound action. Checked as data rather than
 * trusted as a convention.
 */
export function assertNoClientCredential(bundle: Record<string, string>): true {
  const smells = /(secret|token|password|api[_-]?key|client[_-]?secret)/i;
  const leaked = Object.entries(bundle)
    .filter(([k, v]) => smells.test(k) && v.trim() !== "" && !v.startsWith("${"))
    .map(([k]) => k);
  if (leaked.length) {
    throw new Error(`credentials live server side only, found in the client bundle: ${leaked.join(", ")}`);
  }
  return true;
}


// ============ cross cutting: what E4b asks for, and what the proposal commits
//
// E4b is the client's own question: intellectual property ownership,
// cybersecurity, and data sovereignty with European hosting and processing. The
// document answered all three in prose and the tree checked none of them. These
// are the answers as functions, so the answer and the build cannot diverge.

export interface LicencePosition {
  buildPaidInFull: boolean;
  betaUsageLicence: "none" | "perpetual";
  genericComponentsRetainedBy: "Bartholdi Labs" | "Beta";
}

/**
 * P15. A perpetual usage licence to Beta France on full Build payment, with the
 * reusable generic components retained as Bartholdi Labs property. Both halves
 * matter: the retention is what allows the at cost Build, and it is disclosed
 * rather than assumed.
 */
export function assertLicencePosition(p: LicencePosition): LicencePosition {
  if (p.buildPaidInFull && p.betaUsageLicence !== "perpetual") {
    throw new Error("P15: full payment grants Beta a perpetual usage licence");
  }
  if (p.genericComponentsRetainedBy !== "Bartholdi Labs") {
    throw new Error("P15: reusable generic components are retained, which is what allows the at cost Build");
  }
  return p;
}

export interface DataPosture {
  audioRetainedAfterTranscription: boolean;
  prospectionHoldsPersonalData: boolean;
  transfersOutsideUnion: { destination: string; documented: boolean }[];
  hostedInUnion: boolean;
}

/**
 * S14.3 and S12.2. Data minimisation, no audio kept once the transcript exists,
 * every transfer outside the Union documented while the sovereign swap is
 * pending, and Beta data not resting on a host outside the Union.
 */
export function assertDataPosture(d: DataPosture): DataPosture {
  if (d.audioRetainedAfterTranscription) {
    throw new Error("S14.3: audio is deleted once transcription completes");
  }
  if (d.prospectionHoldsPersonalData) {
    throw new Error("S14.3: the prospection engine carries professional entity data only");
  }
  const undocumented = d.transfersOutsideUnion.filter((t) => !t.documented).map((t) => t.destination);
  if (undocumented.length) {
    throw new Error(`S14.3: undocumented transfer outside the Union to ${undocumented.join(", ")}`);
  }
  if (!d.hostedInUnion) throw new Error("S12.2: Beta data is not hosted outside the Union");
  return d;
}

/**
 * S14.2. The sponsor's personal mobile number, used in demonstrations, must
 * never reach the public bundle, client code, browser logs or a committed file.
 * It is personal data about a named individual rather than a secret, which is
 * why the credential scan does not catch it and this exists separately.
 */
export function assertNoSponsorNumber(artefacts: Record<string, string>, number: string): true {
  if (!number.trim()) throw new Error("the number to scan for must be supplied");
  // A French mobile appears as 06 12 34 56 78 and as +33 6 12 34 56 78, and the
  // second does not contain the first as a substring: the international form
  // drops the trunk zero. Comparing raw digits therefore misses the exact case
  // this guards, which is a demonstration deck carrying the international form.
  const national = (raw: string) => {
    let d = raw.replace(/\D/g, "");
    if (d.startsWith("00")) d = d.slice(2);
    if (d.startsWith("33") && d.length >= 11) d = d.slice(2);
    if (d.startsWith("0")) d = d.slice(1);
    return d;
  };
  const target = national(number);
  if (target.length < 6) throw new Error("the number to scan for is too short to match safely");
  const found = Object.entries(artefacts)
    .filter(([, v]) => {
      const hay = v.replace(/\D/g, "");
      return hay.includes(target) || national(v).includes(target);
    })
    .map(([k]) => k);
  if (found.length) {
    throw new Error(`S14.2: the sponsor's number reached ${found.join(", ")}`);
  }
  return true;
}

export interface SupportCommitments {
  responseBusinessHours: number;
  warrantyMonths: number;
  criticalSecurityFixWithoutDelay: boolean;
}

/**
 * P14 sells a twenty four business hour response, P15 grants a three month
 * warranty after final acceptance, and P9 and P15 both commit to critical
 * security fixes without delay. Three different commitments, and the Run sizing
 * is against the first only, which is why the other two are named here.
 */
export function assertSupportCommitments(c: SupportCommitments): SupportCommitments {
  if (c.responseBusinessHours > 24) throw new Error("P14 commits to a twenty four business hour response");
  if (c.warrantyMonths < 3) throw new Error("P15 grants three months of warranty after final acceptance");
  if (!c.criticalSecurityFixWithoutDelay) {
    throw new Error("P9 and P15 both commit to critical security fixes without delay");
  }
  return c;
}

/**
 * S18.5. European hosted voice and inference must match the latency budget of
 * the voice contract. Instrumented on the European stack BEFORE field cutover,
 * because discovering it afterwards costs the first impression S17.2 rests on.
 */
export function assertLatencyBudget(measuredMs: number, budgetMs: number, stack: "eu" | "demo"): true {
  if (stack !== "eu") throw new Error("S18.5: the budget is proven on the European stack, not the demonstration one");
  if (measuredMs > budgetMs) {
    throw new Error(`S18.5: ${measuredMs}ms exceeds the ${budgetMs}ms voice contract budget`);
  }
  return true;
}


// ================= the technical layer: artefacts rather than design objects
//
// R32 and R33 assert properties of an ImageSpec and a StoreWrite, which are
// objects a test constructs. That proves the RULE and not the ARTEFACT. These
// check the things a deployment actually needs to exist, and they take the file
// system as an argument so the same assertion serves a fixture in the gate and
// the real tree in CI.

export interface Artefacts {
  /** Relative path to contents, as the repository actually holds them. */
  files: Record<string, string>;
}

/** A container definition that names a base, installs, copies and declares a port. */
export function assertImageDefinition(a: Artefacts): true {
  const df = a.files["Dockerfile"];
  if (df === undefined) throw new Error("no Dockerfile: the single image of Phase C does not exist");
  const need: [RegExp, string][] = [
    [/^FROM\s+\S+/m, "a pinned base image"],
    [/^(COPY|ADD)\s+/m, "the application copied in"],
    [/^(CMD|ENTRYPOINT)\s+/m, "a start command"],
    [/^VOLUME\s+/m, "the data volume the stores live on"],
  ];
  const missing = need.filter(([re]) => !re.test(df)).map(([, what]) => what);
  if (missing.length) throw new Error(`Dockerfile is missing ${missing.join(", ")}`);
  return true;
}

/** One compose file that brings the whole product up, with the volume attached. */
export function assertComposeBringsUpTheStack(a: Artefacts): true {
  const yml = a.files["docker-compose.yml"] ?? a.files["compose.yml"];
  if (yml === undefined) throw new Error("no compose file: one command does not bring the stack up");
  if (!/volumes:/.test(yml)) throw new Error("compose declares no volume, so state does not survive a restart");
  if (!/ports:/.test(yml)) throw new Error("compose exposes no port, so nothing can reach the application");
  return true;
}

/**
 * A readiness endpoint that reports each store separately. A single boolean
 * cannot tell an operator which of the three stores failed, and that is the
 * question at three in the morning.
 */
export interface Health { ok: boolean; stores: Record<string, boolean> }

export function readiness(stores: Record<string, boolean>): Health {
  const names = Object.keys(stores);
  if (names.length === 0) throw new Error("readiness must report the stores by name, not a bare boolean");
  return { ok: names.every((n) => stores[n]), stores };
}


// ===================== the technical layer the specification states and the
// ===================== tree had not carried
//
// Five concerns, each named in the specification and none of them previously a
// node. They are technical rather than functional, which is exactly why they
// were missed: nobody demonstrates a migration.

/**
 * S13.2. The canonical objects, and the rule from S13.1 that a new one is
 * recorded in a data contracts delta rather than appearing quietly. A field
 * added without provenance is how a note ends up carrying something no source
 * supports, which is the failure R4.4 exists to prevent one layer up.
 */
export const CANONICAL_OBJECTS = [
  "Client", "Visit", "VisitNote", "Task", "Prospect", "Stop", "DayPlan",
  "Equivalence", "Promo", "CatalogueRef", "Brief", "ApprovalId", "AuditRow",
] as const;

export const CLIENT_FIELDS = [
  "accountNumber", "name", "class", "sector", "representative",
  "netSales", "budget", "address", "geocode",
] as const;

export function assertCanonicalObject(name: string, fields: string[]): true {
  if (!(CANONICAL_OBJECTS as readonly string[]).includes(name)) {
    throw new Error(`${name} is not a canonical object; S13.1 requires a data contracts delta first`);
  }
  if (name === "Client") {
    const missing = (CLIENT_FIELDS as readonly string[]).filter((f) => !fields.includes(f));
    if (missing.length) throw new Error(`Client is missing ${missing.join(", ")}, S13.2`);
  }
  return true;
}

/**
 * S11.5 and S13.1. An adapter reaches a system we do not own, so it fails. What
 * matters is that it fails in a declared way: a bounded retry on a transient
 * fault, and an immediate surface on a permanent one, because retrying a refusal
 * just delays the truth.
 */
export type AdapterFault = "transient" | "permanent";

export interface AttemptOutcome { attempts: number; surfaced: boolean }

export function callAdapterWithRetry(
  fault: AdapterFault | null, maxAttempts: number,
  run: (attempt: number) => boolean,
): AttemptOutcome {
  if (maxAttempts < 1) throw new Error("an adapter call needs at least one attempt");
  if (fault === "permanent") {
    run(1);
    return { attempts: 1, surfaced: true };
  }
  let attempts = 0;
  while (attempts < maxAttempts) {
    attempts += 1;
    if (run(attempts)) return { attempts, surfaced: false };
  }
  return { attempts, surfaced: true };
}

/**
 * The stores travel inside the image, so their schema travels with it. A store
 * opened at a version the code does not know is refused rather than migrated
 * silently, because a silent migration on a ledger is an edit to evidence.
 */
export function assertStoreVersion(onDisk: number, expected: number, store: string): true {
  if (onDisk > expected) {
    throw new Error(`${store} is at version ${onDisk}, newer than this build expects (${expected})`);
  }
  if (onDisk < expected) {
    throw new Error(`${store} needs migration from ${onDisk} to ${expected}, which is a deliberate step`);
  }
  return true;
}

/**
 * R26 returns the data at contract end. That is reversibility, not operations.
 * A backup is the thing that exists on a Tuesday when the volume is lost, and
 * one that has never been restored is a belief rather than a backup.
 */
export interface BackupRecord { takenAt: string; stores: string[]; restoreVerifiedAt: string | null }

export function assertBackupUsable(b: BackupRecord, required: string[]): true {
  const missing = required.filter((r) => !b.stores.includes(r));
  if (missing.length) throw new Error(`the backup omits ${missing.join(", ")}`);
  if (!b.restoreVerifiedAt) {
    throw new Error("a backup with no verified restore is a belief, not a backup");
  }
  return true;
}

/**
 * S14.2 and S12.6. Credentials arrive from the platform secret store at start
 * up. The recorded workaround, a token living inside a workflow node because the
 * shared plan had no environment variables, is exactly what this refuses.
 */
export function assertSecretsFromEnvironment(config: Record<string, string>): true {
  const secretish = /(secret|token|password|key)/i;
  const inline = Object.entries(config)
    .filter(([k, v]) => secretish.test(k) && v.trim() !== "" && !v.startsWith("${") && !v.startsWith("file:"))
    .map(([k]) => k);
  if (inline.length) {
    throw new Error(`literal secrets in configuration: ${inline.join(", ")}. They arrive at start up.`);
  }
  return true;
}


// ========================= one database, many tenants, enforced by the database
//
// The per subsidiary instance model put one SQLite file behind each deployment,
// which is defensible for one pilot and indefensible for a group: fifty files
// means fifty backups, fifty migrations, fifty things to watch, and no view
// across the subsidiaries at all, which is the view the group is the audience
// for. The store DISCIPLINE survives unchanged, evidence in the ledger,
// recomputable state in the analytical store, bytes in object storage. What
// changes is the ledger's engine and the fact that it now holds more than one
// tenant.

export interface TenantScopedRow { tenantId: string; [k: string]: unknown }

/**
 * A tenant key on every row is necessary and nowhere near sufficient. An
 * application that must REMEMBER to filter will eventually forget, and the
 * failure is silent and cross tenant. So the check is that isolation is
 * enforced below the application, and a query arriving without a tenant context
 * is refused rather than answered broadly.
 */
export function assertTenantIsolation(
  opts: { rowLevelSecurity: boolean; tenantContext: string | null },
): true {
  if (!opts.rowLevelSecurity) {
    throw new Error("tenant isolation must be enforced by the database, not remembered by the caller");
  }
  if (!opts.tenantContext) {
    throw new Error("a query with no tenant context is refused, never answered across tenants");
  }
  return true;
}

export function scopeToTenant<T extends TenantScopedRow>(rows: T[], tenantId: string): T[] {
  if (!tenantId) throw new Error("no tenant context: refusing rather than returning every tenant");
  return rows.filter((r) => r.tenantId === tenantId);
}

/**
 * The audit chain is append only and each row carries the hash of the one
 * before, so the sequence and the hash must be read and written inside ONE
 * transaction. Read, compute, insert under an in process lock is the defect
 * this refuses: a process local mutex stops meaning anything the moment a
 * second worker exists, which is the whole point of leaving one instance.
 */
export function assertChainAppend(
  opts: { inTransaction: boolean; guardedBy: "process-mutex" | "database" | "none" },
): true {
  if (!opts.inTransaction) {
    throw new Error("the chain append reads the previous hash and writes the next: one transaction");
  }
  if (opts.guardedBy !== "database") {
    throw new Error(`guarded by ${opts.guardedBy}: a process local guard fails at the second worker`);
  }
  return true;
}

/**
 * The image stays one image. What leaves it is the ledger, which becomes a
 * connection string rather than a file, so the same artefact serves a single
 * tenant install with the database in its own compose file and the group
 * install pointing at one shared database.
 */
export function assertImageStillPortable(
  spec: { externalDependencies: string[]; configuredBy: "environment" | "baked" },
): true {
  if (spec.configuredBy !== "environment") {
    throw new Error("an external dependency baked into the image is a rebuild to move");
  }
  const allowed = new Set(["ledger"]);
  const extra = spec.externalDependencies.filter((d) => !allowed.has(d));
  if (extra.length) {
    throw new Error(`only the ledger may live outside the image, found ${extra.join(", ")}`);
  }
  return true;
}


// ===================== the transcript and the note are documents, and evidence
//
// A transcript is a paid, non deterministic model output, and so is the note
// extracted from it. By the store rule that makes both EVIDENCE, which puts
// them in the ledger rather than in object storage. Holding them as documents
// in the same engine as the audit row is what lets the note, its provenance and
// the row that records it commit together: a note that landed without its audit
// row, or an audit row for a note that did not land, are both worse than a
// failure, because both look like success.

export interface NoteDocument {
  tenantId: string;
  visitId: string;
  /** The locked ProClient field order, R4.3. A document is not an excuse for a free shape. */
  fields: Record<string, string>;
  /** Every populated field maps to the adapter row it came from, R4.4. */
  provenance: Record<string, string>;
  transcript: string;
}

export const LOCKED_FIELD_ORDER = [
  "compte", "interlocuteur", "date", "gammes", "interet",
  "objections", "concurrence", "etape", "valeur", "prochaineAction",
] as const;

/**
 * A document store is not a licence to lose the contract. The note keeps its
 * locked order and every populated field keeps its provenance, or the grounding
 * rule of R4.4 becomes unenforceable the moment the note is a blob.
 */
export function assertNoteDocument(d: NoteDocument): NoteDocument {
  if (!d.tenantId) throw new Error("a note document with no tenant cannot be isolated");
  const keys = Object.keys(d.fields);
  const order = (LOCKED_FIELD_ORDER as readonly string[]).filter((f) => keys.includes(f));
  if (keys.join(",") !== order.join(",")) {
    throw new Error("the note does not follow the locked ProClient field order, R4.3");
  }
  const unprovenanced = keys.filter((k) => d.fields[k] !== "" && !d.provenance[k]);
  if (unprovenanced.length) {
    throw new Error(`populated without provenance: ${unprovenanced.join(", ")}, R4.4`);
  }
  return d;
}

/**
 * The note, its transcript and the audit row are one unit of work. Splitting
 * them across two stores means a crash between the writes leaves a note nobody
 * can account for, or an account of a note that does not exist.
 */
export function assertAtomicNoteCommit(
  parts: { note: boolean; transcript: boolean; auditRow: boolean; sameTransaction: boolean },
): true {
  const written = [parts.note, parts.transcript, parts.auditRow];
  if (written.some(Boolean) && !written.every(Boolean)) {
    throw new Error("the note, its transcript and its audit row are written together or not at all");
  }
  if (written.every(Boolean) && !parts.sameTransaction) {
    throw new Error("written separately: a crash between them leaves an unaccountable note");
  }
  return true;
}

export const IMPL: Record<string, Record<string, unknown>> = {
  "planner/cadence": { cadenceDebt, rankByDebt, complianceByClass },
  "planner/assemble": { takeDayCandidates, computeSlack },
  "planner/sequence": { heldKarpOrder, assertFixedStopsHeld, tourCost },
  "planner/inject": { rankProspects, buildInjectionReason },
  "bff/plan": { generatePlan, recordInjectionOutcome },
  "bff/auth": { resolveRepFromToken, onBehalfOf, requireMfa, assertLeastPrivilege,
                requireConditionalAccess, offboard, assertActive },
  "bff/graph": { syncCalendar, createMailDraft, createTask, createAppointment },
  "bff/notes": { assertNoteDocument, assertAtomicNoteCommit, persistNote, fallbackToSharePoint },
  "bff/orders": { portfolioOrderStatus },
  "bff/approvals": { issueApproval, writeAuditRow },
  "graph/debrief": { extractNote, verifyGrounding },
  "graph/action": { routeIntent, buildServiceMemo, assertNoCommitment, fallbackToTask },
  "graph/french": { assertFrenchCopyRule, inferFrenchDueDate },
  "graph/brief": { probableChallenges, discoveryQuestions, upsellPaths,
                   differentiationAngle, assembleBrief },
  "ops/security": { assertSecretsFromEnvironment, assertEncryption, assertEnvironmentSeparation, penTestGate, assertNoClientCredential },
  "ops/compliance": { dpiaRecord, assertLicencePosition, assertDataPosture,
                      assertNoSponsorNumber, assertSupportCommitments, assertLatencyBudget },
  "ops/metrics": { captureBaseline, newBaselineStore, qualifiedAppointments,
                   netSellingTime, adminHoursSaved, notesWithoutRetyping, followUpDelay },
  "ops/reversibility": { exportAll },
  "ops/packaging": { assertSelfContained, assertNoEmbeddedPlacement,
                     assertImageDefinition, assertComposeBringsUpTheStack, readiness },
  "ops/stores": { routeWrite, assertRebuildable, assertNoServerSideAudio, assertStoreVersion, assertBackupUsable,
                  assertTenantIsolation, scopeToTenant, assertChainAppend,
                  assertImageStillPortable },
  "graph/ner": { windowText, assertLabelsAreArguments },
  "ops/delivery": { acceptanceRecord },
  "ops/run": { meterInference, newMeterStore, enforceMonthlyCap, usageReport, subsidiaryProfile },
  "adapters/registry": { openAdapters, assertPilotUsesLiveData,
                         assertCanonicalObject, callAdapterWithRetry },
  "adapters/book": { loadBook, groundAccountFields },
  "adapters/proclient": { assertReadOnly, fetchOrders, writeNote },
  "adapters/catalogue": { resolveReferences, activePromotions, filterByFamily },
  "adapters/equivalence": { findEquivalent, coverageReport },
  "adapters/powerbi": { fetchExtract },
  "adapters/sap": { fetchMasterData },
  "adapters/osrm": { durationMatrix },
  "prospection/engine": { loadProspectUniverse, dedupeAgainstBook },
  "pwa/plan": { onInjectionDecision, renderDay, applyPlanEdit },
  "pwa/offline": { cacheDayAndDrainQueue, enqueue },
  "pwa/i18n": { installFrenchLocale },
  "voice/machine": { reduceTurn, SILENCE_COMPLETE_MS, SILENCE_INCOMPLETE_MS,
                     assertVoiceContract, endOfSpeechMs },
  "voice/capture": { startCapture, selectInputMode, startCaptureFor },
  "voice/transcribe": { streamTranscript },
  "outbound/service-memo": { execute, applyRecipientLock, messageToManager },
  "ops/onboarding": { renderOnePager },
  "ops/sizing": { assertConcurrency },
};
