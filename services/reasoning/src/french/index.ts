/**
 * French output, and the date inference that goes with it.
 *
 * Specification: R5.3.a, R9.1. Evidence: S11.1, S6.4.1.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { assertFrenchCopyRule, inferFrenchDueDate } from "../../../../packages/core/src/domain.js";
