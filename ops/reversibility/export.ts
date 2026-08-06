/**
 * Reversibility: the data back, in open formats, at contract end.
 *
 * Both stores export, so the export is a copy rather than a project. That is
 * what P15's ownership position rests on in practice: a perpetual licence over
 * data you cannot get out is a licence over nothing.
 *
 * Specification: R26.1. Evidence: P9, P15.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { exportAll } from "../../packages/core/src/domain.js";
