/**
 * Security controls, expressed as refusals rather than as policy.
 *
 * Every function here throws. That is deliberate: a control that returns a
 * warning is a control somebody ships past on a Friday, and each of these
 * encodes an obligation the client set before data access, not a preference.
 *
 * Specification: R20.1, R21.1, R23.1, R41.1, R52.1. Evidence: P9, S14.2, S12.6.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { assertEncryption, assertEnvironmentSeparation, assertSecretsFromEnvironment, assertNoClientCredential, penTestGate } from "../../packages/core/src/domain.js";
