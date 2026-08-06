/**
 * Transcription, and what happens when there is none.
 *
 * X4.b allows audio to stream to transcription. S14.3 forbids it at rest on the
 * server. Both are honoured here: the bytes are forwarded to the configured
 * recogniser and are never written down, not to disk and not to a log.
 *
 * If no recogniser is configured this refuses. It does not return an empty
 * string, it does not echo the request, and it does not stand in a plausible
 * sentence. A tool that invents a visit note is worse than a tool that admits
 * it cannot hear, because the invented one is indistinguishable from a real one
 * once it reaches the CRM.
 *
 * Specification: R4.1.a, R4.2.a, X4.b. Evidence: S6.4.2, S14.3.
 */
import { assertNoServerSideAudio, startCapture, type CaptureBasis } from "../../../../packages/core/src/domain.js";

export interface TranscriptResult {
  text: string;
  engine: string;
  /** Milliseconds the recogniser took, so R38's latency budget can be checked. */
  elapsedMs: number;
  /** The basis the audio was captured under, carried so it can be recorded. */
  basis: CaptureBasis;
}

export class NoRecogniserConfigured extends Error {
  constructor() {
    super(
      "Aucun moteur de transcription configuré. Saisissez le compte rendu, " +
      "il sera traité de la même manière.",
    );
    this.name = "NoRecogniserConfigured";
  }
}

/** Where the recogniser is, if there is one. Set per deployment, never baked in. */
export const asrUrl = (): string | undefined => process.env["ASR_URL"]?.trim() || undefined;

/**
 * Forward the audio and return what came back.
 *
 * The posture assertion runs on every call rather than at boot: the invariant
 * is about this request's bytes, and a boot time check cannot see them.
 */
export async function transcribe(
  audio: Uint8Array, mime: string, startedAt: number, now: () => number,
  capture?: { visitId: string; basis: CaptureBasis; consentGivenBy?: string },
): Promise<TranscriptResult> {
  // The lawful basis is checked before the audio is looked at, let alone sent.
  // A consent gate the handset applies and the server does not is a gate any
  // caller can skip by not being the handset.
  if (!capture) {
    throw new Error("audio arrived with no capture basis: S6.2.1 requires one before the microphone opens");
  }
  startCapture(capture.visitId, capture.basis, capture.consentGivenBy);

  const url = asrUrl();
  if (!url) throw new NoRecogniserConfigured();
  if (audio.byteLength === 0) throw new Error("no audio received");

  // S12.2 forbids reliance on United States hosted clouds for Beta data, and
  // permits a prototype recogniser only for demonstrations on sample or
  // consented data. Neither can be checked from a hostname, but the transport
  // can: audio in clear over http is a breach whoever hosts it.
  if (!/^https:/i.test(url) && !/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(url)) {
    throw new Error("the recogniser must be reached over https: audio must not cross a network in clear");
  }

  // Said accurately: the handset buffers the dictation and posts it once, so
  // this is a whole upload and not a stream. It claimed to stream, which was
  // not true of the code beneath it.
  assertNoServerSideAudio({ transport: "whole-upload", persistedServerSide: false });

  const form = new FormData();
  form.append("file", new Blob([audio as unknown as BlobPart], { type: mime }), "visit.webm");
  form.append("language", "fr");
  form.append("model", process.env["ASR_MODEL"] ?? "whisper-1");

  const res = await fetch(url, { method: "POST", body: form });
  if (!res.ok) {
    throw new Error(`le moteur de transcription a répondu ${res.status}`);
  }
  const body = (await res.json()) as { text?: string };
  const text = (body.text ?? "").trim();
  // R4.2. Nothing back is a failure, not an empty note. The domain says the
  // same thing and says it in the same words.
  if (!text) throw new Error("transcription returned nothing; simulated transcript is not allowed");

  return {
    text, engine: url.replace(/^https?:\/\//, "").split("/")[0]!, elapsedMs: now() - startedAt,
    basis: capture.basis,
  };
}
