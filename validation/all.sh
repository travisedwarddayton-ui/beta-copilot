#!/usr/bin/env bash
# Every gate, in one command.
#
# The order is deliberate: the requirement gate first, because a failure there
# means the specification and the code disagree and nothing below it is worth
# reading. The ledger suite is last because it needs a database, and it says so
# rather than passing quietly when there is none.
set -uo pipefail
cd "$(dirname "$0")/.."

fail=0
run() {
  local name="$1"; shift
  echo "── $name"
  if "$@"; then echo "   ok"; else echo "   FAILED"; fail=1; fi
  echo
}

run "requirement gate"        npx tsx requirements-graph/src/index.ts
run "corpus figures"          npx tsx validation/corpus.test.ts
run "identity"               npx tsx validation/auth.test.ts
run "use cases end to end"    npx tsx validation/routes.test.ts
run "portable sha256"         npx tsx validation/hash.test.ts
run "transcription path"      npx tsx validation/transcribe.test.ts
run "microsoft 365"           npx tsx validation/graph.test.ts
run "offline replay safety"   npx tsx validation/offline.test.ts
run "stub audit"              npx tsx validation/stub-audit.ts
if [ -n "${REASONING_URL:-}" ]; then
  run "reasoning extraction"  npx tsx validation/reasoning.test.ts
else
  echo "── reasoning extraction"
  echo "   SKIPPED, set REASONING_URL to run. Note extraction was not verified."
  fail=1
fi
if [ -n "${LEDGER_TEST_URL:-}" ]; then
  run "ledger and isolation"  npx tsx validation/ledger.test.ts
else
  echo "── ledger and isolation"
  echo "   SKIPPED, set LEDGER_TEST_URL to run. Persistence was not verified."
  fail=1
fi

[ "$fail" -eq 0 ] && echo "ALL GATES PASS" || echo "SOMETHING FAILED"
exit "$fail"
