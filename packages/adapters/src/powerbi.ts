/**
 * The agreed Power BI extract, read only.
 *
 * Deferred from version one: this reads extracts for management analytics and
 * the manager dashboard that consumes them is excluded, which is why no node in
 * the tree depends on it. Kept because P8 and P10 name it.
 *
 * Specification: R17.1. Evidence: P8, P10.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { fetchExtract } from "../../../packages/core/src/domain.js";
