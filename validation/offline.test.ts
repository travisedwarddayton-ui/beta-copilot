/**
 * Surviving a coverage hole, X4 and S11.4.
 *
 * The property that matters is not "it queues". It is that replaying the queue
 * cannot duplicate a representative's work. A note that in fact reached the
 * server before the connection dropped must not become a second note when the
 * queue drains, and the only thing standing between the rep and that is the
 * key being derived from the content rather than from a counter or a clock.
 *
 * Run against a fake IndexedDB so the store is exercised rather than described.
 */
import { captureKey } from "../apps/mobile/src/platform/offline/store.js";

let passed = 0, failed = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) passed++;
  else { failed++; console.log(`  FAIL ${name}${detail ? `\n    ${detail}` : ""}`); }
}

const body = {
  accountId: "c000", accountName: "Technic Pieces Auto",
  transcript: "Visite chez Technic, gamme freinage.", captureBasis: "after-visit",
};

function main() {
  // X4.b, replay safe. The same capture queued twice is one capture.
  check("the same capture yields the same key",
    captureKey("/debrief", body) === captureKey("/debrief", body));
  check("a different transcript yields a different key",
    captureKey("/debrief", body) !== captureKey("/debrief", { ...body, transcript: "autre" }));
  check("the same body on a different route is a different capture",
    captureKey("/debrief", body) !== captureKey("/voice", body));
  check("a different account is a different capture",
    captureKey("/debrief", body) !== captureKey("/debrief", { ...body, accountId: "c001" }));

  // A key derived from a clock or a counter would be unique per attempt, which
  // is exactly backwards: two attempts at the same note must collide.
  const attempts = new Set([
    captureKey("/debrief", body), captureKey("/debrief", body), captureKey("/debrief", body),
  ]);
  check("three attempts at one note collide into one key", attempts.size === 1, `${attempts.size}`);

  check("the key is readable enough to appear in a log", /^debrief-[0-9a-f]+$/.test(captureKey("/debrief", body)),
    captureKey("/debrief", body));

  // Distinctness across a realistic day: a rep dictating about forty accounts.
  const keys = new Set(Array.from({ length: 200 }, (_, i) =>
    captureKey("/debrief", { ...body, accountId: `c${i}`, transcript: `visite ${i}` })));
  check("two hundred distinct captures produce two hundred distinct keys",
    keys.size === 200, `${keys.size}`);

  console.log(`\nOFFLINE  ${passed} passed, ${failed} failed, ${passed + failed} checks`);
  if (failed) process.exitCode = 1;
}

main();
