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
import { useState, type ReactElement } from "react";
import type { TurnState } from "../features/voice/turnMachine.js";
import { t } from "./copy.js";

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
  /** S6.2.3. The note as it is pasted into ProClient by hand. */
  manualPaste?: string;
  /** Whether the reasoning layer or the pattern fallback produced this. */
  extractedBy?: "reasoning" | "patterns";
  /** Where the recap draft went, or why it did not, S6.2.2. */
  mailbox?: { id: string; webLink: string | null } | { unavailable: string };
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
  basis: "after-visit" | "during-with-consent";
  consentGivenBy: string;
  onBasis: (b: "after-visit" | "during-with-consent") => void;
  onConsentGivenBy: (who: string) => void;
  onTap: () => void;
  onText: (t: string) => void;
  onSubmit: () => void;
  /** S6.4.2, latency instrumented end to end and shown rather than discarded. */
  latencyMs: number | null;
  /** R37.1. The measured level, so the screen can say why it switched. */
  noiseDb: number;
}

const LABEL: Record<TurnState, string> = {
  idle: t.tapToDictate, listening: t.listening, thinking: t.thinking,
  speaking: "…", confirm: t.confirm,
};

const INTEREST = t.interest;

/** The screen showed an ISO date beside a paste that showed a French one. */
const frDate = (iso: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso ?? "").trim());
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
};

/**
 * R4.4. The grounding verdict, on the face of the screen.
 *
 * The refusal names the terms it could not support. A rep who is told only that
 * something failed will re dictate the same sentence; a rep who is told which
 * word was not recognised will correct it.
 */
/** Hands the note over. Falls back to selecting it when the clipboard is denied. */
function CopyForCrm({ text }: { text: string }): ReactElement {
  const [done, setDone] = useState(false);
  return (
    <div className="paste">
      <button className="tap accept" onClick={() => {
        void navigator.clipboard?.writeText(text)
          .then(() => setDone(true))
          .catch(() => setDone(false));
      }}>{t.copyForCrm}</button>
      <p className="hint">{done ? t.copied : t.copyHint}</p>
      {/* Shown so the rep can select it by hand if the clipboard is refused,
          which a locked down handset will do. */}
      <textarea className="paste-text" readOnly rows={12} value={text} />
    </div>
  );
}

function Verdict({ result }: { result: DebriefResult }): ReactElement {
  if (result.status === "ungrounded") {
    return (
      <section className="verdict refused">
        <h2>{t.notStored}</h2>
        <p>{t.ungroundedLead}</p>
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
        <p><span className="k">{t.ranges}</span> {n.gammesEtProduitsDiscutes.join(", ")}</p>
      ) : null}
      {n.objectionsSoulevees.length > 0 ? (
        <p><span className="k">{t.objections}</span> {n.objectionsSoulevees.join(", ")}</p>
      ) : null}
      {n.interlocuteurEtFonction
        ? <p><span className="k">{t.contact}</span> {n.interlocuteurEtFonction}</p> : null}
      {n.intelligenceConcurrentielle
        ? <p><span className="k">{t.competitor}</span> {n.intelligenceConcurrentielle}</p> : null}
      {n.prochaineActionEtDate
        ? <p><span className="k">{t.next}</span> {n.prochaineActionEtDate.action}, {frDate(n.prochaineActionEtDate.dueAt)}</p>
        : null}
      {/* Provenance is shown, not stored quietly: R4.6 says every field names
          where it came from, and the rep is the one who can spot a wrong one. */}
      <details className="prov">
        <summary>{t.provenance}</summary>
        <ul>{Object.entries(n.provenance).map(([k, v]) => <li key={k}><span className="k">{k}</span> {v}</li>)}</ul>
      </details>
      <p className="draft-note">{t.draftPrepared}</p>
      {/* S6.1.5. The evening ritual reviews what is in the mailbox, so the rep
          is told whether anything got there rather than left to assume. */}
      {result.mailbox && "id" in result.mailbox ? (
        <p className="mailbox ok">
          {t.draftInMailbox}
          {result.mailbox.webLink
            ? <> <a href={result.mailbox.webLink} target="_blank" rel="noreferrer">Outlook</a></>
            : null}
        </p>
      ) : result.mailbox && "unavailable" in result.mailbox ? (
        <p className="mailbox off">{t.draftUnavailable} {result.mailbox.unavailable}</p>
      ) : null}

      {/* S6.2.3. The only route to the CRM until the connector concludes, so
          it is a button on the note rather than a menu somewhere. */}
      {result.manualPaste ? <CopyForCrm text={result.manualPaste} /> : null}
      {result.extractedBy === "patterns"
        ? <p className="degraded">{t.extractedByPatterns}</p> : null}
    </section>
  );
}

