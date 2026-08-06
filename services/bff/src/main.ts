/**
 * The entrypoint the image starts.
 *
 * Deliberately thin. Everything it does is refuse to start on a configuration
 * the architecture forbids, because a process that boots into a state the gate
 * would have failed is worse than one that does not boot: the first ships, the
 * second gets fixed.
 *
 * The checks below are the same functions the requirement graph asserts, called
 * against the real environment rather than a fixture.
 */
import { assertSecretsFromEnvironment } from "../../../ops/security/controls.js";
import { assertImageStillPortable } from "../../../ops/stores/discipline.js";
import * as http from "node:http";

import { readiness } from "../../../ops/packaging/image.js";
import { planDay, debrief, voiceAction, decideInjection, editPlan, syncPlanToCalendar, planTheWeek } from "./routes/index.js";
import { transcribe, asrUrl, NoRecogniserConfigured } from "./routes/transcribe.js";
import { openLedger } from "./ledger/index.js";
import {
  bearerFrom, verifyToken, assertBodyClaimsNoIdentity, assertAuthConfigured,
  authConfig, Unauthenticated,
} from "./auth/identity.js";
import { createHmac } from "node:crypto";
import { accessSync, constants as fsConstants, existsSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as nodePath from "node:path";

const PORT = Number(process.env["PORT"] ?? 8080);

/**
 * The configuration this application reads. Declared rather than discovered,
 * because scanning the whole process environment picks up whatever else is on
 * the machine: the first run of this check failed on an unrelated API key in a
 * developer's shell, which is a true finding about the shell and a false one
 * about the application.
 */
const CONFIG_KEYS = ["PORT", "DATA_DIR", "LEDGER_URL", "REGION", "TENANT_ID", "APP_ORIGIN"] as const;

function appConfig(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of CONFIG_KEYS) {
    const v = process.env[k];
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function bootChecks(): void {
  // R52.1. Secrets arrive from the platform, never inline in our configuration.
  assertSecretsFromEnvironment(appConfig());

  // R53.3. The ledger is the one dependency outside the image, by environment.
  assertImageStillPortable({
    externalDependencies: ["ledger"],
    configuredBy: "environment",
  });

  // R53.1 in spirit: without a ledger there is nothing to isolate tenants in.
  if (!process.env["LEDGER_URL"]) {
    throw new Error("LEDGER_URL is not set: the ledger is a connection string, R53.3");
  }
}

/**
 * R47.3. Named stores, never a bare boolean, and never a guess.
 *
 * This reported the ledger up because LEDGER_URL was set, which is a statement
 * about this process's environment and not about the database. A health check
 * that cannot go red when the store is down is a green light wired to nothing,
 * so the ledger is asked and the analytical directory is opened.
 */
export async function health(): Promise<{
  ok: boolean; stores: Record<string, boolean>; detail: Record<string, string>;
}> {
  const detail: Record<string, string> = {};

  const ledger = openLedger();
  let ledgerUp = false;
  if (!ledger) { detail["ledger"] = "no LEDGER_URL configured"; }
  else {
    const probe = await ledger.probe();
    ledgerUp = probe.up;
    detail["ledger"] = probe.detail;
  }

  const dir = process.env["DATA_DIR"];
  let analyticalUp = false;
  if (!dir) { detail["analytical"] = "no DATA_DIR configured"; }
  else {
    try { accessSync(dir, fsConstants.W_OK); analyticalUp = true; detail["analytical"] = `${dir} writable`; }
    catch (e) { detail["analytical"] = (e as Error).message; }
  }

  return { ...readiness({ ledger: ledgerUp, analytical: analyticalUp }), detail };
}

/**
 * The server.
 *
 * Node's own http rather than a framework, deliberately: the routes below are
 * the boot surface, not the product, and adding a dependency to serve two of
 * them would be the tail wagging the dog. The BFF routes proper arrive when
 * they are wired to the services that already exist.
 */
/** Where the built interface is, if it has been built. */
const WEB_ROOT = nodePath.resolve(
  process.env["WEB_ROOT"] ?? nodePath.join(nodePath.dirname(fileURLToPath(import.meta.url)), "../../../apps/mobile/dist"),
);

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
};

/**
 * Serve a built file, or the shell.
 *
 * Unknown paths fall through to index.html because the interface routes on the
 * client. The path is resolved and then checked to be inside the root, so a
 * request for ../../etc/passwd resolves out of the root and is refused rather
 * than served.
 */
function serveStatic(pathname: string, res: http.ServerResponse): boolean {
  if (!existsSync(WEB_ROOT)) return false;
  const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  let file = nodePath.resolve(WEB_ROOT, rel);
  if (!file.startsWith(WEB_ROOT + nodePath.sep) && file !== WEB_ROOT) return false;
  if (!existsSync(file) || !statSync(file).isFile()) {
    file = nodePath.join(WEB_ROOT, "index.html");
    if (!existsSync(file)) return false;
  }
  const ext = nodePath.extname(file);
  res.statusCode = 200;
  res.setHeader("content-type", MIME[ext] ?? "application/octet-stream");
  // Hashed asset names may be cached hard; the shell never may, or a release
  // leaves handsets running the previous interface against the new routes.
  // The shell and the worker are never cached hard: a release that cannot
  // replace its own service worker is a release that cannot be rolled back.
  const volatile = ext === ".html" || file.endsWith("sw.js") || ext === ".webmanifest";
  res.setHeader("cache-control", volatile ? "no-cache" : "public, max-age=31536000, immutable");
  res.end(readFileSync(file));
  return true;
}

export function createServer() {
  return http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
    res.setHeader("content-type", "application/json");

    // The application is served from its own origin and calls this one, so the
    // browser needs to be told that is allowed. The allowed origin is
    // configuration rather than a wildcard: a wildcard here would let any page
    // on the representative's phone call this API with their session.
    const allowed = process.env["APP_ORIGIN"] ?? "http://localhost:5173";
    res.setHeader("access-control-allow-origin", allowed);
    res.setHeader("access-control-allow-headers", "content-type");
    res.setHeader("access-control-allow-methods", "GET, POST, OPTIONS");
    if (req.method === "OPTIONS") { res.statusCode = 204; res.end(); return; }

    // Root belongs to the interface once there is one to serve. Health kept it,
    // so the handset asked for the application and was handed a status document.
    if (url.pathname === "/health" || (url.pathname === "/" && !existsSync(WEB_ROOT))) {
      // Dictation availability is part of readiness: a rep who is offered a
      // microphone that cannot work will stop trusting the rest of it.
      void health().then((base) => {
        const h = { ...base, dictation: asrUrl() ? "available" : "not configured" };
        res.statusCode = h.ok ? 200 : 503;
        res.end(JSON.stringify(h, null, 2));
      });
      return;
    }

    // A token for local running, and only when it is asked for explicitly.
    //
    // There is no identity provider on a laptop, so without this the product
    // cannot be run at all outside a deployment. It exists only when DEV_LOGIN
    // is set and a shared secret is configured, and it says so in the log every
    // time it mints one, because an authentication bypass that is quiet is an
    // authentication bypass that ships.
    if (req.method === "POST" && url.pathname === "/dev-login") {
      const cfg = authConfig();
      if (process.env["DEV_LOGIN"] !== "1" || !cfg.secret) {
        res.statusCode = 404;
        res.end(JSON.stringify({ error: "not found" }));
        return;
      }
      const repId = process.env["DEV_REP_ID"] ?? "carlini";
      const upn = process.env["DEV_REP_UPN"] ?? `${repId}@beta.fr`;
      const claims = {
        oid: repId, upn, aud: cfg.audience, iss: cfg.issuer,
        exp: Math.floor(Date.now() / 1000) + 8 * 3600,
      };
      const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
      const signed = `${b64({ alg: "HS256", typ: "JWT" })}.${b64(claims)}`;
      const token = `${signed}.${createHmac("sha256", cfg.secret).update(signed).digest("base64url")}`;
      console.warn(`DEV_LOGIN issued a token for ${upn}. This must not be set in a deployment.`);
      res.statusCode = 200;
      res.end(JSON.stringify({ token, repId, upn }));
      return;
    }

    // Audio is its own route because it is bytes rather than JSON, and because
    // it is the one payload that must never be written down here, S14.3.
    if (req.method === "POST" && url.pathname === "/transcribe") {
      const chunks: Buffer[] = [];
      const startedAt = Date.now();
      req.on("data", (c: Buffer) => { chunks.push(c); });
      req.on("end", () => {
        void (async () => {
          try {
            // Audio is identified too. An unauthenticated upload endpoint is
            // an open door to whatever the recogniser costs per minute.
            await verifyToken(bearerFrom(req.headers));
            const audio = new Uint8Array(Buffer.concat(chunks));
            // The basis travels in headers because the body is the audio.
            const basis = String(req.headers["x-capture-basis"] ?? "");
            // R4.2. A partial is the same transcription with a shorter life:
            // it reaches the screen and nothing else. It is never a note.
            const isPartial = url.searchParams.get("partial") === "1";
            const out = await transcribe(
              audio, req.headers["content-type"] ?? "audio/webm", startedAt, () => Date.now(),
              {
                visitId: String(req.headers["x-visit-id"] ?? ""),
                basis: basis as never,
                ...(req.headers["x-consent-given-by"]
                  ? { consentGivenBy: String(req.headers["x-consent-given-by"]) } : {}),
              },
            );
            res.statusCode = 200;
            res.end(JSON.stringify({ ...out, partial: isPartial }));
          } catch (e) {
            // 501 for "this deployment has no recogniser", which is a
            // configuration fact, not a bad request from the handset.
            res.statusCode = e instanceof Unauthenticated ? 401
              : e instanceof NoRecogniserConfigured ? 501 : 422;
            res.end(JSON.stringify({ refused: (e as Error).message }));
          }
        })();
      });
      return;
    }

    // The two use cases. Every handler refuses what the layer refuses, and the
    // refusal reaches the caller as a 4xx with the reason rather than a 500,
    // because a refused action is a correct outcome and not a fault.
    if (req.method === "POST" && ["/plan", "/plan/edit", "/plan/sync", "/plan/week", "/debrief", "/voice", "/injection"].includes(url.pathname)) {
      let body = "";
      req.on("data", (c) => { body += c; });
      req.on("end", () => {
        void (async () => {
        try {
          const input = body ? JSON.parse(body) : {};
          // Identity first, before the body is believed about anything.
          // The raw token travels with the identity because the delegated
          // Graph exchange needs it, S12.4. It is never logged and never stored.
          const raw = bearerFrom(req.headers);
          const who = { ...(await verifyToken(raw)), token: raw };
          assertBodyClaimsNoIdentity(input);
          const out = await (
            url.pathname === "/plan" ? planDay(who, input) :
            url.pathname === "/plan/edit" ? editPlan(who, input) :
            url.pathname === "/plan/sync" ? syncPlanToCalendar(who, input) :
            url.pathname === "/plan/week" ? planTheWeek(who, input) :
            url.pathname === "/debrief" ? debrief(who, input) :
            // R3.4. Accepted or declined, the decision is recorded. The
            // injection ratio is how adoption is measured, and a decision that
            // never leaves the handset is a decision nobody can measure.
            url.pathname === "/injection"
              ? decideInjection(
                  who, input.prospectId,
                  // The screen speaks in verbs and the ledger in outcomes.
                  input.decision === "accept" ? "accepted"
                    : input.decision === "decline" ? "declined"
                    : input.decision,
                  input.reason,
                  input.declineReason,
                ) :
            voiceAction(who, input.utterance));
          res.statusCode = 200;
          res.end(JSON.stringify(out, null, 2));
        } catch (e) {
          // 401 for "we do not know who you are", 422 for "we know, and no".
          res.statusCode = e instanceof Unauthenticated ? 401 : 422;
          res.end(JSON.stringify({ refused: (e as Error).message }, null, 2));
        }
        })();
      });
      return;
    }

    // The handset app, from the same image and the same origin.
    //
    // One artefact, R47: shipping the interface separately would mean a second
    // thing to deploy, a second version to keep in step, and a cross origin
    // policy to maintain between two halves of one product.
    if (req.method === "GET" && serveStatic(url.pathname, res)) return;

    // R47.3 in spirit: readiness names the stores, and so does its absence.
    res.statusCode = 404;
    res.end(JSON.stringify({ error: "not found",
      available: ["GET /health", "POST /plan", "POST /debrief", "POST /voice",
        "POST /injection", "POST /transcribe", "POST /plan/edit", "POST /plan/sync", "POST /plan/week"] }));
  });
}

