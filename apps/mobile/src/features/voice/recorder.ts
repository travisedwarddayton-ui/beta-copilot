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
  const chunks: BlobPart[] = [];
  rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };

  const finished = new Promise<void>((resolve) => {
    rec.onstop = () => {
      void (async () => {
        // Release the microphone before the network call: holding it through a
        // slow request is what leaves the recording indicator on afterwards.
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
        } finally {
          resolve();
        }
      })();
    };
  });

  rec.start();
  return {
    stop: async () => {
      if (rec.state !== "inactive") rec.stop();
      await finished;
    },
  };
}
