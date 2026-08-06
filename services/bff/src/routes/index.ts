/**
 * The BFF surface: the two use cases, and the actions that hang off the second.
 *
 * Every handler is a thin composition of functions that already exist in
 * packages/core and are already asserted by the gate. That is deliberate: a
 * route containing logic is logic the requirement graph cannot see, so the
 * route's job is to gather inputs, call the domain, and let the domain refuse.
 *
 * An earlier version of this file reimplemented the domain instead of calling
 * it, which is how the gate went green over a note full of empty strings.
 *
 * UC1 R1 R2 R3, UC2 R4 R5, supporting R6 R7 R9 R10.
 */
import {
  rankByDebt, takeDayCandidates, computeSlack,
  heldKarpOrder, tourCost, assertFixedStopsHeld,
  rankProspects, buildInjectionReason,
  durationMatrix, loadBook, dedupeAgainstBook, loadProspectUniverse,
  scheduleDay, cadenceDebt, REQUIRED_VISITS, clusterDayCandidates, mayInjectProspects, planWeek,
  extractNote, verifyGrounding, persistNote, groundAccountFields, fetchOrders,
  inferFrenchDueDate,
  routeIntent, fallbackToTask, buildServiceMemo, assertNoCommitment,
  createAppointment, messageToManager, portfolioOrderStatus, syncCalendar, complianceByClass, execute, writeNote,
  generatePlan, recordInjectionOutcome,
  issueApproval, writeAuditRow, createMailDraft, createTask,
  assertActive, sha, noteForManualPaste, fallbackToSharePoint, resolveReferences,
  applyPlanEdit, onInjectionDecision, cheapestInsertion,
  type Stop, type Prospect, type RepIdentity, type Account,
} from "../../../../packages/core/src/domain.js";
import { openLedger } from "../ledger/index.js";
import { extractNoteByReasoning, reasoningUrl } from "../../../reasoning/src/extract.js";
import {
  createMailDraftInMailbox, recapDraft, graphConfig, NoGraphConfigured,
  writeDayToCalendar, readDayFromCalendar, reconcile,
} from "../m365/graph.client.js";

export interface DayRequest {
  isoWeek: string;
  fixed?: Stop[];
  /** Where the rep is, from the handset. Optional: a plan is still a plan
   *  without it, it just cannot cost the morning drive. */
  origin?: { lat: number; lon: number };
}

