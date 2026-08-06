/**
 * Ordering the day, and the two constraints the optimiser must respect.
 *
 * A day holds four to eight stops, which is small enough for an exact answer,
 * so this is Held Karp rather than a heuristic: at that size "approximately the
 * best route" is a worse answer than the best one for no saving.
 *
 * Specification: R2.1, R36.1, R36.2. Evidence: E1, WK:214, WK:217.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { assertFixedStopsHeld, tourCost, heldKarpOrder } from "../../../packages/core/src/domain.js";
