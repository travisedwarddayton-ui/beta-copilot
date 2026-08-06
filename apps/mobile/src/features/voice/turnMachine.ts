/**
 * The five state turn machine, and the interaction contract around it.
 *
 * Deliberately outside React render state, S6.4.2. A turn that lives in a
 * component's state dies when the component re-renders, and the representative
 * is holding the phone in one hand in a moving car.
 *
 * Specification: C7.a, C7b.a, C7b.b. Evidence: S6.4.2.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { assertVoiceContract, endOfSpeechMs, reduceTurn, SILENCE_COMPLETE_MS, SILENCE_INCOMPLETE_MS } from "../../../../../packages/core/src/domain.js";
