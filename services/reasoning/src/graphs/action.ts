/**
 * The action graph: a spoken request becomes an approved action.
 *
 * Six handlers and no seventh path. An utterance matching nothing becomes a
 * follow up task, so a request never dies quietly, S6.4.1. Every branch
 * converges on the same approval node.
 *
 * Specification: R7.1, R12.1.a, R6.4. Evidence: S6.4.1, S4.4, S10.3, S11.6.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { routeIntent, buildServiceMemo, assertNoCommitment, fallbackToTask } from "../../../../packages/core/src/domain.js";