/** UC1. Cadence, then order, then inject into what is left. */
export async function planDay(who: RepIdentity, req: DayRequest) {
  const repId = who.repId;
  assertActive(repId);
  // The book comes from the system of record through the ledger. It used to
  // fall back to a TypeScript file of accounts inside the application, which
  // meant the product always had a day to show whether or not any client data
  // had ever been loaded. There is no fallback now: no data, no day.
  // The book comes from the system of record and from nowhere else. It could
  // also be posted in the request, which was the same hole as the identity one
  // in miniature: a caller could hand over a book it invented and get back a
  // plan over accounts that do not exist.
  const ledger = openLedger();
  if (!ledger) {
    throw new Error("no ledger configured: the book cannot be loaded, and this product does not carry one");
  }
  const rows = await ledger.accountsFor(repId);
  const mine = loadBook(repId, rows);
  const today = new Date();
  // R1.4 and S6.1.3. Compliance per class per month, computed and stored
  // rather than shown: the cockpit consumes it and version one does not
  // display it. Computed before the plan branches, because it is a fact about
  // the book rather than about which path built the day, and putting it in one
  // branch left it null on the other.
  const month = new Date().toISOString().slice(0, 7);
  const compliance = complianceByClass(
    mine.filter((a) => a.visitsYtd > 0).map((a) => ({ klass: a.klass, month })),
    month,
  );
  await ledger.saveCompliance(repId, month, compliance);

  // R2.4 and S6.1.1 together. A plan already stored for this week is the plan,
  // including whatever the representative changed about it. This recomputed
  // from scratch every time, so a stop they refused came back on the next load
  // and the day they were driving was not the day on their screen.
  const existing = await ledger.loadPlan(repId, req.isoWeek);
  const keptIds = ((existing?.stops ?? []) as { id: string }[]).map((x) => x.id);
  if (keptIds.length > 0) {
    const kept = keptIds
      .map((id) => mine.find((a) => a.id === id))
      .filter((a): a is Account => Boolean(a) && Boolean(a?.geo));
    if (kept.length > 0) {
      const rebuilt = buildDay(repId, req.isoWeek, kept, req.origin ?? null, { keepOrder: true });
      // A restored day still has free capacity, so it still gets proposals.
      // Returning it without them made the injection cards vanish on reload,
      // which is R3 disappearing for every representative after their first
      // edit of the week.
      const restoredInjections = await proposeInjections(
        repId, ledger, mine, rebuilt.stops as never, rebuilt.slackMinutes, kept.length, false);
      const inDay = new Set(keptIds);
      const addable = rankByDebt(mine.filter((a) => !inDay.has(a.id) && a.geo), today)
        .slice(0, 20)
        .map((a) => ({ id: a.id, name: a.name, klass: a.klass,
                       visitsBehind: Math.round(cadenceDebt(a, today)) }));
      return {
        ...rebuilt, available: addable, restored: true, compliance,
        injected: restoredInjections.injected,
        schedule: { ...rebuilt.schedule, injectionBasis: restoredInjections.because },
      };
    }
  }


  const ranked = rankByDebt(mine, today);                    // R1.2
  // R1.3, S3.4 floor of four qualified contacts a day, clustered so the day is
  // drivable. Ranking by debt alone produced twenty hour days over a territory
  // of fifteen departments.
  const cluster = clusterDayCandidates(ranked, 4, req.origin ? { origin: req.origin } : {});
  const candidates = cluster.accounts;

  // The matrix is built over the candidates, not over the book. An earlier
  // version measured every account and then ordered four, so the tour indices
  // addressed book positions while the stops were a subset: the order returned
  // was valid for a journey nobody was making.
  // An empty day is a real answer, not a crash. It threw "empty matrix" from
  // the tour solver, so a new rep on their first morning took the endpoint
  // down. The reason is named, because "nothing to do today" and "nobody has
  // loaded your book" are different problems with different fixes.
  if (candidates.length === 0) {
    const counts = await ledger.referenceCounts();
    return {
      repId, date: req.isoWeek, planKey: sha({ repId, isoWeek: req.isoWeek, empty: true }),
      stops: [], order: [], travelMinutes: 0, slackMinutes: 480, injected: [],
      empty: counts.accounts === 0 ? "no-data" : "nothing-due",
      reference: counts,
    };
  }

  // From the account, not from a lookup table. A candidate with no geocode is
  // refused rather than defaulted, because a default silently plans a day that
  // drives to the wrong places.
  const missing = candidates.filter((a) => !a.geo).map((a) => a.id);
  if (missing.length) {
    throw new Error(`no geocode for ${missing.join(", ")}: an account cannot be sequenced without one`);
  }
  const geoOf = candidates.map((a) => a.geo!);
  const stops: Stop[] = candidates.map((a, i) => ({
    id: a.id, kind: "client" as const, dwellMinutes: 45, geo: geoOf[i]!,
  }));

  const matrix = durationMatrix(geoOf);                      // R2.2
  const order = heldKarpOrder(matrix);                       // R2.1
  const travel = tourCost(matrix, order, true);              // R36.2, closed tour
  const schedulePreview = scheduleDay(order, stops, matrix, {
    workdayMinutes: 480, ...(req.origin ? { origin: req.origin } : {}),
  });
  // Driving is what the day actually drives. tourCost measures stop to stop and
  // knows nothing about the rep's own position, so with a starting point the
  // morning and evening legs were left out and the free time was overstated by
  // exactly the length of the commute.
  const drivingMinutes = req.origin
    ? schedulePreview.stops.reduce((n, s) => n + s.legMinutes, 0) + schedulePreview.returnMinutes
    : travel;
  const slack = computeSlack(stops, { workdayMinutes: 480 } as never, drivingMinutes);  // R2.3
  if (req.fixed?.length) assertFixedStopsHeld(req.fixed, stops);                // R36.1

  // R3. Injection spends the slack, and only on what the book does not own.
  const universe = await ledger.prospects();
  const eligible = dedupeAgainstBook(universe, mine as never) as Prospect[];
  // S6.1.3. Slack says how many fit; it does not say whether any should. The
  // planner used it for both, so a rep with overdue accounts still unvisited
  // could be handed a prospect.
  const ranked_p = rankProspects(eligible, stops);
  const nearestDetourKm = ranked_p.length
    ? Math.min(...ranked_p.map((p) => buildInjectionReason(p, stops).distanceKm))
    : null;
  const allowance = mayInjectProspects({
    candidatesPlanned: candidates.length,
    minPerDay: 4,
    shortOfTarget: cluster.shortOfTarget,
    slackMinutes: slack,
    nearestDetourKm,
  });
  const injected = (allowance.allowed ? ranked_p : [])
    .slice(0, allowance.maxStops)
    .map((p) => {
      const reason = buildInjectionReason(p, stops);
      // What accepting costs, in the only currency the rep is spending: the
      // free time on the card above. A detour with no price is not a decision.
      const detourMinutes = Math.round((reason.distanceKm ?? 0) * 1.4 * 2) + 30;
      return {
        id: p.id, name: p.name ?? p.id, reason,
        source: (p as { source?: string }).source ?? "import",
        detourMinutes, slackAfterMinutes: Math.max(0, slack - detourMinutes),
      };
    });

  const plan = generatePlan(                                  // R2.4, idempotent
    repId, req.isoWeek, sha(rows), sha(universe), "v1", stops,
  );
  // Everything the screen needs to answer "where am I going, when, and why
  // this one". It used to send an id, a name and one generic sentence repeated
  // on every card, which is a list rather than a plan.
  const schedule = schedulePreview;
  const byId = new Map(schedule.stops.map((s) => [s.id, s]));
  const named = stops.map((s, i) => {
    const a = candidates[i]!;
    const sched = byId.get(a.id);
    const debt = cadenceDebt(a, today);
    return {
      ...s, name: a.name, klass: a.klass,
      // Where the row came from, so the screen can mark demonstration data
      // without the extract having to deface the business name to say so.
      source: (a as { source?: string }).source ?? "import",
      visitsYtd: a.visitsYtd,
      visitsRequired: REQUIRED_VISITS[a.klass],
      // Rounded to whole visits, because "2,7 visites de retard" is arithmetic
      // showing through and a rep counts visits in whole numbers.
      visitsBehind: Math.round(debt),
      seq: sched?.seq ?? 0,
      arriveMinutes: sched?.arriveMinutes ?? 0,
      departMinutes: sched?.departMinutes ?? 0,
      legMinutes: sched?.legMinutes ?? 0,
      legKm: sched?.legKm ?? 0,
    };
  });
  // S6.1.1, "add one". The rep's own accounts not already in the day, most
  // overdue first, so the add affordance has something to offer.
  const inDay = new Set(named.map((x) => x.id));
  const available = ranked.filter((a) => !inDay.has(a.id) && a.geo).slice(0, 20)
    .map((a) => ({ id: a.id, name: a.name, klass: a.klass,
                   visitsBehind: Math.round(cadenceDebt(a, today)) }));

  const out = {
    ...plan, order, travelMinutes: drivingMinutes, slackMinutes: slack, stops: named, injected,
    available, compliance,
    schedule: {
      startMinutes: 8 * 60, endMinutes: schedule.endMinutes,
      returnMinutes: schedule.returnMinutes, overrunMinutes: schedule.overrunMinutes,
      // The screen says whether the drive times include getting to the first
      // customer, because a day that silently starts at their door is wrong by
      // however long the rep's commute is.
      fromCurrentPosition: Boolean(req.origin),
      // How far the day had to reach to be filled, so an unusually spread day
      // is visible rather than just slow.
      clusterRadiusKm: cluster.radiusKm,
      shortOfTarget: cluster.shortOfTarget,
      // Why prospects were or were not offered, in the specification's terms.
      injectionBasis: allowance.because,
    },
  };

  // R2.4. The plan is stored under its key, so the same day asked for twice is
  // the same day rather than two plans that happen to agree.
  if (ledger) {
    await ledger.savePlan({
      planKey: (plan as { key?: string }).key ?? sha(out),
      repId: repId, isoWeek: req.isoWeek, plan: out,
    });
  }
  return out;
}

