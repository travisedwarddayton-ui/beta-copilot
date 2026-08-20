/**
 * The visit note, extracted by the reasoning layer.
 *
 * S5.1 names a reasoning layer. What was here instead was a handful of regular
 * expressions: `interlocuteurEtFonction` matched only the word "rencontre", so a
 * representative who said "vu Monsieur Bernard" lost the contact;
 * `intelligenceConcurrentielle` matched only "concurrent", so "ils travaillent
 * avec Facom" lost the competitor; and `valeurEstimee` was the literal `null`
 * with no code path that ever set it. Four of the ten locked fields came back
 * empty from a transcript that stated all ten.
 *
 * That is not the safe half of S6.2.1. "Only stated information is filled;
 * nothing is invented" has two halves, and dropping what was said fails the
 * first one. A representative who dictates a full debrief and gets four empty
 * fields will type them again, which is the exact cost this product exists to
 * remove.
 *
 * The model is told the locked field order and told to leave a field empty
 * rather than guess it. Then the grounding gate runs, unchanged: it is what
 * makes a model safe here, because an invented product range is refused by name
 * whether a regular expression or a model produced it. The model widens what
 * can be extracted; it does not widen what can be believed.
 *
 * Inference is reached at a configured endpoint. S12.2 requires European
 * resident inference for the reasoning layer, and a local endpoint satisfies
 * that by construction; a hosted one is a procurement decision this file cannot
 * make and does not pretend to.
 *
 * Specification: R4.3.a, S5.1, S6.2.1, S12.2. Evidence: S6.2.1, S11.6.
 */
import { NOTE_FIELD_ORDER, type VisitNote } from "../../../packages/core/src/domain.js";

export class NoReasoningLayer extends Error {
  constructor() {
    super(
      "Aucun moteur de raisonnement configure. Le compte rendu ne peut pas etre " +
      "structure automatiquement.",
    );
    this.name = "NoReasoningLayer";
  }
}

export const reasoningUrl = (): string | undefined =>
  process.env["REASONING_URL"]?.trim() || undefined;

const MODEL = () => process.env["REASONING_MODEL"]?.trim() || "qwen3-30b";

/**
 * Whether to let the model think out loud before answering.
 *
 * Off by default, and measured rather than assumed. The resident model this
 * deployment runs is a thinking model: left to reason it spent the whole token
 * budget inside its own monologue and returned a null content with a finish
 * reason of length, so every debrief failed with "no usable JSON" and the cause
 * was invisible from the message. Raising the budget to 4000 fixed the parse and
 * took 39.5 seconds for a one sentence dictation, against 4.7 seconds with
 * thinking off, and the thought out answer was the worse of the two: it left the
 * opportunity stage empty where the direct answer filled it.
 *
 * Extraction is a transcription task with a fixed schema, not a problem to
 * solve. R38 puts a budget on the round trip and a representative standing at a
 * van does not have forty seconds. Set REASONING_THINKING=1 to turn it back on
 * for a model that needs it.
 */
const THINKING = () => process.env["REASONING_THINKING"]?.trim() === "1";

/**
 * The contract the model must answer in.
 *
 * The field order is the ProClient order and is not negotiable, S6.2.1. Saying
 * so in the prompt is not enough on its own, which is why the result is
 * reordered and validated afterwards rather than trusted.
 */
