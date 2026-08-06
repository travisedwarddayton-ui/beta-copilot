/**
 * The approval gate, and the audit row that closes every turn.
 *
 * This is the control the whole product rests on: nothing leaves in the
 * representative's name without an explicit one tap approval, S11.6.
 *
 * Specification: R5.2.a, X7.a. Evidence: S11.6, S14.1.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { issueApproval, writeAuditRow } from "../../../../packages/core/src/domain.js";