/**
 * S6.1.1. "The representative can modify it: refuse a stop, move an
 * appointment, add one."
 *
 * applyPlanEdit implemented all three and the interface exposed only refuse,
 * client side, so a rep who dropped a stop got it back on the next load. A plan
 * that cannot be corrected is a plan that gets ignored.
 *
 * The edit is applied to the stored plan and the day is rebuilt around it, so
 * the times and the drives after a change are the times and drives of the day
 * as changed rather than of the day as proposed.
 */
export interface PlanEditRequest {
  isoWeek: string;
  edit:
    | { kind: "refuse"; stopId: string }
    | { kind: "move"; stopId: string; toIndex: number }
    | { kind: "add"; accountId: string };
  origin?: { lat: number; lon: number };
}

/**
 * Rebuild the day around a chosen set of accounts.
 *
 * Shared by the plan and by every edit to it, because a stop removed from the
 * middle changes every arrival after it and patching the old numbers would
 * leave the screen showing a schedule nobody is driving.
 */
/**
 * Which prospects to offer, and whether to offer any, S6.1.3 and S6.1.4.
 *
 * Shared by a fresh plan and a restored one. A restored day was returned with
 * no injections at all, so the whole of R3 disappeared for a representative the
 * moment they edited their week.
 */
export async function proposeInjections(
  repId: string,
  ledger: NonNullable<ReturnType<typeof openLedger>>,
  book: Account[],
  stops: Stop[],
  slackMinutes: number,
  candidatesPlanned: number,
  shortOfTarget: boolean,
) {
  // R3.5. The universe is loaded through the function the graph names for it,
  // which dedupes the list against itself and filters by region. Reading the
  // rows straight out of the ledger went around that and left the declared
  // implementation uncalled.
  const rows = await ledger.prospects();
  const universe = loadProspectUniverse(
    process.env["REGION"] ?? "eu",
    rows.map((p) => ({ ...p, region: (p as { region?: string }).region ?? process.env["REGION"] ?? "eu" })),
  ) as Prospect[];
  const eligible = dedupeAgainstBook(universe, book as never) as Prospect[];
  const ranked = rankProspects(eligible, stops);
  const nearestDetourKm = ranked.length
    ? Math.min(...ranked.map((p) => buildInjectionReason(p, stops).distanceKm))
    : null;
  const allowance = mayInjectProspects({
    candidatesPlanned, minPerDay: 4, shortOfTarget, slackMinutes, nearestDetourKm,
  });
  const injected = (allowance.allowed ? ranked : [])
    .slice(0, allowance.maxStops)
    .map((p) => {
      const reason = buildInjectionReason(p, stops);
      const detourMinutes = Math.round((reason.distanceKm ?? 0) * 1.4 * 2) + 30;
      return {
        id: p.id, name: p.name ?? p.id, reason,
        source: (p as { source?: string }).source ?? "import",
        detourMinutes, slackAfterMinutes: Math.max(0, slackMinutes - detourMinutes),
      };
    });
  return { injected, because: allowance.because, universeSha: sha(universe) };
}

