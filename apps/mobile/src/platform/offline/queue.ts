/**
 * Surviving a coverage hole, S11.4.
 *
 * The queue lives on the device because that is where the network is missing.
 * This is also why audio never needs server side object storage: when there is
 * no connection there is no server to write to.
 *
 * Specification: X4.a, X4.b. Evidence: S11.4.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { cacheDayAndDrainQueue, enqueue } from "../../../../../packages/core/src/domain.js";
