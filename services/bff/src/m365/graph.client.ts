/**
 * Microsoft Graph, in the representative's own mailbox.
 *
 * S6.2.2 says the recap draft lands in the representative's mailbox, and S6.1.5
 * makes that the evening ritual the sponsor validated. Neither happened: the
 * draft was an identifier returned by a function that called nothing, so the
 * evening had nothing in it to review.
 *
 * Three rules shape this file, and all three come from the specification rather
 * than from caution.
 *
 * The scope is delegated and personal, S12.4. Every write happens as the
 * representative through an on behalf of exchange, never as a service account
 * with tenant wide reach. That is what keeps the IT surface small enough for a
 * pilot to be approved at all.
 *
 * Nothing here can send. S5.5 puts every external action behind a one tap human
 * approval, and S6.1.5 says the application never sends in the representative's
 * name without that gate. `Mail.Send` is refused as a scope, which means a
 * mistake in a caller cannot become a sent email: the token would not carry the
 * permission.
 *
 * And it fails closed. With no Entra registration configured it refuses and
 * says so, in the same way transcription refuses rather than inventing a
 * transcript. A draft nobody can find is worse than a draft nobody promised.
 *
 * Specification: R5.1.a, R9.2, R10.1.a. Evidence: S6.1.5, S6.2.2, S5.5, S12.4.
 */
import { onBehalfOf } from "../../../../packages/core/src/domain.js";

export class NoGraphConfigured extends Error {
  constructor() {
    super(
      "Microsoft 365 n'est pas configure. Le brouillon n'a pas ete cree dans " +
      "votre boite; le compte rendu reste disponible a copier.",
    );
    this.name = "NoGraphConfigured";
  }
}

export interface GraphConfig {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  /** Where Graph is. Configurable so a sovereign cloud can be pointed at. */
  base: string;
  authority: string;
}

export function graphConfig(): GraphConfig | null {
  const tenantId = process.env["GRAPH_TENANT_ID"]?.trim();
  const clientId = process.env["GRAPH_CLIENT_ID"]?.trim();
  const clientSecret = process.env["GRAPH_CLIENT_SECRET"]?.trim();
  if (!tenantId || !clientId || !clientSecret) return null;
  return {
    tenantId, clientId, clientSecret,
    base: process.env["GRAPH_BASE"]?.trim() || "https://graph.microsoft.com/v1.0",
    authority: process.env["GRAPH_AUTHORITY"]?.trim() || "https://login.microsoftonline.com",
  };
}

/** The only scopes phase one asks for, S12.4. Mail.Send is deliberately absent. */
export const PHASE_ONE_SCOPES = [
  "https://graph.microsoft.com/Mail.ReadWrite",
  "https://graph.microsoft.com/Calendars.ReadWrite",
  "https://graph.microsoft.com/Tasks.ReadWrite",
] as const;

/**
 * Exchange the representative's token for one Graph will accept.
 *
 * The domain's onBehalfOf already refuses Mail.Send and is asserted in the
 * gate; it is called here so that refusal is on the path a request takes, not
 * only in a test.
 */
export async function exchangeForGraphToken(
  userToken: string, scopes: readonly string[] = PHASE_ONE_SCOPES,
  cfg: GraphConfig | null = graphConfig(),
): Promise<string> {
  if (!cfg) throw new NoGraphConfigured();
  for (const scope of scopes) onBehalfOf(userToken, scope);

  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    assertion: userToken,
    scope: scopes.join(" "),
    requested_token_use: "on_behalf_of",
  });
  const res = await fetch(`${cfg.authority}/${cfg.tenantId}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`l'echange de jeton Microsoft a echoue: ${res.status} ${detail.slice(0, 160)}`);
  }
  const json = (await res.json()) as { access_token?: string };
  if (!json.access_token) throw new Error("Microsoft n'a pas renvoye de jeton");
  return json.access_token;
}

export interface DraftCreated {
  id: string;
  webLink: string | null;
  /** Always false. This file has no path that sets it true. */
  sent: false;
  store: "m365";
}

