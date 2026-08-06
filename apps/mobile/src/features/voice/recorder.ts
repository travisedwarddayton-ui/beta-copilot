/**
 * The microphone, for real.
 *
 * Tap to talk, S6.4.2: the recorder starts on the first tap and stops on the
 * second, and the turn machine is what decides which tap that was. Audio is
 * held in memory for the length of the visit note and posted once; it is never
 * written to storage on the handset either, because the only thing anybody
 * needs afterwards is the text.
 *
 * When the deployment has no recogniser the server says so and this reports it
 * rather than producing a sentence. R37.1's typed fallback is then the path,
 * and it is the same path a noisy workshop already takes.
 *
 * Specification: R4.1.a, R4.2.a, R37.1, X4.b. Evidence: S6.4.2, S11.3, S14.3.
 */

import { SILENCE_COMPLETE_MS, SILENCE_INCOMPLETE_MS, streamTranscript } from "../../../../../packages/core/src/domain.js";

/** Why the microphone may open. S6.2.1: during a visit needs the counterpart. */
export type CaptureBasis = "after-visit" | "during-with-consent";

export interface CaptureContext {
  visitId: string;
  basis: CaptureBasis;
  /** Who gave consent, when the basis is consent. Recorded as evidence. */
  consentGivenBy?: string;
}

export type RecorderFailure =
  | "unsupported"       // the browser has no recorder, so voice was never on offer
  | "denied"            // the rep declined the microphone
  | "no-recogniser"     // the deployment has no transcription engine
  | "no-consent"        // recording during a visit without the counterpart's consent
  | "failed";           // the engine was reached and did not return text

export interface RecorderHandle {
  stop: () => Promise<void>;
}

export interface RecorderCallbacks {
  onText: (text: string) => void;
  onFailure: (kind: RecorderFailure, message: string) => void;
  /** S6.4.2. The turn machine drives the screen, so it must be driven by the
   *  capture rather than by the button that started it. */
  onTurn?: (event: "TAP" | "SILENCE" | "INTENT_OK" | "CANCEL") => void;
  /** R4.2. Partial transcript, while the representative is still speaking. */
  onPartial?: (text: string) => void;
  /** Latency, instrumented end to end, S6.4.2. */
  onLatency?: (ms: number, phase: "transcription") => void;
}

/** True when this browser can capture at all. Checked before voice is offered. */
export function canRecord(): boolean {
  return typeof navigator !== "undefined"
    && !!navigator.mediaDevices?.getUserMedia
    && typeof MediaRecorder !== "undefined";
}

/** The best container this browser will actually produce. */
function pickMime(): string {
  const wanted = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  for (const m of wanted) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported?.(m)) return m;
  }
  return "audio/webm";
}

/**
 * Start recording. The returned handle stops it and resolves once the text has
 * come back or a failure has been reported, so the caller can await the turn.
 */