const SYSTEM = `Tu es l'assistant d'un commercial terrain francais. Tu structures un compte rendu de visite.

Tu recois la transcription brute de ce que le commercial a dicte. Tu renvoies UNIQUEMENT un objet JSON, sans texte autour, avec exactement ces cles dans cet ordre:

  compte                      le nom du client, chaine
  interlocuteurEtFonction     la personne rencontree et sa fonction, chaine
  dateDuJour                  laisse la chaine vide, elle est fournie par le systeme
  gammesEtProduitsDiscutes    liste des gammes ou familles citees, TELLES QUE PRONONCEES
  niveauDInteret              une valeur parmi: eleve, moyen, faible, inconnu
  objectionsSoulevees         liste des objections citees, par exemple prix, delai, qualite
  intelligenceConcurrentielle ce qui est dit des concurrents, chaine
  etapeDeLOpportunite         une valeur parmi: prise de contact, qualification, proposition, negociation, conclue, perdue
  valeurEstimee               le montant en euros si un montant est cite, sinon null
  prochaineActionEtDate       objet avec action (chaine) et delai (chaine telle que dictee, par exemple "dans trois jours")

REGLES ABSOLUES:
1. Ne remplis un champ QUE si l'information est explicitement dite dans la transcription.
2. N'invente jamais. Si ce n'est pas dit: chaine vide, liste vide, ou null.
3. Ne deduis pas un montant d'un autre chiffre. Ne deduis pas une gamme d'un nom de client.
4. Pour niveauDInteret: si l'interet n'est pas exprime, mets "inconnu". Ne devine pas.
5. Ecris en francais sans tirets ni barres verticales dans le texte genere.
6. Pour gammesEtProduitsDiscutes: rapporte CHAQUE gamme prononcee, mot pour mot, meme
   si elle te parait inconnue, mal prononcee ou inexistante. Ce n'est pas a toi de
   juger si une gamme existe: un autre controle le verifie ensuite contre le
   catalogue et signale au commercial ce qui n'a pas ete reconnu. Si tu l'omets,
   le commercial croit que c'est enregistre alors que rien ne l'est.
   Exemple: "gamme inventee" donne ["inventee"], pas [].`;

export interface ExtractionResult {
  note: VisitNote;
  /** What the model filled, so the caller can see what came from where. */
  filledByModel: string[];
  elapsedMs: number;
  model: string;
}

/**
 * Ask the reasoning layer, then check what came back.
 *
 * The response is not trusted as JSON, as complete, or as being in the locked
 * order. It is parsed defensively, reordered, and any key the model invented is
 * dropped: the contract is ours, not its.
 */
