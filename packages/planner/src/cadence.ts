/**
 * Cadence: who is owed a visit, and how badly.
 *
 * The rates are the sponsor's own, S3.4: eleven visits a year for class A, four
 * for B, two for C. What no source gives is the rule that puts an account in a
 * class, so the class arrives from the client book and nothing here computes or
 * overrides it. That is deliberate. A classification rule invented by us would
 * be a commercial decision wearing an algorithm, and the whole engine inherits
 * whatever the real rule is.
 *
 * Specification: R1.1, R1.2, R1.4. Evidence: E1, S3.4, S6.1.3.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { cadenceDebt, rankByDebt, complianceByClass } from "../../../packages/core/src/domain.js";
