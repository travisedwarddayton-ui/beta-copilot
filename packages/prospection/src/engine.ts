/**
 * The prospect universe, and the deduplication that keeps a customer out of it.
 *
 * Specification: R3.5, R3.7. Evidence: P6, S9.2, S9.3.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { dedupeAgainstBook, loadProspectUniverse } from "../../../packages/core/src/domain.js";
