/**
 * Concurrency, and what counts as proof of it.
 *
 * Specification: R11.1.a. Evidence: E1.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { assertConcurrency } from "../../packages/core/src/domain.js";
