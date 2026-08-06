/**
 * The day, as the representative sees it.
 *
 * An itinerary, not a list. The previous version rendered identical cards
 * carrying one generic sentence each, which told a rep nothing they did not
 * already know: it named the accounts and left the order, the timing and the
 * reasoning to them. A plan that has to be re planned in the car is not a plan.
 *
 * So the spine of this screen is time. Each stop shows when it is reached, what
 * the drive cost, and why it is in the day at all, said specifically: "trois
 * visites de retard" rather than "due selon la cadence du segment".
 *
 * Mobility first, S11.3: one hand, a phone, a car park, sunlight. Targets are
 * at least 44px, the type is large, contrast is high, and on a wide screen the
 * column stays a column instead of stretching to the window.
 *
 * Specification: R3.3, R3.6, R35.1. Evidence: S6.1.1, S6.1.4, S11.3.
 */
import { Fragment, useState, type ReactElement } from "react";
import { t, locale } from "./copy.js";
import { directionsTo, directionsForDay, type Geo } from "../features/plan/navigation.js";

/** What R3.6 requires the rep be told, as the domain returns it. */
export interface InjectionReason { segment: string; distanceKm: number; signal?: string }

export interface Stop {
  id: string;
  name: string;
  reason: string | InjectionReason;
  klass?: "A" | "B" | "C";
  visitsYtd?: number;
  visitsRequired?: number;
  visitsBehind?: number;
  seq?: number;
  arriveMinutes?: number;
  departMinutes?: number;
  legMinutes?: number;
  legKm?: number;
  detourMinutes?: number;
  slackAfterMinutes?: number;
  fixedAt?: string;
  geo?: Geo;
  /** Where the row came from: "demo" is marked on the card. */
  source?: string;
}

export interface Addable { id: string; name: string; klass?: "A" | "B" | "C"; visitsBehind?: number }

export interface DayPlan {
  date: string;
  /** S6.1.1, "add one". Accounts not already in the day, most overdue first. */
  available?: Addable[];
  /** Why the day is empty, when it is. "no data" and "nothing due" look the
   *  same on screen and need completely different actions from the rep. */
  empty?: "no-data" | "nothing-due";
  stops: Stop[];
  injected: Stop[];
  slackMinutes: number;
  travelMinutes?: number;
  schedule?: {
    startMinutes: number; endMinutes: number; returnMinutes: number;
    overrunMinutes: number; fromCurrentPosition?: boolean;
  };
  origin?: Geo | null;
}

export interface PlanProps {
  plan: DayPlan;
  /** Opens the visit for a stop. The account travels with it, so the note is
   *  grounded on the book's name rather than on whatever was dictated, R4.6. */
  onOpen: (id: string, name: string) => void;
  onDecision: (stopId: string, decision: "accept" | "decline", reason?: string) => void;
  onRefuse: (stopId: string) => void;
  /** S6.1.1. Refuse a stop, move an appointment, add one. Only the first
   *  existed, and only on the screen: a refused stop came back on reload. */
  onMove: (stopId: string, toIndex: number) => void;
  onAdd: (accountId: string) => void;
  /** R10.2. Outlook is the calendar of record, so the day goes there. */
  onSync: () => void;
  syncNote?: string | null;
  busy?: boolean;
}

// Formatting follows the reader, not the product. These were hardcoded French,
// so the English view showed "7,5 km" and "08h11", which is the sort of detail
// that makes a translated screen read as a translation.
const clock = (m?: number) => {
  if (m === undefined) return "";
  const h = String(Math.floor(m / 60) % 24).padStart(2, "0");
  const min = String(Math.round(m % 60)).padStart(2, "0");
  return locale === "fr" ? `${h}h${min}` : `${h}:${min}`;
};

const duration = (m: number) =>
  m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : `${m} min`;

const km = (v: number) =>
  `${locale === "fr" ? v.toFixed(1).replace(".", ",") : v.toFixed(1)} km`;

