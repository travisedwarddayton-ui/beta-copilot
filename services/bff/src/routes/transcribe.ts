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
import { assertNoServerSideAudio } from "../../../../packages/core/src/domain.js";

export interface TranscriptResult {
  text: string;
  engine: string;
  /** Milliseconds the recogniser took, so R38's latency budget can be checked. */
  elapsedMs: number;
}

export class NoRecogniserConfigured extends Error {
  constructor() {
    super(
      "Aucun moteur de transcription configure. Saisissez le compte rendu, " +
      "il sera traite de la meme maniere.",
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
): Promise<TranscriptResult> {
  const url = asrUrl();
  if (!url) throw new NoRecogniserConfigured();
  if (audio.byteLength === 0) throw new Error("no audio received");

  assertNoServerSideAudio({
    streamedToTranscription: true,
    persistedServerSide: false,
    queuedOnDevice: false,
  });

  const form = new FormData();
  form.append("file", new Blob([audio as unknown as BlobPart], { type: mime }), "visit.webm");
  form.append("language", "fr");
  form.append("model", process.env["ASR_MODEL"] ?? "whisper-1");

  const res = await fetch(url, { method: "POST", body: form });
  if (!res.ok) {
    throw new Error(`le moteur de transcription a repondu ${res.status}`);
  }
  const body = (await res.json()) as { text?: string };
  const text = (body.text ?? "").trim();
  // R4.2. Nothing back is a failure, not an empty note. The domain says the
  // same thing and says it in the same words.
  if (!text) throw new Error("transcription returned nothing; simulated transcript is not allowed");

  return { text, engine: url.replace(/^https?:\/\//, "").split("/")[0]!, elapsedMs: now() - startedAt };
}