export function buildDay(
  repId: string, isoWeek: string,
  chosen: Account[],
  origin: { lat: number; lon: number } | null,
  opts: { keepOrder?: boolean; bookSha?: string } = {},
) {
  const today = new Date();
  const missing = chosen.filter((a) => !a.geo).map((a) => a.id);
  if (missing.length) {
    throw new Error(`no geocode for ${missing.join(", ")}: an account cannot be sequenced without one`);
  }
  const geoOf = chosen.map((a) => a.geo!);
  const stops: Stop[] = chosen.map((a, i) => ({
    id: a.id, kind: "client" as const, dwellMinutes: 45, geo: geoOf[i]!,
  }));
  const matrix = durationMatrix(geoOf);                       // R2.2
  // After an edit the representative's order is the order: they moved a stop
  // on purpose and re optimising would silently undo it, S6.1.1.
  const order = opts.keepOrder ? stops.map((_, i) => i) : heldKarpOrder(matrix);  // R2.1
  const travel = tourCost(matrix, order, true);               // R36.2, closed tour
  const schedule = scheduleDay(order, stops, matrix, {
    workdayMinutes: 480, ...(origin ? { origin } : {}),
  });
  const drivingMinutes = origin
    ? schedule.stops.reduce((n, s) => n + s.legMinutes, 0) + schedule.returnMinutes
    : travel;
  const slack = computeSlack(stops, { workdayMinutes: 480 } as never, drivingMinutes);  // R2.3

  const plan = generatePlan(repId, isoWeek, opts.bookSha ?? sha(chosen), sha([]), "v1", stops);
  const byId = new Map(schedule.stops.map((x) => [x.id, x]));
  const named = stops.map((st, i) => {
    const a = chosen[i]!;
    const sc = byId.get(a.id);
    return {
      ...st, name: a.name, klass: a.klass,
      source: (a as { source?: string }).source ?? "import",
      visitsYtd: a.visitsYtd, visitsRequired: REQUIRED_VISITS[a.klass],
      visitsBehind: Math.round(cadenceDebt(a, today)),
      seq: sc?.seq ?? 0, arriveMinutes: sc?.arriveMinutes ?? 0,
      departMinutes: sc?.departMinutes ?? 0,
      legMinutes: sc?.legMinutes ?? 0, legKm: sc?.legKm ?? 0,
    };
  });
  return {
    ...plan, order, travelMinutes: drivingMinutes, slackMinutes: slack,
    stops: named, injected: [] as unknown[],
    schedule: {
      startMinutes: 8 * 60, endMinutes: schedule.endMinutes,
      returnMinutes: schedule.returnMinutes, overrunMinutes: schedule.overrunMinutes,
      fromCurrentPosition: Boolean(origin), edited: Boolean(opts.keepOrder),
    },
  };
}

