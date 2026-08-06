/**
 * Assembling and persisting the week's plan.
 *
 * Specification: R2.4, R3.4. Evidence: S6.1.1, S3.6, S6.1.1.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { recordInjectionOutcome, generatePlan } from "../../../../packages/core/src/domain.js";
