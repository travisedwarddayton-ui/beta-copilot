/**
 * The client book, and the grounding it provides.
 *
 * Specification: X2.a, R4.6.a. Evidence: S16.1, S6.2.2, S14.1.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { loadBook, groundAccountFields } from "../../../packages/core/src/domain.js";