export async function editPlan(who: RepIdentity, req: PlanEditRequest) {
  const repId = who.repId;
  assertActive(repId);
  const ledger = openLedger();
  if (!ledger) throw new Error("no ledger configured: a plan edit cannot be stored");

  const rows = await ledger.accountsFor(repId);
  const stored = await ledger.loadPlan(repId, req.isoWeek);
  if (!stored) throw new Error("no plan for that week to edit");

  const current = (stored.stops as { id: string }[]).map((x) => ({ id: x.id }));
  let edit: { kind: string; [k: string]: unknown };
  if (req.edit.kind === "add") {
    const wanted = req.edit.accountId;
    const account = rows.find((a) => a.id === wanted);
    if (!account) throw new Error("that account is not in your book");
    if (!account.geo) throw new Error("that account has no geocode and cannot be sequenced");
    // Inserted where it costs least rather than appended, so adding a visit
    // does not add the drive back across the sector.
    const inDayGeo = current
      .map((x) => rows.find((a) => a.id === x.id)?.geo)
      .filter((g): g is { lat: number; lon: number } => Boolean(g));
    const at = cheapestInsertion(inDayGeo, account.geo);
    edit = { kind: "add", stop: { id: account.id }, atIndex: at };
  } else {
    edit = req.edit;
  }
  const nextIds = applyPlanEdit(current as never, edit as never).map((x) => x.id);
  const chosen = nextIds
    .map((id) => rows.find((a) => a.id === id))
    .filter((a): a is Account => Boolean(a));

  const rebuilt = buildDay(repId, req.isoWeek, chosen, req.origin ?? null, { keepOrder: true });
  await ledger.savePlan({
    planKey: rebuilt.planKey, repId, isoWeek: req.isoWeek, plan: rebuilt, replace: true,
  });
  // What the rep can still add: their own accounts not already in the day,
  // most overdue first, because "add one" needs something to choose from.
  const inDay = new Set(nextIds);
  const available = rankByDebt(rows.filter((a) => !inDay.has(a.id) && a.geo), new Date())
    .slice(0, 20)
    .map((a) => ({ id: a.id, name: a.name, klass: a.klass,
                   visitsBehind: Math.round(cadenceDebt(a, new Date())) }));
  return { ...rebuilt, available };
}

/**
 * R10.2 and S6.1.2. Outlook is the calendar of record, and changes flow both
 * ways. syncCalendar counted stops and called that a sync; nothing reached a
 * calendar and nothing was ever read back.
 *
 * Outlook wins on timing, because a rep who moved a visit in the calendar they
 * live in meant it. The plan wins on membership, because a stop it added that
 * has not been written out yet is not a deletion.
 */
export async function syncPlanToCalendar(who: RepIdentity, req: { isoWeek: string }) {
  const repId = who.repId;
  assertActive(repId);
  const ledger = openLedger();
  if (!ledger) throw new Error("no ledger configured: there is no plan to synchronise");
  const stored = await ledger.loadPlan(repId, req.isoWeek);
  if (!stored) throw new Error("no plan for that week to synchronise");

  const stops = (stored.stops as {
    id: string; name: string; arriveMinutes: number; departMinutes: number;
  }[]).map((x) => ({
    id: x.id, name: x.name, arriveMinutes: x.arriveMinutes, departMinutes: x.departMinutes,
  }));

  if (!graphConfig() || !who.token) {
    // Fails closed and says so, like every other external integration here.
    return { synced: false, reason: "Microsoft 365 non configure", stops };
  }
  const day = new Date();
  const written = await writeDayToCalendar(who.token, day, stops);
  const back = await readDayFromCalendar(who.token, day);
  const merged = reconcile(stops, back, written.map((w) => w.stopId));
  // R10.2.a. The declared implementation records that the day reached the
  // calendar of record. It counted stops and was called by nothing; it is now
  // on the path, after the write it describes.
  const record = syncCalendar(repId, { repId, date: req.isoWeek, stops } as never);

  // What the rep changed in Outlook becomes the plan, because Outlook is the
  // record. Writing our version back over theirs is how a rep stops using both.
  if (merged.movedInOutlook.length || merged.droppedInOutlook.length) {
    const rebuilt = { ...(stored as object), stops: merged.stops };
    await ledger.savePlan({
      planKey: sha(rebuilt), repId, isoWeek: req.isoWeek, plan: rebuilt, replace: true,
    });
  }
  return {
    synced: true, events: written.length, calendarOfRecord: record.calendarOfRecord,
    movedInOutlook: merged.movedInOutlook,
    droppedInOutlook: merged.droppedInOutlook,
    stops: merged.stops,
  };
}

/**
 * S6.1.1. "A daily and weekly calendar of visits."
 *
 * Only the day existed. A rep plans a week: S3.4 puts Carlini at four hundred
 * and two visits a year over sixty three accounts, so on a Monday the question
 * is which accounts get seen this week and which slip, and a screen showing
 * only today cannot answer it.
 */
