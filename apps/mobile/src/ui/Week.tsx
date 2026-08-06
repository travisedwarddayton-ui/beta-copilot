/**
 * The week, S6.1.1: "a daily and weekly calendar of visits".
 *
 * The screen showed a morning. A representative plans a week, and the question
 * they are asking on a Monday is which accounts get seen and which slip, so the
 * accounts the week cannot reach are on this screen rather than hidden behind
 * the five tidy days. That number is the one that decides whether they ask for
 * help, and a weekly view that only shows what fits would hide it.
 *
 * A toggle inside the Plan tab, not a third tab: S11.3 says two tabs and no
 * fifth, and new views are reached without growing the navigation.
 */
import type { ReactElement } from "react";
import { t } from "./copy.js";

export interface WeekStop {
  id: string; name: string; klass?: "A" | "B" | "C"; visitsBehind?: number; source?: string;
}
export interface WeekDay {
  dayIndex: number; radiusKm: number; shortOfTarget: boolean; stops: WeekStop[];
}
export interface WeekPlan {
  isoWeek: string;
  days: WeekDay[];
  unplaced: WeekStop[];
  unplacedTotal: number;
  worstUnplacedDebt: number;
  empty?: string;
}

function Row({ s }: { s: WeekStop }): ReactElement {
  const demo = s.source === "demo";
  const name = s.name;
  return (
    <li className="week-stop">
      <span className="week-name">
        {name}
        {demo ? <span className="seed" title={t.demoTitle}>{t.demo}</span> : null}
      </span>
      {s.klass ? <span className={`klass klass-${s.klass}`}>{s.klass}</span> : null}
      {s.visitsBehind && s.visitsBehind >= 1
        ? <span className={`late${s.visitsBehind >= 2 ? " urgent" : ""}`}>{s.visitsBehind}</span>
        : null}
    </li>
  );
}

export function Week({ week }: { week: WeekPlan }): ReactElement {
  if (week.empty || week.days.length === 0) {
    return (
      <section className="empty"><h2>{t.weekEmpty}</h2></section>
    );
  }
  return (
    <section className="week">
      {week.days.map((d) => (
        <article key={d.dayIndex} className="week-day">
          <header>
            <h2>{t.dayNames[d.dayIndex] ?? `J${d.dayIndex + 1}`}</h2>
            <span className="week-meta">
              {t.visits(d.stops.length)}
              {d.radiusKm ? ` · ${d.radiusKm} km` : ""}
            </span>
          </header>
          <ul className="week-stops">{d.stops.map((s) => <Row key={s.id} s={s} />)}</ul>
        </article>
      ))}

      {/* The number a representative actually needs on a Monday. A weekly view
          that showed only what fits would hide exactly the thing that decides
          whether they ask for help. */}
      {week.unplacedTotal > 0 ? (
        <article className="week-day unreached">
          <header>
            <h2>{t.notReached(week.unplacedTotal, week.worstUnplacedDebt)}</h2>
          </header>
          <ul className="week-stops">{week.unplaced.slice(0, 8).map((s) => <Row key={s.id} s={s} />)}</ul>
        </article>
      ) : null}
    </section>
  );
}
