/**
 * Where the note lands, and what must be true when it does.
 *
 * The transcript and the note are paid, non deterministic model output, which
 * by the store rule makes them evidence rather than recomputable state. They
 * live in the ledger as documents, alongside the audit row that accounts for
 * them, which is what lets all three commit together.
 *
 * Specification: R4.7.a, R15.2, R55.1, R55.2. Evidence: S6.2.3, P8, P11.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { assertNoteDocument, assertAtomicNoteCommit, persistNote, fallbackToSharePoint } from "../../../../packages/core/src/domain.js";
