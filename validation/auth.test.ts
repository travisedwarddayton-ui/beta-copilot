/**
 * Identity, and the ways of claiming one you do not have.
 *
 * The routes read repId from the request body, so any caller could ask for
 * another representative's book by typing their id. The end to end suite even
 * checked that only the caller's accounts appeared, which passed for the wrong
 * reason: the caller decided who the caller was.
 *
 * These checks are the attacks that hole allowed, plus the ordinary ones every
 * token verifier has to survive.
 *
 * Specification: X1, R7.1, R7.2. Evidence: S14.1, S14.2.
 */
import { createHmac } from "node:crypto";
import {
  verifyToken, bearerFrom, assertBodyClaimsNoIdentity, assertAuthConfigured,
  Unauthenticated, type AuthConfig,
} from "../services/bff/src/auth/identity.js";

let passed = 0, failed = 0;
function check(name: string, got: unknown, want: unknown) {
  if (JSON.stringify(got) === JSON.stringify(want)) passed++;
  else { failed++; console.log(`  FAIL ${name}\n    got ${JSON.stringify(got)}  want ${JSON.stringify(want)}`); }
}
async function refuses(name: string, fn: () => unknown, fragment = "") {
  try { await fn(); failed++; console.log(`  FAIL ${name}: it was accepted`); }
  catch (e) {
    const m = (e as Error).message;
    if (!fragment || m.includes(fragment)) passed++;
    else { failed++; console.log(`  FAIL ${name}\n    refused with "${m}"  wanted "${fragment}"`); }
  }
}

const SECRET = "test-secret-not-a-deployment-one";
const cfg: AuthConfig = { secret: SECRET, audience: "beta-copilot", issuer: "https://id.beta.test" };
const NOW = 1_770_000_000_000;
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");

function mint(claims: Record<string, unknown>, header: Record<string, unknown> = { alg: "HS256", typ: "JWT" },
              secret = SECRET): string {
  const signed = `${b64(header)}.${b64(claims)}`;
  return `${signed}.${createHmac("sha256", secret).update(signed).digest("base64url")}`;
}
const valid = () => mint({
  oid: "carlini", upn: "carlini@beta.fr", aud: "beta-copilot",
  iss: "https://id.beta.test", exp: Math.floor(NOW / 1000) + 3600,
});

async function main() {
  const who = await verifyToken(valid(), cfg, NOW);
  check("a valid token yields the representative", who, { repId: "carlini", upn: "carlini@beta.fr" });

  await refuses("a token signed with another secret is refused",
    () => verifyToken(mint({ oid: "guine", upn: "g@beta.fr", aud: "beta-copilot",
      iss: "https://id.beta.test", exp: Math.floor(NOW / 1000) + 3600 }, undefined, "wrong-secret"), cfg, NOW),
    "signature does not verify");

  // The classic. An unsigned token whose header says no algorithm is needed.
  await refuses("alg none is refused",
    () => verifyToken(`${b64({ alg: "none", typ: "JWT" })}.${b64({ oid: "x", upn: "x", exp: 9e9 })}.`, cfg, NOW),
    "unsupported signing algorithm");

  // Signature swapped for an HMAC over the RSA public key is the other classic;
  // here the equivalent is claiming RS256 with no provider configured.
  await refuses("RS256 with no identity provider configured is refused",
    () => verifyToken(mint({ oid: "x", upn: "x", exp: 9e9 }, { alg: "RS256", kid: "k1" }), cfg, NOW),
    "no identity provider");

  await refuses("an expired token is refused",
    () => verifyToken(mint({ oid: "carlini", upn: "c@beta.fr", aud: "beta-copilot",
      iss: "https://id.beta.test", exp: Math.floor(NOW / 1000) - 1 }), cfg, NOW), "expired");

  await refuses("a token for another audience is refused",
    () => verifyToken(mint({ oid: "carlini", upn: "c@beta.fr", aud: "another-app",
      iss: "https://id.beta.test", exp: Math.floor(NOW / 1000) + 3600 }), cfg, NOW), "another audience");

  await refuses("a token from another issuer is refused",
    () => verifyToken(mint({ oid: "carlini", upn: "c@beta.fr", aud: "beta-copilot",
      iss: "https://evil.test", exp: Math.floor(NOW / 1000) + 3600 }), cfg, NOW), "another issuer");

  await refuses("a token not yet valid is refused",
    () => verifyToken(mint({ oid: "carlini", upn: "c@beta.fr", aud: "beta-copilot",
      iss: "https://id.beta.test", nbf: Math.floor(NOW / 1000) + 600,
      exp: Math.floor(NOW / 1000) + 3600 }), cfg, NOW), "not yet valid");

  await refuses("a token with no identity claims is refused",
    () => verifyToken(mint({ aud: "beta-copilot", iss: "https://id.beta.test",
      exp: Math.floor(NOW / 1000) + 3600 }), cfg, NOW), "no verified identity");

  await refuses("a tampered payload is refused", () => {
    const t = valid().split(".");
    t[1] = b64({ oid: "guine", upn: "guine@beta.fr", aud: "beta-copilot",
      iss: "https://id.beta.test", exp: Math.floor(NOW / 1000) + 3600 });
    return verifyToken(t.join("."), cfg, NOW);
  }, "signature does not verify");

  await refuses("nonsense is refused", () => verifyToken("not.a.token", cfg, NOW), "not readable");
  await refuses("an empty token is refused", () => verifyToken("", cfg, NOW), "not a token");

  // How the request carries it.
  check("a bearer header is read", bearerFrom({ authorization: "Bearer abc" }), "abc");
  await refuses("a missing header is refused", () => bearerFrom({}), "no bearer token");
  await refuses("a non bearer scheme is refused",
    () => bearerFrom({ authorization: "Basic abc" }), "no bearer token");
  await refuses("an empty bearer is refused",
    () => bearerFrom({ authorization: "Bearer   " }), "no bearer token");

  // The hole itself: a body that names somebody.
  await refuses("a body naming a representative is refused, not ignored",
    () => assertBodyClaimsNoIdentity({ repId: "guine", isoWeek: "2026-W32" }),
    "identity comes from the token");
  assertBodyClaimsNoIdentity({ isoWeek: "2026-W32" });
  passed++;

  // Refusing to start is part of the control.
  const saved = { j: process.env["AUTH_JWKS_URL"], s: process.env["AUTH_SECRET"] };
  delete process.env["AUTH_JWKS_URL"]; delete process.env["AUTH_SECRET"];
  await refuses("with no authentication configured, the process refuses to start",
    () => assertAuthConfigured(), "no authentication configured");
  process.env["AUTH_SECRET"] = "x";
  assertAuthConfigured(); passed++;
  if (saved.j) process.env["AUTH_JWKS_URL"] = saved.j; else delete process.env["AUTH_JWKS_URL"];
  if (saved.s) process.env["AUTH_SECRET"] = saved.s; else delete process.env["AUTH_SECRET"];

  check("every refusal is the unauthenticated kind, so the edge answers 401",
    await verifyToken("", cfg, NOW).then(() => "accepted", (e) => e instanceof Unauthenticated), true);

  console.log(`\nIDENTITY  ${passed} passed, ${failed} failed, ${passed + failed} checks`);
  if (failed) process.exitCode = 1;
}

void main().catch((e) => { console.error(e); process.exitCode = 1; });
