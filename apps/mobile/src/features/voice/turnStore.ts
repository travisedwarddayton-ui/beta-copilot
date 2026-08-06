/**
 * The turn machine, outside React's render state.
 *
 * C7 says so explicitly and the interface held the turn in useState anyway.
 * That is not a style preference: a re render can lose a turn already in
 * progress, React batches updates so the state a callback reads is the state at
 * the time it was scheduled rather than now, and the recorder's callbacks fire
 * from an audio thread that knows nothing about a render cycle.
 *
 * So the machine lives here, in one place, and React subscribes to it. The
 * transition function is still the domain's reduceTurn, asserted by the gate;
 * this only decides where the current state lives and who is told when it moves.
 *
 * Specification: C7, C7.a. Evidence: S6.4.2.
 */
import { reduceTurn, type TurnState, type TurnEvent } from "../../../../../packages/core/src/domain.js";

type Listener = (s: TurnState) => void;

let state: TurnState = "idle";
const listeners = new Set<Listener>();

export function turnState(): TurnState {
  return state;
}

/**
 * Apply an event and tell everybody.
 *
 * Returns the new state so a caller acting on the transition does not have to
 * read the store back and race whatever happened in between.
 */
export function dispatchTurn(event: TurnEvent): TurnState {
  const next = reduceTurn(state, event);
  if (next !== state) {
    state = next;
    for (const l of listeners) l(state);
  }
  return state;
}

/** Force the machine back to rest. Used when a turn is abandoned, not by events. */
export function resetTurn(): void {
  if (state !== "idle") {
    state = "idle";
    for (const l of listeners) l(state);
  }
}

export function subscribeTurn(l: Listener): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

/**
 * The ambient noise level, measured rather than assumed.
 *
 * R37.1 selects text over voice above the noise floor, and the interface passed
 * a hardcoded 45 dB, so the fallback could never trigger however loud the
 * workshop was. The one requirement that exists because reps work in noisy
 * places was wired to a constant.
 *
 * Measured as a rough sound pressure level from the microphone's own root mean
 * square. It is not calibrated against a physical reference and cannot be
 * without knowing the device, so it is used for a threshold comparison and
 * never presented as an absolute measurement.
 */
let noiseDb = 45;
const noiseListeners = new Set<(db: number) => void>();

export function ambientNoiseDb(): number {
  return noiseDb;
}

export function setAmbientNoiseDb(db: number): void {
  const rounded = Math.round(db);
  if (rounded === noiseDb) return;
  noiseDb = rounded;
  for (const l of noiseListeners) l(noiseDb);
}

export function subscribeNoise(l: (db: number) => void): () => void {
  noiseListeners.add(l);
  return () => { noiseListeners.delete(l); };
}

/**
 * Listen briefly and report how loud it is where the representative is.
 *
 * Sampled for a second before any capture decision, because asking the rep to
 * dictate and then discovering the room is a workshop wastes the sentence they
 * already said.
 */
export async function measureAmbientNoise(ms = 1000): Promise<number | null> {
  const AudioCtx = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
  if (!AudioCtx || typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    return null;
  }
  let stream: MediaStream;
  try {
    // No processing: gain control and noise suppression would flatten exactly
    // the thing being measured.
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  } catch { return null; }

  const ctx = new AudioCtx();
  try {
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const buf = new Float32Array(analyser.fftSize);

    let peak = 0;
    const started = ctx.currentTime;
    await new Promise<void>((resolve) => {
      const tick = setInterval(() => {
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += v * v;
        peak = Math.max(peak, Math.sqrt(sum / buf.length));
        if ((ctx.currentTime - started) * 1000 >= ms) { clearInterval(tick); resolve(); }
      }, 100);
    });

    // Full scale is taken as roughly 94 dB SPL, the usual convention for a
    // consumer microphone. Approximate, and only ever compared to a threshold.
    const db = peak > 0 ? 94 + 20 * Math.log10(peak) : 30;
    const clamped = Math.max(30, Math.min(110, db));
    setAmbientNoiseDb(clamped);
    return clamped;
  } finally {
    for (const t of stream.getTracks()) t.stop();
    void ctx.close().catch(() => undefined);
  }
}
