/**
 * Transcription streams, R4.2.
 *
 * Partials arrive as the representative speaks and resolve on the audio ended
 * event. That is why audio never lands in object storage: the live path streams
 * and there is no file to store.
 *
 * Specification: R4.2.a. Evidence: S6.2.1.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { streamTranscript } from "../../../../../packages/core/src/domain.js";
