/**
 * Identity, and the gate every other read stands behind.
 *
 * Seven requirement leaves live here and they are all refusals, which is the
 * point: this module's job is to say no. X1.a refuses an identity taken from
 * anywhere but the token, X8.a refuses a scope beyond the declaration, X9.a
 * refuses a session that failed Conditional Access, X10.b refuses a read for
 * someone who has left.
 *
 * Specification: X1, X1.a, X1.b, R16.1, X8.a, X9.a, X10.a, X10.b.
 * Evidence: E3, S14.1, P8, P9.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { resolveRepFromToken, assertLeastPrivilege, requireConditionalAccess, offboard, assertActive, onBehalfOf, requireMfa } from "../../../../packages/core/src/domain.js";
