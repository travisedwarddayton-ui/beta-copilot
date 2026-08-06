/**
 * What E4b asked for, as functions.
 *
 * E4b is the client's own question: intellectual property ownership,
 * cybersecurity, and data sovereignty with European hosting and processing. The
 * document answered all three in prose; these make the answers checkable.
 *
 * Specification: R24.1, R42.1, R43.1, R44.1, R45.1, R46.1.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { dpiaRecord, assertLicencePosition, assertDataPosture, assertNoSponsorNumber, assertSupportCommitments, assertLatencyBudget } from "../../packages/core/src/domain.js";
