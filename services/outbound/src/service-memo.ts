/**
 * The only layer permitted to act outside the system.
 *
 * Everything else refuses to. The pwa holds no credential, the reasoning layer
 * decides nothing that touches the outside world, and adapters read. This
 * module holds the sending credential, which is why it is one small service
 * with one rule: no approval id, no action.
 *
 * Collapsing to a single image cost this process its own deployable, so the
 * isolation is now a build obligation rather than a deployment topology. It
 * runs as its own supervised process with its own secret scope.
 *
 * Specification: R7.3, R39.1, R40.1. Evidence: S11.6, S15.1, S15.2, S6.4.1.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { applyRecipientLock, messageToManager, execute } from "../../../packages/core/src/domain.js";