/**
 * Create a draft in the representative's own mailbox.
 *
 * POST /me/messages creates a draft and does not send it. The send endpoint is
 * a different call this file does not make and a scope this file does not ask
 * for, so "never sends" is enforced by what the token can do rather than by
 * this function remembering not to.
 */
export async function createMailDraftInMailbox(
  userToken: string,
  draft: { to: string; subject: string; body: string },
  cfg: GraphConfig | null = graphConfig(),
): Promise<DraftCreated> {
  if (!cfg) throw new NoGraphConfigured();
  if (!draft.to.trim()) throw new Error("a draft needs a recipient");

  const token = await exchangeForGraphToken(userToken, PHASE_ONE_SCOPES, cfg);
  const res = await fetch(`${cfg.base}/me/messages`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      subject: draft.subject,
      body: { contentType: "Text", content: draft.body },
      toRecipients: [{ emailAddress: { address: draft.to } }],
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Microsoft Graph a repondu ${res.status}: ${detail.slice(0, 160)}`);
  }
  const json = (await res.json()) as { id?: string; webLink?: string; isDraft?: boolean };
  if (!json.id) throw new Error("Graph n'a pas renvoye d'identifiant de brouillon");
  // Graph says whether it is a draft. If it ever says otherwise, that is a
  // failure worth stopping on rather than reporting as success.
  if (json.isDraft === false) {
    throw new Error("Graph a renvoye un message qui n'est pas un brouillon, R5.1");
  }
  return { id: json.id, webLink: json.webLink ?? null, sent: false, store: "m365" };
}

/**
 * The subject and body of the recap, in French.
 *
 * S11.1 forbids dash characters in generated French prose, and the note's own
 * paste rendering already honours that, so the body is built from it.
 */
export function recapDraft(accountName: string, noteText: string): {
  subject: string; body: string;
} {
  return {
    subject: `Compte rendu de visite, ${accountName}`,
    body:
      `Compte rendu de la visite chez ${accountName}.\n\n${noteText}\n\n` +
      "Ce brouillon a ete prepare automatiquement. Relisez le avant envoi.",
  };
}

/**
 * The calendar, R10.2 and S6.1.2.
 *
 * "The representative's calendar of record is Outlook, not the app." That is a
 * contract, not a preference: it was demonstrated to the sponsor on 30 July and
 * it decides who wins when the two disagree. Outlook does.
 *
 * So the plan is written out as events the rep owns, and what they change in
 * Outlook is read back and wins over what the app proposed. syncCalendar in the
 * domain counted stops and called that a sync; nothing reached a calendar.
 */
export interface CalendarStop {
  id: string;
  name: string;
  arriveMinutes: number;
  departMinutes: number;
  geo?: { lat: number; lon: number };
}

export interface SyncedEvent {
  stopId: string;
  eventId: string;
  startsAt: string;
  endsAt: string;
}

const iso = (day: Date, minutes: number): string => {
  const d = new Date(day);
  d.setHours(Math.floor(minutes / 60), Math.round(minutes % 60), 0, 0);
  return d.toISOString();
};

/**
 * Write the accepted day into the representative's own calendar.
 *
 * Events carry the stop id in a single value extended property so the same day
 * written twice updates rather than duplicates. A rep who reloads their plan
 * must not find the morning twice in Outlook.
 */
export async function writeDayToCalendar(
  userToken: string, day: Date, stops: CalendarStop[],
  cfg: GraphConfig | null = graphConfig(),
): Promise<SyncedEvent[]> {
  if (!cfg) throw new NoGraphConfigured();
  const token = await exchangeForGraphToken(userToken, PHASE_ONE_SCOPES, cfg);
  const existing = await readDayFromCalendar(userToken, day, cfg, token);
  const byStop = new Map(existing.map((e) => [e.stopId, e]));

  const out: SyncedEvent[] = [];
  for (const stop of stops) {
    const body = {
      subject: `Visite ${stop.name}`,
      start: { dateTime: iso(day, stop.arriveMinutes), timeZone: "Europe/Paris" },
      end: { dateTime: iso(day, stop.departMinutes), timeZone: "Europe/Paris" },
      ...(stop.geo ? { location: { displayName: stop.name } } : {}),
      singleValueExtendedProperties: [
        { id: "String {a1b2c3d4-0000-0000-0000-000000000001} Name BetaStopId", value: stop.id },
      ],
    };
    const found = byStop.get(stop.id);
    const res = await fetch(
      found ? `${cfg.base}/me/events/${found.eventId}` : `${cfg.base}/me/events`,
      {
        method: found ? "PATCH" : "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    if (!res.ok) throw new Error(`Graph a repondu ${res.status} en ecrivant le calendrier`);
    const json = (await res.json()) as { id?: string };
    out.push({
      stopId: stop.id, eventId: json.id ?? found?.eventId ?? "",
      startsAt: iso(day, stop.arriveMinutes), endsAt: iso(day, stop.departMinutes),
    });
  }
  return out;
}

/**
 * Read the day back, so a change made in Outlook wins.
 *
 * This is the half that makes Outlook the record rather than a copy. Without
 * it the app would overwrite a rep who moved a meeting in the calendar they
 * actually live in, which is the fastest way to make them stop using either.
 */
export async function readDayFromCalendar(
  userToken: string, day: Date,
  cfg: GraphConfig | null = graphConfig(),
  reuseToken?: string,
): Promise<SyncedEvent[]> {
  if (!cfg) throw new NoGraphConfigured();
  const token = reuseToken ?? await exchangeForGraphToken(userToken, PHASE_ONE_SCOPES, cfg);
  const start = new Date(day); start.setHours(0, 0, 0, 0);
  const end = new Date(day); end.setHours(23, 59, 59, 0);
  const url = `${cfg.base}/me/calendarView`
    + `?startDateTime=${start.toISOString()}&endDateTime=${end.toISOString()}`
    + `&$expand=singleValueExtendedProperties($filter=id eq 'String {a1b2c3d4-0000-0000-0000-000000000001} Name BetaStopId')`;
  const res = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Graph a repondu ${res.status} en lisant le calendrier`);
  const json = (await res.json()) as {
    value?: {
      id: string; start?: { dateTime?: string }; end?: { dateTime?: string };
      singleValueExtendedProperties?: { value?: string }[];
    }[];
  };
  return (json.value ?? [])
    .map((e) => ({
      stopId: e.singleValueExtendedProperties?.[0]?.value ?? "",
      eventId: e.id,
      startsAt: e.start?.dateTime ?? "",
      endsAt: e.end?.dateTime ?? "",
    }))
    .filter((e) => e.stopId !== "");
}

