/**
 * The visit, captured by voice.
 *
 * Tap to talk, no wake word, S6.4.2. The button is the whole screen because the
 * representative is holding the phone in one hand, and the state comes from the
 * turn machine rather than from component state so a re-render cannot lose a
 * turn in progress.
 *
 * The screen also shows what came back, because R4.4 is only a control if the
 * representative can see it act. A note that failed grounding is shown as a
 * refusal naming the unsupported terms, not as a silent absence of a draft.
 *
 * Specification: C7.a, C7b.a, R4.1.a, R4.4.a, R37.1. Evidence: S6.4.2, S11.3.
 */
import type { ReactElement } from "react";
import type { TurnState } from "../features/voice/turnMachine.js";

/** What the debrief route returns, as the screen needs it. */
export interface VisitNoteView {
  compte: string;
  gammesEtProduitsDiscutes: string[];
  niveauDInteret: string;
  objectionsSoulevees: string[];
  interlocuteurEtFonction?: string;
  etapeDeLOpportunite?: string;
  intelligenceConcurrentielle?: string;
  prochaineActionEtDate?: { action: string; dueAt: string } | null;
  provenance: Record<string, string>;
}

export interface DebriefResult {
  status: "drafted" | "ungrounded";
  note: VisitNoteView;
  report: { ok: boolean; ungrounded: string[] };
}

export interface VisitProps {
  state: TurnState;
  partial: string;
  inputMode: "voice" | "text";
  account: { id: string; name: string } | null;
  result: DebriefResult | null;
  pending: boolean;
  /** Why dictation is unavailable, when it is. Shown, never swallowed. */
  voiceNote: string | null;
  canRecord: boolean;
  onTap: () => void;
  onText: (t: string) => void;
  onSubmit: () => void;
}

const LABEL: Record<TurnState, string> = {
  idle: "Appuyez pour dicter",
  listening: "Je vous ecoute",
  thinking: "Un instant",
  speaking: "…",
  confirm: "Confirmez",
};

const INTEREST: Record<string, string> = {
  eleve: "Interet eleve", moyen: "Interet moyen", faible: "Interet faible", inconnu: "Interet non exprime",
};

/**
 * R4.4. The grounding verdict, on the face of the screen.
 *
 * The refusal names the terms it could not support. A rep who is told only that
 * something failed will re dictate the same sentence; a rep who is told which
 * word was not recognised will correct it.
 */
function Verdict({ result }: { result: DebriefResult }): ReactElement {
  if (result.status === "ungrounded") {
    return (
      <section className="verdict refused">
        <h2>Compte rendu non enregistre</h2>
        <p>Ces termes ne correspondent a rien de connu, corrigez ou reformulez.</p>
        <ul>{result.report.ungrounded.map((u) => <li key={u}>{u}</li>)}</ul>
      </section>
    );
  }
  const n = result.note;
  return (
    <section className="verdict ok">
      <h2>{n.compte}</h2>
      <p className="interest">{INTEREST[n.niveauDInteret] ?? n.niveauDInteret}</p>
      {n.gammesEtProduitsDiscutes.length > 0 ? (
        <p><span className="k">Gammes</span> {n.gammesEtProduitsDiscutes.join(", ")}</p>
      ) : null}
      {n.objectionsSoulevees.length > 0 ? (
        <p><span className="k">Objections</span> {n.objectionsSoulevees.join(", ")}</p>
      ) : null}
      {n.interlocuteurEtFonction
        ? <p><span className="k">Interlocuteur</span> {n.interlocuteurEtFonction}</p> : null}
      {n.intelligenceConcurrentielle
        ? <p><span className="k">Concurrence</span> {n.intelligenceConcurrentielle}</p> : null}
      {n.prochaineActionEtDate
        ? <p><span className="k">Suite</span> {n.prochaineActionEtDate.action}, {n.prochaineActionEtDate.dueAt}</p>
        : null}
      {/* Provenance is shown, not stored quietly: R4.6 says every field names
          where it came from, and the rep is the one who can spot a wrong one. */}
      <details className="prov">
        <summary>Provenance</summary>
        <ul>{Object.entries(n.provenance).map(([k, v]) => <li key={k}><span className="k">{k}</span> {v}</li>)}</ul>
      </details>
      <p className="draft-note">Brouillon prepare. Rien ne part sans votre validation.</p>
    </section>
  );
}

export function Visit(
  { state, partial, inputMode, account, result, pending, voiceNote, canRecord, onTap, onText, onSubmit }: VisitProps,
): ReactElement {
  const heading = account ? `Compte rendu, ${account.name}` : "Compte rendu";

  // R37.1. Above the noise floor voice is not offered at all, S11.3: offering
  // an input that cannot work is how a tool gets abandoned in week two.
  if (inputMode === "text") {
    return (
      <main className="visit">
        <h1>{heading}</h1>
        <p className="sub">Trop de bruit pour la dictee, saisissez le compte rendu</p>
        <textarea className="fallback" rows={8} value={partial}
          onChange={(e) => onText(e.target.value)} />
        <button className="tap accept" disabled={pending || !partial.trim()} onClick={onSubmit}>
          {pending ? "Traitement" : "Enregistrer"}
        </button>
        {result ? <Verdict result={result} /> : null}
      </main>
    );
  }
  return (
    <main className="visit">
      <h1>{heading}</h1>
      <button className={`talk ${state}`} onClick={onTap} aria-live="polite"
        disabled={!canRecord}>{state === "listening" ? "Appuyez pour terminer" : LABEL[state]}</button>
      {voiceNote ? <p className="voice-note">{voiceNote}</p> : null}
      <textarea className="partial-edit" rows={4} value={partial}
        placeholder="Ce que vous dictez apparait ici"
        onChange={(e) => onText(e.target.value)} />
      <button className="tap accept" disabled={pending || !partial.trim()} onClick={onSubmit}>
        {pending ? "Traitement" : "Enregistrer"}
      </button>
      {result ? <Verdict result={result} /> : null}
    </main>
  );
}