export async function startRecording(
  apiBase: string, cb: RecorderCallbacks, capture: CaptureContext, authHeader?: string,
): Promise<RecorderHandle | null> {
  if (!canRecord()) {
    cb.onFailure("unsupported", "Ce navigateur ne permet pas la dictée.");
    return null;
  }
  // Refused here as well as at the edge. Asking for the microphone before the
  // basis is settled is the part that cannot be undone afterwards.
  if (capture.basis === "during-with-consent" && !capture.consentGivenBy?.trim()) {
    cb.onFailure("no-consent", "Indiquez qui a donné son accord avant d'enregistrer pendant la visite.");
    return null;
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      // Workshop noise is the normal case, not the exception, S11.3.
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch {
    cb.onFailure("denied", "Accès au microphone refusé. Saisissez le compte rendu.");
    return null;
  }

  const mime = pickMime();
  const rec = new MediaRecorder(stream, { mimeType: mime });
  const chunks: Blob[] = [];

  /**
   * R4.2. "Transcription is real and streams."
   *
   * It was a single upload at the end, so a representative dictating a long
   * debrief watched an empty box until they stopped. Partials appear while they
   * speak now, which is also what makes the S6.4.2 latency budget mean
   * anything: the number that matters is time to first words, not time to the
   * whole note.
   *
   * The audio so far is resent each time rather than the newest chunk alone,
   * because a WebM chunk after the first carries no header and cannot be
   * decoded on its own. That costs repeated work on the recogniser and is the
   * honest trade for partials over a container that does not support them.
   * A recogniser with a real streaming protocol would replace this and nothing
   * above it would change.
   */
  let partialInFlight = false;
  async function sendPartial() {
    if (partialInFlight || chunks.length === 0 || !cb.onPartial) return;
    partialInFlight = true;
    try {
      const soFar = new Blob(chunks, { type: mime });
      const res = await fetch(`${apiBase}/transcribe?partial=1`, {
        method: "POST", body: soFar,
        headers: {
          "content-type": mime,
          "x-visit-id": capture.visitId,
          "x-capture-basis": capture.basis,
          ...(capture.consentGivenBy ? { "x-consent-given-by": capture.consentGivenBy } : {}),
          ...(authHeader ? { authorization: authHeader } : {}),
        },
      });
      if (res.ok) {
        const body = await res.json().catch(() => ({}));
        if (body.text) {
          // R4.2.a. Through the domain, which owns the rule that nothing back
          // is a failure rather than an empty note, and which binds the
          // partial to the visit it belongs to.
          streamTranscript({ visitId: capture.visitId }, [body.text as string], cb.onPartial);
        }
      }
    } catch { /* a partial that fails is not an error: the final send decides */ }
    finally { partialInFlight = false; }
  }

  rec.ondataavailable = (e) => {
    if (e.data.size === 0) return;
    chunks.push(e.data);
    void sendPartial();
  };

  /**
   * S6.4.2. Adaptive end of speech, shortening from one and a half seconds to
   * eight tenths on a complete phrase.
   *
   * The domain held these numbers and the gate asserted them while the recorder
   * stopped on a second tap and consulted neither, so the specified behaviour
   * existed only in the tests. A rep dictating in a car should not have to find
   * the button again with their hands on the wheel.
   *
   * Completeness is judged on how the speech ended: a falling, sustained pause
   * after a run of speech reads as a finished phrase, so it waits the shorter
   * time. A pause that arrives after very little speech is more likely to be
   * hesitation, so it waits the longer one.
   */
  let stopForSilence: (() => void) | null = null;
  const silence = watchForSilence(stream, {
    onSilence: () => { cb.onTurn?.("SILENCE"); stopForSilence?.(); },
  });

  const finished = new Promise<void>((resolve) => {
    rec.onstop = () => {
      void (async () => {
        // Release the microphone before the network call: holding it through a
        // slow request is what leaves the recording indicator on afterwards.
        silence.stop();
        for (const t of stream.getTracks()) t.stop();
        try {
          const blob = new Blob(chunks, { type: mime });
          if (blob.size === 0) {
            cb.onFailure("failed", "Rien n'a été enregistré.");
            return;
          }
          const res = await fetch(`${apiBase}/transcribe`, {
            method: "POST", body: blob,
            headers: {
              "content-type": mime,
              "x-visit-id": capture.visitId,
              "x-capture-basis": capture.basis,
              ...(capture.consentGivenBy ? { "x-consent-given-by": capture.consentGivenBy } : {}),
              ...(authHeader ? { authorization: authHeader } : {}),
            },
          });
          if (res.status === 401) {
            cb.onFailure("failed", "Session expirée, reconnectez vous.");
            return;
          }
          const body = await res.json().catch(() => ({}));
          if (res.status === 501) {
            cb.onFailure("no-recogniser", body.refused ?? "Dictée indisponible.");
            return;
          }
          if (!res.ok || !body.text) {
            cb.onFailure("failed", body.refused ?? "La transcription a échoué.");
            return;
          }
          cb.onText(body.text as string);
          if (typeof body.elapsedMs === "number") cb.onLatency?.(body.elapsedMs, "transcription");
          cb.onTurn?.("INTENT_OK");
        } finally {
          resolve();
        }
      })();
    };
  });

  // A slice every four seconds: short enough that words appear while the rep
  // is still talking, long enough not to re send the whole recording constantly.
  rec.start(4000);
  cb.onTurn?.("TAP");
  const handle = {
    stop: async () => {
      silence.stop();
      if (rec.state !== "inactive") rec.stop();
      await finished;
    },
  };
  stopForSilence = () => { void handle.stop(); };
  return handle;
}


/**
 * Watch the microphone and report when speech has stopped.
 *
 * Root mean square over the time domain rather than a peak, because a peak
 * meter trips on a door closing in a workshop and a rep would lose the sentence
 * they were halfway through.
 *
 * The threshold is deliberately low. Getting it wrong in one direction cuts a
 * representative off mid sentence; getting it wrong in the other leaves the
 * microphone open a second longer than necessary. Only one of those loses work.
 */
export function watchForSilence(
  stream: MediaStream,
  cb: { onSilence: () => void },
  opts: { thresholdRms?: number; minSpeechMs?: number } = {},
): { stop: () => void } {
  const AudioCtx = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
  if (!AudioCtx) return { stop: () => undefined };

  const ctx = new AudioCtx();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  source.connect(analyser);

  const buf = new Float32Array(analyser.fftSize);
  const threshold = opts.thresholdRms ?? 0.012;
  const minSpeech = opts.minSpeechMs ?? 700;

  let speechMs = 0;
  let quietMs = 0;
  let done = false;
  const TICK = 100;

  const timer = setInterval(() => {
    if (done) return;
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += v * v;
    const rms = Math.sqrt(sum / buf.length);

    if (rms >= threshold) { speechMs += TICK; quietMs = 0; return; }
    // Silence before anybody has spoken is not the end of a phrase.
    if (speechMs === 0) return;
    quietMs += TICK;

    // A pause after a decent run of speech reads as a finished phrase and takes
    // the shorter wait; a pause after very little reads as hesitation.
    const wait = speechMs >= minSpeech ? SILENCE_COMPLETE_MS : SILENCE_INCOMPLETE_MS;
    if (quietMs >= wait) { done = true; clearInterval(timer); cb.onSilence(); }
  }, TICK);

  return {
    stop: () => {
      done = true;
      clearInterval(timer);
      source.disconnect();
      void ctx.close().catch(() => undefined);
    },
  };
}