/**
 * Demonstration rows are marked, not disguised, and not shouted.
 *
 * The marker used to be a prefix on the name, which meant the extract had to
 * deface the business to say where it came from and every card began with the
 * same four capitals. Each row now carries its source from the database, so
 * the chip is a fact about the row rather than a convention in the string.
 */
function Named({ name, source }: { name: string; source?: string }): ReactElement {
  return (
    <span>
      {name}
      {source === "demo" ? <span className="seed" title={t.demoTitle}>{t.demo}</span> : null}
    </span>
  );
}

/**
 * Why this account, said in visits.
 *
 * "Visite due selon la cadence du segment" appeared on every card and so
 * distinguished none of them. A rep decides what to drop by comparing how far
 * behind each account is, which means the number belongs on the card.
 */
function cadenceText(stop: Stop): string {
  const behind = stop.visitsBehind ?? 0;
  if (behind >= 2) return t.behind(behind);
  if (behind === 1) return t.behindOne;
  if (stop.visitsRequired !== undefined) return t.visitsOf(stop.visitsYtd ?? 0, stop.visitsRequired);
  return t.plannedVisit;
}

function reasonText(reason: Stop["reason"]): string {
  if (typeof reason !== "string") {
    return reason.distanceKm < 1
      ? t.segmentOnRoute(reason.segment)
      : t.segmentOffRoute(reason.segment, km(reason.distanceKm));
  }
  return reason === "cadence" ? "" : reason;
}

/** The drive between two stops, drawn as the connector rather than as a field. */
function Leg({ minutes, distance }: { minutes: number; distance: number }): ReactElement | null {
  if (!minutes && !distance) return null;
  return (
    <li className="leg">
      <span className="leg-rail" aria-hidden="true" />
      <span className="leg-text">{minutes} min{distance ? ` · ${km(distance)}` : ""}</span>
    </li>
  );
}

function StopCard(
  { stop, previous, index, count, onOpen, onRefuse, onMove, busy }:
  { stop: Stop; previous?: Geo; index: number; count: number;
    onOpen: PlanProps["onOpen"]; onRefuse: (id: string) => void;
    onMove: PlanProps["onMove"]; busy?: boolean },
): ReactElement {
  const urgent = (stop.visitsBehind ?? 0) >= 2;
  return (
    <li className="stop">
      <div className="stop-time">
        <span className="stop-seq">{stop.seq}</span>
        <time>{clock(stop.arriveMinutes)}</time>
      </div>

      <div className="stop-body">
        <button className="stop-name" onClick={() => onOpen(stop.id, stop.name)}>
          <Named name={stop.name} source={stop.source} />
          {stop.klass ? <span className={`klass klass-${stop.klass}`}>{stop.klass}</span> : null}
        </button>

        <p className={`reason${urgent ? " urgent" : ""}`}>{cadenceText(stop)}</p>

        <div className="stop-foot">
          {stop.fixedAt
            ? <span className="fixed">{t.fixedAt(stop.fixedAt)}</span>
            : stop.departMinutes
              ? <span className="until">{t.until(clock(stop.departMinutes))}</span>
              : null}
          {/* S6.1.1, "move an appointment". Chevrons rather than dragging:
              a rep reorders a day one handed in a car park, and a long press
              drag is the one gesture that cannot be done there. */}
          <span className="reorder">
            <button className="chev" aria-label={t.moveUp} disabled={busy || index === 0}
              onClick={() => onMove(stop.id, index - 1)}>↑</button>
            <button className="chev" aria-label={t.moveDown} disabled={busy || index === count - 1}
              onClick={() => onMove(stop.id, index + 1)}>↓</button>
          </span>

          {/* Grouped, so the two actions wrap together instead of the second
              one dropping to a line of its own on a narrow card. */}
          <span className="foot-actions">
            {/* Hands off to the map the rep already drives with, from the
                previous stop rather than from wherever they are standing. */}
            {stop.geo ? (
              <a className="nav" href={directionsTo(stop.geo, previous, stop.name)}
                 target="_blank" rel="noreferrer">{t.navigate}</a>
            ) : null}
            {/* A fixed appointment is not refusable here: the customer set it, R36.1. */}
            {stop.fixedAt ? null : (
              <button className="ghost" disabled={busy}
                onClick={() => onRefuse(stop.id)}>{t.remove}</button>
            )}
          </span>
        </div>
      </div>
    </li>
  );
}