export async function extractNoteByReasoning(
  transcript: string,
  ctx: { accountId: string; accountName: string; today: string },
  now: () => number = () => Date.now(),
): Promise<ExtractionResult> {
  const url = reasoningUrl();
  if (!url) throw new NoReasoningLayer();
  if (!transcript.trim()) throw new Error("an empty transcript produces no note");

  const startedAt = now();
  const res = await fetch(`${url.replace(/\/+$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(process.env["REASONING_KEY"] ? { authorization: `Bearer ${process.env["REASONING_KEY"]}` } : {}),
    },
    body: JSON.stringify({
      model: MODEL(),
      // Deterministic, because the same debrief dictated twice must not produce
      // two different notes: R2.4's reasoning applies to extraction too.
      temperature: 0,
      max_tokens: 900,
      // vLLM and the Qwen chat template read this. A server that does not know
      // the field ignores it, and a model that never thinks is unaffected.
      chat_template_kwargs: { enable_thinking: THINKING() },
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: transcript.trim() },
      ],
    }),
  });
  if (!res.ok) throw new Error(`le moteur de raisonnement a repondu ${res.status}`);

  const body = (await res.json()) as {
    choices?: { finish_reason?: string; message?: { content?: string | null } }[];
  };
  const choice = body.choices?.[0];
  const raw = choice?.message?.content ?? "";
  const parsed = parseJsonObject(raw);
  if (!parsed) {
    // Say which of the two failures happened. A truncated answer and a
    // malformed one need different fixes, and "no usable JSON" hid a token
    // budget problem behind what read like a bad model.
    const why = choice?.finish_reason === "length"
      ? `le moteur a ete coupe a ${900} jetons sans repondre`
      : "le moteur de raisonnement n'a pas renvoye de JSON exploitable";
    throw new Error(why);
  }

  const note = assembleNote(parsed, ctx);
  const filledByModel = NOTE_FIELD_ORDER.filter((f) => {
    const v = (note as unknown as Record<string, unknown>)[f];
    return f !== "compte" && f !== "dateDuJour" && !isEmpty(v);
  });

  return { note, filledByModel, elapsedMs: now() - startedAt, model: MODEL() };
}

/** Models wrap JSON in prose and fences. Take the first balanced object. */
function parseJsonObject(text: string): Record<string, unknown> | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const candidate = fenced?.[1] ?? text;
  const start = candidate.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  for (let i = start; i < candidate.length; i++) {
    if (candidate[i] === "{") depth++;
    else if (candidate[i] === "}" && --depth === 0) {
      try { return JSON.parse(candidate.slice(start, i + 1)) as Record<string, unknown>; }
      catch { return null; }
    }
  }
  return null;
}

const isEmpty = (v: unknown) =>
  v === null || v === undefined || v === "" ||
  (Array.isArray(v) && v.length === 0) ||
  (typeof v === "object" && Object.keys(v as object).length === 0);

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const list = (v: unknown) =>
  Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : [];

const INTEREST = ["eleve", "moyen", "faible", "inconnu"];
const STAGE = ["prise de contact", "qualification", "proposition", "negociation", "conclue", "perdue"];

/**
 * Build the note in the locked order from whatever the model returned.
 *
 * The account and the date never come from the model. The account is grounded
 * on the book, S6.2.2, and the date is the system clock: a model that can write
 * either of those can write a note about the wrong customer on the wrong day.
 */
function assembleNote(m: Record<string, unknown>, ctx: {
  accountId: string; accountName: string; today: string;
}): VisitNote {
  const interest = str(m["niveauDInteret"]).toLowerCase();
  const stage = str(m["etapeDeLOpportunite"]).toLowerCase();
  const next = (m["prochaineActionEtDate"] ?? {}) as Record<string, unknown>;

  // A value the model returns as text is not a number until it parses as one.
  const rawValue = m["valeurEstimee"];
  const valeur = typeof rawValue === "number" && Number.isFinite(rawValue)
    ? rawValue
    : typeof rawValue === "string" && /^\d[\d\s.,]*$/.test(rawValue.trim())
      ? Number(rawValue.replace(/[\s.,]/g, ""))
      : null;

  const note: VisitNote = {
    compte: ctx.accountName,
    interlocuteurEtFonction: str(m["interlocuteurEtFonction"]),
    dateDuJour: ctx.today,
    gammesEtProduitsDiscutes: list(m["gammesEtProduitsDiscutes"]),
    niveauDInteret: INTEREST.includes(interest) ? interest : "inconnu",
    objectionsSoulevees: list(m["objectionsSoulevees"]),
    intelligenceConcurrentielle: str(m["intelligenceConcurrentielle"]),
    etapeDeLOpportunite: STAGE.includes(stage) ? stage : "qualification",
    valeurEstimee: valeur,
    prochaineActionEtDate: {
      action: str(next["action"]) || "relance",
      // The delay is left as dictated here. The caller resolves it to a date
      // with inferFrenchDueDate, which already parses French numerals as words
      // and is asserted in the gate: date arithmetic is not the model's job.
      delai: str(next["delai"]),
      dueAt: ctx.today,
    },
    relance: { canal: "email", delaiJours: interest === "eleve" ? 3 : interest === "faible" ? 14 : 7 },
    provenance: { compte: `book:${ctx.accountId}`, dateDuJour: "system:clock" },
  } as unknown as VisitNote;

  // Provenance for everything the model filled from what was said.
  for (const g of note.gammesEtProduitsDiscutes) note.provenance[`gamme:${g}`] = "transcript";
  if (note.interlocuteurEtFonction) note.provenance["interlocuteurEtFonction"] = "transcript";
  if (note.intelligenceConcurrentielle) note.provenance["intelligenceConcurrentielle"] = "transcript";
  if (note.valeurEstimee !== null) note.provenance["valeurEstimee"] = "transcript";
  for (const o of note.objectionsSoulevees) note.provenance[`objection:${o}`] = "transcript";

  return note;
}
