/**
 * Travel durations between geocoded stops.
 *
 * Self hosted, ADR 5, so route geography never leaves the boundary. That is a
 * sovereignty decision before it is a latency one: sending a representative's
 * customer addresses to a third party routing service would put the client book
 * outside the Union one request at a time.
 *
 * Specification: R2.2. Evidence: derived, ADR 5.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { durationMatrix } from "../../../packages/core/src/domain.js";
