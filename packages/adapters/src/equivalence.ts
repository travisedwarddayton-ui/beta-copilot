/**
 * Competitor equivalence, the live selling moment, S6.3.2.
 *
 * Grounding is mandatory here above all: every reference and equivalence comes
 * from adapter data, and missing data is stated plainly. Inventing an
 * equivalence in front of a customer comparing us to Facom is the fastest way
 * to lose both the sale and the account.
 *
 * Specification: R13.x. Evidence: P7, S6.3.2. Deferred from version one by E2.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { findEquivalent, coverageReport } from "../../../packages/core/src/domain.js";
