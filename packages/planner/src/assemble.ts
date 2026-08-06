/**
 * Building the day, and knowing how much room is left in it.
 *
 * Specification: R1.3, R2.3. Evidence: S3.4.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { takeDayCandidates, computeSlack } from "../../../packages/core/src/domain.js";
