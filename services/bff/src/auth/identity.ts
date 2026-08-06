/**
 * Who is calling.
 *
 * The domain states the invariant plainly: identity comes from the token, never
 * from the body. The routes took repId out of the request body anyway, so any
 * caller could ask for another representative's book by typing their id, and
 * the end to end check that "only the calling representative's accounts" appear
 * was vacuous because the caller declared who they were.
 *
 * So identity is resolved here, from a bearer token, before any route sees a
 * request. A body that also carries a repId is refused rather than ignored: a
 * request that disagrees with itself about who is making it is a request worth
 * looking at, not one to quietly correct.
 *
 * Two verification paths, both real. JWKS for the identity provider, which is
 * what a deployment against Entra uses. A shared secret for installations that
 * have no provider yet. If neither is configured the process refuses to start,
 * because the alternative is a copilot that serves whoever asks.
 *
 * Specification: X1, R7.1, R7.2. Evidence: S14.1, S14.2.
 */
import { createHmac, createPublicKey, createVerify, timingSafeEqual } from "node:crypto";
import type { RepIdentity } from "../../../../packages/core/src/domain.js";

export class Unauthenticated extends Error {
  constructor(reason: string) { super(reason); this.name = "Unauthenticated"; }
}

const b64urlToBuf = (s: string) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");
const decodeJson = (s: string) => JSON.parse(b64urlToBuf(s).toString("utf8")) as Record<string, unknown>;

export interface AuthConfig {
  jwksUrl?: string | undefined;
  secret?: string | undefined;
  /** Who the token must be for. An audience nobody checks is not a boundary. */
  audience?: string | undefined;
  issuer?: string | undefined;
}

export function authConfig(): AuthConfig {
  return {
    jwksUrl: process.env["AUTH_JWKS_URL"]?.trim() || undefined,
    secret: process.env["AUTH_SECRET"]?.trim() || undefined,
    audience: process.env["AUTH_AUDIENCE"]?.trim() || undefined,
    issuer: process.env["AUTH_ISSUER"]?.trim() || undefined,
  };
}

/** Refuse to start rather than serve unauthenticated. */
export function assertAuthConfigured(): void {
  const c = authConfig();
  if (!c.jwksUrl && !c.secret) {
    throw new Error(
      "no authentication configured: set AUTH_JWKS_URL for an identity provider, " +
      "or AUTH_SECRET for an installation without one. Serving without either would " +
      "mean every caller chooses their own identity, X1.",
    );
  }
}

// The provider's keys, cached by key id. Refetched when a token names a key we
// have not seen, which is how a signing key rotation is picked up without a
// restart and without refetching on every request.
const keyCache = new Map<string, string>();
let lastFetch = 0;

async function pemForKid(jwksUrl: string, kid: string, now: number): Promise<string> {
  const cached = keyCache.get(kid);
  if (cached) return cached;
  // One refetch per minute at most, so an unknown kid cannot be used to make
  // this call the provider on every request.
  if (now - lastFetch < 60_000) throw new Unauthenticated("signing key not known");
  lastFetch = now;

  const res = await fetch(jwksUrl);
  if (!res.ok) throw new Unauthenticated(`could not fetch signing keys: ${res.status}`);
  const jwks = (await res.json()) as { keys?: Record<string, unknown>[] };
  for (const jwk of jwks.keys ?? []) {
    const id = jwk["kid"];
    if (typeof id !== "string") continue;
    try {
      keyCache.set(id, createPublicKey({ key: jwk as never, format: "jwk" })
        .export({ type: "spki", format: "pem" }).toString());
    } catch { /* a key we cannot read is a key we will not trust */ }
  }
  const found = keyCache.get(kid);
  if (!found) throw new Unauthenticated("signing key not known");
  return found;
}

/**
 * Verify a bearer token and return who it is for.
 *
 * The signature is checked before anything in the payload is believed, and the
 * expiry, audience and issuer are checked before the claims are used. A token
 * that verifies but was issued for another application is not a token for us.
 */
export async function verifyToken(
  token: string, cfg: AuthConfig = authConfig(), now: number = Date.now(),
): Promise<RepIdentity> {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Unauthenticated("not a token");
  const [rawHeader, rawPayload, rawSig] = parts as [string, string, string];

  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = decodeJson(rawHeader);
    payload = decodeJson(rawPayload);
  } catch { throw new Unauthenticated("token is not readable"); }

  const alg = header["alg"];
  const signed = `${rawHeader}.${rawPayload}`;
  const sig = b64urlToBuf(rawSig);

  if (alg === "HS256") {
    if (!cfg.secret) throw new Unauthenticated("no shared secret configured for this token");
    const expected = createHmac("sha256", cfg.secret).update(signed).digest();
    // Constant time, and length checked first because timingSafeEqual throws on
    // a length mismatch and that throw would itself be an oracle.
    if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) {
      throw new Unauthenticated("signature does not verify");
    }
  } else if (alg === "RS256") {
    if (!cfg.jwksUrl) throw new Unauthenticated("no identity provider configured for this token");
    const kid = header["kid"];
    if (typeof kid !== "string") throw new Unauthenticated("token names no signing key");
    const pem = await pemForKid(cfg.jwksUrl, kid, now);
    if (!createVerify("RSA-SHA256").update(signed).verify(pem, sig)) {
      throw new Unauthenticated("signature does not verify");
    }
  } else {
    // "none" is a real attack and an unexpected algorithm is not a puzzle to
    // solve at runtime.
    throw new Unauthenticated(`unsupported signing algorithm: ${String(alg)}`);
  }

  const exp = payload["exp"];
  if (typeof exp !== "number" || exp * 1000 <= now) throw new Unauthenticated("token has expired");
  const nbf = payload["nbf"];
  if (typeof nbf === "number" && nbf * 1000 > now) throw new Unauthenticated("token is not yet valid");
  if (cfg.audience && payload["aud"] !== cfg.audience) throw new Unauthenticated("token is for another audience");
  if (cfg.issuer && payload["iss"] !== cfg.issuer) throw new Unauthenticated("token is from another issuer");

  const oid = payload["oid"] ?? payload["sub"];
  const upn = payload["upn"] ?? payload["preferred_username"] ?? payload["email"];
  if (typeof oid !== "string" || typeof upn !== "string") {
    throw new Unauthenticated("no verified identity on the token");
  }
  return { repId: oid, upn };
}

/** Pull the bearer token off a request, or refuse. */
export function bearerFrom(headers: Record<string, string | string[] | undefined>): string {
  const raw = headers["authorization"] ?? headers["Authorization"];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value?.startsWith("Bearer ")) throw new Unauthenticated("no bearer token on the request");
  const token = value.slice(7).trim();
  if (!token) throw new Unauthenticated("no bearer token on the request");
  return token;
}

/**
 * A body must not name a representative.
 *
 * Ignoring the field would be enough to be safe and would leave the caller
 * believing it worked. Refusing says the field is not how identity is decided.
 */
export function assertBodyClaimsNoIdentity(body: unknown): void {
  if (body && typeof body === "object" && "repId" in body) {
    throw new Unauthenticated(
      "the request body names a representative: identity comes from the token, X1",
    );
  }
}
