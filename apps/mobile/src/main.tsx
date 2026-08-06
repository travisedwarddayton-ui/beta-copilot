/**
 * The application entry.
 *
 * Two tabs and no fifth, S11.3: the plan and the visit. New actions are reached
 * conversationally rather than by growing the navigation, which is the rule
 * that stops this becoming a menu.
 */
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import { Plan, type DayPlan } from "./ui/Plan.js";
import { Visit, type DebriefResult } from "./ui/Visit.js";
import { installFrenchLocale } from "./platform/i18n/index.js";
import { reduceTurn, type TurnState } from "./features/voice/turnMachine.js";
import { selectInputMode } from "./features/voice/capture.js";
import { startRecording, canRecord, type RecorderHandle } from "./features/voice/recorder.js";
import { useRef } from "react";
import "./ui/styles.css";

// Same origin by default, because the image serves the interface and the API
// together. A baked in host meant the container shipped a bundle that called
// the developer's machine, so the app loaded and then showed an empty day.
// The dev server sets VITE_API, since there the two are on different ports.
const API = import.meta.env["VITE_API"] ?? "";

/**
 * The bearer token, obtained once and sent on every call.
 *
 * The handset used to name its own representative in each request body, which
 * meant the server took the caller's word for who they were. Identity now comes
 * from the token and the body carries none, so a request that tries to name
 * somebody is refused rather than honoured.
 *
 * In a deployment this comes from the identity provider's redirect. Locally it
 * comes from the development endpoint, which only exists when it is switched on
 * deliberately.
 */
let token: string | null = null;

async function authorised(): Promise<Record<string, string>> {
  if (!token) {
    const r = await fetch(`${API}/dev-login`, { method: "POST" });
    if (!r.ok) throw new Error("Session expiree, reconnectez vous");
    token = (await r.json()).token as string;
  }
  return { "content-type": "application/json", authorization: `Bearer ${token}` };
}

/** ISO 8601 week, which is what R2.4 keys a plan on. */
function isoWeekOf(d: Date): string {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const jan1 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t.getTime() - jan1.getTime()) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function App() {
  const [tab, setTab] = useState<"plan" | "visit">("plan");
  const [plan, setPlan] = useState<DayPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [turn, setTurn] = useState<TurnState>("idle");
  const [partial, setPartial] = useState("");
  const [noiseDb] = useState(45);
  // The visit is always a visit to somebody. Selecting a stop on the plan is
  // what sets it, so the account on the note comes from the book rather than
  // from whatever the transcript happened to contain, R4.6.
  const [account, setAccount] = useState<{ id: string; name: string } | null>(null);
  const [result, setResult] = useState<DebriefResult | null>(null);
  const [pending, setPending] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const recorder = useRef<RecorderHandle | null>(null);

  /**
   * Tap to talk, S6.4.2. The first tap records, the second stops and waits for
   * the text. The turn machine holds the state so a re render cannot lose a
   * turn that is already in progress.
   */
  async function toggleDictation() {
    if (recorder.current) {
      const r = recorder.current;
      recorder.current = null;
      setTurn((t) => reduceTurn(t, "TAP"));
      await r.stop();
      setTurn("idle");
      return;
    }
    setVoiceNote(null);
    const headers = await authorised().catch(() => null);
    const handle = await startRecording(API, {
      onText: (t) => setPartial((cur) => (cur ? `${cur} ${t}` : t)),
      // A failure is told to the rep in French and the typed path stays open,
      // which is the same fallback R37.1 opens for a noisy workshop.
      onFailure: (_kind, message) => setVoiceNote(message),
    }, headers?.["authorization"]);
    if (handle) { recorder.current = handle; setTurn((t) => reduceTurn(t, "TAP")); }
  }

  /** UC2. Extraction, then the grounding gate, then a draft or a refusal. */
  function submitDebrief() {
    if (!account || !partial.trim()) return;
    setPending(true); setResult(null);
    setTurn((t) => reduceTurn(t, "TAP"));
    authorised()
      .then((headers) => fetch(`${API}/debrief`, {
        method: "POST", headers,
        body: JSON.stringify({
          accountId: account.id, accountName: account.name, transcript: partial,
        }),
      }))
      .then((r) => r.json())
      .then((d) => setResult(d?.refused ? null : d))
      .catch(() => setResult(null))
      .finally(() => { setPending(false); setTurn("idle"); });
  }

  useEffect(() => { installFrenchLocale(); }, []);

  useEffect(() => {
    // The client asks for its own day and nothing more. It carried a literal
    // book here, which meant the screen could show a plan the server had never
    // agreed to, and the field names had already drifted from the domain's.
    authorised()
      .then((headers) => fetch(`${API}/plan`, {
        method: "POST", headers,
        body: JSON.stringify({ isoWeek: isoWeekOf(new Date()) }),
      }))
      .then((r) => (r.ok ? r.json() : r.json().then((e) => Promise.reject(e))))
      .then((d) => setPlan({
        date: d.date,
        slackMinutes: d.slackMinutes,
        // Order is the tour, so the stops render in the sequence the day is
        // driven in rather than in the order cadence happened to rank them.
        stops: (d.order ?? []).map((i: number) => d.stops[i]).filter(Boolean)
          .map((s: { id: string; name?: string }) => ({
            id: s.id, name: s.name ?? s.id, reason: "cadence",
          })),
        injected: (d.injected ?? []).map(
          (x: { id: string; name?: string; reason: unknown }) =>
            ({ id: x.id, name: x.name ?? x.id, reason: x.reason }),
        ),
      }))
      .then(() => undefined)
      .catch((e) => { setError(e?.refused ?? "Plan indisponible"); setPlan(null); });
  }, []);

  return (
    <>
      {tab === "plan"
        ? plan
          ? <Plan
              plan={plan}
              onOpen={(id, name) => { setAccount({ id, name }); setResult(null); setPartial(""); setTab("visit"); }}
              onDecision={(id, decision) => {
                // R3.4. The decision is recorded, because adoption is measured
                // on the ratio and a decision that is not sent is not measured.
                void authorised()
                  .then((headers) => fetch(`${API}/injection`, {
                    method: "POST", headers,
                    body: JSON.stringify({ prospectId: id, decision }),
                  }))
                  .catch(() => undefined);
                setPlan((cur) => cur ? { ...cur, injected: cur.injected.filter((x) => x.id !== id) } : cur);
              }}
              onRefuse={(id) => setPlan((cur) =>
                cur ? { ...cur, stops: cur.stops.filter((x) => x.id !== id) } : cur)}
            />
          : <main className="plan">
              <h1>Ma journee</h1>
              {/* A refusal is shown, not swallowed. The rep needs to know the
                  difference between a slow plan and no plan. */}
              <p className="sub">{error ?? "Chargement"}</p>
            </main>
        : <Visit
            state={turn}
            partial={partial}
            inputMode={selectInputMode(noiseDb, true)}
            account={account}
            result={result}
            pending={pending}
            voiceNote={voiceNote}
            canRecord={canRecord()}
            onTap={() => { setResult(null); void toggleDictation(); }}
            onText={setPartial}
            onSubmit={submitDebrief}
          />}
      {/* Two tabs. No fifth bottom tab, S11.3. */}
      <nav className="tabs">
        <button className={tab === "plan" ? "on" : ""} onClick={() => setTab("plan")}>Plan</button>
        <button className={tab === "visit" ? "on" : ""} onClick={() => setTab("visit")}>Visite</button>
      </nav>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
