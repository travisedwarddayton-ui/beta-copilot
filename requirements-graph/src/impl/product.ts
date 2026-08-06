/**
 * The gate points at the product.
 *
 * One implementation lives in packages/core, the product imports it, and so
 * does this. An assertion failing here is a failure in the code that ships.
 */
export * from "../../../packages/core/src/domain.js";
