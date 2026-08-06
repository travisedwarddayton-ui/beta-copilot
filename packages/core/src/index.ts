/**
 * Domain types shared across the layers.
 *
 * A type lives here when more than one layer names it. Anything only one layer
 * needs stays in that layer, so this does not become the place every decision
 * ends up.
 */

/** Every row in the ledger carries the tenant it belongs to, R53. */
export interface TenantScoped {
  tenantId: string;
}

export type ClientClass = "A" | "B" | "C";

export interface RepIdentity {
  repId: string;
  upn: string;
}

/** Conditional Access context, S14.1. */
export interface AccessContext {
  mfa: boolean;
  compliantDevice: boolean;
  managedApp: boolean;
  location: string;
}

export interface Offboarding {
  repId: string;
  revokedAt: string;
  tokensRevoked: number;
}

// The domain implementation, re-exported so every layer reaches one copy.
export * from "./domain.js";
