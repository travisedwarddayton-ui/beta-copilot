/**
 * SAP, the group ERP and the actual system of record, E3 and S12.3.
 *
 * Scoped in framing to product master data and orders, by API or structured
 * extract, P8. Live SAP for stock and order tracking is a priced option and not
 * base scope, so it is absent here on purpose.
 *
 * Specification: R19.1. Evidence: P8.
 */

// One implementation, in packages/core. This module is the layer boundary the
// requirement graph names; it does not carry a second copy of the logic,
// because a second copy is what let the gate go green over a stub.
export { fetchMasterData } from "../../../packages/core/src/domain.js";