export async function planTheWeek(who: RepIdentity, req: { isoWeek: string }) {
  const repId = who.repId;
  assertActive(repId);
  const ledger = openLedger();
  if (!ledger) throw new Error("no ledger configured: the book cannot be loaded");
  const today = new Date();
  const mine = loadBook(repId, await ledger.accountsFor(repId));
  if (mine.length === 0) {
    const counts = await ledger.referenceCounts();
    return { isoWeek: req.isoWeek, days: [], unplaced: [], empty: counts.accounts === 0 ? "no-data" : "nothing-due" };
  }

  const week = planWeek(mine, today);
  const label = (a: Account) => ({
    id: a.id, name: a.name, klass: a.klass,
    visitsBehind: Math.round(cadenceDebt(a, today)),
    source: (a as { source?: string }).source ?? "import",
  });

  return {
    isoWeek: req.isoWeek,
    days: week.days.map((d) => ({
      dayIndex: d.dayIndex,
      radiusKm: d.radiusKm,
      shortOfTarget: d.shortOfTarget,
      stops: d.accounts.map(label),
    })),
    // What the week cannot reach, which is the number a rep needs on a Monday
    // far more than a tidy five days.
    unplaced: week.unplaced.slice(0, 30).map(label),
    unplacedTotal: week.unplaced.length,
    worstUnplacedDebt: week.worstUnplacedDebt,
  };
}

export interface DebriefRequest {
  /** How the audio behind this text was captured, S6.2.1. */
  captureBasis?: "after-visit" | "during-with-consent";
  consentGivenBy?: string;
  accountId: string;
  accountName: string;
  transcript: string;
}

/**
 * UC2. The grounding gate is the point of the route: extraction, then
 * verification against what the adapters actually hold, and a note that cannot
 * be grounded does not become a draft.
 */
