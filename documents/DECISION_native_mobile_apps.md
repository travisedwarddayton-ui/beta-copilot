# Decision: the product ships as native Android and iOS applications

Status: **hard requirement, confirmed**. Recorded 25 August 2026 and restated the
same day: "it will be a native installed app". Set by Travis Dayton, group CTO,
who owns the technology authority for this engagement.

The cost was put in front of him before he confirmed, so this is a decision taken
with the audio risk and the deck contradiction both on the table, not an
instruction given without them.

## The requirement

Version one ships as a **native Android application and a native iOS
application**, distributed through Google Play and the App Store, from **one
codebase**. A web application installed to a home screen does not satisfy this.

This is not a preference to be traded away under schedule pressure. It is
recorded here as a hard requirement so that the next person to read the
architecture finds it before they find the code, and so that the gate can be
written against it rather than around it.

## What it contradicts, said plainly

The client facing proposal sells a web application. Both the V2 deck the
requirement tree is grounded in and the V9 FINAL of 7 August say the same words
in the scope section:

> A web app installable on any phone, built for reps on the road.

So this decision changes a commitment already in front of the client. It is
registered as conflict **D13** in `artifacts/DELTAS.md` with both sides quoted,
and the deck needs a sentence changed before it is shown again. The change is in
Beta's favour and is easy to say: a native application in both stores rather than
a web page saved to the home screen.

It also supersedes the intent recorded on the call of 17 August at 16:37:27,
where the demo was described as "an app as you can use on your phone, whatever is
your phone". Native satisfies that sentence. It just costs more than the sentence
implied.

## The framework: React Native with Expo, in TypeScript

Chosen on four grounds, in order of weight.

**The domain layer is already TypeScript and moves without translation.** The
five state turn machine, the transcript accumulator, the offline queue rules, the
French copy rule and every contract in `packages/` are plain TypeScript with no
DOM dependency. Under React Native they are imported, not rewritten. Under a Dart
framework every one of them is a translation, and a translated invariant is an
invariant that has to be re-proved.

**It produces genuinely native applications.** Real platform views, real store
artefacts, no WebView. That is what the requirement asks for and it is what
separates this from wrapping the existing progressive web app in Capacitor, which
would have been the fast answer and the wrong one.

**iOS builds stop depending on a machine being awake.** EAS Build compiles and
signs iOS in the cloud, so the MacBook Air on the tailnet is useful rather than
load bearing. On a two person front end allocation that removes a single point of
failure on the release path.

**The team's language does not change.** The effort model puts front end at
between 0.4 and 0.7 of a person across the pilot window. That budget does not
absorb a language migration as well as a platform migration.

### Where it costs, and it costs in exactly one place

Audio. S6.4.2 is the hardest platform requirement in this product: tap to talk,
barge in, the microphone opening only on the audio ended event, echo
cancellation, and end of speech shortening from 1.5 seconds to 0.8 on a complete
phrase, with latency instrumented end to end.

An earlier draft of this section called audio the weakest part of the React
Native ecosystem. That is too pessimistic and the correction matters, because it
was the one argument pointing away from this decision. Neither framework ships
acoustic echo cancellation in a package: both reach it by binding to platform
code. What React Native has is `react-native-webrtc`, a mature binding to
libwebrtc, which carries AEC3, the same echo canceller the current browser
implementation already gets through `getUserMedia({ echoCancellation: true })`.
It also implements `getUserMedia` with the same constraint shape, so
`recorder.ts` and `turnStore.ts` change their import rather than their logic.

The residual risk is not that React Native cannot do this. It is that the
adaptive end of speech and barge in behaviour have to be re-proved on real
hardware against real cabin noise, which is true of any framework.

So the first piece of work is the audio spike, not the last. Prove capture, echo
cancellation, adaptive end of speech and measured latency on a real Android
handset and a real iPhone before any screen is built. Both devices are already on
the tailnet.

### The condition that would flip this decision

If the audio spike cannot meet the S6.4.2 contract on React Native within its
timebox, the answer is **Flutter**, which is already installed on the workstation
at 3.44.3 and has the more predictable audio and rendering story. The cost of
switching then is the domain layer translation, which is why the spike runs
first, while that cost is still cheap to pay.

### What was considered and rejected

| Option | Why not |
| --- | --- |
| Capacitor around the existing PWA | A WebView is not native, and the voice contract is precisely what a WebView handles worst. It answers the schedule, not the requirement. |
| Flutter | Strongest audio and rendering story, and already on the box, but Dart strands every TypeScript invariant in `packages/` and splits the codebase's language for a team of three to four. Held as the fallback. |
| Kotlin Multiplatform | Shares logic and not the interface, so it is two user interfaces. That is not one codebase in the sense the requirement means. |
| .NET MAUI | Wrong ecosystem for a house whose entire stack is TypeScript. |

## What this changes in the repository

`apps/mobile` is a React 19 application built by Vite and served from the same
image as the API. Under this decision:

- The **interface layer is rewritten**, React DOM primitives to React Native
  primitives. This is real work and should be estimated as such.
- The **BFF, the reasoning service, the adapters and the ledger are untouched.**
  The handset stops being served from the image and becomes a client of it, which
  makes the origin and the token exchange more important, not less.
- **Identity gets stricter, not looser.** A store application cannot hold a
  credential any more than a browser could. `R16` and `X1` stand unchanged, and
  MSAL replaces the browser redirect flow.
- **Offline stops being a browser concession and becomes a real requirement.**
  `X4` was written for IndexedDB behind a service worker. A native application in
  a van with no signal is the actual case, and the queue should be judged against
  that.
- The **one image packaging claim in the proposal still holds** for the server
  side, which is what that claim was about. It never covered the handset.

## How this will be enforced

A requirement with no assertion is a preference. Before this leaves the design
stage it needs nodes in the tree with gates, at minimum:

1. The build produces an Android artefact and an iOS artefact from one source
   tree, and a build that produces only one of them fails.
2. No credential is present in either bundle, extending `assertNoClientCredential`
   to the shipped applications rather than to a browser bundle.
3. The voice contract of S6.4.2 is asserted against the real recorder on each
   platform, not against a reference implementation.
4. A capture queued offline and replayed twice is one capture, on device, per the
   existing idempotency rule.
