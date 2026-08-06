/**
 * Starting a capture, and choosing how the representative gives it.
 *
 * Specification: R4.1.a, R37.1, R38.1. Evidence: S6.2.1, S11.3.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { selectInputMode, startCaptureFor, startCapture } from "../../../../../packages/core/src/domain.js";
