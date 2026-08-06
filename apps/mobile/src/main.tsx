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
import { Week, type WeekPlan } from "./ui/Week.js";
import { Visit, type DebriefResult } from "./ui/Visit.js";
import { installFrenchLocale } from "./platform/i18n/index.js";
import type { TurnState } from "./features/voice/turnMachine.js";
import { selectInputMode } from "./features/voice/capture.js";
import { startRecording, canRecord, type RecorderHandle } from "./features/voice/recorder.js";
import { currentPosition, type Geo } from "./features/plan/navigation.js";
import {
  cacheDay, cachedDay, enqueueCapture, drainQueue, online, queuedCaptures,
} from "./platform/offline/store.js";
import {
  turnState, dispatchTurn, resetTurn, subscribeTurn,
  measureAmbientNoise, ambientNoiseDb,
} from "./features/voice/turnStore.js";
import { t } from "./ui/copy.js";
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
    if (!r.ok) throw new Error(t.sessionExpired);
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
  const [origin, setOrigin] = useState<Geo | null>(null);
  const [busy, setBusy] = useState(false);
  // S6.1.1, "a daily and weekly calendar". A toggle rather than a third tab:
  // S11.3 says two tabs and no fifth.
  const [view, setView] = useState<"day" | "week">("day");
  const [week, setWeek] = useState<WeekPlan | null>(null);
  const [syncNote, setSyncNote] = useState<string | null>(null);

  /** R10.2. The day goes to Outlook, and what changed there comes back. */
  async function syncOutlook() {
    setBusy(true);
    try {
      const headers = await authorised();
      const r = await fetch(`${API}/plan/sync`, {
        method: "POST", headers, body: JSON.stringify({ isoWeek: isoWeekOf(new Date()) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setSyncNote(d.refused ?? t.syncUnavailable); return; }
      if (!d.synced) { setSyncNote(t.syncUnavailable); return; }
      const moved = (d.movedInOutlook ?? []).length;
      setSyncNote(moved > 0 ? t.outlookMoved(moved) : t.syncedOutlook(d.events ?? 0));
      // Outlook wins, so the day is reloaded from what it says.
      if (moved > 0 || (d.droppedInOutlook ?? []).length > 0) await requestPlan(origin);
    } catch { setSyncNote(t.syncUnavailable); }
    finally { setBusy(false); }
  }

  async function loadWeek() {
    setBusy(true);
    try {
      const headers = await authorised();
      const r = await fetch(`${API}/plan/week`, {
        method: "POST", headers, body: JSON.stringify({ isoWeek: isoWeekOf(new Date()) }),
      });
      if (r.ok) setWeek(await r.json());
    } catch { /* the day still works without the week */ }
    finally { setBusy(false); }
  }
  // C7. The machine lives outside React and the component subscribes, because
  // a re render must not be able to lose a turn already in progress.
  const [turn, setTurn] = useState<TurnState>(turnState());
  useEffect(() => subscribeTurn(setTurn), []);
  const [partial, setPartial] = useState("");
  // R37.1. Measured, not assumed. It was a hardcoded 45 dB, so the one
  // requirement that exists because reps work in noisy places could never fire.
  const [noiseDb, setNoiseDb] = useState(ambientNoiseDb());
  const [offline, setOffline] = useState(!online());
  const [queued, setQueued] = useState(0);
  const [stale, setStale] = useState<number | null>(null);
  // The visit is always a visit to somebody. Selecting a stop on the plan is
  // what sets it, so the account on the note comes from the book rather than
  // from whatever the transcript happened to contain, R4.6.
  const [account, setAccount] = useState<{ id: string; name: string } | null>(null);
  const [result, setResult] = useState<DebriefResult | null>(null);
  const [pending, setPending] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  // S6.2.1. After the visit by default: the safer of the two, and the one that
  // needs nobody else's permission.
  const [basis, setBasis] = useState<"after-visit" | "during-with-consent">("after-visit");
  const [consentGivenBy, setConsentGivenBy] = useState("");
  const [latency, setLatency] = useState<{ ms: number; phase: string } | null>(null);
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
      await r.stop();
      resetTurn();
      return;
    }
    setVoiceNote(null);
    const headers = await authorised().catch(() => null);
    const handle = await startRecording(API, {
      onText: (t) => setPartial((cur) => (cur ? `${cur} ${t}` : t)),
      // A failure is told to the rep in French and the typed path stays open,
      // which is the same fallback R37.1 opens for a noisy workshop.
      onFailure: (_kind, message) => setVoiceNote(message),
      // S6.4.2. The turn machine is driven by the capture, not by the button.
      // It drove only the label before, so the screen showed a state the
      // recorder was not in.
      onTurn: (event) => dispatchTurn(event),
      // Latency instrumented end to end. It was measured and discarded.
      onLatency: (ms, phase) => setLatency({ ms, phase }),
      // R4.2. What has been heard so far, while the rep is still speaking.
      onPartial: (text) => setPartial(text),
    }, {
      visitId: account ? `${account.id}:${new Date().toISOString().slice(0, 10)}` : "unassigned",
      basis,
      ...(basis === "during-with-consent" ? { consentGivenBy: consentGivenBy.trim() } : {}),
    }, headers?.["authorization"]);
    // The recorder reports TAP itself once it is actually capturing, so the
    // screen cannot say "listening" while the microphone is still opening.
    if (handle) recorder.current = handle;
  }

  /** UC2. Extraction, then the grounding gate, then a draft or a refusal. */
  function submitDebrief() {
    if (!account || !partial.trim()) return;
    setPending(true); setResult(null);
    if (!online()) {
      // X4.b. Nothing is lost. The note is queued under a key derived from its
      // content, so replaying it cannot create a second note.
      void enqueueCapture("/debrief", {
        accountId: account.id, accountName: account.name, transcript: partial,
        captureBasis: basis,
        ...(basis === "during-with-consent" ? { consentGivenBy: consentGivenBy.trim() } : {}),
      }).then(async () => {
        setQueued((await queuedCaptures()).length);
        setPending(false);
        setVoiceNote(t.queuedOffline);
      });
      return;
    }
    authorised()
      .then((headers) => fetch(`${API}/debrief`, {
        method: "POST", headers,
        body: JSON.stringify({
          accountId: account.id, accountName: account.name, transcript: partial,
          captureBasis: basis,
          ...(basis === "during-with-consent" ? { consentGivenBy: consentGivenBy.trim() } : {}),
        }),
      }))
      .then((r) => r.json())
      .then((d) => setResult(d?.refused ? null : d))
      .catch(() => setResult(null))
      .finally(() => { setPending(false); resetTurn(); });
  }

  useEffect(() => { installFrenchLocale(); }, []);

  // The sticky header takes its border only once something is under it, which
  // is the detail that separates a stuck header from one that always had a rule.
  useEffect(() => {
    const el = document.querySelector(".plan");
    if (!el) return;
    const onScroll = () => {
      const head = el.querySelector(".day-head");
      if (head) head.classList.toggle("stuck", el.scrollTop > 4);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [plan, view, tab]);

  // X4.a. Without this the day is cached and the application that would show it
  // cannot load, so a reload in a coverage hole gives the browser's error page.
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);

  // R37.1. Measure once at start up so the input mode is decided on the room
  // the representative is actually in.
  useEffect(() => { void measureAmbientNoise().then((db) => { if (db !== null) setNoiseDb(db); }); }, []);

  // X4. Reconnection is the event that drains the queue, so it is listened for
  // rather than polled.
  useEffect(() => {
    // Reconnecting drains the queue and asks for the day again, because the
    // banner said the plan was from an hour ago and it stayed saying that.
    const back = () => {
      setOffline(false);
      void drainNow().then(() => requestPlan(origin));
    };
    const gone = () => setOffline(true);
    window.addEventListener("online", back);
    window.addEventListener("offline", gone);
    void queuedCaptures().then((q) => setQueued(q.length));
    return () => {
      window.removeEventListener("online", back);
      window.removeEventListener("offline", gone);
    };
  }, [origin]);

  useEffect(() => {
    // The client asks for its own day and nothing more. It carried a literal
    // book here, which meant the screen could show a plan the server had never
    // agreed to, and the field names had already drifted from the domain's.
    // The position is asked for before the plan, because the plan is built
    // around it. A refusal is not an error: the day is planned without a
    // starting point and the screen says the morning drive is not counted.
    void (async () => {
      const pos = await currentPosition();
      const here = "geo" in pos ? pos.geo : null;
      setOrigin(here);
      await requestPlan(here);
    })();
  }, []);

  /**
   * S6.1.1. An edit goes to the server and the day comes back rebuilt, because
   * removing a stop from the middle changes every arrival after it. The old
   * refuse filtered the list on screen, so the change survived until reload.
   */
  async function editPlan(edit: Record<string, unknown>) {
    setBusy(true);
    try {
      const headers = await authorised();
      const r = await fetch(`${API}/plan/edit`, {
        method: "POST", headers,
        body: JSON.stringify({
          isoWeek: isoWeekOf(new Date()), edit,
          ...(origin ? { origin } : {}),
        }),
      });
      if (!r.ok) { setError((await r.json().catch(() => ({}))).refused ?? t.planUnavailable); return; }
      applyPlan(await r.json());
    } catch { setError(t.planUnavailable); }
    finally { setBusy(false); }
  }

  /**
   * X4.a. Cache the day as it arrives, and drain whatever was queued while
   * there was no signal. The cache is written on every successful plan so the
   * newest good day is the one available in a coverage hole.
   */
  async function afterPlan(d: Record<string, unknown>) {
    applyPlan(d);
    setStale(null);
    await cacheDay(isoWeekOf(new Date()), d);
    await drainNow();
  }

  async function drainNow() {
    if (!online()) return;
    const headers = await authorised().catch(() => null);
    if (!headers) return;
    const report = await drainQueue(async (item) => {
      const r = await fetch(`${API}${item.path}`, {
        method: "POST", headers, body: JSON.stringify(item.body),
      }).catch(() => null);
      if (!r) return { ok: false, permanent: false };
      // A refusal on the merits is dropped: retrying it forever would block
      // every capture queued behind it.
      return { ok: r.ok, permanent: r.status >= 400 && r.status < 500 && r.status !== 429 };
    }, { repId: "carlini", date: new Date().toISOString().slice(0, 10) });
    void report;
    setQueued((await queuedCaptures()).length);
  }

  function applyPlan(d: Record<string, unknown>) {
    const dd = d as never as {
      date: string; empty?: "no-data" | "nothing-due"; travelMinutes?: number;
      schedule?: never; order?: number[]; stops: Record<string, unknown>[];
      injected?: Record<string, unknown>[]; available?: never[]; slackMinutes: number;
    };
    setPlan({
      date: dd.date,
      ...(dd.empty ? { empty: dd.empty } : {}),
      travelMinutes: dd.travelMinutes,
      schedule: dd.schedule,
      available: dd.available,
      slackMinutes: dd.slackMinutes,
      stops: (dd.order ?? []).map((i) => dd.stops[i]).filter(Boolean)
        .map((x) => ({ ...(x as object), reason: "cadence" })) as never,
      injected: (dd.injected ?? []).map((x) => ({ ...x, name: x["name"] ?? x["id"] })) as never,
    });
  }

  async function requestPlan(here: Geo | null) {
    try {
      const headers = await authorised();
      const r = await fetch(`${API}/plan`, {
        method: "POST", headers,
        body: JSON.stringify({
          isoWeek: isoWeekOf(new Date()),
          ...(here ? { origin: here } : {}),
        }),
      });
      if (!r.ok) {
        setError((await r.json().catch(() => ({}))).refused ?? t.planUnavailable);
        setPlan(null);
        return;
      }
      // The same mapping as an edit uses. Two copies of it drifted, and the
      // list of accounts a rep can add reached the screen from one and not the
      // other, so the add affordance vanished after the first load.
      await afterPlan(await r.json());
    } catch (e) {
      // X4.a. No connection is not no plan: yesterday's route is still a route,
      // and the screen says how old it is so the rep can judge it.
      const cached = await cachedDay(isoWeekOf(new Date()));
      if (cached) {
        applyPlan(cached.plan as Record<string, unknown>);
        setStale(cached.cachedAt);
        setError(null);
        return;
      }
      setError((e as { refused?: string })?.refused ?? t.planUnavailable);
      setPlan(null);
    }
  }


  return (
    <>
      {/* X4. Offline is a state the representative can see, and what is waiting
          to send is counted, because a note that says nothing is a note the rep
          assumes was delivered. */}
      {offline || queued > 0 || stale !== null ? (
        <div className={`net${offline ? " off" : ""}`}>
          {offline ? <span>{t.offline}</span> : null}
          {stale !== null
            ? <span>{t.showingCached(new Date(stale).toLocaleTimeString())}</span> : null}
          {queued > 0 ? <span>{t.queuedCount(queued)}</span> : null}
        </div>
      ) : null}

      {tab === "plan" ? (
        <div className="view-switch">
          <button className={view === "day" ? "on" : ""}
            onClick={() => setView("day")}>{t.viewDay}</button>
          <button className={view === "week" ? "on" : ""}
            onClick={() => { setView("week"); if (!week) void loadWeek(); }}>{t.viewWeek}</button>
        </div>
      ) : null}

      {tab === "plan"
        ? view === "week"
          ? week
            ? <main className="plan"><Week week={week} /></main>
            : <main className="plan"><p className="sub">{t.loading}</p></main>
          : plan
          ? <Plan
              plan={{ ...plan, origin }}
              onOpen={(id, name) => { setAccount({ id, name }); setResult(null); setPartial(""); setTab("visit"); }}
              onDecision={(id, decision, why) => {
                // R3.4. The decision is recorded, because adoption is measured
                // on the ratio and a decision that is not sent is not measured.
                void authorised()
                  .then((headers) => fetch(`${API}/injection`, {
                    method: "POST", headers,
                    body: JSON.stringify({ prospectId: id, decision,
                    ...(why ? { declineReason: why } : {}) }),
                  }))
                  .catch(() => undefined);
                setPlan((cur) => cur ? { ...cur, injected: cur.injected.filter((x) => x.id !== id) } : cur);
              }}
              onRefuse={(id) => { void editPlan({ kind: "refuse", stopId: id }); }}
              onMove={(id, toIndex) => { void editPlan({ kind: "move", stopId: id, toIndex }); }}
              onAdd={(accountId) => { void editPlan({ kind: "add", accountId }); }}
              busy={busy}
              onSync={() => { void syncOutlook(); }}
              syncNote={syncNote}
            />
          : <main className="plan">
              <h1>Ma journee</h1>
              {/* A refusal is shown, not swallowed. The rep needs to know the
                  difference between a slow plan and no plan. */}
              <p className="sub">{error ?? t.loading}</p>
            </main>
        : <Visit
            state={turn}
            partial={partial}
            inputMode={selectInputMode(noiseDb, canRecord())}
            noiseDb={noiseDb}
            account={account}
            result={result}
            pending={pending}
            voiceNote={voiceNote}
            canRecord={canRecord()}
            basis={basis}
            consentGivenBy={consentGivenBy}
            onBasis={setBasis}
            onConsentGivenBy={setConsentGivenBy}
            onTap={() => { setResult(null); void toggleDictation(); }}
            onText={setPartial}
            latencyMs={latency?.ms ?? null}
            onSubmit={submitDebrief}
          />}
      {/* Two tabs. No fifth bottom tab, S11.3. */}
      <nav className="tabs">
        <button className={tab === "plan" ? "on" : ""} onClick={() => setTab("plan")}>{t.tabPlan}</button>
        <button className={tab === "visit" ? "on" : ""} onClick={() => setTab("visit")}>{t.tabVisit}</button>
      </nav>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