export async function debrief(who: RepIdentity, req: DebriefRequest) {
  const repId = who.repId;
  assertActive(repId);
  const today = new Date().toISOString().slice(0, 10);
  // R4.3. The reasoning layer extracts; the deterministic extractor remains as
  // the fallback when no endpoint is configured, and says so, because a note
  // built by regular expressions drops four of the ten locked fields and a rep
  // should know which kind of note they are looking at.
  const ctx = { accountId: req.accountId, accountName: req.accountName, today };
  let note: ReturnType<typeof extractNote>;
  let extractedBy: "reasoning" | "patterns" = "patterns";
  if (reasoningUrl()) {
    const r = await extractNoteByReasoning(req.transcript, ctx);
    note = r.note;
    extractedBy = "reasoning";
    // The model returns the delay as it was dictated. Resolving it to a date is
    // arithmetic, and inferFrenchDueDate already does it, including French
    // numerals written as words, so the model is not asked to count days.
    const delai = (note.prochaineActionEtDate as { delai?: string }).delai;
    if (delai) {
      try {
        note.prochaineActionEtDate.dueAt = inferFrenchDueDate(delai, new Date(today))
          .toISOString().slice(0, 10);
        note.provenance["prochaineActionEtDate"] = "transcript";
      } catch {
        // An unparseable delay is left at today and marked, rather than guessed.
        note.provenance["prochaineActionEtDate"] = "delai non resolu";
      }
    }
  } else {
    note = extractNote(req.transcript, ctx);                   // R4.3.a
  }
  // The references come from the system of record, not from the request and
  // not from a list inside the application. A caller that supplies its own
  // allowed list decides its own verdict, which is not a gate; an application
  // that carries its own product catalogue grounds against itself.
  const ledger = openLedger();
  if (!ledger) throw new Error("no ledger configured: grounding cannot be checked against anything");
  const catalogue = await ledger.products();
  const sources = { products: catalogue };
  const mineForGrounding = loadBook(repId, await ledger.accountsFor(repId));
  // S6.2.2. What was spoken resolves to a real product code before the note is
  // grounded. resolveReferences existed and was called by nothing, so a note
  // carried the word a rep said and never the code an order needs.
  const references = resolveReferences(note.gammesEtProduitsDiscutes, catalogue);
  for (const ref of references) {
    if (ref.ref) {
      note.provenance[`gamme:${ref.spoken}`] =
        ref.code ? `catalogue:${ref.code}` : `catalogue:${ref.ref}`;
    }
  }
  // Grounding decides on what resolved, not on the raw spoken form: "la gamme
  // freinage" and "freinage" are the same range and only one of them matched
  // the master by string equality.
  const grounded = {
    ...note,
    gammesEtProduitsDiscutes: references.map((x) => x.ref ?? x.spoken),
  };
  // R4.6. The account fields are grounded against the book by the function the
  // graph names for it. The route was doing this implicitly through the context
  // it passed to extraction, which is the same intent by a different route and
  // left the declared implementation uncalled.
  const groundedAccount = groundAccountFields(grounded, mineForGrounding);
  const grounding = verifyGrounding(groundedAccount, sources);       // R4.4.a
  note.provenance = { ...note.provenance, ...groundedAccount.provenance };
  if (!grounding.ok) {
    // The gate runs whatever produced the note. That is the point: a model
    // widens what can be extracted and does not widen what can be believed.
    return { status: "ungrounded" as const, report: grounding, note, extractedBy, references };
  }

  const stored = persistNote(repId, note);                // R4.7.a
  const draft = createMailDraft(repId, {                  // R5.1.a, never sent
    // The verified address from the token, not one assembled from an id. A
    // guessed mailbox is a draft that lands nowhere or, worse, somewhere else.
    to: who.upn, body: "Compte rendu de visite disponible",
  });
  const approval = issueApproval(repId, {                 // R5.2.a
    kind: "client_email", payload: { draft: draft.id },
  } as never);
  const audit = writeAuditRow({                               // X7.a
    actor: repId, action: "debrief", approvalId: approval,
    payloadHash: sha(note), outcome: "drafted",
  });
  // The note, its approval and its audit row go down together or not at all.
  // An action that happened without evidence is the failure this ordering
  // exists to prevent, X7.
  let persisted: { id: string; auditHash: string } | null = null;
  if (ledger) {
    await ledger.saveApproval({
      id: approval as unknown as string, repId: repId,
      actionKind: "client_email", payloadHash: sha(note),
    });
    persisted = await ledger.saveNote({
      ...(req.captureBasis ? { captureBasis: req.captureBasis } : {}),
      ...(req.consentGivenBy ? { consentGivenBy: req.consentGivenBy } : {}),
      id: (stored as { id: string }).id, repId: repId, accountId: req.accountId,
      note: note as unknown as Record<string, unknown>,
      provenance: note.provenance as Record<string, string>,
      approvalId: approval as unknown as string, payloadHash: sha(note),
    });
  }
  // S6.2.2 and S6.1.5. The recap lands in the representative's own mailbox so
  // the evening ritual has something to review. Without an Entra registration
  // this refuses and says so; the note is still on screen and still copyable,
  // which is the difference between degraded and lost.
  const paste0 = noteForManualPaste(note);
  let mailbox: { id: string; webLink: string | null; sent: false } | { unavailable: string } =
    { unavailable: "Microsoft 365 non configure" };
  if (graphConfig() && who.token) {
    try {
      const recap = recapDraft(note.compte, paste0);
      mailbox = await createMailDraftInMailbox(who.token, { to: who.upn, ...recap });
    } catch (e) {
      // A mailbox that refuses is reported, never swallowed: a rep who is told
      // the draft is waiting and finds nothing stops trusting the whole loop.
      mailbox = { unavailable: e instanceof NoGraphConfigured ? e.message : (e as Error).message };
    }
  }

  // S6.2.3. Until the connector concludes the note reaches ProClient by hand,
  // so the text to paste travels with the response. The SharePoint holding
  // pattern records why the connector was not used, which is the part that
  // keeps the manager's visibility honest.
  // R15.1. The write back is attempted so its guard actually runs. S18.3
  // records ProClient's ingestion as unverified and R6.3 refuses the write
  // until the connector is accepted, so this refuses today, by design, and the
  // refusal is what routes the note to the manual paste below.
  let crm: { id: string; store: string } | { refused: string };
  try {
    crm = writeNote(note, approval as never, "unbuilt");
  } catch (e) {
    crm = { refused: (e as Error).message };
  }

  const paste = noteForManualPaste(note);
  const holding = fallbackToSharePoint(note, "ProClient write back connector not yet accepted, S6.2.3");

  return {
    status: "drafted" as const, note, stored, draft, approval, audit,
    report: grounding, persisted, extractedBy, references,
    manualPaste: paste, holding, mailbox, crm,
  };
}

/**
 * The supporting voice actions, S6.4.1. Six handlers and no seventh path.
 *
 * Three of the six returned `{ queued: true }` and a fourth created a task when
 * the rep asked for an appointment, so of the six the specification lists only
 * task capture did what it said. A voice action that reports success and does
 * nothing is worse than one that refuses, because the rep stops thinking about
 * it.
 */
