/**
 * The indicator basket, and the rule that makes it honest.
 *
 * Five indicators against a baseline captured before the representatives
 * started, not an impression gathered afterwards. R25.6 is the one that matters
 * most: reporting refuses where no baseline exists, so a missing baseline is an
 * error rather than a flattering number.
 *
 * Specification: R25.1 to R25.7. Evidence: S3.6, S4.1.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { captureBaseline, qualifiedAppointments, netSellingTime, adminHoursSaved, notesWithoutRetyping, followUpDelay, newBaselineStore } from "../../packages/core/src/domain.js";
