# Audit: how a representative records a visit

> Superseded in part by AUDIT_audio_flow.md, which corrects a misreading of
> S14.3 in an earlier version of this document and audits the audio path in its
> own right.

Date: 2026-08-06. Method: the specified sequence taken from the client
specification, each step traced to the code that implements it, then exercised
against the running container rather than read. Evidence is quoted from the run.

The question this answers: a representative finishes a visit. What happens, what
is specified to happen, and where the two differ.

## The specified sequence

From S6.2.1, S6.2.2, S6.2.3, S6.4.2 and S6.1.5, in order:

1. The representative selects a client or a prospect
2. Records the debrief after the visit, **or during it with the counterpart's consent**
3. Transcription is real, through the serverless transcription function
4. The voice contract holds: tap to talk, no wake word, barge in, the five state
   turn machine, microphone opening only on the audio ended event, echo
   cancellation, adaptive end of speech from 1.5s to 0.8s, latency instrumented
5. A structured note in the locked ProClient field order, ten fields, closed by a
   suggested relance with channel and delay
6. Only stated information is filled; nothing is invented
7. Spoken references resolve to real product codes against the full catalogue in
   short and long designations
8. Client context from the book grounds the account fields
9. The recap email draft lands in the representative's own mailbox
10. Until the write back connector concludes, the note is delivered for manual
    paste, with a SharePoint holding pattern so no note is lost and the manager
    retains visibility

## What actually happens

The representative opens the Visite tab, taps a stop on the plan to bind the note
to an account, and taps to dictate. The handset records real audio and posts it
to `/transcribe`. No recogniser is configured in this deployment, so the route
answers 501 and the screen falls back to typing, which is the R37.1 path and is
honest. The typed or spoken text goes to `/debrief`, which extracts a note,
checks it against the product master, and on success persists it with an
approval and an audit row.

That much works end to end and is verified. What follows is where it diverges.

## Finding 1. The extractor is a keyword matcher, not the reasoning layer

S5.1 names Claude as the reasoning layer. `extractNote` is a set of regular
expressions. Six of the ten locked fields are either hardcoded or matched by one
narrow pattern.

Driven with a transcript that states every field:

> "Visite chez Technic Pieces Auto, vu Monsieur Bernard le chef d atelier, tres
> interesse par la gamme freinage, objection sur le prix, ils travaillent avec
> Facom, potentiel autour de quinze mille euros, rappeler dans trois jours."

| # | Locked field | Result | What the transcript said |
|---|---|---|---|
| 1 | compte | filled | from the book, correct |
| 2 | interlocuteurEtFonction | **empty** | "vu Monsieur Bernard le chef d atelier" |
| 3 | dateDuJour | filled | system clock, correct |
| 4 | gammesEtProduitsDiscutes | filled | "gamme freinage" |
| 5 | niveauDInteret | filled | "tres interesse" |
| 6 | objectionsSoulevees | filled | "objection sur le prix" |
| 7 | intelligenceConcurrentielle | **empty** | "ils travaillent avec Facom" |
| 8 | etapeDeLOpportunite | hardcoded | always "qualification" |
| 9 | valeurEstimee | **null, always** | "potentiel autour de quinze mille euros" |
| 10 | prochaineActionEtDate | **wrong date** | "rappeler dans trois jours" gave today |

`interlocuteurEtFonction` matches only `rencontre ([^.]+)\.`; the rep said "vu".
`intelligenceConcurrentielle` matches only `concurrent ([^.]+)\.`; the rep said
"ils travaillent avec". `valeurEstimee` is `null` in the source with no code
path that ever sets it. `niveauDInteret` is binary: "tres interesse" gives
"eleve" and everything else gives "moyen", so "faible" and "inconnu" are
unreachable. `objectionsSoulevees` recognises the single word "prix".

This does not violate "nothing is invented", which is the safe direction. It
violates the other half of the same sentence: only stated information is filled,
and here stated information is dropped. A rep who dictates a complete debrief
and gets four empty fields back will retype them, which is the exact cost the
product exists to remove.