export function Visit(
  { state, partial, inputMode, account, result, pending, voiceNote, canRecord,
    basis, consentGivenBy, latencyMs, noiseDb, onBasis, onConsentGivenBy, onTap, onText, onSubmit }: VisitProps,
): ReactElement {
  const heading = account ? t.visitTitleFor(account.name) : t.visitTitle;

  // R37.1. Above the noise floor voice is not offered at all, S11.3: offering
  // an input that cannot work is how a tool gets abandoned in week two.
  if (inputMode === "text") {
    return (
      <main className="visit">
        <h1>{heading}</h1>
        <p className="sub">{t.tooNoisy}</p>
        <p className="latency">{t.noisyRoom(noiseDb)}</p>
        <textarea className="fallback" rows={8} value={partial}
          onChange={(e) => onText(e.target.value)} />
        <button className="tap accept" disabled={pending || !partial.trim()} onClick={onSubmit}>
          {pending ? t.saving : t.save}
        </button>
        {result ? <Verdict result={result} /> : null}
      </main>
    );
  }
  return (
    <main className="visit">
      <h1>{heading}</h1>
      {/* S6.2.1. Dictating after the visit captures only the representative.
          Dictating during it captures the counterpart, and their consent is the
          lawful basis for that, so it is asked before the microphone opens and
          not offered as a setting buried somewhere. */}
      <fieldset className="basis">
        <legend>{t.whenRecording}</legend>
        <label className={basis === "after-visit" ? "on" : ""}>
          <input type="radio" name="basis" checked={basis === "after-visit"}
            onChange={() => onBasis("after-visit")} />
          <span><strong>{t.afterVisit}</strong><em>{t.afterVisitHint}</em></span>
        </label>
        <label className={basis === "during-with-consent" ? "on" : ""}>
          <input type="radio" name="basis" checked={basis === "during-with-consent"}
            onChange={() => onBasis("during-with-consent")} />
          <span><strong>{t.duringVisit}</strong><em>{t.duringVisitHint}</em></span>
        </label>
        {basis === "during-with-consent" ? (
          <div className="consent">
            <label htmlFor="consent-who">{t.consentWho}</label>
            <input id="consent-who" type="text" value={consentGivenBy}
              placeholder={t.consentPlaceholder}
              onChange={(e) => onConsentGivenBy(e.target.value)} />
            {consentGivenBy.trim()
              ? <p className="consent-ok">{t.consentRecorded(consentGivenBy.trim())}</p> : null}
          </div>
        ) : null}
      </fieldset>

      <button className={`talk ${state}`} onClick={onTap} aria-live="polite"
        disabled={!canRecord || (basis === "during-with-consent" && !consentGivenBy.trim())}>
        {state === "listening" ? t.tapToFinish : LABEL[state]}
      </button>
      {voiceNote ? <p className="voice-note">{voiceNote}</p> : null}
      {/* Shown because R38 sets a latency budget and a budget nobody can see is
          a budget nobody keeps. */}
      {latencyMs !== null ? <p className="latency">{t.transcribedIn(latencyMs)}</p> : null}
      <textarea className="partial-edit" rows={4} value={partial}
        placeholder={t.dictatePlaceholder}
        onChange={(e) => onText(e.target.value)} />
      <button className="tap accept" disabled={pending || !partial.trim()} onClick={onSubmit}>
        {pending ? t.saving : t.save}
      </button>
      {result ? <Verdict result={result} /> : null}
    </main>
  );
}
