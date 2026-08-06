/**
 * The transcription path, against a recogniser that answers.
 *
 * The deployment has none, so the product refuses, which is correct and is
 * asserted below. But a path that has only ever been exercised in its refusing
 * direction is a path nobody has run, so the forwarding, the empty result and
 * the audio posture are all driven here against a local double.
 *
 * The double is a test fixture and never ships. The rule it protects is that
 * the product must not invent a transcript, and a test that supplies a known
 * answer is the opposite of the product inventing one.
 */
import * as http from "node:http";
import { transcribe, NoRecogniserConfigured } from "../services/bff/src/routes/transcribe.js";

let passed = 0, failed = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) passed++; else { failed++; console.log(`  FAIL ${name}\n    got ${JSON.stringify(got)}  want ${JSON.stringify(want)}`); }
}
async function refuses(name: string, fn: () => Promise<unknown>, fragment: string) {
  try { await fn(); failed++; console.log(`  FAIL ${name}: it did not refuse`); }
  catch (e) {
    if ((e as Error).message.includes(fragment)) passed++;
    else { failed++; console.log(`  FAIL ${name}\n    got "${(e as Error).message}"  want a message containing "${fragment}"`); }
  }
}

/** A recogniser that returns what it is told to, and records what it received. */
function double(reply: unknown, status = 200) {
  let seenBytes = 0, seenLang = "";
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("latin1");
      seenBytes = Buffer.concat(chunks).length;
      seenLang = /name="language"\r?\n\r?\n(\w+)/.exec(body)?.[1] ?? "";
      res.statusCode = status;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(reply));
    });
  });
  return { server, seen: () => ({ bytes: seenBytes, lang: seenLang }) };
}

const listen = (s: http.Server) => new Promise<number>((r) =>
  s.listen(0, "127.0.0.1", () => r((s.address() as { port: number }).port)));

async function main() {
  const audio = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x02, 0x03]);
  const clock = (() => { let t = 1000; return () => (t += 250); })();
  const after = { visitId: "v1", basis: "after-visit" as const };

  // S6.2.1. The basis is checked before the audio is looked at, let alone sent,
  // so a caller that is not the handset cannot skip the gate by not asking.
  process.env["ASR_URL"] = "https://recogniser.invalid";
  await refuses("audio with no capture basis is refused",
    () => transcribe(audio, "audio/webm", 0, () => 1), "no capture basis");
  await refuses("recording during a visit without consent is refused at the edge",
    () => transcribe(audio, "audio/webm", 0, () => 1,
      { visitId: "v1", basis: "during-without-consent" as never }), "requires the counterpart's consent");
  await refuses("consent with nobody named is refused at the edge",
    () => transcribe(audio, "audio/webm", 0, () => 1,
      { visitId: "v1", basis: "during-with-consent" }), "consent must record who gave it");
  // S12.2. Audio must not cross a network in clear, whoever hosts the engine.
  process.env["ASR_URL"] = "http://recogniser.example.com";
  await refuses("a recogniser reached over plain http is refused",
    () => transcribe(audio, "audio/webm", 0, () => 1, after), "must not cross a network in clear");

  delete process.env["ASR_URL"];
  await refuses("no recogniser configured refuses rather than returning empty text",
    () => transcribe(audio, "audio/webm", 0, () => 0, after), "Aucun moteur de transcription");
  try { await transcribe(audio, "audio/webm", 0, () => 0, after); }
  catch (e) { check("the refusal is its own type, so the route can answer 501",
    e instanceof NoRecogniserConfigured, true); }

  // The happy path.
  const ok = double({ text: "Visite chez Technic Pieces Auto, gamme freinage." });
  const p1 = await listen(ok.server);
  process.env["ASR_URL"] = `http://127.0.0.1:${p1}`;
  const r = await transcribe(audio, "audio/webm", 1000, clock, after);
  check("the recognised text is returned unchanged", r.text, "Visite chez Technic Pieces Auto, gamme freinage.");
  check("the audio actually reached the recogniser", ok.seen().bytes > audio.byteLength, true);
  check("French is requested, not guessed at", ok.seen().lang, "fr");
  check("the elapsed time is measured, for R38's budget", r.elapsedMs > 0, true);
  check("the basis travels with the result, so it can be stored as evidence", r.basis, "after-visit");
  ok.server.close();

  // Nothing back is a failure, never an empty note.
  const empty = double({ text: "   " });
  const p2 = await listen(empty.server);
  process.env["ASR_URL"] = `http://127.0.0.1:${p2}`;
  await refuses("an empty result is a failure, not an empty note",
    () => transcribe(audio, "audio/webm", 0, () => 1, after), "simulated transcript is not allowed");
  empty.server.close();

  // An unhappy recogniser is surfaced, not swallowed.
  const bad = double({ error: "model unavailable" }, 503);
  const p3 = await listen(bad.server);
  process.env["ASR_URL"] = `http://127.0.0.1:${p3}`;
  await refuses("a recogniser error reaches the caller with its status",
    () => transcribe(audio, "audio/webm", 0, () => 1, after), "503");
  bad.server.close();

  await refuses("empty audio is refused before the network is touched",
    () => transcribe(new Uint8Array(), "audio/webm", 0, () => 1, after), "no audio received");

  delete process.env["ASR_URL"];
  console.log(`\nTRANSCRIPTION  ${passed} passed, ${failed} failed, ${passed + failed} checks`);
  if (failed) process.exitCode = 1;
}

void main();