`inferFrenchDueDate` already parses "dans trois jours" correctly, including the
numeral as a word, and is asserted in the gate. `extractNote` does not call it.

## Finding 2. The voice contract of S6.4.2 is specified, asserted, and not wired

The domain holds the pieces and the gate asserts them. The capture path uses
almost none of them.

| S6.4.2 requirement | In the domain | In the recorder |
|---|---|---|
| Tap to talk, no wake word | yes | yes |
| Echo cancellation | n/a | yes, in the capture constraints |
| Five state turn machine | `reduceTurn` | not driven by the recorder |
| Adaptive end of speech, 1.5s to 0.8s | `endOfSpeechMs`, `SILENCE_*` | **not used**; recording stops on a second tap |
| Barge in | not implemented | not implemented |
| Microphone opens only on audio ended | not implemented | not implemented |
| Latency instrumented end to end | `/transcribe` returns `elapsedMs` | nothing consumes it |

The turn machine is reduced in `main.tsx` for the button label, so the interface
shows a state while the recorder ignores it. That is worse than not having it,
because the screen implies a contract the capture does not keep.

## Finding 3. Nothing leaves the process

The debrief response reports a draft, a store and an approval. Traced:

    stored    {"id":"note:a089...","store":"sharepoint"}
    draft     {"id":"draft:e3df...","sent":false,"to":"carlini@beta.fr"}
    approval  "apr:408b76312c681768"
    persisted {"id":"note:a089...","auditHash":"fecadfac..."}

The note is genuinely persisted to Postgres with a hash chained audit row, and
the approval genuinely binds to the payload. Those are real.

The rest are labels. `store: "sharepoint"` is a string in a synthetic identifier;
no SharePoint call exists. The draft is an identifier; `services/bff/src/m365`
contains no outbound request, so nothing reaches the representative's mailbox
and S6.2.2's "the recap email draft lands in the representative's mailbox for
the evening ritual" does not happen. The evening ritual of S6.1.5 has nothing to
review.

## Finding 4. Three specified steps have no implementation at all

- **Consent.** S6.2.1 permits recording during the visit "with the counterpart's
  consent". Nothing captures, records or asserts consent anywhere in the flow.
  `startCapture` in the domain takes a consent argument; no caller passes it.
- **Reference resolution.** S6.2.2 requires spoken references to resolve to real
  product codes against short and long designations. `resolveReferences` exists
  and is called by nothing. Grounding checks a spoken range against the family
  list, which is a different and weaker thing: it proves the family exists, not
  that a code was resolved.
- **Manual paste and manager visibility.** S6.2.3 is the standing fallback until
  the connector concludes, and it is the only route a note has to the CRM today.
  There is no copy affordance in the interface and no manager view.

## What is sound

Worth separating from the gaps, because these are the parts that carry risk:

- The grounding gate refuses an unsupported range and names it, verified live
- Refusal is fail closed: with no product master, every range is refused
- The account comes from the book, never from the transcript, with provenance
- The approval binds to a payload hash and the audit chain detects tampering
- Nothing is sent: the draft carries `sent: false` and no send path exists
- Audio is never persisted server side, and the transcription route refuses
  rather than inventing a transcript when no recogniser is configured

## The order I would fix these

1. **The extractor.** It is the whole value of the feature and it is the weakest
   part. It should be a call to the reasoning layer with the locked field order
   as the output contract and the grounding gate unchanged behind it. The gate is
   what makes an LLM safe here, and it already works.
2. **The draft into the mailbox.** Without it the evening ritual does not exist,
   and the ritual is the design the sponsor validated.
3. **Manual paste and the SharePoint holding pattern.** This is the only path to
   the CRM before the connector spike concludes, and S6.2.3 makes it the
   fallback the pilot depends on.
4. **The voice contract.** Either wire the turn machine and end of speech
   detection to the recorder, or stop showing a state the recorder does not keep.
5. **Consent.** Small, and it is a legal control rather than a feature.