export async function main(): Promise<void> {
  bootChecks();
  // X1. Refuse to start rather than serve requests that choose their own
  // identity. This was the shape of the hole: the routes read repId from the
  // body while the domain beside them stated the opposite invariant.
  assertAuthConfigured();
  if (process.env["DEV_LOGIN"] === "1") {
    console.warn("DEV_LOGIN is on: /dev-login will mint tokens. Not for a deployment.");
  }

  const ledger = openLedger();
  if (ledger) {
    // Migrations are idempotent, so a restart converges rather than needing a
    // separate step somebody has to remember.
    if (process.env["MIGRATE_ON_BOOT"] !== "0") await ledger.migrate();
    // R54. Refuse to serve rather than serve without isolation. A multi tenant
    // product whose isolation is off is not a degraded product, it is a breach
    // waiting for its first second tenant.
    await ledger.assertIsolationEnforced();
  }

  const h = await health();
  if (!h.ok) {
    const down = Object.entries(h.stores).filter(([, up]) => !up)
      .map(([n]) => `${n} (${h.detail[n]})`);
    throw new Error(`not ready: ${down.join(", ")}`);
  }
  createServer().listen(PORT, () => {
    console.log(`beta copilot listening on http://localhost:${PORT}`);
    console.log(`stores ${Object.keys(h.stores).join(" and ")} up`);
    console.log(`dictation ${asrUrl() ? "available" : "not configured, typed entry only"}`);
  });
}

// Run when invoked directly, whichever extension we are being run as. This
// tested for "main.ts", so the compiled image started, matched nothing, and
// exited zero without listening: a container that looked like a clean shutdown
// on every restart rather than like a fault.
const entry = process.argv[1] ?? "";
if (/(^|[\\/])main\.(ts|js)$/.test(entry)) {
  main().catch((e) => { console.error(String(e instanceof Error ? e.message : e)); process.exit(1); });
}