/**
 * Reconcile: Outlook wins on timing, the plan wins on membership.
 *
 * A rep who moved a visit in Outlook meant it. A visit deleted from Outlook is
 * a visit they dropped. But a stop the plan added that is not in Outlook yet is
 * not a deletion, it is something not written out, so it survives.
 */
export function reconcile(
  planned: CalendarStop[], inOutlook: SyncedEvent[], writtenOut?: string[],
): { stops: CalendarStop[]; movedInOutlook: string[]; droppedInOutlook: string[] } {
  const seen = new Map(inOutlook.map((e) => [e.stopId, e]));
  // What was written out is what a deletion can be inferred from. Without it,
  // a stop that has simply never reached the calendar is indistinguishable from
  // one the representative deleted, and the first version treated it as
  // deleted, which silently dropped every newly added visit.
  const written = new Set(writtenOut ?? inOutlook.map((e) => e.stopId));
  const moved: string[] = [];
  const dropped: string[] = [];

  const stops = planned.filter((s) => {
    const e = seen.get(s.id);
    if (!e) {
      if (written.has(s.id)) { dropped.push(s.id); return false; }
      return true;   // never written out, so its absence says nothing
    }
    const at = new Date(e.startsAt);
    const startMin = at.getHours() * 60 + at.getMinutes();
    if (Math.abs(startMin - s.arriveMinutes) > 1) {
      moved.push(s.id);
      const length = s.departMinutes - s.arriveMinutes;
      s.arriveMinutes = startMin;
      s.departMinutes = startMin + length;
    }
    return true;
  }).sort((a, b) => a.arriveMinutes - b.arriveMinutes);

  return { stops, movedInOutlook: moved, droppedInOutlook: dropped };
}
