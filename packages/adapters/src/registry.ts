/**
 * The adapter set, and the two rules that govern it.
 *
 * S11.5 requires every source to ship sample data plus a real wiring stub, so
 * the product demonstrates with any live system down. That is why `mode` exists
 * and why it is a parameter rather than an environment guess.
 *
 * Specification: X5.a, X5.b, R48.1, R49.1. Evidence: S11.5, S13.1, S13.2.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { assertCanonicalObject, callAdapterWithRetry, assertPilotUsesLiveData, openAdapters } from "../../../packages/core/src/domain.js";
