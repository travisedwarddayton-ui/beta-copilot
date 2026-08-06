/**
 * Order status from the representative's own portfolio, with delivery state.
 *
 * Specification: R6.1, R6.4. Evidence: S6.4.1, S4.4, S10.3.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { portfolioOrderStatus } from "../../../../packages/core/src/domain.js";
