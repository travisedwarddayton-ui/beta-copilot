/**
 * Formal acceptance, against named criteria.
 *
 * Specification: R28.1. Evidence: P5, P13, P15.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { acceptanceRecord } from "../../packages/core/src/domain.js";
