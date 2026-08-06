/**
 * The pre visit brief, in under a minute.
 *
 * Deferred from version one by E2 and sold on P7, so it is built and gated but
 * priced separately. Four generations fan out from the account context and fan
 * back in, which is what makes the one minute promise achievable: they run
 * concurrently rather than in sequence.
 *
 * Specification: R14.x. Evidence: P7, S7.2.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { probableChallenges, discoveryQuestions, upsellPaths, differentiationAngle, assembleBrief } from "../../../../packages/core/src/domain.js";
