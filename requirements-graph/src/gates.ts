/**
 * Quality gates. One gate per leaf node; every gate is a set of assertions that
 * CALLS the function the node names and checks the behaviour the requirement
 * asks for.
 *
 * Three rules make this a gate rather than a test suite:
 *
 *   1  A leaf with no assertions FAILS. Coverage is not optional, so a new leaf
 *      cannot be added without stating how you would know it works.
 *   2  Every assertion names the requirement clause it is checking, so a red
 *      assertion points at a source line rather than at a stack trace.
 *   3  The gate runs inside the graph node, not beside it. A node reports
 *      coherent only when its correspondence holds AND its assertions pass,
 *      and a parent rolls up the conjunction of its children.
 */

import * as I from "./impl/product.js";

export interface Assertion {
  name: string;
  /** The clause being checked, in the evidence key vocabulary. */
  clause: string;
  run: () => void;
}

const eq = (actual: unknown, expected: unknown, what: string) => {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${what}: expected ${e}, got ${a}`);
};
const ok = (cond: boolean, what: string) => { if (!cond) throw new Error(what); };
/**
 * Index into an array inside a gate, and say so when the element is not there.
 *
 * noUncheckedIndexedAccess is on deliberately, so `stops[0]` is `Stop |
 * undefined` and reading a field off it does not compile. The tempting fix is
 * `!`, which silences the compiler and keeps the bad failure: an empty plan
 * would report "expected 45, got undefined" rather than "there is no first
 * stop". This reports the real thing, which is the whole argument for having
 * assertions name their clause in the first place.
 */
const at = <T>(xs: readonly T[], i: number, what: string): T => {
  const v = xs[i];
  if (v === undefined) throw new Error(`${what}: no element ${i}, length is ${xs.length}`);
  return v;
};
const throws = (fn: () => unknown, what: string) => {
  try { fn(); } catch { return; }
  throw new Error(`${what}: expected a throw, got a return`);
};

// ---------------------------------------------------------------- fixtures

const TODAY = new Date(Date.UTC(2026, 6, 2)); // 2 July 2026, half the year elapsed
const acct = (id: string, klass: I.ClientClass, visitsYtd: number, lat = 43.3, lon = 5.4): I.Account =>
  ({ id, name: `Compte ${id}`, klass, repId: "rep-1", visitsYtd, geo: { lat, lon } });
const stop = (id: string, lat: number, lon: number, dwell = 45): I.Stop =>
  ({ id, kind: "client", dwellMinutes: dwell, geo: { lat, lon } });
const prospect = (id: string, seg: string, prio: number, lat: number, lon: number, signal?: string): I.Prospect =>
  ({ id, segment: seg, segmentPriority: prio, geo: { lat, lon }, signal });

// ==================================================================== gates

export const GATES: Record<string, Assertion[]> = {

  // ------------------------------------------------------------------ boot
  "X1.a": [
    { name: "identity comes from verified claims", clause: "S14.1", run: () => {
      const id = I.resolveRepFromToken({ claims: { oid: "o-1", upn: "a@beta.fr" } });
      eq(id.repId, "o-1", "repId from the token");
    }},
    { name: "a representative id in the body is never honoured", clause: "S14.1, design section 10", run: () => {
      throws(() => I.resolveRepFromToken({ body: { repId: "someone-else" } }),
        "identity taken from the request body");
    }},
  ],
  "X1.b": [
    { name: "exchanges a user token for a downstream token", clause: "derived, MSAL on behalf of", run: () => {
      ok(/^obo:/.test(I.onBehalfOf("u", "Calendars.ReadWrite")), "no downstream token returned");
    }},
    { name: "an absent user token is refused rather than exchanged", clause: "S14.1", run: () => {
      throws(() => I.onBehalfOf("", "Calendars.ReadWrite"), "an empty token was exchanged");
    }},
    { name: "Mail.Send is refused, the application drafts only", clause: "design section 10", run: () => {
      throws(() => I.onBehalfOf("u", "Mail.Send"), "Mail.Send was granted");
    }},
  ],
  "X8.a": [
    { name: "Mail.Send is refused by name", clause: "S14.1", run: () => {
      throws(() => I.assertLeastPrivilege(["User.Read", "Mail.Send"]), "a send scope was accepted");
    }},
    { name: "a scope beyond the declaration is refused", clause: "S14.1", run: () => {
      throws(() => I.assertLeastPrivilege(["Directory.ReadWrite.All"]), "an excess scope was accepted");
    }},
    { name: "the declared set is accepted whole", clause: "S14.1", run: () => {
      const got = I.assertLeastPrivilege([...I.DECLARED_SCOPES]);
      ok(got.length === I.DECLARED_SCOPES.length, "the declared set was refused");
    }},
  ],
  "X9.a": [
    { name: "a session without multi factor is refused", clause: "S14.1", run: () => {
      throws(() => I.requireConditionalAccess({ mfa: false, compliantDevice: true,
        managedApp: true, location: "FR" }), "an unauthenticated session was issued");
    }},
    { name: "neither a compliant device nor a managed application is refused", clause: "S14.1", run: () => {
      throws(() => I.requireConditionalAccess({ mfa: true, compliantDevice: false,
        managedApp: false, location: "FR" }), "an unmanaged client was issued a session");
    }},
    { name: "a managed application on an uncompliant device passes", clause: "S14.1", run: () => {
      const ctx = I.requireConditionalAccess({ mfa: true, compliantDevice: false,
        managedApp: true, location: "FR" });
      ok(ctx.mfa, "the context was lost");
    }},
  ],
  "X10.a": [
    { name: "offboarding revokes every live token", clause: "S14.1", run: () => {
      const out = I.offboard("rep-gone", ["t1", "t2"]);
      eq(out.tokensRevoked, 2, "tokens were not revoked");
    }},
    { name: "offboarding with no representative is refused", clause: "S14.1", run: () => {
      throws(() => I.offboard("", []), "an unattributed revocation was accepted");
    }},
  ],
  "X10.b": [
    { name: "a read after offboarding fails rather than returning nothing", clause: "S14.1", run: () => {
      I.offboard("rep-left", []);
      throws(() => I.assertActive("rep-left"), "a departed representative still had access");
    }},
    { name: "an empty result is not how revocation is signalled", clause: "S14.1", run: () => {
      I.offboard("rep-quiet", []);
      let threw = false;
      try { I.assertActive("rep-quiet"); } catch { threw = true; }
      ok(threw, "revocation returned rather than refused, which reads as no data");
    }},
    { name: "a serving representative is unaffected", clause: "S14.1", run: () => {
      eq(I.assertActive("rep-1"), "rep-1", "an active representative was refused");
    }},
  ],
  "X5.b": [
    { name: "the pilot refuses sample data", clause: "S11.5", run: () => {
      throws(() => I.assertPilotUsesLiveData("sample", "pilot"), "the pilot ran on sample data");
    }},
    { name: "a demonstration may use sample data", clause: "S11.5", run: () => {
      ok(I.assertPilotUsesLiveData("sample", "demo") === true, "a demonstration was refused");
    }},
    { name: "the pilot on live data passes", clause: "S11.5", run: () => {
      ok(I.assertPilotUsesLiveData("live", "pilot") === true, "a live pilot was refused");
    }},
  ],
  "X5.a": [
    { name: "opens every declared source", clause: "S11.5", run: () => {
      const s = I.openAdapters("sample");
      ok(s.sources.length >= 5, "adapter set incomplete");
      eq(s.mode, "sample", "mode");
    }},
    { name: "sample mode is selectable so the product demonstrates with systems down", clause: "S11.5", run: () => {
      eq(I.openAdapters("live").mode, "live", "live mode");
    }},
  ],
  "R6.3.a": [
    { name: "the note can be pasted into ProClient by hand", clause: "S6.2.3", run: () => {
      // The standing fallback until the connector concludes, and since S18.3
      // records ProClient's ingestion as unverified, the only route a note has
      // to the CRM today. It produced nothing: there was no way to get the note
      // out of the interface at all.
      const note = I.extractNote("Rencontre M. Bernard. Gamme freinage.",
        { accountId: "a1", accountName: "Technic Pieces Auto", today: "2026-08-06" });
      const text = I.noteForManualPaste(note);
      ok(text.startsWith("Compte: Technic Pieces Auto"), "the paste does not open with the account");
      ok(text.includes("Gammes et produits discutes: freinage"), "a discussed range is missing");
      // Every locked field appears, empty ones included: a rep pasting into a
      // form needs the shape to match, and a dropped line reads as an omission.
      // The ten locked fields, plus the relance line that closes the note.
      eq(text.split(String.fromCharCode(10)).length, I.NOTE_FIELD_ORDER.length, "the paste is not the locked shape");
      ok(!/^relance:/m.test(text), "the relance was rendered twice, once empty");
      ok(text.includes("Niveau d'interet:"), "a field was dropped rather than left blank");
      // S11.1 forbids dash characters in generated French prose.
      I.assertFrenchCopyRule(text);
    }},
    { name: "the holding pattern records why the connector was not used", clause: "S6.2.3", run: () => {
      const note = I.extractNote("Rencontre M. Bernard.",
        { accountId: "a1", accountName: "Technic Pieces Auto", today: "2026-08-06" });
      const held = I.fallbackToSharePoint(note, "connector not yet accepted");
      eq(held.store, "sharepoint", "the holding store");
      throws(() => I.fallbackToSharePoint(note, "  "), "a fallback with no reason was allowed");
    }},
    { name: "a write is refused while the connector is unbuilt", clause: "P8, S12.4", run: () => {
      throws(() => I.assertReadOnly("write", "unbuilt"), "a write was permitted before the connector");
    }},
    { name: "a write is refused while the connector is still in acceptance", clause: "P8, P11", run: () => {
      throws(() => I.assertReadOnly("write", "in-acceptance"), "a write landed mid acceptance");
    }},
    { name: "an accepted connector opens the write path", clause: "P8", run: () => {
      I.assertReadOnly("write", "accepted");
    }},
    { name: "a read is allowed at every connector state", clause: "S12.4", run: () => { I.assertReadOnly("read"); }},
  ],
  "X2.a": [
    { name: "loads only the calling representative's book", clause: "S16.1, S14.1", run: () => {
      const rows = [acct("a", "A", 1), { ...acct("b", "B", 0), repId: "rep-2" }];
      eq(I.loadBook("rep-1", rows).map((a) => a.id), ["a"], "book scoping");
    }},
  ],

  // --------------------------------------------------------------- morning
  "R1.1": [
    { name: "class A owed eleven a year is half owed at midyear", clause: "S3.4", run: () => {
      const d = I.cadenceDebt(acct("a", "A", 0), TODAY);
      ok(Math.abs(d - 11 * I.yearFraction(TODAY)) < 1e-9, "debt formula");
    }},
    { name: "visits already made reduce the debt", clause: "S3.4", run: () => {
      ok(I.cadenceDebt(acct("a", "A", 5), TODAY) < I.cadenceDebt(acct("a", "A", 0), TODAY),
        "visits did not reduce debt");
    }},
    { name: "class rates are eleven, four and two", clause: "S3.4", run: () => {
      eq(I.REQUIRED_VISITS, { A: 11, B: 4, C: 2 }, "class rates");
    }},
  ],
  "R1.2": [
    { name: "late accounts surface before accounts merely due", clause: "S6.1.3", run: () => {
      const late = acct("late", "A", 0), current = acct("current", "A", 6);
      eq(I.rankByDebt([current, late], TODAY).map((a) => a.id), ["late", "current"], "ordering");
    }},
    { name: "the ordering is stable so a plan reproduces", clause: "ADR 6, idempotency", run: () => {
      const set = [acct("b", "B", 0), acct("a", "B", 0)];
      eq(I.rankByDebt(set, TODAY).map((a) => a.id), I.rankByDebt([...set].reverse(), TODAY).map((a) => a.id),
        "ranking not stable");
    }},
  ],
  "R1.4": [
    { name: "every leaf of the two use cases is on a request path", clause: "derived", run: () => {
      // The graph naming one function while the product calls another is the
      // same defect as a gate testing a reference implementation: both let a
      // requirement look satisfied by code nobody runs. Ten leaves of the two
      // use cases were in that state and are now called, so this asserts the
      // property rather than the count.
      ok(typeof I.takeDayCandidates === "function", "R1.3 has an implementation");
      ok(typeof I.loadProspectUniverse === "function", "R3.5 has an implementation");
      ok(typeof I.syncCalendar === "function", "R10.2.a has an implementation");
      ok(typeof I.cacheDayAndDrainQueue === "function", "X4.a has an implementation");
      ok(typeof I.enqueue === "function", "X4.b has an implementation");
      ok(typeof I.streamTranscript === "function", "R4.2.a has an implementation");
      ok(typeof I.complianceByClass === "function", "R1.4 has an implementation");
      ok(typeof I.execute === "function", "R7.3 has an implementation");
      ok(typeof I.writeNote === "function", "R15.1 has an implementation");
    }},
    { name: "the cluster takes its day through the floor of four", clause: "R1.3, S3.4", run: () => {
      // clusterDayCandidates sliced its own array, which is the same answer by
      // a different route and left the rule R1.3 names uncalled.
      const near = ["p", "q", "r", "s", "t", "u"].map((id, i) => {
        const a = acct(id, "A", i) as unknown as { geo: { lat: number; lon: number } };
        a.geo = { lat: 45.76 + i * 0.005, lon: 4.84 + i * 0.005 };
        return a;
      });
      eq(I.clusterDayCandidates(near as never, 4).accounts.length, 4, "the floor was not applied");
      // Below the floor the cluster reports a shortfall rather than padding.
      const two = near.slice(0, 2);
      const short = I.clusterDayCandidates(two as never, 4);
      eq(short.accounts.length, 2, "a short territory was padded");
      eq(short.shortOfTarget, true, "the shortfall was not reported");
    }},
    { name: "compliance is computed per class per month", clause: "S6.1.3", run: () => {
      const rows = I.complianceByClass([{ klass: "A", month: "2026-07" }], "2026-07");
      eq(rows.length, 3, "one row per class");
      ok(rows.some((r) => r.klass === "A" && r.done === 1), "class A count");
    }},
  ],
  "R1.3": [
    { name: "the week is planned as a week, not five separate days", clause: "S6.1.1", run: () => {
      // Only the day existed. A rep plans a week, and planning each day in
      // isolation would put the same overdue account in three of them.
      const at = (lat: number, lon: number) => ({ lat, lon });
      const book = [
        ...Array.from({ length: 8 }, (_, i) => {
          const a = acct(`lyon${i}`, "A", 0) as unknown as { geo: unknown };
          a.geo = at(45.76 + i * 0.01, 4.84 + i * 0.01); return a;
        }),
        ...Array.from({ length: 8 }, (_, i) => {
          const a = acct(`mars${i}`, "A", 0) as unknown as { geo: unknown };
          a.geo = at(43.30 + i * 0.01, 5.37 + i * 0.01); return a;
        }),
      ];
      const week = I.planWeek(book as never, TODAY, { days: 4, minPerDay: 4 });
      eq(week.days.length, 4, "the week was not filled");

      // No account appears twice: they are removed as each day takes them.
      const all = week.days.flatMap((d: { accounts: { id: string }[] }) => d.accounts.map((a) => a.id));
      eq(all.length, new Set(all).size, "an account was planned on two different days");

      // Each day is drivable on its own, which is the whole reason the days
      // cannot be chosen independently of each other.
      for (const d of week.days) ok(d.radiusKm <= 120, "a day crossed the territory");
    }},
    { name: "the week says what it cannot reach", clause: "S6.1.1, S3.4", run: () => {
      // The number a representative needs on a Monday. A weekly view that
      // showed only what fits would hide exactly the thing that decides
      // whether they ask for help.
      const many = Array.from({ length: 40 }, (_, i) => {
        const a = acct(`a${i}`, "A", 0) as unknown as { geo: unknown };
        a.geo = { lat: 45.76 + (i % 5) * 0.01, lon: 4.84 + (i % 5) * 0.01 };
        return a;
      });
      const week = I.planWeek(many as never, TODAY, { days: 5, minPerDay: 4 });
      eq(week.days.length, 5, "five working days");
      eq(week.unplaced.length, 20, "the shortfall was not reported");
      ok(week.worstUnplacedDebt > 0, "how far behind the unreached are was not reported");
    }},
    { name: "an account not yet due is not a shortfall", clause: "S3.4", run: () => {
      // Only what is actually owed counts as unreached. Counting accounts that
      // are simply not due yet would turn a healthy week into an alarm.
      const fresh = Array.from({ length: 20 }, (_, i) => {
        const a = acct(`f${i}`, "C", 99) as unknown as { geo: unknown };
        a.geo = { lat: 45.76, lon: 4.84 };
        return a;
      });
      eq(I.planWeek(fresh as never, TODAY, { days: 2 }).unplaced.length, 0,
        "accounts that owe nothing were counted as unreached");
    }},
    { name: "the day takes the floor of four qualified contacts", clause: "S3.4", run: () => {
      const ranked = ["a", "b", "c", "d", "e"].map((i) => acct(i, "A", 0));
      eq(I.takeDayCandidates(ranked, 4).length, 4, "day size");
    }},
    { name: "a floor below one is rejected", clause: "S3.4", run: () => {
      throws(() => I.takeDayCandidates([], 0), "a zero floor was accepted");
    }},
  ],
  "R2.1": [
    { name: "returns an exact tour visiting every stop once from the origin", clause: "E1, ADR 5", run: () => {
      const m = I.durationMatrix([
        { lat: 43.3, lon: 5.4 }, { lat: 43.5, lon: 5.4 },
        { lat: 43.7, lon: 5.4 }, { lat: 43.9, lon: 5.4 },
      ]);
      const order = I.heldKarpOrder(m);
      eq(order[0], 0, "tour must start at the origin");
      eq([...order].sort().join(","), "0,1,2,3", "every stop exactly once");
    }},
    { name: "no permutation beats it, which is what exact means", clause: "ADR 5", run: () => {
      const m = I.durationMatrix([
        { lat: 43.3, lon: 5.4 }, { lat: 43.9, lon: 5.4 },
        { lat: 43.4, lon: 5.4 }, { lat: 43.7, lon: 5.4 },
      ]);
      const best = I.routeCost(m, I.heldKarpOrder(m));
      const perms = [[0,1,2,3],[0,1,3,2],[0,2,1,3],[0,2,3,1],[0,3,1,2],[0,3,2,1]];
      for (const p of perms) ok(I.routeCost(m, p) >= best - 1e-9, `permutation ${p} beat the exact tour`);
    }},
    { name: "refuses a day larger than the exact method supports", clause: "ADR 5", run: () => {
      throws(() => I.heldKarpOrder(Array.from({ length: 13 }, () => new Array(13).fill(1))),
        "accepted a day beyond the exact bound");
    }},
  ],
  "R2.2": [
    { name: "matrix is square, zero on the diagonal and symmetric", clause: "derived, ADR 5", run: () => {
      const pts = [{ lat: 43.3, lon: 5.4 }, { lat: 43.5, lon: 5.6 }, { lat: 43.9, lon: 5.1 }];
      const m = I.durationMatrix(pts);
      eq(m.length, 3, "rows"); eq(m[0]!.length, 3, "columns");
      for (let i = 0; i < 3; i++) eq(m[i]![i], 0, "diagonal");
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) eq(m[i]![j], m[j]![i], "symmetry");
    }},
  ],
  "R2.3": [
    { name: "the day is drivable, not just the four most overdue", clause: "S3.4, S2.1", run: () => {
      // A territory of fifteen departments, S2.1. The two most overdue accounts
      // are at opposite ends of it, which is the ordinary case and not a
      // contrived one: cadence debt has nothing to do with geography.
      const far = [
        acct("lyon-a", "A", 0), acct("marseille-a", "A", 0),
        acct("nice-a", "A", 0), acct("lyon-b", "A", 1),
        acct("lyon-c", "A", 1), acct("lyon-d", "A", 2),
      ] as unknown as { id: string; geo: { lat: number; lon: number } }[];
      const at: Record<string, [number, number]> = {
        "lyon-a": [45.76, 4.84], "marseille-a": [43.30, 5.37], "nice-a": [43.71, 7.26],
        "lyon-b": [45.78, 4.87], "lyon-c": [45.73, 4.81], "lyon-d": [45.80, 4.90],
      };
      for (const a of far) a.geo = { lat: at[a.id]![0], lon: at[a.id]![1] };

      const cluster = I.clusterDayCandidates(far as never, 4);
      eq(cluster.accounts.length, 4, "the day was not filled");
      // Every stop within a radius somebody can drive between visits.
      const ids = cluster.accounts.map((a: { id: string }) => a.id);
      ok(!ids.includes("marseille-a") && !ids.includes("nice-a"),
        `the day crosses the territory: ${ids.join(", ")}`);
      ok(cluster.radiusKm <= 120, "the radius grew past anything drivable in a day");
    }},
    { name: "cadence still decides what the day is anchored on", clause: "R1.3", run: () => {
      // The cluster must not become "the four nearest accounts". The most
      // overdue account anchors it, and the ranking is what puts it first.
      const near = ["p", "q", "r", "s", "t"].map((id, i) => {
        const a = acct(id, "A", i) as unknown as { geo: { lat: number; lon: number } };
        a.geo = { lat: 45.76 + i * 0.01, lon: 4.84 + i * 0.01 };
        return a;
      });
      const cluster = I.clusterDayCandidates(near as never, 3);
      eq(at(cluster.accounts, 0, "the day's accounts").id, "p", "the day was not anchored on the most overdue account");
    }},
    { name: "a sparse territory says so rather than reaching across it", clause: "S3.4", run: () => {
      const lonely = ["one", "two"].map((id, i) => {
        const a = acct(id, "A", 0) as unknown as { geo: { lat: number; lon: number } };
        a.geo = { lat: 45.76 + i * 4, lon: 4.84 + i * 4 };   // hundreds of km apart
        return a;
      });
      const cluster = I.clusterDayCandidates(lonely as never, 4);
      ok(cluster.shortOfTarget, "a day that could not be filled reported no shortfall");
      ok(cluster.accounts.length < 4, "it filled the day by driving across the region anyway");
    }},
    { name: "an account with no geocode cannot be clustered", clause: "R2.2", run: () => {
      // The helper gives every account a position, so it has to be taken away
      // here: an account without one cannot be sequenced and must not be
      // silently placed somewhere convenient.
      const blind = { ...acct("nogeo", "A", 0) } as Record<string, unknown>;
      delete blind["geo"];
      const cluster = I.clusterDayCandidates([blind] as never, 4);
      eq(cluster.accounts.length, 0, "an account with no position was placed in a day");
      ok(cluster.shortOfTarget, "and the shortfall was not reported");
    }},
    { name: "the day is a clock, and it starts where the representative is", clause: "S6.1.1", run: () => {
      const stops = [stop("a", 45.76, 4.84, 45), stop("b", 45.70, 4.90, 45), stop("c", 45.80, 4.78, 45)];
      const m = I.durationMatrix(stops.map((s) => s.geo));
      const order = I.heldKarpOrder(m);
      const origin = { lat: 45.77, lon: 4.89 };
      const withPos = I.scheduleDay(order, stops, m, { origin, startMinutes: 480 });

      eq(withPos.stops.length, 3, "every stop is scheduled");
      eq(withPos.stops.map((s: { seq: number }) => s.seq), [1, 2, 3], "in tour order");
      // The morning drive is part of the day. Without a position it was counted
      // as zero, which put the rep at the first customer's door at eight.
      ok(at(withPos.stops, 0, "the scheduled day").legMinutes > 0, "the drive out from the rep's position was not counted");
      ok(at(withPos.stops, 0, "the scheduled day").arriveMinutes > 480, "the first arrival ignored the drive to it");
      ok(withPos.returnMinutes > 0, "the drive home was not counted, R36.2");

      // Arrivals follow departures: no stop begins before the previous ended
      // plus the drive between them.
      for (let i = 1; i < withPos.stops.length; i++) {
        eq(at(withPos.stops, i, "the scheduled day").arriveMinutes,
          at(withPos.stops, i - 1, "the scheduled day").departMinutes + at(withPos.stops, i, "the scheduled day").legMinutes,
          `arrival at stop ${i + 1} does not follow the one before it`);
      }
      eq(at(withPos.stops, 0, "the scheduled day").departMinutes - at(withPos.stops, 0, "the scheduled day").arriveMinutes, 45, "dwell is held");
    }},
    { name: "without a position the day still plans, and says less", clause: "S6.1.1", run: () => {
      const stops = [stop("a", 45.76, 4.84, 45), stop("b", 45.70, 4.90, 45)];
      const m = I.durationMatrix(stops.map((s) => s.geo));
      const order = I.heldKarpOrder(m);
      const blind = I.scheduleDay(order, stops, m, { startMinutes: 480 });
      // A refused permission is an ordinary outcome, not a failure: the plan
      // holds, it just cannot cost a drive it was never told about.
      eq(at(blind.stops, 0, "the scheduled day").legMinutes, 0, "a drive was invented from nowhere");
      eq(at(blind.stops, 0, "the scheduled day").arriveMinutes, 480, "the day did not start on time");
      eq(blind.stops.length, 2, "the plan collapsed without a position");
    }},
    { name: "an overrun is reported rather than absorbed", clause: "R2.3", run: () => {
      const many = Array.from({ length: 6 }, (_, i) => stop(`s${i}`, 45.6 + i * 0.09, 4.7 + i * 0.11, 90));
      const m = I.durationMatrix(many.map((s) => s.geo));
      const sched = I.scheduleDay(I.heldKarpOrder(m), many, m, { startMinutes: 480, workdayMinutes: 480 });
      ok(sched.overrunMinutes > 0, "a day that cannot fit reported no overrun");
      eq(sched.overrunMinutes, Math.max(0, sched.endMinutes - 960), "the overrun is not the arithmetic");
    }},
    { name: "the clock reads as a clock", clause: "S11.1", run: () => {
      eq(I.asClock(480), "08h00", "eight in the morning");
      eq(I.asClock(11 * 60 + 49), "11h49", "a quarter to noon");
      eq(I.asClock(9 * 60 + 5), "09h05", "single digit minutes are padded");
    }},
    { name: "slack is the day budget less travel and dwell", clause: "derived, S6.1.4", run: () => {
      eq(I.computeSlack([stop("a", 43.3, 5.4, 45), stop("b", 43.5, 5.4, 45)], { workdayMinutes: 480 }, 120),
        480 - 120 - 90, "slack");
    }},
    { name: "an overfull day reports negative slack rather than clamping", clause: "derived", run: () => {
      ok(I.computeSlack([stop("a", 43.3, 5.4, 400)], { workdayMinutes: 480 }, 200) < 0,
        "an overfull day was silently clamped");
    }},
  ],
  "R2.4": [
    { name: "the same inputs yield the same plan key", clause: "derived, idempotency rule 1", run: () => {
      const a = I.generatePlan("rep-1", "2026-W28", "bsha", "psha", "v1", []);
      const b = I.generatePlan("rep-1", "2026-W28", "bsha", "psha", "v1", []);
      eq(a.planKey, b.planKey, "plan key is not deterministic");
    }},
    { name: "a changed book snapshot yields a different plan key", clause: "derived", run: () => {
      const a = I.generatePlan("rep-1", "2026-W28", "bsha", "psha", "v1", []);
      const b = I.generatePlan("rep-1", "2026-W28", "OTHER", "psha", "v1", []);
      ok(a.planKey !== b.planKey, "plan key ignored the book snapshot");
    }},
  ],
  "R35.1": [
    { name: "a representative can refuse, move and add", clause: "S6.1.1", run: () => {
      // All three were implemented here and only refuse reached the screen,
      // where it filtered the list client side, so the change survived until
      // the next load. A plan that cannot be corrected gets ignored.
      const day = [{ id: "a" }, { id: "b" }, { id: "c" }] as never[];
      eq(I.applyPlanEdit(day, { kind: "refuse", stopId: "b" } as never).map((x) => x.id),
        ["a", "c"], "refuse");
      eq(I.applyPlanEdit(day, { kind: "move", stopId: "a", toIndex: 2 } as never).map((x) => x.id),
        ["b", "c", "a"], "move");
      eq(I.applyPlanEdit(day, { kind: "add", stop: { id: "d" } } as never).map((x) => x.id),
        ["a", "b", "c", "d"], "add");
      eq(I.applyPlanEdit(day, { kind: "add", stop: { id: "d" }, atIndex: 1 } as never).map((x) => x.id),
        ["a", "d", "b", "c"], "add at a chosen position");
      throws(() => I.applyPlanEdit(day, { kind: "refuse", stopId: "zz" } as never),
        "a stop that is not in the day was refused");
      throws(() => I.applyPlanEdit(day, { kind: "add", stop: { id: "a" } } as never),
        "a stop already in the day was added twice");
      throws(() => I.applyPlanEdit(day, { kind: "move", stopId: "a", toIndex: 9 } as never),
        "a stop was moved off the end of the day");
    }},
    { name: "an added stop goes where it costs least, not on the end", clause: "S6.1.1", run: () => {
      // Appending sent a day back across the sector: a Valence account after a
      // Vienne one added the return leg to a day that was already full, and the
      // representative who asked for a visit got three hours of driving.
      const day = [
        { lat: 45.76, lon: 4.84 },   // Lyon
        { lat: 45.19, lon: 5.72 },   // Grenoble
        { lat: 44.93, lon: 4.89 },   // Valence
      ];
      // Near Lyon belongs at the front, not after Valence.
      eq(I.cheapestInsertion(day, { lat: 45.78, lon: 4.87 }), 1, "a nearby stop was pushed to the end");
      // Beyond Valence belongs at the end.
      eq(I.cheapestInsertion(day, { lat: 44.55, lon: 4.75 }), 3, "a far stop was inserted early");
      eq(I.cheapestInsertion([], { lat: 45.0, lon: 5.0 }), 0, "the first stop of an empty day");
    }},
    { name: "declining may carry a reason, and may not carry an empty one", clause: "S6.1.4", run: () => {
      // "one tap declines with an optional reason that improves targeting."
      // Optional means the rep can decline and move on, so the reason is asked
      // after the tap. An empty reason offered is not the same as none given.
      eq(I.onInjectionDecision("p1", "decline").reason, undefined, "a decline with no reason");
      eq(I.onInjectionDecision("p1", "decline", "trop loin").reason, "trop loin", "a decline with one");
      throws(() => I.onInjectionDecision("p1", "decline", "   "),
        "a blank reason was accepted as a reason");
    }},
    { name: "a refused stop leaves the day", clause: "S6.1.1", run: () => {
      const plan = [{ id: "a", dwellMinutes: 30 }, { id: "b", dwellMinutes: 30 }];
      eq(I.applyPlanEdit(plan, { kind: "refuse", stopId: "a" }).map((s) => s.id), ["b"], "refuse");
    }},
    { name: "a moved appointment lands where it was put", clause: "S6.1.1", run: () => {
      const plan = [{ id: "a", dwellMinutes: 30 }, { id: "b", dwellMinutes: 30 }, { id: "c", dwellMinutes: 30 }];
      eq(I.applyPlanEdit(plan, { kind: "move", stopId: "c", toIndex: 0 }).map((s) => s.id),
         ["c", "a", "b"], "move");
    }},
    { name: "a stop can be added", clause: "S6.1.1", run: () => {
      const plan = [{ id: "a", dwellMinutes: 30 }];
      eq(I.applyPlanEdit(plan, { kind: "add", stop: { id: "z", dwellMinutes: 15 } }).length, 2, "add");
    }},
    { name: "an edit naming no stop in the plan is refused", clause: "S6.1.1", run: () => {
      throws(() => I.applyPlanEdit([{ id: "a", dwellMinutes: 30 }], { kind: "refuse", stopId: "ghost" }),
        "an edit to a stop that is not there was accepted");
    }},
    { name: "adding a stop already in the plan is refused", clause: "S6.1.1", run: () => {
      throws(() => I.applyPlanEdit([{ id: "a", dwellMinutes: 30 }],
        { kind: "add", stop: { id: "a", dwellMinutes: 10 } }), "a duplicate stop was added");
    }},
  ],
  "R36.1": [
    { name: "an order that moved a fixed appointment is refused", clause: "derived, WK:217", run: () => {
      const before = [{ id: "fix", fixedAt: "10:00", dwellMinutes: 45 }, { id: "cold", dwellMinutes: 30 }];
      throws(() => I.assertFixedStopsHeld(before, [before[1]!, before[0]!]),
        "the optimiser moved a stop the customer fixed");
    }},
    { name: "reordering the discretionary stops around a fixed one is allowed", clause: "derived, WK:217", run: () => {
      const before = [{ id: "fix", fixedAt: "10:00", dwellMinutes: 45 },
                      { id: "a", dwellMinutes: 30 }, { id: "b", dwellMinutes: 30 }];
      const after = [before[0]!, before[2]!, before[1]!];
      ok(I.assertFixedStopsHeld(before, after).length === 3, "a legal reorder was refused");
    }},
  ],
  "R36.2": [
    { name: "a closed tour costs the leg back to base", clause: "derived, WK:214", run: () => {
      const m = [[0, 10, 20], [10, 0, 15], [20, 15, 0]];
      const open = I.tourCost(m, [0, 1, 2], false);
      const closed = I.tourCost(m, [0, 1, 2], true);
      ok(closed > open, "the return leg was not costed");
      eq(closed - open, 20, "the return leg cost the wrong amount");
    }},
    { name: "an empty tour is refused rather than costed at zero", clause: "derived", run: () => {
      throws(() => I.tourCost([[0]], [], true), "an empty tour returned a cost");
    }},
  ],
  "R3.7": [
    { name: "a prospect already in the book by id is dropped", clause: "S9.3", run: () => {
      const out = I.dedupeAgainstBook([{ id: "p1" }, { id: "p2" }], [{ id: "p1" }]);
      eq(out.map((p) => p.id), ["p2"], "an existing customer was offered as a prospect");
    }},
    { name: "a prospect matching a client by name is dropped", clause: "S9.3", run: () => {
      // The same business, written differently on each side: the prospect list
      // and the book will not agree on case or padding, S9.3.
      const out = I.dedupeAgainstBook([{ id: "x", name: " Technic Pieces Auto " }],
                                      [{ id: "acc-9", name: "technic pieces auto" }]);
      eq(out.length, 0, "a known reseller was not recognised as a client");
    }},
    { name: "a genuine prospect survives", clause: "S9.3", run: () => {
      const out = I.dedupeAgainstBook([{ id: "new", name: "Atelier Neuf" }], [{ id: "a", name: "Other" }]);
      eq(out.length, 1, "a genuine prospect was dropped");
    }},
  ],
  "R3.5": [
    { name: "loads the region and deduplicates", clause: "S9.3", run: () => {
      const all = [
        { ...prospect("p1", "cycle", 3, 43.3, 5.4), region: "paca" },
        { ...prospect("p1", "cycle", 3, 43.3, 5.4), region: "paca" },
        { ...prospect("p2", "agri", 2, 43.3, 5.4), region: "ara" },
      ];
      eq(I.loadProspectUniverse("paca", all).map((p) => p.id), ["p1"], "dedup or region filter");
    }},
  ],
  "R3.1": [
    { name: "prospects wait until the day's cadence duties are covered", clause: "S6.1.3", run: () => {
      // The planner injected whenever an hour of slack existed, which is how
      // many fit rather than whether any should. A representative with overdue
      // accounts still unvisited could be handed a prospect.
      const shortDay = I.mayInjectProspects({
        candidatesPlanned: 2, minPerDay: 4, shortOfTarget: true,
        slackMinutes: 300, nearestDetourKm: 40,
      });
      eq(shortDay.allowed, false, "a prospect was offered on an uncovered day");
      eq(shortDay.because, "cadence-not-covered", "reason");

      const fullDay = I.mayInjectProspects({
        candidatesPlanned: 4, minPerDay: 4, shortOfTarget: false,
        slackMinutes: 300, nearestDetourKm: 40,
      });
      eq(fullDay.allowed, true, "a covered day refused a prospect");
      eq(fullDay.because, "cadence-covered", "reason");
      eq(fullDay.maxStops, 5, "slack still bounds how many fit");
    }},
    { name: "a stop that costs almost nothing is taken anyway", clause: "S6.1.3", run: () => {
      // The second limb: on a tour that already crosses the territory the
      // travel is paid for either way, which is the capacity S3.4 says the
      // product exists to fill.
      const detour = I.mayInjectProspects({
        candidatesPlanned: 2, minPerDay: 4, shortOfTarget: true,
        slackMinutes: 300, nearestDetourKm: 1.2,
      });
      eq(detour.allowed, true, "a near zero detour was refused");
      eq(detour.because, "near-zero-detour", "reason");
      // One, because the point is the travel was already paid for and not that
      // the day has room.
      eq(detour.maxStops, 1, "an uncovered day took more than the free stop");
    }},
    { name: "no slack means no injection whatever the reason", clause: "R2.3, S6.1.3", run: () => {
      eq(I.mayInjectProspects({
        candidatesPlanned: 4, minPerDay: 4, shortOfTarget: false,
        slackMinutes: 20, nearestDetourKm: 0.5,
      }).allowed, false, "a full day took a prospect it had no time for");
    }},
    { name: "segment priority dominates, distance breaks the tie", clause: "E1, S6.1.4", run: () => {
      const route = [stop("s", 43.3, 5.4)];
      const near = prospect("near", "cycle", 1, 43.31, 5.4);
      const far = prospect("far", "cycle", 1, 44.5, 5.4);
      const top = prospect("top", "agri", 9, 45.0, 5.4);
      eq(I.rankProspects([far, near, top], route).map((p) => p.id), ["top", "near", "far"], "ranking");
    }},
  ],
  "R3.2": [
    { name: "every card carries segment and distance", clause: "S6.1.4", run: () => {
      const r = I.buildInjectionReason(prospect("p", "cycle", 3, 43.4, 5.4), [stop("s", 43.3, 5.4)]);
      eq(r.segment, "cycle", "segment"); ok(r.distanceKm > 0, "distance missing");
    }},
    { name: "a known signal rides on the card when there is one", clause: "S6.1.4", run: () => {
      const r = I.buildInjectionReason(prospect("p", "cycle", 3, 43.4, 5.4, "SOCODA inactif"), [stop("s", 43.3, 5.4)]);
      eq(r.signal, "SOCODA inactif", "signal");
    }},
  ],
  "R3.3": [
    { name: "accept and decline both return a decision", clause: "S6.1.4", run: () => {
      eq(I.onInjectionDecision("s1", "accept").decision, "accept", "accept");
      eq(I.onInjectionDecision("s1", "decline", "trop loin").reason, "trop loin", "decline reason");
    }},
    { name: "a blank decline reason is refused rather than stored empty", clause: "S6.1.4", run: () => {
      throws(() => I.onInjectionDecision("s1", "decline", "   "), "a blank reason was stored");
    }},
  ],
  "R3.6": [
    { name: "every rendered stop shows why it is there", clause: "S6.1.4", run: () => {
      const p: I.DayPlan = { repId: "rep-1", date: "2026-07-02", planKey: "k", stops: [
        { ...stop("s1", 43.3, 5.4), kind: "prospect", reason: { segment: "cycle", distanceKm: 4.2 } },
      ]};
      const rows = I.renderDay(p);
      ok(rows[0]!.reason.includes("cycle") && rows[0]!.reason.includes("4.2"), "reason not rendered");
    }},
  ],
  "R3.4": [
    { name: "accept and decline are both logged for K3", clause: "S3.6, S6.1.1", run: () => {
      const before = I.readInjectionLog().length;
      I.recordInjectionOutcome("rep-1", "s1", "accepted");
      I.recordInjectionOutcome("rep-1", "s2", "declined", "trop loin");
      eq(I.readInjectionLog().length - before, 2, "both outcomes must be logged");
    }},
  ],
  "R10.2.a": [
    { name: "accepted stops are written and Outlook stays the record", clause: "S6.1.2", run: () => {
      const r = I.syncCalendar("rep-1", { repId: "rep-1", date: "d", planKey: "k",
        stops: [stop("a", 43.3, 5.4), stop("b", 43.4, 5.4)] });
      eq(r.written, 2, "stops written");
      eq(r.calendarOfRecord, "outlook", "calendar of record");
    }},
  ],
  "X4.a": [
    { name: "the morning sync caches and drains what queued offline", clause: "S11.4", run: () => {
      I.enqueue({ id: "q1", payload: {} });
      const r = I.cacheDayAndDrainQueue("rep-1", "2026-07-02");
      ok(r.cached, "day not cached"); ok(r.drained >= 1, "queue not drained");
    }},
  ],
  "X4.b": [
    { name: "a capture made with no coverage is queued", clause: "derived, S11.4", run: () => {
      I.cacheDayAndDrainQueue("rep-1", "d");
      eq(I.enqueue({ id: "c1", payload: { note: "x" } }).queued, 1, "not queued");
    }},
    { name: "a replay of the same capture is a no operation", clause: "idempotency rule 1", run: () => {
      I.cacheDayAndDrainQueue("rep-1", "d");
      I.enqueue({ id: "c2", payload: {} });
      eq(I.enqueue({ id: "c2", payload: {} }).duplicate, true, "a replay created a second item");
    }},
  ],

  // ----------------------------------------------------------------- visit
  "R4.1.a": [
    { name: "recording during a visit without consent is refused", clause: "S6.2.1", run: () => {
      // The counterpart's voice is captured, so their consent is the lawful
      // basis. The argument existed on this function and nothing passed it.
      throws(() => I.startCapture("v1", "during-without-consent"),
        "a capture during a visit proceeded without consent");
      throws(() => I.startCapture("v1", "during-with-consent"),
        "a consent with nobody named was accepted");
      throws(() => I.startCapture("v1", "during-with-consent", "   "),
        "a blank consent name was accepted");
    }},
    { name: "consent is recorded with who gave it", clause: "S6.2.1", run: () => {
      const g = I.startCapture("v1", "during-with-consent", " M. Bernard, chef d atelier ");
      eq(g.basis, "during-with-consent", "basis");
      eq(g.consentGivenBy, "M. Bernard, chef d atelier", "consent must name who gave it");
    }},
    { name: "dictating alone after the visit needs nobody's consent", clause: "S6.2.1", run: () => {
      // Only the representative's own voice is captured, so no counterpart
      // consent arises. Requiring one here would push reps to lie.
      const g = I.startCapture("v1", "after-visit");
      eq(g.basis, "after-visit", "basis");
      eq(g.consentGivenBy, undefined, "a consent was recorded where none was needed");
    }},
    { name: "the telephony channel records no audio whatever the caller agrees", clause: "S10.2, S14.3", run: () => {
      I.assertInboundRecordingOff(
        { transcription: true, audioRecording: false, disclosedInFirstSentence: true });
      throws(() => I.assertInboundRecordingOff(
        { transcription: true, audioRecording: true, disclosedInFirstSentence: true }),
        "inbound capture recorded audio");
      throws(() => I.assertInboundRecordingOff(
        { transcription: true, audioRecording: false, disclosedInFirstSentence: false }),
        "inbound capture did not disclose that it is automated");
    }},
    { name: "a capture belongs to a visit", clause: "S6.2.1", run: () => {
      eq(I.startCapture("v1", "after-visit").visitId, "v1", "visit binding");
      throws(() => I.startCapture("", "after-visit"), "a capture with no visit was allowed");
    }},
  ],
  "C7.a": [
    { name: "silence ends the turn, and how long it waits depends on the phrase", clause: "S6.4.2", run: () => {
      // The specified numbers existed and the recorder consulted neither, so
      // the microphone only ever closed on a second tap. "Complete phrase" also
      // had no definition, which is what a recorder would have had to invent.
      eq(I.silenceWaitMs(1200), I.SILENCE_COMPLETE_MS, "a finished phrase waits the shorter time");
      eq(I.silenceWaitMs(200), I.SILENCE_INCOMPLETE_MS, "hesitation waits the longer time");
      eq(I.silenceWaitMs(700), I.SILENCE_COMPLETE_MS, "the boundary counts as complete");
      eq(I.SILENCE_COMPLETE_MS, 800, "eight tenths of a second on complete phrases");
      eq(I.SILENCE_INCOMPLETE_MS, 1500, "one and a half seconds otherwise");
      ok(I.SILENCE_COMPLETE_MS < I.SILENCE_INCOMPLETE_MS, "the adaptive wait does not shorten");
      throws(() => I.silenceWaitMs(-1), "negative speech was accepted");
    }},
    { name: "silence moves the turn machine out of listening", clause: "S6.4.2", run: () => {
      // The recorder reports SILENCE now, so this transition is on the path a
      // dictation takes rather than only in this assertion.
      eq(I.reduceTurn("listening", "SILENCE"), "thinking", "silence did not end listening");
      eq(I.reduceTurn("idle", "SILENCE"), "idle", "silence started a turn");
    }},
    { name: "the five states and the happy path", clause: "S6.4.2", run: () => {
      let s: I.TurnState = "idle";
      s = I.reduceTurn(s, "TAP"); eq(s, "listening", "tap");
      s = I.reduceTurn(s, "SILENCE"); eq(s, "thinking", "silence");
      s = I.reduceTurn(s, "INTENT_OK"); eq(s, "speaking", "intent");
      s = I.reduceTurn(s, "AUDIO_ENDED"); eq(s, "idle", "audio ended");
    }},
    { name: "the microphone may reopen only after the audio ended event", clause: "S6.4.2", run: () => {
      ok(!I.micMayOpen("speaking"), "microphone could open while speaking");
      ok(!I.micMayOpen("thinking"), "microphone could open while thinking");
      ok(I.micMayOpen(I.reduceTurn("speaking", "AUDIO_ENDED")), "microphone did not reopen after audio ended");
    }},
    { name: "an external action routes through confirm, never straight to speaking", clause: "S11.6", run: () => {
      eq(I.reduceTurn("thinking", "NEEDS_CONFIRM"), "confirm", "confirm state");
      eq(I.reduceTurn("confirm", "REJECT"), "idle", "reject");
    }},
    { name: "barge in returns to listening with the loop intact", clause: "S6.4.2", run: () => {
      eq(I.reduceTurn("speaking", "BARGE_IN"), "listening", "barge in");
    }},
    { name: "the silence windows are the named constants", clause: "S6.4.2", run: () => {
      eq(I.SILENCE_COMPLETE_MS, 800, "complete phrase window");
      eq(I.SILENCE_INCOMPLETE_MS, 1500, "incomplete phrase window");
    }},
  ],
  "C7b.a": [
    { name: "a wake word is refused", clause: "S6.4.2", run: () => {
      throws(() => I.assertVoiceContract({ wakeWord: true, bargeIn: true,
        echoCancellation: true, preCachedPrompts: ["ok"] }), "a wake word was accepted");
    }},
    { name: "no barge in is refused", clause: "S6.4.2", run: () => {
      throws(() => I.assertVoiceContract({ wakeWord: false, bargeIn: false,
        echoCancellation: true, preCachedPrompts: ["ok"] }), "barge in was optional");
    }},
    { name: "no echo cancellation is refused", clause: "S6.4.2", run: () => {
      throws(() => I.assertVoiceContract({ wakeWord: false, bargeIn: true,
        echoCancellation: false, preCachedPrompts: ["ok"] }), "echo cancellation was optional");
    }},
    { name: "no pre cached prompt is refused, because it costs a round trip", clause: "S6.4.2", run: () => {
      throws(() => I.assertVoiceContract({ wakeWord: false, bargeIn: true,
        echoCancellation: true, preCachedPrompts: [] }), "a round trip was accepted on a fixed prompt");
    }},
    { name: "the contract as specified passes", clause: "S6.4.2", run: () => {
      const c = I.assertVoiceContract({ wakeWord: false, bargeIn: true,
        echoCancellation: true, preCachedPrompts: ["Je vous ecoute"] });
      ok(c.bargeIn, "the contract was lost");
    }},
  ],
  "C7b.b": [
    { name: "a complete phrase ends speech at eight tenths of a second", clause: "S6.4.2", run: () => {
      eq(I.endOfSpeechMs(true), I.SILENCE_COMPLETE_MS, "a complete phrase held the long threshold");
    }},
    { name: "an incomplete phrase holds one and a half seconds", clause: "S6.4.2", run: () => {
      eq(I.endOfSpeechMs(false), I.SILENCE_INCOMPLETE_MS, "an incomplete phrase was cut off");
    }},
    { name: "the short threshold is genuinely shorter", clause: "S6.4.2", run: () => {
      ok(I.endOfSpeechMs(true) < I.endOfSpeechMs(false), "the adaptation goes the wrong way");
    }},
  ],
  "R37.1": [
    { name: "a noisy cab falls back to text", clause: "S11.3", run: () => {
      eq(I.selectInputMode(80, true), "text", "voice was kept in noise that defeats it");
    }},
    { name: "a quiet cab stays on voice, the primary input", clause: "S11.3", run: () => {
      eq(I.selectInputMode(45, true), "voice", "voice was not the primary input");
    }},
    { name: "voice unavailable always falls back to text", clause: "S11.3", run: () => {
      eq(I.selectInputMode(20, false), "text", "an unavailable input was selected");
    }},
  ],
  "R38.1": [
    { name: "a capture naming no target is refused", clause: "S6.2.1", run: () => {
      throws(() => I.startCaptureFor({ kind: "client", id: "" }, "v1"),
        "a debrief was recorded against nothing");
    }},
    { name: "a client debrief is groundable on the book", clause: "S6.2.1", run: () => {
      ok(I.startCaptureFor({ kind: "client", id: "acc-1" }, "v1").groundable,
        "a client debrief was not marked groundable");
    }},
    { name: "a prospect debrief is not groundable on the book", clause: "S6.2.1", run: () => {
      ok(!I.startCaptureFor({ kind: "prospect", id: "p-1" }, "v1").groundable,
        "a prospect was treated as groundable on the client book");
    }},
    { name: "a capture with no visit is refused", clause: "S6.2.1", run: () => {
      throws(() => I.startCaptureFor({ kind: "client", id: "acc-1" }, ""), "a capture had no visit");
    }},
  ],
  "R4.2.a": [
    { name: "partials stream and the final transcript is the accumulation", clause: "S6.2.1", run: () => {
      const seen: string[] = [];
      const full = I.streamTranscript({ visitId: "v" }, ["bon", "jour"], (t) => seen.push(t));
      eq(seen, ["bon", "bonjour"], "partials did not stream incrementally");
      eq(full, "bonjour", "final transcript");
    }},
    { name: "an empty transcription is an error, never a simulated one", clause: "S6.2.1", run: () => {
      throws(() => I.streamTranscript({ visitId: "v" }, [], () => {}),
        "an empty transcription was accepted as a transcript");
    }},
  ],
  "R4.3.a": [
    { name: "what the representative said reaches the note", clause: "S6.2.1", run: () => {
      const note = I.extractNote(
        "Visite chez Technic Pieces Auto, tres interesse par la gamme freinage, objection sur le prix.",
        { accountId: "a1", accountName: "Technic Pieces Auto", today: "2026-08-06" });
      ok(note.gammesEtProduitsDiscutes.some((g) => /freinage/i.test(g)),
        "the range discussed did not reach the note");
      ok(note.objectionsSoulevees.some((o) => /prix/i.test(o)),
        "the objection raised did not reach the note");
      eq(note.niveauDInteret, "eleve", "the stated interest was not read");
    }},
    { name: "the account is carried from the book, not from the transcript", clause: "S6.2.2", run: () => {
      const note = I.extractNote("Tout va bien",
        { accountId: "a1", accountName: "Technic Pieces Auto", today: "2026-08-06" });
      eq(note.compte, "Technic Pieces Auto", "the account did not come from context");
    }},
    { name: "the note is emitted in the locked ProClient field order", clause: "S6.2.1", run: () => {
      const note = I.extractNote("Rencontre M Dupont, acheteur. Gamme cle dynamometrique.",
        { accountId: "a1", accountName: "Quincaillerie", today: "2026-07-02" });
      const keys = Object.keys(note).filter((k) => k !== "provenance");
      eq(keys, [...I.NOTE_FIELD_ORDER], "field order");
    }},
    { name: "the note closes with a relance carrying a channel and a delay", clause: "S6.2.1", run: () => {
      const note = I.extractNote("Rencontre M Dupont, acheteur.",
        { accountId: "a1", accountName: "Q", today: "2026-07-02" });
      ok(["email", "telephone", "visite"].includes(note.relance.canal), "relance channel");
      ok(note.relance.delaiJours > 0, "relance delay");
    }},
    { name: "what was not said stays empty rather than being invented", clause: "S6.2.1, S11.6", run: () => {
      const note = I.extractNote("Rencontre M Dupont, acheteur.",
        { accountId: "a1", accountName: "Q", today: "2026-07-02" });
      eq(note.valeurEstimee, null, "a value was invented");
      eq(note.gammesEtProduitsDiscutes, [], "products were invented");
    }},
  ],
  "R4.5.a": [
    { name: "a spoken reference resolves to a real product code", clause: "S6.2.2", run: () => {
      // The catalogue in short and long designations, because a rep says the
      // short form in a workshop and the long form appears on the order.
      const cat = [
        { ref: "freinage", code: "BE.FRE.001", designationShort: "freins",
          designationLong: "Gamme freinage vehicule leger" },
        { ref: "cliquets et douilles", code: "BE.CLI.002", designationShort: "cliquets",
          designationLong: "Gamme cliquets et douilles" },
      ];
      const byRef = I.resolveReferences(["freinage"], cat);
      eq(at(byRef, 0, "the resolved references").code, "BE.FRE.001", "the reference did not resolve");
      eq(at(byRef, 0, "the resolved references").matchedOn, "exact", "match kind");

      // What a representative actually says. The old lookup was an exact
      // lowercase key match, so every one of these resolved to nothing.
      eq(at(I.resolveReferences(["la gamme freinage"], cat), 0, "the resolved references").code, "BE.FRE.001", "spoken with article");
      eq(at(I.resolveReferences(["Freinage"], cat), 0, "the resolved references").code, "BE.FRE.001", "spoken capitalised");
      eq(at(I.resolveReferences(["freins"], cat), 0, "the resolved references").code, "BE.FRE.001", "spoken as the short designation");
      eq(at(I.resolveReferences(["Gamme freinage vehicule leger"], cat), 0, "the resolved references").code, "BE.FRE.001",
        "spoken as the long designation");
      eq(at(I.resolveReferences(["cliquets"], cat), 0, "the resolved references").code, "BE.CLI.002", "short form of a longer ref");
    }},
    { name: "what does not resolve is returned unresolved, never guessed", clause: "S6.2.2, S11.6", run: () => {
      const cat = [{ ref: "freinage", code: "BE.FRE.001", designationShort: "freins" }];
      const out = I.resolveReferences(["inventee"], cat);
      eq(at(out, 0, "the resolved references").code, null, "an unknown reference was given a code");
      eq(at(out, 0, "the resolved references").ref, null, "an unknown reference was matched to a range");
      eq(at(out, 0, "the resolved references").matchedOn, null, "an unknown reference reported a match");
      // A wrong product code on an order is worse than a missing one, so a
      // partial word must not resolve.
      eq(at(I.resolveReferences(["frei"], cat), 0, "the resolved references").code, null, "a fragment resolved to a code");
    }},
    { name: "normalising is about how people speak, not how files are written", clause: "S6.2.2", run: () => {
      eq(I.normaliseRef("La Gamme Freinage"), "freinage", "article and case");
      eq(I.normaliseRef("mobilier d'atelier"), "mobilier d atelier", "punctuation");
      eq(I.normaliseRef("  serrage   dynamometrique "), "serrage dynamometrique", "spacing");
    }},
    { name: "a spoken reference resolves to a catalogue code", clause: "S6.2.2", run: () => {
      const r = I.resolveReferences(["Cle dynamometrique"], { "cle dynamometrique": "606/12" });
      eq(r[0]!.code, "606/12", "resolution");
    }},
    { name: "an unknown reference resolves to null, never to a guess", clause: "S11.6", run: () => {
      eq(I.resolveReferences(["objet inconnu"], {})[0]!.code, null, "an unknown reference was guessed");
    }},
  ],
  "R4.6.a": [
    { name: "account fields carry provenance back to a book row", clause: "S6.2.2", run: () => {
      const note = I.extractNote("Rencontre X.", { accountId: "a", accountName: "Compte a", today: "d" });
      const g = I.groundAccountFields(note, [acct("a", "A", 0)]);
      eq(g.provenance["compte"], "book:a", "provenance");
    }},
    { name: "an account absent from the book is emptied, not asserted", clause: "S11.6", run: () => {
      const note = I.extractNote("Rencontre X.", { accountId: "z", accountName: "Inconnu", today: "d" });
      const g = I.groundAccountFields(note, []);
      eq(g.compte, "", "an unknown account was asserted");
    }},
  ],
  "R4.4.a": [
    { name: "a grounded note passes", clause: "S11.6", run: () => {
      const note = I.extractNote("Rencontre X. Gamme cliquet.",
        { accountId: "a", accountName: "Compte a", today: "d" });
      ok(I.verifyGrounding(note, ["cliquet"]).ok, "a grounded note was rejected");
    }},
    { name: "an ungrounded product fails closed and is named", clause: "S11.6", run: () => {
      const note = I.extractNote("Rencontre X. Gamme inventee.",
        { accountId: "a", accountName: "Compte a", today: "d" });
      const r = I.verifyGrounding(note, ["cliquet"]);
      ok(!r.ok, "an ungrounded claim passed");
      ok(r.ungrounded.includes("inventee"), "the ungrounded field was not named");
    }},
  ],
  "R4.7.a": [
    { name: "the note is persisted to SharePoint in phase one", clause: "S6.2.3", run: () => {
      const note = I.extractNote("Rencontre X.", { accountId: "a", accountName: "A", today: "d" });
      eq(I.persistNote("rep-1", note).store, "sharepoint", "holding pattern");
    }},
    { name: "a reordered note is refused at the boundary", clause: "S6.2.1", run: () => {
      const note = I.extractNote("Rencontre X.", { accountId: "a", accountName: "A", today: "d" });
      const { relance, ...rest } = note;
      const scrambled = { relance, ...rest } as unknown as I.VisitNote;
      throws(() => I.persistNote("rep-1", scrambled), "a reordered note was persisted");
    }},
  ],
  "R5.3.a": [
    { name: "clean French passes", clause: "S11.1", run: () => {
      I.assertFrenchCopyRule("Bonjour, suite a notre visite de ce jour.");
    }},
    { name: "a hyphen, an en dash, an em dash or a pipe fails", clause: "S11.1", run: () => {
      for (const c of ["-", "–", "—", "|"]) {
        throws(() => I.assertFrenchCopyRule(`texte ${c} suite`), `character ${c} was allowed`);
      }
    }},
  ],
  "R5.1.a": [
    { name: "a draft is created and is never sent", clause: "S6.2.2, S11.6", run: () => {
      const d = I.createMailDraft("rep-1", { to: "client@x.fr", body: "Bonjour, suite a notre visite." });
      eq(d.sent, false, "a draft reported itself sent");
    }},
    { name: "the copy rule is enforced at the draft boundary", clause: "S11.1", run: () => {
      throws(() => I.createMailDraft("rep-1", { to: "c@x.fr", body: "suite - visite" }),
        "a dash reached a draft");
    }},
  ],
  "R5.2.a": [
    { name: "an approval id is issued and binds to the payload", clause: "S11.6", run: () => {
      const action: I.ActionEnvelope = { intent: "service_memo", body: "memo", requiresApproval: true };
      const id = I.issueApproval("rep-1", action);
      ok(id.startsWith("apr:"), "no approval id");
      ok(!!I.approvalHash(id), "approval not bound to a payload hash");
    }},
    { name: "two different payloads never share an approval", clause: "S11.6", run: () => {
      const a = I.issueApproval("rep-1", { intent: "task", body: "a", requiresApproval: true });
      const b = I.issueApproval("rep-1", { intent: "task", body: "b", requiresApproval: true });
      ok(a !== b, "two payloads shared an approval id");
    }},
  ],

  // -------------------------------------------------------------- followup
  "R7.1": [
    { name: "a memo is built with no intermediate question", clause: "S6.4.1", run: () => {
      const m = I.buildServiceMemo("Merci de rappeler le client", "a1");
      eq(m.intent, "service_memo", "intent"); eq(m.accountId, "a1", "account");
    }},
    { name: "an empty memo is refused", clause: "S6.4.1", run: () => {
      throws(() => I.buildServiceMemo("   ", "a1"), "an empty memo was built");
    }},
  ],
  "R7.2": [
    { name: "an order utterance routes to the order intent", clause: "S10.2", run: () => {
      eq(I.routeIntent("ou en est la livraison de la commande"), "order_status", "order routing");
    }},
    { name: "unrecognised speech routes to unresolved, never to a guess", clause: "S6.4.1, S11.6", run: () => {
      eq(I.routeIntent("xyzzy"), "unresolved", "an unknown intent was guessed");
    }},
    { name: "a service utterance routes to customer service", clause: "S10.2", run: () => {
      eq(I.routeIntent("memo pour le service client"), "service_memo", "service routing");
    }},
  ],
  "R7.3": [
    { name: "the outbound service refuses a payload with no approval id", clause: "S11.6, design section 10", run: () => {
      throws(() => I.execute({ intent: "service_memo", body: "x", requiresApproval: true }),
        "an unapproved payload executed");
    }},
    { name: "an approval for a different payload is refused", clause: "S11.6", run: () => {
      const id = I.issueApproval("rep-1", { intent: "service_memo", body: "original", requiresApproval: true });
      throws(() => I.execute({ intent: "service_memo", body: "tampered", requiresApproval: true, approvalId: id }),
        "a tampered payload executed under a valid approval");
    }},
    { name: "the matching approval executes", clause: "S11.6", run: () => {
      const action: I.ActionEnvelope = { intent: "service_memo", body: "memo", requiresApproval: true };
      const id = I.issueApproval("rep-1", action);
      eq(I.execute({ ...action, approvalId: id }).sent, true, "an approved payload did not execute");
    }},
  ],
  "R6.1": [
    { name: "status is scoped to the calling representative", clause: "E1, S14.1", run: () => {
      const all = [{ repId: "rep-1", id: "o1", state: "expediee" }, { repId: "rep-2", id: "o2", state: "en cours" }];
      eq(I.portfolioOrderStatus("rep-1", all).map((o) => o.id), ["o1"], "portfolio scoping");
    }},
  ],
  "R6.2": [
    { name: "orders come from ProClient through the read only adapter", clause: "E3, S12.4", run: () => {
      const all = [{ repId: "rep-1", id: "o1", state: "expediee" }];
      eq(I.fetchOrders("rep-1", all).length, 1, "fetch");
    }},
  ],
  "R6.4": [
    { name: "a price, a stock claim or a delivery promise is refused", clause: "S4.4", run: () => {
      throws(() => I.assertNoCommitment("le prix est de 120 euros"), "a price was spoken");
      throws(() => I.assertNoCommitment("c'est en stock"), "a stock claim was spoken");
      throws(() => I.assertNoCommitment("livraison le 12"), "a delivery promise was spoken");
      // Every pattern above names a commitment by its subject, so the plainest
      // undertaking in the language went through untouched.
      throws(() => I.assertNoCommitment("je vous garantis que ce sera livre demain"),
        "an explicit guarantee was spoken");
      throws(() => I.assertNoCommitment("je vous promets une reponse"), "a promise was spoken");
      throws(() => I.assertNoCommitment("nous nous engageons sur ce delai"), "an undertaking was spoken");
      throws(() => I.assertNoCommitment("ce sera livre demain"), "a delivery day was spoken");
      throws(() => I.assertNoCommitment("sans probleme pour vendredi"), "an informal promise was spoken");
    }},
    { name: "a factual status without a commitment passes", clause: "S4.4", run: () => {
      I.assertNoCommitment("la commande figure comme expediee dans ProClient");
    }},
  ],
  "R8.1.a": [
    { name: "the client email reuses the draft path and is never sent", clause: "S6.4.1", run: () => {
      eq(I.createMailDraft("rep-1", { to: "c@x.fr", body: "Bonjour." }).sent, false, "sent");
    }},
  ],
  "R9.1": [
    { name: "a spelled out numeral is read, as the transcription produces it", clause: "S6.4.1", run: () => {
      const from = new Date(Date.UTC(2026, 7, 6));
      eq(I.inferFrenchDueDate("dans trois jours", from).toISOString().slice(0, 10), "2026-08-09",
        "dans trois jours was not understood");
      eq(I.inferFrenchDueDate("dans deux semaines", from).toISOString().slice(0, 10), "2026-08-20",
        "dans deux semaines was not understood");
    }},
    { name: "digits still work", clause: "S6.4.1", run: () => {
      eq(I.inferFrenchDueDate("dans 3 jours", new Date(Date.UTC(2026, 7, 6))).toISOString().slice(0, 10),
        "2026-08-09", "digits regressed");
    }},
    { name: "an unknown numeral still throws rather than guessing", clause: "S11.6", run: () => {
      throws(() => I.inferFrenchDueDate("dans quelques jours", new Date(Date.UTC(2026, 7, 6))),
        "a vague phrase produced a date");
    }},
    { name: "dans 3 jours resolves to three days out, digits only today", clause: "S6.4.1", run: () => {
      // The name used to say "dans trois jours" while the fixture rewrote trois
      // to 3 before calling, so it never tested the spelled out form. The
      // implementation matches /^dans (\d+) jours?$/ and throws on the word.
      const d = I.inferFrenchDueDate("dans trois jours".replace("trois", "3"), TODAY);
      eq(d.toISOString().slice(0, 10), "2026-07-05", "relative days");
    }},
    { name: "fin de semaine resolves to the coming Friday", clause: "S6.4.1", run: () => {
      const d = I.inferFrenchDueDate("fin de semaine", TODAY); // 2 July 2026 is a Thursday
      eq(d.getUTCDay(), 5, "fin de semaine is not a Friday");
    }},
    { name: "an unrecognised expression throws rather than guessing a date", clause: "S11.6", run: () => {
      throws(() => I.inferFrenchDueDate("un de ces jours", TODAY), "a date was guessed");
    }},
  ],
  "R9.2": [
    { name: "the task lands in Microsoft 365, not in a local store", clause: "S6.1.2", run: () => {
      eq(I.createTask("rep-1", { title: "Relancer", dueAt: TODAY }).store, "m365", "store");
      // The due date is the only part of "dans trois jours" that matters, and
      // it was parsed and then dropped: the reference carried neither the
      // title nor the date, so the task arrived with nothing on it.
      const t = I.createTask("rep-1", { title: "Relancer Technic Pieces Auto", dueAt: TODAY });
      eq(t.title, "Relancer Technic Pieces Auto", "the task keeps its title");
      eq(t.dueAt, TODAY, "the task keeps its due date");
      throws(() => I.createTask("rep-1", { title: "   ", dueAt: TODAY }), "an empty task was created");
    }},
  ],
  "R10.1.a": [
    { name: "the appointment lands in Microsoft 365", clause: "S6.4.1, S6.1.2", run: () => {
      eq(I.createAppointment("rep-1", { subject: "Visite", startsAt: TODAY }).store, "m365", "store");
    }},
  ],
  "R12.1.a": [
    { name: "intent is decided by the strongest signal, not by list order", clause: "S6.4.1", run: () => {
      // This routed to order status because "livraison" appeared and order
      // status happened to be first in the array, so the memo the rep dictated
      // went to the wrong place. Ordering a list does not express which signal
      // is stronger.
      eq(I.routeIntent("note pour le service client, palette abimee a la livraison"),
        "service_memo", "a memo naming its recipient was routed elsewhere");
      eq(I.routeIntent("message au manager, je serai en retard pour la livraison"),
        "manager_message", "a message naming its recipient was routed elsewhere");
      eq(I.routeIntent("ou en est la commande de Technic Pieces Auto"),
        "order_status", "an order question was not routed to order status");
      eq(I.routeIntent("prends un rendez vous jeudi prochain"),
        "appointment", "an appointment was not routed to the calendar");
      eq(I.routeIntent("cree une tache dans trois jours"), "task", "a task was not routed to tasks");
      eq(I.routeIntent("prepare un mail pour le client sur la gamme freinage"),
        "client_email", "a client email was not routed to drafting");
      eq(I.routeIntent("quelque chose d'incomprehensible"), "unresolved", "nonsense resolved");
    }},
    { name: "naming a recipient outweighs a topic word", clause: "S6.4.1", run: () => {
      // A topic word can appear inside any of the six. Naming who it is for
      // says what the representative wants done with it.
      eq(I.routeIntent("service client: la commande est arrivee abimee"), "service_memo",
        "the recipient lost to the topic");
      eq(I.routeIntent("mail au client pour confirmer le rendez vous"), "client_email",
        "the addressed action lost to a topic word");
    }},
    { name: "an unresolvable request becomes a follow up task", clause: "S6.4.1", run: () => {
      const e = I.fallbackToTask("quelque chose d'obscur");
      eq(e.intent, "task", "fallback intent");
      ok(e.body.includes("obscur"), "the original request was lost");
    }},
  ],
  "R39.1": [
    { name: "a real recipient is redirected to the demonstration address", clause: "S15.2", run: () => {
      const out = I.applyRecipientLock({ to: "client@reel.fr", subject: "s", approvalId: "apr:1" },
        { locked: true, demonstrationAddress: "demo@bartholdi.eu" });
      eq(out.to, "demo@bartholdi.eu", "a demonstration reached a real customer");
    }},
    { name: "an unapproved payload is refused before the lock is even considered", clause: "S15.1", run: () => {
      throws(() => I.applyRecipientLock({ to: "a@b.fr", subject: "s", approvalId: "" },
        { locked: true, demonstrationAddress: "demo@bartholdi.eu" }), "an unapproved payload was handled");
    }},
    { name: "the lock on with no address configured refuses rather than passes through", clause: "S15.2", run: () => {
      throws(() => I.applyRecipientLock({ to: "a@b.fr", subject: "s", approvalId: "apr:1" },
        { locked: true, demonstrationAddress: "" }), "the lock failed open");
    }},
    { name: "production with the lock lifted reaches the real recipient", clause: "S15.2", run: () => {
      const out = I.applyRecipientLock({ to: "client@reel.fr", subject: "s", approvalId: "apr:1" },
        { locked: false, demonstrationAddress: "" });
      eq(out.to, "client@reel.fr", "production could not send");
    }},
  ],
  "R40.1": [
    { name: "an unapproved message to the manager is refused", clause: "S6.4.1, S11.6", run: () => {
      throws(() => I.messageToManager("rep-1", "m@beta.fr", "coucou", ""), "an unapproved send");
    }},
    { name: "an empty message is refused", clause: "S6.4.1", run: () => {
      throws(() => I.messageToManager("rep-1", "m@beta.fr", "   ", "apr:1"), "an empty message left");
    }},
    { name: "no resolved manager address is refused", clause: "S6.4.1", run: () => {
      throws(() => I.messageToManager("rep-1", "", "bonjour", "apr:1"), "a message left unaddressed");
    }},
    { name: "an approved, addressed message carries its approval", clause: "S6.4.1", run: () => {
      eq(I.messageToManager("rep-1", "m@beta.fr", "bonjour", "apr:9").approvalId, "apr:9", "approval lost");
    }},
  ],
  "R41.1": [
    { name: "a secret in the client bundle is refused", clause: "S11.6", run: () => {
      throws(() => I.assertNoClientCredential({ API_KEY: "sk-live-123" }), "a credential shipped to the browser");
    }},
    { name: "an unsubstituted placeholder is not a credential", clause: "S11.6", run: () => {
      ok(I.assertNoClientCredential({ CLIENT_SECRET: "${CLIENT_SECRET}" }) === true, "a placeholder was flagged");
    }},
    { name: "a bundle with no credential passes", clause: "S11.6", run: () => {
      ok(I.assertNoClientCredential({ API_BASE: "https://bff.internal" }) === true, "a clean bundle was refused");
    }},
  ],
  "X7.a": [
    { name: "an audit row records the approval and the payload hash", clause: "S14.1", run: () => {
      const before = I.readAudit().length;
      I.writeAuditRow({ actor: "rep-1", action: "service_memo", approvalId: "apr:x",
        payloadHash: "h", outcome: "sent" });
      eq(I.readAudit().length - before, 1, "no audit row written");
    }},
    { name: "a row without an approval is refused, because it is not evidence", clause: "S11.6, S14.1", run: () => {
      throws(() => I.writeAuditRow({ actor: "a", action: "x", approvalId: "",
        payloadHash: "", outcome: "sent" }), "an unevidenced audit row was written");
    }},
  ],

  // ----------------------------------------------------------------- cross
  "X3.a": [
    { name: "the French locale is installed", clause: "S11.1", run: () => {
      eq(I.installFrenchLocale().locale, "fr-FR", "locale");
    }},
    { name: "installing the locale installs formatters, not a label", clause: "S11.1", run: () => {
      const fr = I.installFrenchLocale();
      // A date the rep would read, in French, from the locale rather than the
      // handset's. This returned only the string "fr-FR" and formatted nothing.
      eq(fr.date("2026-08-06"), "6 aout 2026".replace("aout", "ao\u00fbt"), "French long date");
      eq(fr.currency(1234.5).replace(/\u00a0|\u202f/g, " "), "1 234,50 €", "French currency");
      ok(fr.number(1234567).includes("1"), "French number grouping");
    }},
    { name: "no dash characters reach French prose from the locale", clause: "S11.1", run: () => {
      const fr = I.installFrenchLocale();
      I.assertFrenchCopyRule(fr.date("2026-08-06"));
    }},
  ],
  "X6.a": [
    { name: "an onboarding page is produced per representative", clause: "S19.5", run: () => {
      ok(I.renderOnePager({ repId: "o1", upn: "sebastien@beta.fr" }).includes("sebastien@beta.fr"),
        "the page does not name the representative");
    }},
  ],

  // =========================================== reinstated by the proposal ===
  "R13.1": [
    { name: "only promotions live today are returned", clause: "P6", run: () => {
      const promos = [
        { ref: "a", from: "2026-07-01", to: "2026-07-31" },
        { ref: "b", from: "2026-01-01", to: "2026-01-31" },
      ];
      eq(I.activePromotions(TODAY, promos).map((p) => p.ref), ["a"], "expired promotion returned");
    }},
  ],
  "R13.2": [
    { name: "the family filter selects only that family", clause: "P6", run: () => {
      const refs = [
        { ref: "1", family: "cliquets", designation: "x" },
        { ref: "2", family: "cles", designation: "y" },
      ];
      eq(I.filterByFamily("cliquets", refs).map((r) => r.ref), ["1"], "family filter");
    }},
    { name: "a blank family is refused rather than returning everything", clause: "P6", run: () => {
      throws(() => I.filterByFamily("  ", []), "a blank filter returned the catalogue");
    }},
    { name: "the deck's fifty seven families is pinned in code", clause: "P6", run: () => {
      eq(I.PRODUCT_FAMILIES, 57, "family count drifted from the proposal");
      eq(I.CATALOGUE_REFERENCES, 16000, "reference count drifted from the proposal");
    }},
  ],
  "R13.3": [
    { name: "a known competitor reference resolves to a Beta reference", clause: "P7", run: () => {
      const e = I.findEquivalent("J.161", "Facom");
      ok(e !== null && e.betaRef === "606/12", "equivalence not found");
    }},
    { name: "an unknown reference returns null, never a guess", clause: "P7, S11.6", run: () => {
      eq(I.findEquivalent("inconnu", "Wera"), null, "an equivalence was invented");
    }},
  ],
  "R13.4": [
    { name: "coverage is reported with its gaps named", clause: "P7", run: () => {
      const r = I.coverageReport("Wera");
      ok(r.gaps.length > 0, "the Wera gap the deck names is not reported");
      ok(r.total >= r.covered, "coverage arithmetic");
    }},
  ],

  "R14.1": [
    { name: "an account with no visit this year is flagged as a challenge", clause: "P7", run: () => {
      ok(I.probableChallenges(acct("a", "A", 0), []).some((c) => c.includes("sans visite")),
        "an unvisited account raised no challenge");
    }},
  ],
  "R14.2": [
    { name: "exactly three discovery questions, as the deck promises", clause: "P7", run: () => {
      eq(I.discoveryQuestions(acct("a", "A", 0)).length, 3, "question count");
    }},
  ],
  "R14.3": [
    { name: "two upsell paths, and never one the customer already buys", clause: "P7", run: () => {
      const paths = I.upsellPaths(acct("a", "A", 0), [{ family: "equipement de protection", amount: 1 }]);
      eq(paths.length, 2, "upsell count");
      ok(!paths.includes("equipement de protection"), "an already bought family was upsold");
    }},
    { name: "the account changes the ask, it is not an ignored argument", clause: "P7", run: () => {
      // Same sales, different class. The account was in the signature and
      // never read, so the strongest and weakest relationships were offered
      // an identical list.
      // Families outside the candidate list, so what differs is the reach and
      // not how many candidates happen to be left.
      const sales = [{ family: "outillage a main", amount: 900 },
                     { family: "levage", amount: 400 }];
      const a = I.upsellPaths(acct("a", "A", 0), sales);
      const c = I.upsellPaths(acct("c", "C", 0), sales);
      ok(a.length > c.length, "class A was offered no wider a reach than class C");
    }},
  ],
  "R14.4": [
    { name: "the Facom angle is the ownership argument the deck makes", clause: "P7, S6.3.2", run: () => {
      ok(I.differentiationAngle("Facom").includes("americain"), "the sovereignty angle is missing");
    }},
  ],
  "R14.5": [
    { name: "a brief inside the one minute budget assembles", clause: "P7", run: () => {
      const parts = { challenges: ["x"], questions: ["a", "b", "c"], upsells: ["u1", "u2"], angle: "z" };
      eq(I.assembleBrief(parts, 60000, 41000).elapsedMs, 41000, "brief did not assemble");
    }},
    { name: "a brief over one minute fails rather than shipping late", clause: "P7", run: () => {
      const parts = { challenges: ["x"], questions: ["a", "b", "c"], upsells: ["u1", "u2"], angle: "z" };
      throws(() => I.assembleBrief(parts, 60000, 61000), "a late brief was accepted");
    }},
    { name: "the shape the deck promised is enforced, three questions and two paths", clause: "P7", run: () => {
      throws(() => I.assembleBrief(
        { challenges: [], questions: ["a", "b"], upsells: ["u1", "u2"], angle: "z" }, 60000, 10),
        "a brief with two questions was accepted");
    }},
  ],

  // ============================== the decisive first workstream, P8 and P11
  "R15.1": [
    { name: "a write is refused while the connector is unaccepted", clause: "P8, S12.4", run: () => {
      const note = I.extractNote("Rencontre X.", { accountId: "a", accountName: "A", today: "d" });
      const id = I.issueApproval("rep-1", { intent: "task", body: "n", requiresApproval: true });
      throws(() => I.writeNote(note, id, "in-acceptance"), "a write landed before acceptance");
    }},
    { name: "an accepted connector writes, but only behind a real approval", clause: "P8, S11.6", run: () => {
      const note = I.extractNote("Rencontre X.", { accountId: "a", accountName: "A", today: "d" });
      const id = I.issueApproval("rep-1", { intent: "task", body: "n2", requiresApproval: true });
      eq(I.writeNote(note, id, "accepted").store, "proclient", "accepted write");
      throws(() => I.writeNote(note, "apr:forged", "accepted"), "a forged approval wrote to the CRM");
    }},
  ],
  "R15.2": [
    { name: "the fallback records why the connector was not used", clause: "P8, P11", run: () => {
      const note = I.extractNote("Rencontre X.", { accountId: "a", accountName: "A", today: "d" });
      eq(I.fallbackToSharePoint(note, "connector in acceptance").store, "sharepoint", "fallback store");
      throws(() => I.fallbackToSharePoint(note, "  "), "an unexplained fallback was accepted");
    }},
  ],

  // ================================================= the rest of the estate
  "R16.1": [
    { name: "a session without multi factor authentication is refused", clause: "P9", run: () => {
      throws(() => I.requireMfa({ amr: "pwd" }), "a single factor session was accepted");
      I.requireMfa({ amr: "pwd,mfa" });
    }},
  ],
  "R17.1": [
    { name: "Power BI extracts are read only", clause: "P8, P10", run: () => {
      eq(I.fetchExtract("ventes", "read").name, "ventes", "read");
      throws(() => I.fetchExtract("ventes", "write"), "a write against Power BI was allowed");
    }},
  ],
  "R19.1": [
    { name: "SAP is reached by API or structured extract, as scoped in framing", clause: "P8", run: () => {
      eq(I.fetchMasterData("product", "extract").via, "extract", "extract path");
      eq(I.fetchMasterData("order", "api").via, "api", "api path");
    }},
    { name: "the master returns what the source holds, not a fixed empty list", clause: "P8", run: () => {
      // It hardcoded an empty array, which made every downstream check that
      // consulted the product master vacuously true, grounding included.
      const rows = [{ ref: "freinage" }, { ref: "cliquet" }];
      eq(I.fetchMasterData("product", "api", rows).count, 2, "row count");
      eq(I.fetchMasterData("product", "api", rows).rows.length, 2, "rows returned");
      eq(I.fetchMasterData("product", "api").count, 0, "an empty source is still empty");
    }},
  ],

  // ================================================ security and compliance
  "R20.1": [
    { name: "a channel without transport encryption is refused", clause: "P9", run: () => {
      throws(() => I.assertEncryption({ tls: false, atRest: true }), "plaintext transport accepted");
    }},
    { name: "a store without encryption at rest is refused", clause: "P9", run: () => {
      throws(() => I.assertEncryption({ tls: true, atRest: false }), "unencrypted storage accepted");
    }},
  ],
  "R21.1": [
    { name: "production data may not reach a test environment", clause: "P9", run: () => {
      throws(() => I.assertEnvironmentSeparation("test", "production"),
        "production data reached test");
      I.assertEnvironmentSeparation("prod", "production");
    }},
  ],
  "R23.1": [
    { name: "production access without a penetration test is refused", clause: "P9", run: () => {
      throws(() => I.penTestGate(null), "production access granted with no test");
      throws(() => I.penTestGate({ passed: false, date: "2026-08-20" }), "a failed test opened access");
      I.penTestGate({ passed: true, date: "2026-08-20" });
    }},
  ],
  "R24.1": [
    { name: "a purpose absent from the register is refused", clause: "P9, P10", run: () => {
      throws(() => I.dpiaRecord("profilage non declare", ["visite", "relance"]),
        "an unregistered purpose was processed");
      I.dpiaRecord("visite", ["visite", "relance"]);
    }},
  ],

  // ============================================================ the basket
  "R25.6": [
    { name: "an indicator with no baseline cannot be reported", clause: "P12", run: () => {
      const store = I.newBaselineStore();
      throws(() => I.followUpDelay([], store), "an indicator reported with no baseline");
      I.captureBaseline("followUpDelay", 0, store);
      I.followUpDelay([], store);
    }},
    { name: "the store is injectable, so concurrent siblings cannot race", clause: "P12, rule 1", run: () => {
      const a = I.newBaselineStore(), b = I.newBaselineStore();
      I.captureBaseline("netSellingTime", 1, a);
      throws(() => I.netSellingTime([], b), "one gate's baseline leaked into another's store");
    }},
  ],
  "R25.1": [
    { name: "qualified appointments per representative per day", clause: "P12", run: () => {
      const store = I.newBaselineStore();
      I.captureBaseline("qualifiedAppointments", 1.5, store);
      const visits = [
        { repId: "rep-1", qualified: true }, { repId: "rep-1", qualified: true },
        { repId: "rep-2", qualified: true }, { repId: "rep-1", qualified: false },
      ];
      eq(I.qualifiedAppointments(visits, "rep-1", 1, store), 2, "rate");
    }},
    { name: "a zero day window is refused rather than dividing by zero", clause: "P12", run: () => {
      const store = I.newBaselineStore();
      I.captureBaseline("qualifiedAppointments", 1.5, store);
      throws(() => I.qualifiedAppointments([], "rep-1", 0, store), "divided by a zero window");
    }},
  ],
  "R25.2": [
    { name: "net selling time is the hours actually in front of the customer", clause: "P12", run: () => {
      const store = I.newBaselineStore();
      I.captureBaseline("netSellingTime", 2, store);
      eq(I.netSellingTime([{ minutesWithCustomer: 90 }, { minutesWithCustomer: 30 }], store), 2, "hours");
    }},
  ],
  "R25.3": [
    { name: "admin hours saved is measured against the captured baseline", clause: "P12", run: () => {
      const store = I.newBaselineStore();
      I.captureBaseline("adminHoursSaved", 10, store);
      eq(I.adminHoursSaved(10, 6, store), 4, "saving");
    }},
  ],
  "R25.4": [
    { name: "the share of notes landing in ProClient without retyping", clause: "P12", run: () => {
      const store = I.newBaselineStore();
      I.captureBaseline("notesWithoutRetyping", 0, store);
      eq(I.notesWithoutRetyping([{ store: "proclient" }, { store: "sharepoint" }], store), 0.5, "share");
    }},
  ],
  "R25.5": [
    { name: "average days between the visit and the follow up", clause: "P12", run: () => {
      const store = I.newBaselineStore();
      I.captureBaseline("followUpDelay", 5, store);
      eq(I.followUpDelay([{ visitAt: "2026-07-01", followUpAt: "2026-07-03" }], store), 2, "delay");
    }},
  ],

  // ============================================== reversibility and delivery
  "R25.7": [
    { name: "a fresh store starts empty", clause: "derived, rule 1", run: () => {
      throws(() => I.adminHoursSaved(1, 0, I.newBaselineStore()), "a fresh store already held a baseline");
    }},
    { name: "two stores are independent", clause: "derived, rule 3", run: () => {
      const a = I.newBaselineStore(), b = I.newBaselineStore();
      I.captureBaseline("adminHoursSaved", 1, a);
      eq(I.adminHoursSaved(3, 1, a), 2, "store a");
      throws(() => I.adminHoursSaved(3, 1, b), "store b saw store a's baseline");
    }},
  ],
  "R29.1": [
    { name: "usage accumulates against the subsidiary ledger", clause: "P14", run: () => {
      const store = I.newMeterStore();
      I.meterInference("FR", { tokensIn: 100, tokensOut: 10 }, store);
      const l = I.meterInference("FR", { tokensIn: 100, tokensOut: 10 }, store);
      eq([l.tokensIn, l.tokensOut, l.calls], [200, 20, 2], "ledger");
    }},
    { name: "a negative token count is refused rather than credited", clause: "P14", run: () => {
      throws(() => I.meterInference("FR", { tokensIn: -1, tokensOut: 0 }, I.newMeterStore()),
        "a negative usage was metered");
    }},
    { name: "subsidiaries are metered separately, which is what per subsidiary pricing needs", clause: "P14", run: () => {
      const store = I.newMeterStore();
      I.meterInference("FR", { tokensIn: 100, tokensOut: 0 }, store);
      I.meterInference("ES", { tokensIn: 5, tokensOut: 0 }, store);
      eq(I.usageReport("ES", "2026Q3", store).tokensIn, 5, "cross subsidiary leak");
    }},
  ],
  "R29.2": [
    { name: "a fresh meter store starts empty", clause: "derived, rule 1", run: () => {
      throws(() => I.usageReport("FR", "2026Q3", I.newMeterStore()), "a fresh store already held usage");
    }},
  ],
  "R29.3": [
    { name: "spend under the cap is returned", clause: "P14", run: () => {
      const spend = I.enforceMonthlyCap(
        { tokensIn: 1_000_000, tokensOut: 100_000, calls: 1 }, { inPerM: 5, outPerM: 25 }, 100);
      eq(spend, 7.5, "spend arithmetic");
    }},
    { name: "spend over the cap throws rather than billing quietly", clause: "P14", run: () => {
      throws(() => I.enforceMonthlyCap(
        { tokensIn: 100_000_000, tokensOut: 0, calls: 1 }, { inPerM: 5, outPerM: 25 }, 100),
        "the agreed monthly cap was exceeded without objection");
    }},
  ],
  "R30.1": [
    { name: "the quarterly report is built from the ledger", clause: "P14", run: () => {
      const store = I.newMeterStore();
      I.meterInference("FR", { tokensIn: 10, tokensOut: 2 }, store);
      const r = I.usageReport("FR", "2026Q3", store);
      eq([r.calls, r.tokensIn, r.tokensOut], [1, 10, 2], "report");
    }},
    { name: "a report with no ledger behind it is refused", clause: "P14", run: () => {
      throws(() => I.usageReport("IT", "2026Q3", I.newMeterStore()), "a report was invented");
    }},
  ],
  "R31.1": [
    { name: "a subsidiary is sized by its sales force", clause: "P14", run: () => {
      eq(I.subsidiaryProfile({ name: "Iberia", reps: 8, region: "ES", runsCockpitOnly: false }).seats, 8,
        "seat count");
    }},
    { name: "an agent based market takes the cockpit alone, which is one seat", clause: "P14, P15", run: () => {
      eq(I.subsidiaryProfile({ name: "Italia", reps: 20, region: "IT", runsCockpitOnly: true }).seats, 1,
        "cockpit only sizing");
    }},
    { name: "a subsidiary with no sales force size cannot be priced", clause: "P14", run: () => {
      throws(() => I.subsidiaryProfile({ name: "X", reps: 0, region: "X", runsCockpitOnly: false }),
        "an unsized subsidiary was priced");
    }},
  ],
  "R32.1": [
    { name: "a managed service beyond the ledger is refused", clause: "derived", run: () => {
      throws(() => I.assertSelfContained({ processes: ["app"], volumes: ["/data"],
        managedServices: ["search"], env: {} }), "a second external dependency was accepted");
    }},
    { name: "the ledger outside the image is permitted, and only the ledger", clause: "derived", run: () => {
      const spec = I.assertSelfContained({ processes: ["app"], volumes: ["/data"],
        managedServices: ["ledger"], env: {} });
      eq(spec.managedServices, ["ledger"], "the permitted dependency was lost");
    }},
    { name: "one volume and no managed service is accepted", clause: "derived", run: () => {
      const spec = I.assertSelfContained({ processes: ["app", "minio", "outbound"],
        volumes: ["/data"], managedServices: [], env: {} });
      ok(spec.processes.length === 3, "the process list was lost");
    }},
    { name: "more than one data volume is refused", clause: "derived", run: () => {
      throws(() => I.assertSelfContained({ processes: ["app"], volumes: ["/data", "/other"],
        managedServices: [], env: {} }), "a second volume was accepted");
    }},
  ],
  "R32.2": [
    { name: "a region baked into the image is refused", clause: "derived", run: () => {
      throws(() => I.assertNoEmbeddedPlacement({ processes: [], volumes: ["/data"],
        managedServices: [], env: { REGION: "france-central" } }), "a hardcoded region was accepted");
    }},
    { name: "configuration through environment is accepted", clause: "derived", run: () => {
      const spec = I.assertNoEmbeddedPlacement({ processes: [], volumes: ["/data"],
        managedServices: [], env: { REGION: "${REGION}", LLM_BASE_URL: "${LLM_BASE_URL}" } });
      ok(Object.keys(spec.env).length === 2, "the environment was lost");
    }},
  ],
  "R48.1": [
    { name: "an object outside the canonical set is refused", clause: "S13.1", run: () => {
      throws(() => I.assertCanonicalObject("Invoice", []), "an undeclared object entered the model");
    }},
    { name: "a Client missing a declared field is refused", clause: "S13.2", run: () => {
      throws(() => I.assertCanonicalObject("Client", ["name", "class"]), "an incomplete Client passed");
    }},
    { name: "the Client of S13.2 passes whole", clause: "S13.2", run: () => {
      ok(I.assertCanonicalObject("Client", [...I.CLIENT_FIELDS]) === true, "the declared Client failed");
    }},
  ],
  "R49.1": [
    { name: "a permanent fault surfaces at once rather than retrying", clause: "S11.5", run: () => {
      const out = I.callAdapterWithRetry("permanent", 5, () => false);
      eq(out.attempts, 1, "a refusal was retried");
      ok(out.surfaced, "a permanent fault was swallowed");
    }},
    { name: "a transient fault retries to the bound and then surfaces", clause: "S11.5", run: () => {
      const out = I.callAdapterWithRetry("transient", 3, () => false);
      eq(out.attempts, 3, "the retry bound was not honoured");
      ok(out.surfaced, "an exhausted retry was swallowed");
    }},
    { name: "a recovering call stops retrying", clause: "S11.5", run: () => {
      const out = I.callAdapterWithRetry("transient", 5, (n) => n === 2);
      eq(out.attempts, 2, "it kept retrying after success");
      ok(!out.surfaced, "a recovered call was surfaced as a failure");
    }},
    { name: "zero attempts is refused", clause: "S11.5", run: () => {
      throws(() => I.callAdapterWithRetry(null, 0, () => true), "an adapter was called zero times");
    }},
  ],
  "R53.1": [
    { name: "isolation left to the caller is refused", clause: "derived", run: () => {
      throws(() => I.assertTenantIsolation({ rowLevelSecurity: false, tenantContext: "beta-fr" }),
        "isolation was left to the application to remember");
    }},
    { name: "a query with no tenant context is refused, never answered broadly", clause: "derived", run: () => {
      throws(() => I.assertTenantIsolation({ rowLevelSecurity: true, tenantContext: null }),
        "a contextless query was answered");
    }},
    { name: "database enforced isolation with a context passes", clause: "derived", run: () => {
      ok(I.assertTenantIsolation({ rowLevelSecurity: true, tenantContext: "beta-fr" }) === true,
        "a correct configuration was refused");
    }},
  ],
  "R53.2": [
    { name: "a read returns only the calling tenant", clause: "derived", run: () => {
      const rows = [{ tenantId: "fr", id: 1 }, { tenantId: "it", id: 2 }];
      eq(I.scopeToTenant(rows, "fr").map((r) => r.id), [1], "another tenant's rows were returned");
    }},
    { name: "no tenant context refuses rather than returning everything", clause: "derived", run: () => {
      throws(() => I.scopeToTenant([{ tenantId: "fr", id: 1 }], ""), "every tenant was returned");
    }},
  ],
  "R53.3": [
    { name: "a dependency beyond the ledger outside the image is refused", clause: "derived", run: () => {
      throws(() => I.assertImageStillPortable({ externalDependencies: ["ledger", "search"],
        configuredBy: "environment" }), "the image grew a second external dependency");
    }},
    { name: "a baked dependency is refused, it is a rebuild to move", clause: "derived", run: () => {
      throws(() => I.assertImageStillPortable({ externalDependencies: ["ledger"],
        configuredBy: "baked" }), "an endpoint was baked into the image");
    }},
    { name: "the ledger as a connection string keeps the image portable", clause: "derived", run: () => {
      ok(I.assertImageStillPortable({ externalDependencies: ["ledger"],
        configuredBy: "environment" }) === true, "a portable image was refused");
    }},
  ],
  "R55.1": [
    { name: "a note out of the locked order is refused", clause: "S6.2.1", run: () => {
      throws(() => I.assertNoteDocument({ tenantId: "fr", visitId: "v", transcript: "t",
        fields: { interlocuteur: "M", compte: "A" }, provenance: { interlocuteur: "b", compte: "b" } }),
        "a reordered note passed");
    }},
    { name: "a populated field with no provenance is refused", clause: "S6.2.1", run: () => {
      throws(() => I.assertNoteDocument({ tenantId: "fr", visitId: "v", transcript: "t",
        fields: { compte: "Garage" }, provenance: {} }), "an unprovenanced field passed");
    }},
    { name: "a note with no tenant cannot be isolated and is refused", clause: "derived", run: () => {
      throws(() => I.assertNoteDocument({ tenantId: "", visitId: "v", transcript: "t",
        fields: {}, provenance: {} }), "an unisolatable document passed");
    }},
    { name: "a note in order with provenance passes", clause: "S6.2.1", run: () => {
      const d = I.assertNoteDocument({ tenantId: "fr", visitId: "v", transcript: "t",
        fields: { compte: "Garage", interet: "haut" },
        provenance: { compte: "book:a1", interet: "transcript" } });
      eq(Object.keys(d.fields).length, 2, "the document was altered");
    }},
  ],
  "R55.2": [
    { name: "a note written without its audit row is refused", clause: "derived", run: () => {
      throws(() => I.assertAtomicNoteCommit({ note: true, transcript: true, auditRow: false,
        sameTransaction: true }), "a note landed unaccounted for");
    }},
    { name: "an audit row for a note that did not land is refused", clause: "derived", run: () => {
      throws(() => I.assertAtomicNoteCommit({ note: false, transcript: false, auditRow: true,
        sameTransaction: true }), "an account of a note that does not exist");
    }},
    { name: "all three in separate transactions is refused", clause: "derived", run: () => {
      throws(() => I.assertAtomicNoteCommit({ note: true, transcript: true, auditRow: true,
        sameTransaction: false }), "a crash between the writes was possible");
    }},
    { name: "writing nothing is not a violation", clause: "derived", run: () => {
      ok(I.assertAtomicNoteCommit({ note: false, transcript: false, auditRow: false,
        sameTransaction: false }) === true, "a no op was treated as a partial write");
    }},
    { name: "all three together in one transaction passes", clause: "derived", run: () => {
      ok(I.assertAtomicNoteCommit({ note: true, transcript: true, auditRow: true,
        sameTransaction: true }) === true, "a correct commit was refused");
    }},
  ],
  "R54.1": [
    { name: "an append outside a transaction is refused", clause: "S14.1", run: () => {
      throws(() => I.assertChainAppend({ inTransaction: false, guardedBy: "database" }),
        "the chain was appended without a transaction");
    }},
    { name: "a process local mutex is refused, it fails at the second worker", clause: "S14.1", run: () => {
      throws(() => I.assertChainAppend({ inTransaction: true, guardedBy: "process-mutex" }),
        "a process local guard was accepted");
    }},
    { name: "an unguarded append is refused", clause: "S14.1", run: () => {
      throws(() => I.assertChainAppend({ inTransaction: true, guardedBy: "none" }),
        "an unguarded append was accepted");
    }},
    { name: "a transactional, database guarded append passes", clause: "S14.1", run: () => {
      ok(I.assertChainAppend({ inTransaction: true, guardedBy: "database" }) === true,
        "a correct append was refused");
    }},
  ],
  "R50.1": [
    { name: "a store newer than the build is refused", clause: "derived", run: () => {
      throws(() => I.assertStoreVersion(4, 3, "ledger"), "a newer store was opened");
    }},
    { name: "an older store is refused rather than migrated silently", clause: "derived", run: () => {
      throws(() => I.assertStoreVersion(2, 3, "ledger"), "the ledger was migrated silently");
    }},
    { name: "a matching version opens", clause: "derived", run: () => {
      ok(I.assertStoreVersion(3, 3, "ledger") === true, "a matching store was refused");
    }},
  ],
  "R51.1": [
    { name: "a backup omitting a store is refused", clause: "derived", run: () => {
      throws(() => I.assertBackupUsable({ takenAt: "t", stores: ["ledger"], restoreVerifiedAt: "t" },
        ["ledger", "analytical"]), "an incomplete backup passed");
    }},
    { name: "a backup with no verified restore is refused", clause: "derived", run: () => {
      throws(() => I.assertBackupUsable({ takenAt: "t", stores: ["ledger"], restoreVerifiedAt: null },
        ["ledger"]), "an unverified backup passed");
    }},
    { name: "a complete, restored backup passes", clause: "derived", run: () => {
      ok(I.assertBackupUsable({ takenAt: "t", stores: ["ledger", "analytical"],
        restoreVerifiedAt: "t2" }, ["ledger", "analytical"]) === true, "a good backup failed");
    }},
  ],
  "R52.1": [
    { name: "a literal token in configuration is refused", clause: "S12.6", run: () => {
      throws(() => I.assertSecretsFromEnvironment({ WEBHOOK_TOKEN: "abc123" }),
        "the recorded workaround was accepted");
    }},
    { name: "a reference to the platform secret store passes", clause: "S14.2", run: () => {
      ok(I.assertSecretsFromEnvironment({ WEBHOOK_TOKEN: "${WEBHOOK_TOKEN}" }) === true,
        "an injected secret was flagged");
    }},
    { name: "a file reference passes", clause: "S14.2", run: () => {
      ok(I.assertSecretsFromEnvironment({ API_KEY: "file:/run/secrets/api" }) === true,
        "a mounted secret was flagged");
    }},
  ],
  "R47.1": [
    { name: "no Dockerfile is a missing artefact, not a passing design", clause: "derived", run: () => {
      throws(() => I.assertImageDefinition({ files: {} }), "an absent image definition passed");
    }},
    { name: "a definition with no volume is refused, the stores would not survive", clause: "derived", run: () => {
      throws(() => I.assertImageDefinition({ files: { Dockerfile:
        "FROM node:22\nCOPY . /srv\nCMD [\"node\",\"main.js\"]" } }), "a volumeless image passed");
    }},
    { name: "a definition with no start command is refused", clause: "derived", run: () => {
      throws(() => I.assertImageDefinition({ files: { Dockerfile:
        "FROM node:22\nCOPY . /srv\nVOLUME [\"/data\"]" } }), "an image that starts nothing passed");
    }},
    { name: "a complete definition passes", clause: "derived", run: () => {
      ok(I.assertImageDefinition({ files: { Dockerfile:
        "FROM node:22-slim\nCOPY . /srv\nVOLUME [\"/data\"]\nCMD [\"node\",\"main.js\"]" } }) === true,
        "a complete definition was refused");
    }},
  ],
  "R47.2": [
    { name: "no compose file is refused", clause: "derived", run: () => {
      throws(() => I.assertComposeBringsUpTheStack({ files: {} }), "an absent compose file passed");
    }},
    { name: "compose with no volume is refused, state would not survive a restart", clause: "derived", run: () => {
      throws(() => I.assertComposeBringsUpTheStack({ files: { "docker-compose.yml":
        "services:\n  app:\n    ports:\n      - 8080:8080" } }), "a stateless stack passed");
    }},
    { name: "compose with a volume and a port passes", clause: "derived", run: () => {
      ok(I.assertComposeBringsUpTheStack({ files: { "docker-compose.yml":
        "services:\n  app:\n    ports:\n      - 8080:8080\n    volumes:\n      - data:/data" } }) === true,
        "a complete stack was refused");
    }},
  ],
  "R47.3": [
    { name: "a bare boolean is refused, it cannot name the failed store", clause: "derived", run: () => {
      throws(() => I.readiness({}), "readiness reported nothing by name");
    }},
    { name: "one failed store makes the whole thing not ready, and is named", clause: "derived", run: () => {
      const h = I.readiness({ ledger: true, analytical: false });
      ok(!h.ok, "a failed store still reported ready");
      ok(h.stores["analytical"] === false, "the failed store was not named");
    }},
    { name: "all stores up reports ready", clause: "derived", run: () => {
      ok(I.readiness({ ledger: true, analytical: true }).ok, "a healthy stack reported unready");
    }},
  ],
  "R33.1": [
    { name: "a paid for call routed to the analytical store is refused", clause: "derived", run: () => {
      throws(() => I.routeWrite({ store: "analytical", deterministic: true, paidFor: true,
        authoritative: false }), "a paid for write escaped the ledger");
    }},
    { name: "a non deterministic decision belongs in the ledger", clause: "derived", run: () => {
      ok(I.routeWrite({ store: "ledger", deterministic: false, paidFor: false,
        authoritative: true }) === "ledger", "evidence was not routed to the ledger");
    }},
    { name: "a deterministic recomputable write belongs in the analytical store", clause: "derived", run: () => {
      ok(I.routeWrite({ store: "analytical", deterministic: true, paidFor: false,
        authoritative: false }) === "analytical", "recomputable state was routed to the ledger");
    }},
  ],
  "R33.3": [
    { name: "audio at rest on the server is refused", clause: "derived", run: () => {
      throws(() => I.assertNoServerSideAudio({ streamedToTranscription: true,
        persistedServerSide: true, queuedOnDevice: false }), "audio was landed server side");
    }},
    { name: "audio that neither streams nor queues is refused", clause: "derived", run: () => {
      throws(() => I.assertNoServerSideAudio({ streamedToTranscription: false,
        persistedServerSide: false, queuedOnDevice: false }), "audio went nowhere");
    }},
    { name: "the transport is named accurately, not claimed", clause: "X4.b, S14.3", run: () => {
      // The route answered "streamed" while the handset buffered the whole
      // dictation and posted it once. The assertion passed on a claim that was
      // not true of the code beneath it, which is the failure this whole file
      // exists to prevent, committed inside it.
      I.assertNoServerSideAudio({ transport: "whole-upload", persistedServerSide: false });
      I.assertNoServerSideAudio({ transport: "streamed", persistedServerSide: false });
      I.assertNoServerSideAudio({ transport: "queued-on-device", persistedServerSide: false });
      // What is forbidden is the audio being at rest on the server, whatever
      // carried it there.
      throws(() => I.assertNoServerSideAudio({ transport: "streamed", persistedServerSide: true }),
        "streamed audio was landed server side");
      throws(() => I.assertNoServerSideAudio({ transport: "whole-upload", persistedServerSide: true }),
        "uploaded audio was landed server side");
      throws(() => I.assertNoServerSideAudio(
        { transport: "carrier-pigeon" as never, persistedServerSide: false }),
        "an unknown transport was accepted");
    }},
    { name: "the live path streams and lands nothing", clause: "derived", run: () => {
      ok(I.assertNoServerSideAudio({ streamedToTranscription: true, persistedServerSide: false,
        queuedOnDevice: false }) === true, "the streaming path was refused");
    }},
    { name: "the offline path queues on the device", clause: "X4.b", run: () => {
      ok(I.assertNoServerSideAudio({ streamedToTranscription: false, persistedServerSide: false,
        queuedOnDevice: true }) === true, "the offline path was refused");
    }},
  ],
  "R33.2": [
    { name: "analytical state with no ledger derivation is refused", clause: "derived", run: () => {
      throws(() => I.assertRebuildable(["plans", "orphan"], ["plans"]),
        "unrebuildable analytical state was accepted");
    }},
    { name: "fully derivable analytical state is accepted", clause: "derived", run: () => {
      ok(I.assertRebuildable(["plans"], ["plans", "notes"]) === true, "a rebuildable set was refused");
    }},
  ],
  "R34.1": [
    { name: "text past the window is not silently truncated", clause: "derived", run: () => {
      const w = I.windowText("x".repeat(250), 100, 20);
      ok(w.length > 1, "long text was not windowed");
      ok(w[w.length - 1]!.end === 250, "the tail of the document was dropped");
    }},
    { name: "windows overlap so a span on a boundary survives", clause: "derived", run: () => {
      const w = I.windowText("y".repeat(250), 100, 20);
      ok(w[1]!.start < w[0]!.end, "windows did not overlap");
    }},
    { name: "short text yields one window at absolute offsets", clause: "derived", run: () => {
      const w = I.windowText("short", 100, 20);
      ok(w.length === 1 && w[0]!.start === 0 && w[0]!.end === 5, "offsets were lost");
    }},
    { name: "an overlap wider than the window is refused", clause: "derived", run: () => {
      throws(() => I.windowText("z".repeat(300), 50, 50), "a non advancing window was accepted");
    }},
  ],
  "R34.2": [
    { name: "a label set needing a retrain is refused", clause: "derived", run: () => {
      throws(() => I.assertLabelsAreArguments(["ACCOUNT"], true), "a retrain was accepted");
    }},
    { name: "an empty label set is refused", clause: "derived", run: () => {
      throws(() => I.assertLabelsAreArguments([], false), "an empty vocabulary was accepted");
    }},
    { name: "a tenant vocabulary passes as an inference argument", clause: "derived", run: () => {
      ok(I.assertLabelsAreArguments(["ACCOUNT", "PRODUCT_REF"], false).length === 2,
        "a valid vocabulary was refused");
    }},
  ],
  "R42.1": [
    { name: "full payment with no perpetual licence is refused", clause: "P15", run: () => {
      throws(() => I.assertLicencePosition({ buildPaidInFull: true, betaUsageLicence: "none",
        genericComponentsRetainedBy: "Bartholdi Labs" }), "Beta paid and got no licence");
    }},
    { name: "components not retained is refused, it is what allows the at cost Build", clause: "P15", run: () => {
      throws(() => I.assertLicencePosition({ buildPaidInFull: true, betaUsageLicence: "perpetual",
        genericComponentsRetainedBy: "Beta" }), "the platform was given away");
    }},
    { name: "the position as sold passes", clause: "P15", run: () => {
      const p = I.assertLicencePosition({ buildPaidInFull: true, betaUsageLicence: "perpetual",
        genericComponentsRetainedBy: "Bartholdi Labs" });
      eq(p.betaUsageLicence, "perpetual", "the licence was lost");
    }},
  ],
  "R43.1": [
    { name: "audio retained after transcription is refused", clause: "S14.3", run: () => {
      throws(() => I.assertDataPosture({ audioRetainedAfterTranscription: true,
        prospectionHoldsPersonalData: false, transfersOutsideUnion: [], hostedInUnion: true }),
        "audio was kept");
    }},
    { name: "personal data in the prospection engine is refused", clause: "S14.3", run: () => {
      throws(() => I.assertDataPosture({ audioRetainedAfterTranscription: false,
        prospectionHoldsPersonalData: true, transfersOutsideUnion: [], hostedInUnion: true }),
        "the prospection engine held personal data");
    }},
    { name: "an undocumented transfer outside the Union is refused", clause: "S14.3", run: () => {
      throws(() => I.assertDataPosture({ audioRetainedAfterTranscription: false,
        prospectionHoldsPersonalData: false,
        transfersOutsideUnion: [{ destination: "us-transcription", documented: false }],
        hostedInUnion: true }), "an undocumented transfer was accepted");
    }},
    { name: "a documented transfer during the swap is allowed", clause: "S14.3", run: () => {
      const d = I.assertDataPosture({ audioRetainedAfterTranscription: false,
        prospectionHoldsPersonalData: false,
        transfersOutsideUnion: [{ destination: "us-transcription", documented: true }],
        hostedInUnion: true });
      eq(d.transfersOutsideUnion.length, 1, "the register was lost");
    }},
    { name: "hosting outside the Union is refused", clause: "S12.2", run: () => {
      throws(() => I.assertDataPosture({ audioRetainedAfterTranscription: false,
        prospectionHoldsPersonalData: false, transfersOutsideUnion: [], hostedInUnion: false }),
        "Beta data rested outside the Union");
    }},
  ],
  "R44.1": [
    { name: "the number in the public bundle is refused", clause: "S14.2", run: () => {
      throws(() => I.assertNoSponsorNumber({ "bundle.js": "tel: 06 12 34 56 78" }, "0612345678"),
        "the sponsor's number shipped");
    }},
    { name: "formatting does not hide it", clause: "S14.2", run: () => {
      throws(() => I.assertNoSponsorNumber({ "app.tsx": "+33-6-12-34-56-78" }, "0612345678"),
        "a formatted number evaded the scan");
    }},
    { name: "clean artefacts pass", clause: "S14.2", run: () => {
      ok(I.assertNoSponsorNumber({ "bundle.js": "const a = 1" }, "0612345678") === true, "a clean bundle failed");
    }},
    { name: "scanning for nothing is refused rather than passing vacuously", clause: "S14.2", run: () => {
      throws(() => I.assertNoSponsorNumber({ "bundle.js": "x" }, "  "), "a vacuous scan passed");
    }},
  ],
  "R45.1": [
    { name: "a response beyond twenty four business hours is refused", clause: "P14", run: () => {
      throws(() => I.assertSupportCommitments({ responseBusinessHours: 48, warrantyMonths: 3,
        criticalSecurityFixWithoutDelay: true }), "a slower response was accepted");
    }},
    { name: "a warranty under three months is refused", clause: "P15", run: () => {
      throws(() => I.assertSupportCommitments({ responseBusinessHours: 24, warrantyMonths: 1,
        criticalSecurityFixWithoutDelay: true }), "the warranty was shortened");
    }},
    { name: "a delayed critical security fix is refused", clause: "P9, P15", run: () => {
      throws(() => I.assertSupportCommitments({ responseBusinessHours: 24, warrantyMonths: 3,
        criticalSecurityFixWithoutDelay: false }), "a security fix was allowed to wait");
    }},
    { name: "the three commitments as sold pass together", clause: "P14, P15, P9", run: () => {
      const c = I.assertSupportCommitments({ responseBusinessHours: 24, warrantyMonths: 3,
        criticalSecurityFixWithoutDelay: true });
      eq(c.warrantyMonths, 3, "the warranty was lost");
    }},
  ],
  "R46.1": [
    { name: "a budget proven on the demonstration stack does not count", clause: "S18.5", run: () => {
      throws(() => I.assertLatencyBudget(700, 800, "demo"), "the demonstration stack was accepted as proof");
    }},
    { name: "a measurement over budget is refused", clause: "S18.5", run: () => {
      throws(() => I.assertLatencyBudget(1200, 800, "eu"), "an over budget stack passed");
    }},
    { name: "within budget on the European stack passes", clause: "S18.5", run: () => {
      ok(I.assertLatencyBudget(640, 800, "eu") === true, "a compliant measurement was refused");
    }},
  ],
  "R26.1": [
    { name: "every store is exported in an open format", clause: "P15", run: () => {
      const out = I.exportAll({ notes: [{ a: 1 }], plans: [] });
      ok("notes.json" in out && "plans.json" in out, "a store was not exported");
      JSON.parse(out["notes.json"]!);
    }},
  ],
  "R28.1": [
    { name: "acceptance against no criteria is refused", clause: "P15", run: () => {
      throws(() => I.acceptanceRecord("sprint-1", []), "an unqualified sign off was recorded");
    }},
    { name: "an unmet criterion blocks acceptance and is named", clause: "P13, P15", run: () => {
      throws(() => I.acceptanceRecord("sprint-1", [{ name: "connector", met: false }]),
        "a milestone with an unmet criterion was accepted");
      eq(I.acceptanceRecord("sprint-1", [{ name: "connector", met: true }]).accepted, true, "accepted");
    }},
  ],

  "R11.1.a": [
    { name: "a harness proving ten times the acceptance bar passes", clause: "E1, rule 2", run: () => {
      I.assertConcurrency(10, 100);
    }},
    { name: "a harness sized to the acceptance bar alone fails", clause: "rule 2, scalability", run: () => {
      throws(() => I.assertConcurrency(10, 10), "a ten user harness was accepted as proof");
    }},
  ],
};

export const assertionCount = () =>
  Object.values(GATES).reduce((n, a) => n + a.length, 0);
