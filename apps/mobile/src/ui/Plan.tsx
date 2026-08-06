/**
 * The day, as the representative sees it.
 *
 * Mobility first, S11.3: one hand, a phone, background noise, often in a moving
 * car. So the targets are large, the screen is single purpose, and every stop
 * shows the reason it is there. R3.6 is not decoration: without the reason, an
 * accepted injection measures politeness rather than adoption.
 *
 * Specification: R3.3, R3.6, R35.1. Evidence: S6.1.1, S6.1.4, S11.3.
 */
import type { ReactElement } from "react";

/** What R3.6 requires the rep be told, as the domain returns it. */
export interface InjectionReason { segment: string; distanceKm: number; signal?: string }

export interface Stop { id: string; name: string; reason: string | InjectionReason; fixedAt?: string }
export interface DayPlan { date: string; stops: Stop[]; injected: Stop[]; slackMinutes: number }

export interface PlanProps {
  plan: DayPlan;
  /** Opens the visit for a stop. The account travels with it, so the note is
   *  grounded on the book's name rather than on whatever was dictated, R4.6. */
  onOpen: (id: string, name: string) => void;
  onDecision: (stopId: string, decision: "accept" | "decline", reason?: string) => void;
  onRefuse: (stopId: string) => void;
}

/**
 * The reason, as a sentence.
 *
 * R3.6 asks for a reason on the card, and the domain returns the grounds it
 * actually ranked on: the segment and the detour. Rendering that object raw put
 * "[object Object]" in front of the rep, or in React's case took the screen
 * down. The sentence is assembled here rather than in the domain, because it is
 * a matter of French copy and the domain should not hold either language.
 */
function reasonText(reason: Stop["reason"]): string {
  if (typeof reason === "string") {
    return reason === "cadence" ? "Visite due selon la cadence du segment" : reason;
  }
  const detour = reason.distanceKm < 1
    ? "sur la route"
    : `a ${reason.distanceKm.toFixed(1)} km de la route`;
  return `Segment ${reason.segment}, ${detour}`;
}

/** R3.6. Each stop carries its reason on the face of the card. */
function StopCard(
  { stop, onOpen, onRefuse }:
  { stop: Stop; onOpen: PlanProps["onOpen"]; onRefuse: (id: string) => void },
): ReactElement {
  return (
    <li className="stop">
      <div className="stop-head">
        <button className="stop-name" onClick={() => onOpen(stop.id, stop.name)}>{stop.name}</button>
        {stop.fixedAt ? <span className="fixed">fixe a {stop.fixedAt}</span> : null}
      </div>
      <p className="reason">{reasonText(stop.reason)}</p>
      {/* A fixed appointment is not refusable from here: the customer set it, R36.1. */}
      {stop.fixedAt ? null : (
        <button className="tap" onClick={() => onRefuse(stop.id)}>Retirer</button>
      )}
    </li>
  );
}

/**
 * R3.3. One tap accept, one tap decline.
 *
 * Two buttons, nothing between them and the decision. A confirmation dialog
 * here would cost the representative a second tap in a car park, and the
 * decline reason is optional precisely so declining stays one tap.
 */
function InjectionCard({ stop, onDecision }: { stop: Stop; onDecision: PlanProps["onDecision"] }): ReactElement {
  return (
    <li className="stop injected">
      <div className="stop-head"><span className="stop-name">{stop.name}</span></div>
      <p className="reason">{reasonText(stop.reason)}</p>
      <div className="tap-row">
        <button className="tap accept" onClick={() => onDecision(stop.id, "accept")}>Accepter</button>
        <button className="tap decline" onClick={() => onDecision(stop.id, "decline")}>Decliner</button>
      </div>
    </li>
  );
}

export function Plan({ plan, onOpen, onDecision, onRefuse }: PlanProps): ReactElement {
  return (
    <main className="plan">
      <header>
        <h1>Ma journee</h1>
        <p className="sub">{plan.date}, {plan.stops.length} visites, {plan.slackMinutes} minutes libres</p>
      </header>

      <h2>Visites prevues</h2>
      <ul className="stops">
        {plan.stops.map((s) => <StopCard key={s.id} stop={s} onOpen={onOpen} onRefuse={onRefuse} />)}
      </ul>

      {plan.injected.length > 0 ? (
        <>
          <h2>Prospects proposes</h2>
          <ul className="stops">
            {plan.injected.map((s) => <InjectionCard key={s.id} stop={s} onDecision={onDecision} />)}
          </ul>
        </>
      ) : null}
    </main>
  );
}

/** R3.6, the module map's declared signature: renderDay returns a ReactElement. */
export function renderDay(plan: DayPlan): ReactElement {
  return <Plan plan={plan} onOpen={() => undefined} onDecision={() => undefined} onRefuse={() => undefined} />;
}
