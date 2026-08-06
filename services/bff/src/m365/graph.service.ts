/**
 * Microsoft 365, in the representative's own delegated scope.
 *
 * Every write here happens as the representative and never as a service
 * account, which is what keeps the permission scope personal and the IT surface
 * minimal, S12.4. Nothing in this file can send.
 *
 * Specification: R5.1.a, R9.2, R10.1.a, R10.2.a. Evidence: S6.1.2, S6.2.2, S6.4.1.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { syncCalendar, createMailDraft, createTask, createAppointment } from "../../../../packages/core/src/domain.js";
