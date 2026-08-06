/**
 * Turning free capacity into qualified prospect visits.
 *
 * Two guards, S6.1.3, and the second is the one that matters commercially:
 * prospects are injected when the day's cadence duties are covered OR when
 * geography makes the marginal cost near zero, notably on distant tours with
 * overnight stays where the travel is already paid for.
 *
 * Specification: R3.1, R3.2. Evidence: E1, S6.1.4.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { rankProspects, buildInjectionReason } from "../../../packages/core/src/domain.js";
