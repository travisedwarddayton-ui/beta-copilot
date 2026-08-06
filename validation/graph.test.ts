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
  writeDayToCalendar, readDayFromCalendar, reconcile,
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
/** A calendar that keeps what it is given, so duplication can be observed. */
function calendarDouble() {
  const events: { id: string; stopId: string; start: string; end: string; written: number }[] = [];
  const seen: { path: string; body: unknown }[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      res.setHeader("content-type", "application/json");
      if (req.url?.includes("/oauth2/")) { res.end(JSON.stringify({ access_token: "cal-token" })); return; }
      if (req.url?.includes("/calendarView")) {
        res.end(JSON.stringify({
          value: events.map((e) => ({
            id: e.id, start: { dateTime: e.start }, end: { dateTime: e.end },
            singleValueExtendedProperties: [{ value: e.stopId }],
          })),
        }));
        return;
      }
      const body = JSON.parse(raw || "{}") as {
        start?: { dateTime?: string }; end?: { dateTime?: string };
        singleValueExtendedProperties?: { value?: string }[];
      };
      seen.push({ path: req.url ?? "", body });
      const stopId = body.singleValueExtendedProperties?.[0]?.value ?? "";
      const existing = events.find((e) => e.stopId === stopId);
      if (existing) {
        existing.start = body.start?.dateTime ?? existing.start;
        existing.written += 1;
        res.statusCode = 200;
        res.end(JSON.stringify({ id: existing.id }));
        return;
      }
      const ev = {
        id: `ev${events.length + 1}`, stopId,
        start: body.start?.dateTime ?? "", end: body.end?.dateTime ?? "", written: 1,
      };
      events.push(ev);
      res.statusCode = 201;
      res.end(JSON.stringify({ id: ev.id }));
    });
  });
  return { server, events, seen };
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

  // ---------------------------------------------------- R10.2, the calendar
  const cal = calendarDouble();
  const cp = await listen(cal.server);
  const ccfg: GraphConfig = { ...cfg, base: `http://127.0.0.1:${cp}/v1.0`, authority: `http://127.0.0.1:${cp}` };
  const day = new Date("2026-08-06T00:00:00Z");
  const stops = [
    { id: "s1", name: "Technic Pieces Auto", arriveMinutes: 8 * 60, departMinutes: 8 * 60 + 45 },
    { id: "s2", name: "Pieces Auto Vienne", arriveMinutes: 10 * 60, departMinutes: 10 * 60 + 45 },
  ];
  const written = await writeDayToCalendar("rep-token", day, stops, ccfg);
  check("the day is written into the representative's own calendar", written.length === 2);
  check("it writes to /me/events, not a shared calendar",
    cal.seen.some((p) => p.path.includes("/me/events")), cal.seen.map((x) => x.path).join(" "));
  check("each event carries its stop id, so a rewrite updates rather than duplicates",
    cal.seen.some((p) => JSON.stringify(p.body).includes("BetaStopId")));

  // Writing the same day twice must not double the morning.
  cal.events.forEach((e) => { e.written = 0; });
  await writeDayToCalendar("rep-token", day, stops, ccfg);
  check("writing the same day twice updates rather than duplicates",
    cal.events.length === 2, `${cal.events.length} events`);

  // Outlook wins on timing.
  cal.events[0]!.start = "2026-08-06T09:30:00.000Z";
  const back = await readDayFromCalendar("rep-token", day, ccfg);
  const merged = reconcile(stops.map((s2) => ({ ...s2 })), back);
  check("a visit moved in Outlook wins over the plan",
    merged.movedInOutlook.includes("s1"), JSON.stringify(merged.movedInOutlook));
  check("and the day is reordered around it",
    merged.stops[0]!.arriveMinutes <= merged.stops[1]!.arriveMinutes);
  check("its length is preserved when it moves",
    merged.stops.find((x) => x.id === "s1")!.departMinutes
      - merged.stops.find((x) => x.id === "s1")!.arriveMinutes === 45);

  // A stop never written out is not a deletion.
  const unwritten = reconcile(
    [...stops, { id: "s3", name: "New", arriveMinutes: 14 * 60, departMinutes: 14 * 60 + 45 }],
    back, written.map((w) => w.stopId));
  check("a stop not yet written to Outlook is not treated as deleted",
    unwritten.stops.some((x) => x.id === "s3"), JSON.stringify(unwritten.droppedInOutlook));
  // But one that was written and is now gone is a visit the rep dropped.
  const deleted = reconcile(stops.map((x) => ({ ...x })),
    back.filter((e) => e.stopId !== "s2"), written.map((w) => w.stopId));
  check("a visit deleted in Outlook is dropped from the plan",
    deleted.droppedInOutlook.includes("s2") && !deleted.stops.some((x) => x.id === "s2"),
    JSON.stringify(deleted.droppedInOutlook));
  cal.server.close();

  d.server.close();
  console.log(`\nMICROSOFT 365  ${passed} passed, ${failed} failed, ${passed + failed} checks`);
  if (failed) process.exitCode = 1;
}

void main().catch((e) => { console.error(e); process.exitCode = 1; });
