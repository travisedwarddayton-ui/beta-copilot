/**
 * The catalogue, in short and long designations.
 *
 * Specification: R4.5.a, R13.x. Evidence: S6.2.2, P6.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { resolveReferences, activePromotions, filterByFamily } from "../../../packages/core/src/domain.js";
