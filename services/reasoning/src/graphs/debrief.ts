/**
 * The debrief graph: a spoken visit becomes a CRM note.
 *
 * A state machine rather than a chain of prompts, and the reason is here: the
 * grounding gate returns the run to extraction rather than annotating an
 * answer. As prompt text that is an instruction the model is asked to respect,
 * and an instruction is not a control.
 *
 * Specification: R4.3.a, R4.4.a. Evidence: S6.2.1, S11.6.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { extractNote, verifyGrounding } from "../../../../packages/core/src/domain.js";
