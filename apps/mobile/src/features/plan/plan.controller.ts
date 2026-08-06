/**
 * The day in the representative's hand.
 *
 * Specification: R3.3, R3.6, R35.1. Evidence: S6.1.1, S6.1.4.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { onInjectionDecision, renderDay, applyPlanEdit } from "../../../../../packages/core/src/domain.js";
