/**
 * ProClient, the field reporting surface.
 *
 * Read only until the write back connector passes acceptance, and that is a
 * guard rather than a convention: R6.3.a refuses the write while the connector
 * is unaccepted, which is what lets the connector be built early against sample
 * data without risk.
 *
 * Specification: R6.3.a, R6.2, R15.1. Evidence: P8, P11, S12.4.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { assertReadOnly, fetchOrders, writeNote } from "../../../packages/core/src/domain.js";
