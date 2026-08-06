/**
 * The image, and the artefacts a deployment needs to exist.
 *
 * R32 asserts properties of a specification object, which proves the rule. R47
 * checks the artefact, which is a different claim: a coherent design over an
 * empty repository is a true statement about the design and a false one about
 * the product.
 *
 * Specification: R32.1, R32.2, R47.1, R47.2, R47.3.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { assertSelfContained, assertNoEmbeddedPlacement, assertImageDefinition, assertComposeBringsUpTheStack, readiness } from "../../packages/core/src/domain.js";
