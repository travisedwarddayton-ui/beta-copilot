/**
 * Microsoft Graph, against a double that answers.
 *
 * There is no Entra registration here, so the product refuses, which is correct
 * and is asserted. But a path exercised only in its refusing direction is a
 * path nobody has run, so the token exchange, the draft creation and the two
 * rules that make it safe are driven against a local double.
 *
 * The rules being protected: the scope is delegated and personal, S12.4, and
 * nothing can send, S5.5 and S6.1.5. The second is enforced by the token not
 * carrying Mail.Send rather than by a function remembering not to call send,
 * which is the difference between a control and a convention.
 */
import * as http from "node:http";
import {
  createMailDraftInMailbox, exchangeForGraphToken, recapDraft,
  PHASE_ONE_SCOPES, NoGraphConfigured, type GraphConfig,
} from "../services/bff/src/m365/graph.client.js";
import { assertFrenchCopyRule } from "../packages/core/src/domain.js";

let passed = 0, failed = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) passed++;
  else { failed++; console.log(`  FAIL ${name}${detail ? `\n    ${detail}` : ""}`); }
}
async function refuses(name: string, fn: () => unknown, fragment = "") {
  try { await fn(); failed++; console.log(`  FAIL ${name}: it was accepted`); }
  catch (e) {
    const m = (e as Error).message;
    if (!fragment || m.includes(fragment)) passed++;
    else { failed++; console.log(`  FAIL ${name}\n    refused with "${m}"  wanted "${fragment}"`); }
  }
}

/** A Graph that answers, and records what it was asked for. */
function double() {
  const seen: { scopes: string; grant: string; path: string; body: unknown }[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      res.setHeader("content-type", "application/json");
      if (req.url?.includes("/oauth2/")) {
        const p = new URLSearchParams(raw);
        seen.push({
          scopes: p.get("scope") ?? "", grant: p.get("grant_type") ?? "",
          path: req.url, body: null,
        });
        res.statusCode = 200;
        res.end(JSON.stringify({ access_token: "graph-token-for-the-rep" }));
        return;
      }
      seen.push({ scopes: "", grant: "", path: req.url ?? "", body: JSON.parse(raw || "{}") });
      res.statusCode = 201;
      res.end(JSON.stringify({
        id: "AAMkAGI2", webLink: "https://outlook.office.com/mail/drafts/AAMkAGI2", isDraft: true,
      }));
    });
  });
  return { server, seen };
}
const listen = (s: http.Server) => new Promise<number>((r) =>
  s.listen(0, "127.0.0.1", () => r((s.address() as { port: number }).port)));

async function main() {
  const d = double();
  const port = await listen(d.server);
  const cfg: GraphConfig = {
    tenantId: "test-tenant", clientId: "test-client", clientSecret: "test-secret",
    base: `http://127.0.0.1:${port}/v1.0`, authority: `http://127.0.0.1:${port}`,
  };

  // S12.4. Delegated, and only the three scopes phase one asks for.
  const token = await exchangeForGraphToken("rep-token", PHASE_ONE_SCOPES, cfg);
  check("the representative's token is exchanged for a Graph token", token.length > 0);
  const auth = d.seen.find((s) => s.path.includes("/oauth2/"))!;
  check("the exchange is on behalf of the representative",
    auth.grant === "urn:ietf:params:oauth:grant-type:jwt-bearer", auth.grant);
  check("the scopes asked for are the phase one three",
    auth.scopes.split(" ").sort().join(" ") === [...PHASE_ONE_SCOPES].sort().join(" "), auth.scopes);
  // S5.5, S6.1.5. Not "we do not call send": the token cannot send.
  check("Mail.Send is not among them", !auth.scopes.includes("Mail.Send"), auth.scopes);
  await refuses("asking for Mail.Send is refused outright",
    () => exchangeForGraphToken("rep-token", ["https://graph.microsoft.com/Mail.Send"], cfg),
    "Mail.Send");

  // The draft itself.
  const draft = await createMailDraftInMailbox("rep-token",
    { to: "carlini@beta.fr", ...recapDraft("Technic Pieces Auto", "Compte: Technic Pieces Auto") }, cfg);
  check("a draft is created and returns its identifier", draft.id === "AAMkAGI2", draft.id);
  check("the draft is not sent", draft.sent === false);
  check("the rep is given a link to find it", (draft.webLink ?? "").includes("drafts"));

  const post = d.seen.find((s) => s.path.includes("/me/messages"))!;
  // POST /me/messages creates a draft. /sendMail is a different endpoint that
  // this client has no code path to reach.
  check("it posts to the representative's own mailbox, not a shared one",
    post.path.includes("/me/messages"), post.path);
  check("it does not post to any send endpoint",
    !d.seen.some((s) => /sendMail|\/send\b/.test(s.path)));
  const body = post.body as { toRecipients?: { emailAddress?: { address?: string } }[]; subject?: string };
  check("the recipient is the representative's verified address",
    body.toRecipients?.[0]?.emailAddress?.address === "carlini@beta.fr");
  check("the subject names the account", (body.subject ?? "").includes("Technic Pieces Auto"));

  // S11.1. Generated French carries no dash characters.
  const recap = recapDraft("Technic Pieces Auto", "Compte: Technic Pieces Auto");
  try { assertFrenchCopyRule(recap.subject); assertFrenchCopyRule(recap.body); passed++; }
  catch (e) { failed++; console.log(`  FAIL the recap breaks the French copy rule\n    ${(e as Error).message}`); }

  // A message Graph does not call a draft is a failure, not a success.
  const notDraft = http.createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url?.includes("/oauth2/")) { res.end(JSON.stringify({ access_token: "t" })); return; }
    res.statusCode = 201;
    res.end(JSON.stringify({ id: "X", isDraft: false }));
  });
  const p2 = await listen(notDraft);
  await refuses("a message Graph does not call a draft is refused",
    () => createMailDraftInMailbox("rep-token", { to: "a@b.fr", subject: "s", body: "b" },
      { ...cfg, base: `http://127.0.0.1:${p2}/v1.0`, authority: `http://127.0.0.1:${p2}` }),
    "n'est pas un brouillon");
  notDraft.close();

  // Fails closed.
  await refuses("with no Entra registration it refuses rather than pretending",
    () => createMailDraftInMailbox("rep-token", { to: "a@b.fr", subject: "s", body: "b" }, null),
    "Microsoft 365 n'est pas configure");
  try {
    await createMailDraftInMailbox("rep-token", { to: "a@b.fr", subject: "s", body: "b" }, null);
  } catch (e) {
    check("the refusal is its own type, so the route can degrade rather than fail",
      e instanceof NoGraphConfigured);
  }
  await refuses("a draft with no recipient is refused",
    () => createMailDraftInMailbox("rep-token", { to: "  ", subject: "s", body: "b" }, cfg),
    "needs a recipient");

  d.server.close();
  console.log(`\nMICROSOFT 365  ${passed} passed, ${failed} failed, ${passed + failed} checks`);
  if (failed) process.exitCode = 1;
}

void main().catch((e) => { console.error(e); process.exitCode = 1; });
