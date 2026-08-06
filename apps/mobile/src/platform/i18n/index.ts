/**
 * The interface is French, S11.1.
 *
 * Installed at boot rather than negotiated from the device, because a
 * representative whose handset is set to English would otherwise get an English
 * interface for a French client book, and the copy rule of R5.3 applies to the
 * interface as much as to generated prose.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { installFrenchLocale } from "../../../../../packages/core/src/domain.js";
