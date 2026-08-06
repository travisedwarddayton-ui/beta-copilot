/**
 * Metering, the cap, and per subsidiary sizing.
 *
 * Specification: R29.1, R29.2, R29.3, R30.1, R31.1. Evidence: P14, S16.5.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { meterInference, newMeterStore, enforceMonthlyCap, usageReport, subsidiaryProfile } from "../../packages/core/src/domain.js";