/**
 * R3.3. One tap to accept, one to decline, and the price on the card.
 *
 * The two buttons used to fill the width and read as equally weighted, which is
 * the wrong shape for a suggestion: accepting spends the rep's free time and
 * declining costs nothing. What accepting costs is now stated in minutes, along
 * with what would be left, because a detour with no price is not a decision.
 */
function InjectionCard(
  { stop, onDecision }: { stop: Stop; onDecision: PlanProps["onDecision"] },
): ReactElement {
  // S6.1.4. "one tap declines with an optional reason that improves targeting."
  // Optional means the rep can decline and move on: the reason appears after
  // the tap, never before it, so declining stays one tap.
  const [asking, setAsking] = useState(false);
  const [why, setWhy] = useState("");
  if (asking) {
    return (
      <li className="stop injected">
        <div className="stop-time"><span className="plus" aria-hidden="true">+</span></div>
        <div className="stop-body">
          <span className="stop-name static"><Named name={stop.name} source={stop.source} /></span>
          <label className="why-label" htmlFor={`why-${stop.id}`}>{t.whyDeclined}</label>
          <input id={`why-${stop.id}`} className="why" type="text" value={why} autoFocus
            placeholder={t.whyDeclinedHint} onChange={(e) => setWhy(e.target.value)} />
          <div className="tap-row">
            <button className="tap accept"
              onClick={() => onDecision(stop.id, "decline", why.trim() || undefined)}>
              {t.confirmDecline}
            </button>
            <button className="tap decline"
              onClick={() => onDecision(stop.id, "decline")}>{t.skip}</button>
          </div>
        </div>
      </li>
    );
  }
  return (
    <li className="stop injected">
      <div className="stop-time"><span className="plus" aria-hidden="true">+</span></div>
      <div className="stop-body">
        <span className="stop-name static"><Named name={stop.name} source={stop.source} /></span>
        <p className="reason">{reasonText(stop.reason)}</p>
        {stop.detourMinutes ? (
          <p className="cost">{t.costs(stop.detourMinutes, duration(stop.slackAfterMinutes ?? 0))}</p>
        ) : null}
        <div className="tap-row">
          <button className="tap accept" onClick={() => onDecision(stop.id, "accept")}>{t.add}</button>
          <button className="tap decline" onClick={() => setAsking(true)}>{t.noThanks}</button>
        </div>
      </div>
    </li>
  );
}

function AddStop({ available, onAdd, busy }: {
  available: Addable[]; onAdd: PlanProps["onAdd"]; busy?: boolean;
}): ReactElement | null {
  const [open, setOpen] = useState(false);
  if (available.length === 0) return null;
  if (!open) {
    return (
      <button className="add-stop" disabled={busy} onClick={() => setOpen(true)}>
        {t.addStop}
      </button>
    );
  }
  return (
    <section className="add-panel">
      <h2>{t.addStop}</h2>
      <p className="hint">{t.addStopHint}</p>
      <ul className="add-list">
        {available.map((a) => (
          <li key={a.id}>
            <button disabled={busy} onClick={() => { setOpen(false); onAdd(a.id); }}>
              <span>{a.name}</span>
              {a.klass ? <span className={`klass klass-${a.klass}`}>{a.klass}</span> : null}
              {a.visitsBehind && a.visitsBehind >= 1
                ? <em>{a.visitsBehind >= 2 ? t.behind(a.visitsBehind) : t.behindOne}</em> : null}
            </button>
          </li>
        ))}
      </ul>
      <button className="ghost" onClick={() => setOpen(false)}>{t.cancel}</button>
    </section>
  );
}