export async function voiceAction(who: RepIdentity, utterance: string, today = new Date()) {
  const repId = who.repId;
  assertActive(repId);
  assertNoCommitment(utterance);                              // R6.4
  const intent = routeIntent(utterance);                      // R12.1

  // Task and appointment both take a French delay, and the parser already
  // handles numerals written as words.
  const when = () => {
    const m = /dans [^,.]+|jeudi|vendredi|lundi|mardi|mercredi|samedi|fin de semaine/i.exec(utterance);
    if (!m) return today;
    try { return inferFrenchDueDate(m[0], today); } catch { return today; }
  };

  if (intent === "appointment") {
    // R10.2. An appointment is a calendar entry, not a task. This branch fell
    // through to createTask, so "prends un rendez vous jeudi" put a to do in a
    // list and left the calendar empty.
    return { intent, action: createAppointment(repId, { subject: utterance.trim(), startsAt: when() }) };
  }
  if (intent === "task") {
    return { intent, action: createTask(repId, { title: utterance.trim(), dueAt: when() }) };
  }
  if (intent === "service_memo") {
    // R7.3. The memo is built, approved, and handed to the outbound service,
    // which refuses any payload whose approval does not bind to it. It used to
    // stop at the envelope, so the one control on that path never ran.
    const memo = buildServiceMemo(utterance, repId);
    const approvalId = issueApproval(repId, memo as never);
    try {
      const sent = execute({ ...(memo as object), approvalId } as never);
      return { intent, action: memo, outbound: sent, requiresApproval: true };
    } catch (e) {
      // A memo that cannot be bound to its approval is not sent, and the rep is
      // told rather than left believing customer service has it.
      return { intent, action: memo, outbound: { refused: (e as Error).message } };
    }
  }
  if (intent === "manager_message") {
    // S6.4.1. It goes to the manager, and like every outbound action it waits
    // for the approval gate, S5.5: the payload is built against an approval or
    // the domain refuses it.
    const manager = process.env["MANAGER_ADDRESS"]?.trim();
    if (!manager) {
      // Not lost. S6.4.1 says an unresolvable request becomes a task, and an
      // unaddressable one is the same problem from the rep's side.
      return { intent, action: fallbackToTask(utterance), unaddressed: "no manager configured" };
    }
    const approval = issueApproval(repId, { kind: "manager_message", payload: { body: utterance } } as never);
    return {
      intent,
      action: messageToManager(repId, manager, utterance.trim(), approval as unknown as string),
      requiresApproval: true,
    };
  }
  if (intent === "client_email") {
    // A draft, never a send. The recipient is not guessed: an email the rep
    // dictated in a car needs them to say who it is for before it is addressed.
    const draft = createMailDraft(repId, {
      to: who.upn, body: `A envoyer au client: ${utterance.trim()}`,
    });
    return { intent, action: { ...draft, requiresRecipient: true, requiresApproval: true } };
  }
  if (intent === "order_status") {
    // R9.2. The rep's own portfolio, from the system of record, with the state
    // each order is in. It returned { queued: true }, which answers nothing.
    const ledger = openLedger();
    // R6.2 reads through the ProClient boundary, which refuses a write while
    // the connector is unaccepted. Reading the rows and filtering them here
    // would have gone around the guard that exists to make that impossible.
    const rows = ledger ? await ledger.ordersFor(repId) : [];
    const readable = fetchOrders(repId, rows);
    const mine = portfolioOrderStatus(repId, readable);
    return {
      intent,
      action: {
        orders: mine,
        // S4.4 forbids the assistant committing on delivery, so the state is
        // reported as the system holds it and nothing is promised about it.
        note: mine.length === 0
          ? "Aucune commande en cours dans votre portefeuille."
          : `${mine.length} commande(s) en cours.`,
      },
    };
  }
  // S6.4.1. Unresolvable requests never dead end.
  return { intent, action: fallbackToTask(utterance) };
}

/** R3.4. Recorded in memory for the running process and in the ledger for good. */
export async function decideInjection(
  who: RepIdentity, prospectId: string, decision: "accepted" | "declined", reason?: unknown,
  declineReason?: string,
) {
  const repId = who.repId;
  assertActive(repId);
  // S6.1.4. "one tap declines with an optional reason that improves targeting."
  // The domain refuses a blank reason that was offered, which is the difference
  // between not giving one and giving an empty one.
  onInjectionDecision(prospectId, decision === "accepted" ? "accept" : "decline",
    declineReason === undefined ? undefined : declineReason);
  const inMemory = recordInjectionOutcome(repId, prospectId, decision);
  const ledger = openLedger();
  if (!ledger) return { ...inMemory, persisted: false };
  const saved = await ledger.saveInjectionDecision({
    repId, prospectId, decision,
    reason: declineReason ? { ...(reason as object ?? {}), declineReason } : reason,
  });
  return { ...inMemory, persisted: true, recorded: saved.recorded };
}

export { recordInjectionOutcome };
