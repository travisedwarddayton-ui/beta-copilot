/**
 * Two stores, one rule each, and the tenancy that made one of them shared.
 *
 * Evidence in the ledger, recomputable state in the analytical store. Object
 * storage came out of version one because tracing the audio proved nothing
 * needed it: the live path streams to transcription, the offline path queues on
 * the device, and what is transcribed is deleted.
 *
 * Specification: R33.1, R33.2, R33.3, R50.1, R51.1, R53.1, R53.2, R53.3.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { routeWrite, assertNoServerSideAudio, assertStoreVersion, assertBackupUsable, assertTenantIsolation, scopeToTenant, assertChainAppend, assertImageStillPortable, assertRebuildable } from "../../packages/core/src/domain.js";