export function Plan(
  { plan, onOpen, onDecision, onRefuse, onMove, onAdd, onSync, syncNote, busy }: PlanProps,
): ReactElement {
  const sched = plan.schedule;
  const geos = plan.stops.map((s) => s.geo).filter((g): g is Geo => Boolean(g));
  const dayRoute = directionsForDay(geos, plan.origin ?? undefined);
  return (
    <main className="plan">
      <header className="day-head">
        <h1>{t.dayTitle}</h1>
        <p className="sub">
          {t.visits(plan.stops.length)}
          {sched ? ` · ${clock(sched.startMinutes)} ${t.toTime} ${clock(sched.endMinutes)}` : ""}
        </p>
        <dl className="day-stats">
          <div><dt>{t.free}</dt><dd>{duration(plan.slackMinutes)}</dd></div>
          {plan.travelMinutes !== undefined
            ? <div><dt>{t.drive}</dt><dd>{duration(plan.travelMinutes)}</dd></div> : null}
          {sched?.returnMinutes
            ? <div><dt>{t.ret}</dt><dd>{duration(sched.returnMinutes)}</dd></div> : null}
        </dl>
        {/* An overrun is the one thing worth interrupting the layout for. */}
        {sched && sched.overrunMinutes > 0 ? (
          <p className="overrun">{t.overrun(duration(sched.overrunMinutes))}</p>
        ) : null}

        {/* One tap to drive the whole day, in the order it was computed. */}
        {dayRoute ? (
          <a className="nav-day" href={dayRoute.url} target="_blank" rel="noreferrer">
            {t.navigateDay}
            {dayRoute.truncatedAfter !== null
              ? <span className="nav-note">{t.navigateTruncated(dayRoute.truncatedAfter + 1)}</span>
              : null}
          </a>
        ) : null}
        {sched && sched.fromCurrentPosition === false
          ? <p className="pos-note">{t.noPosition}</p> : null}
      </header>

      {plan.stops.length === 0 ? (
        <section className="empty">
          <h2>{plan.empty === "no-data" ? t.emptyNoData : t.emptyNothingDue}</h2>
          {plan.empty === "no-data" ? <p>{t.emptyNoDataHint}</p> : null}
        </section>
      ) : null}

      <ol className="stops">
        {plan.stops.map((s, i) => (
          <Fragment key={s.id}>
            <Leg minutes={s.legMinutes ?? 0} distance={s.legKm ?? 0} />
            <StopCard stop={s} previous={i > 0 ? plan.stops[i - 1]?.geo : plan.origin ?? undefined}
              index={i} count={plan.stops.length}
              onOpen={onOpen} onRefuse={onRefuse} onMove={onMove} busy={busy} />
          </Fragment>
        ))}
      </ol>

      <AddStop available={plan.available ?? []} onAdd={onAdd} busy={busy} />

      {/* R10.2 and S6.1.2. "The calendar of record is Outlook, not the app."
          So the day goes there, and what the rep changes there comes back. */}
      {plan.stops.length > 0 ? (
        <div className="sync">
          <button className="sync-btn" disabled={busy} onClick={onSync}>{t.syncOutlook}</button>
          {syncNote ? <p className="hint">{syncNote}</p> : null}
        </div>
      ) : null}

      {plan.injected.length > 0 ? (
        <section className="suggestions">
          <h2>{t.nearby}</h2>
          <p className="hint">{t.nearbyHint}</p>
          <ol className="stops">
            {plan.injected.map((s) => <InjectionCard key={s.id} stop={s} onDecision={onDecision} />)}
          </ol>
        </section>
      ) : null}
    </main>
  );
}

/** R3.6, the module map's declared signature: renderDay returns a ReactElement. */
export function renderDay(plan: DayPlan): ReactElement {
  return <Plan plan={plan} onOpen={() => undefined} onDecision={() => undefined}
    onRefuse={() => undefined} onMove={() => undefined} onAdd={() => undefined}
    onSync={() => undefined} />;
}
