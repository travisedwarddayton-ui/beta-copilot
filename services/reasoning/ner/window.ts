/**
 * Entity extraction, behind a narrow interface.
 *
 * The interface is narrow for two reasons that are not stylistic. The runtime
 * is undecided, and the obvious install pulls a GPU runtime that grew a
 * comparable image from under a gigabyte to more than five, which would break
 * the claim that this one runs anywhere. And the whole layer must stay testable
 * without a large download.
 *
 * Specification: R34.1, R34.2. Evidence: derived, S6.2.1.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { windowText, assertLabelsAreArguments } from "../../../packages/core/src/domain.js";
