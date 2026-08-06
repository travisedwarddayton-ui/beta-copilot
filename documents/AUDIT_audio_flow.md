# Audit: the audio path, from microphone to disposal

Date: 2026-08-06. Method: every requirement governing audio taken from the
client specification, traced to code, then exercised against the running
container. Evidence quoted from the run.

## A correction first

An earlier version of the capture audit read S14.3's "no audio recording" as an
absolute prohibition. That is wrong, and the correct reading matters because the
whole control depends on it.

S14.3 is a semicolon list: "disclosure to the caller in the first sentence **for
inbound capture**; no audio recording; purposes limited to...". The recording
item follows the inbound scope and inherits it, and S10.2 states it plainly for
that channel: "Transcription on, audio recording off." S6.2.1 meanwhile permits
the representative to record the debrief "after the visit, **or during it with
the counterpart's consent**". If the prohibition were absolute that consent
clause would be meaningless.

So the rule is three ways, not one:

| Situation | Whose voice | Rule |
|---|---|---|
| Debrief after the visit | the representative's own | recording permitted, no counterpart consent arises |
| Debrief during the visit | the counterpart's too | permitted **only with their consent**, S6.2.1 |
| Inbound telephony, section 10 | the caller's | **no audio recording at all**, transcription only, with disclosure in the first sentence, S10.2 and S14.3 |

Consent is therefore not a nicety attached to a feature. For one of the three
cases it is the entire lawful basis, and it was absent.

## The requirements

| Ref | Requirement |
|---|---|
| S6.2.1 | Debrief recorded after the visit, or during it with the counterpart's consent |
| S6.2.1 | Transcription is real, through the serverless transcription function |
| S6.4.2 | Microphone opens only on the audio ended event; echo cancellation; adaptive end of speech 1.5s to 0.8s; latency instrumented end to end |
| S10.2 | Inbound: transcription on, audio recording off |
| S14.3 | Data minimisation; disclosure in the first sentence for inbound; purposes limited; transfers outside the EU documented until the sovereign swap completes |
| S12.2 | No reliance on United States hosted clouds for Beta data. A prototype recogniser is acceptable for demonstrations on sample or consented data only. Production is European hosted transcription |
| X4.b | Audio either streams to transcription or queues on the device |
| R37.1 | Above the noise floor, voice is not offered; typed entry instead |

## Findings, and what was done

### 1. The lawful basis was never captured. Fixed.

`startCapture` took a consent argument and no caller passed it, in the handset or
the server. Recording during a visit was therefore possible with no basis at all.

Consent is now a gate rather than an argument. The domain refuses
`during-without-consent` outright, and refuses `during-with-consent` unless it is
told who gave it, because a consent nobody can name is not evidence of consent.
The handset asks before the microphone opens and disables dictation until the
answer is complete. The edge re checks it, since a control only the handset
applies is a control any other caller can skip.

Verified live against the container:

    no basis header                          HTTP 422  a capture must belong to a visit
    basis during-without-consent             HTTP 422  requires the counterpart's consent
    basis during-with-consent, nobody named  HTTP 422  consent must record who gave it
    basis after-visit                        HTTP 501  no recogniser configured (the honest refusal)

### 2. Consent could not be demonstrated. Fixed.

GDPR requires that consent can be shown, not merely claimed. The basis and who
gave it are now stored on the note row and folded into the hash chained audit
outcome, so a later edit to the note cannot quietly change what it was recorded
under.

    account_id | capture_basis       | consent_given_by
    c000       | during-with-consent | M. Bernard, chef d atelier

    seq 6  note.persist  stored:during-with-consent

### 3. Audio crossed the network in clear. Fixed.

`ASR_URL` was used as given, so `http://` was accepted and the audio would have
travelled unencrypted. S12.2 is about where the recogniser is, which a hostname
cannot prove, but the transport is checkable and now is: anything but https is
refused, with a loopback exemption for a local engine.

### 4. The code asserted a property it did not have. Fixed by being accurate.

`assertNoServerSideAudio` was called with `streamedToTranscription: true`. The
implementation does not stream: `MediaRecorder` accumulates the whole dictation
into a Blob and posts it once. The assertion passed on a claim that was not true
of the code beneath it, which is the same class of defect as a gate testing a
reference implementation instead of the product.

The server side of the claim does hold, and was tested rather than assumed: a
200KB upload produced no file under `/data`, `/tmp` or `/srv` in the container,
and nothing about the audio reaches the logs.

### 5. Still open

- **Whole file, not a stream.** X4.b permits either streaming to transcription
  or queuing on the device, and a complete in memory recording posted at the end
  is closer to the second. It is defensible for a debrief and it is not what the
  code claims. Streaming would also make the S6.4.2 latency budget meaningful.
- **The S6.4.2 voice contract remains unwired.** Adaptive end of speech, barge
  in, and the microphone opening only on the audio ended event are specified and
  asserted in the domain; the recorder stops on a second tap and consumes none
  of them. Latency is measured by `/transcribe` and consumed by nothing.
- **Sovereignty is not enforceable from here.** Whether the recogniser is EU
  hosted is a procurement fact. What the product can do is refuse plain http,
  which it now does, and record which engine answered, which it does. The rest
  belongs in the IT meeting of S12.2.
- **Inbound capture is not built**, correctly: S10.1 has it on hold pending
  Twilio and Vapi provisioning and data protection sign off. The rule for it is
  now asserted in the domain so the branch cannot be built through it.

## What was sound before this audit

- No audio is persisted server side, verified empirically, not asserted
- Transcription refuses rather than inventing a transcript when no engine answers
- The typed fallback of R37.1 works and is the honest path when dictation cannot
- Echo cancellation, noise suppression and gain control are set on capture
