/**
 * One page per representative, S19.5.
 *
 * A page, not a manual. The wider test at the end of August depends on the
 * voice loop being the entry experience, and a representative who needs a
 * manual has already met a worse first impression than S17.2 can afford.
 *
 * Specification: X6.a. Evidence: S19.5, P5.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { renderOnePager } from "../../packages/core/src/domain.js";
