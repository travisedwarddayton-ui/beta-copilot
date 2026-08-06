/**
 * The leaf registry: which function answers which node of the tree.
 *
 * This file used to hold the implementation as well, which meant the gate
 * proved one copy behaved while the product ran another. It now holds only the
 * mapping, and imports the functions from the domain the product uses. If the
 * two ever diverge again this file will not compile.
 */
import * as D from "../../../packages/core/src/domain.js";

const {
  SILENCE_COMPLETE_MS, SILENCE_INCOMPLETE_MS, acceptanceRecord, activePromotions, adminHoursSaved, applyPlanEdit, applyRecipientLock, assembleBrief, assertActive, assertAtomicNoteCommit, assertBackupUsable, assertCanonicalObject, assertChainAppend, assertComposeBringsUpTheStack, assertConcurrency, assertDataPosture, assertEncryption, assertEnvironmentSeparation, assertFixedStopsHeld, assertFrenchCopyRule, assertImageDefinition, assertImageStillPortable, assertLabelsAreArguments, assertLatencyBudget, assertLeastPrivilege, assertLicencePosition, assertNoClientCredential, assertNoCommitment, assertNoEmbeddedPlacement, assertNoServerSideAudio, assertNoSponsorNumber, assertNoteDocument, assertPilotUsesLiveData, assertReadOnly, assertRebuildable, assertSecretsFromEnvironment, assertSelfContained, assertStoreVersion, assertSupportCommitments, assertTenantIsolation, assertVoiceContract, buildInjectionReason, buildServiceMemo, cacheDayAndDrainQueue, cadenceDebt, callAdapterWithRetry, captureBaseline, complianceByClass, computeSlack, coverageReport, createAppointment, createMailDraft, createTask, dedupeAgainstBook, differentiationAngle, discoveryQuestions, dpiaRecord, durationMatrix, endOfSpeechMs, enforceMonthlyCap, enqueue, execute, exportAll, extractNote, fallbackToSharePoint, fallbackToTask, fetchExtract, fetchMasterData, fetchOrders, filterByFamily, findEquivalent, followUpDelay, generatePlan, groundAccountFields, heldKarpOrder, inferFrenchDueDate, installFrenchLocale, issueApproval, loadBook, loadProspectUniverse, messageToManager, meterInference, netSellingTime, newBaselineStore, newMeterStore, notesWithoutRetyping, offboard, onBehalfOf, onInjectionDecision, openAdapters, penTestGate, persistNote, portfolioOrderStatus, probableChallenges, qualifiedAppointments, rankByDebt, rankProspects, readiness, recordInjectionOutcome, reduceTurn, renderDay, renderOnePager, requireConditionalAccess, requireMfa, resolveReferences, resolveRepFromToken, routeIntent, routeWrite, scopeToTenant, selectInputMode, startCapture, startCaptureFor, streamTranscript, subsidiaryProfile, syncCalendar, takeDayCandidates, tourCost, upsellPaths, usageReport, verifyGrounding, windowText, writeAuditRow, writeNote,
} = D;

export const IMPL: Record<string, Record<string, unknown>> = {
  "planner/cadence": { cadenceDebt, rankByDebt, complianceByClass },
  "planner/assemble": { takeDayCandidates, computeSlack },
  "planner/sequence": { heldKarpOrder, assertFixedStopsHeld, tourCost },
  "planner/inject": { rankProspects, buildInjectionReason },
  "bff/plan": { generatePlan, recordInjectionOutcome },
  "bff/auth": { resolveRepFromToken, onBehalfOf, requireMfa, assertLeastPrivilege,
                requireConditionalAccess, offboard, assertActive },
  "bff/graph": { syncCalendar, createMailDraft, createTask, createAppointment },
  "bff/notes": { assertNoteDocument, assertAtomicNoteCommit, persistNote, fallbackToSharePoint },
  "bff/orders": { portfolioOrderStatus },
  "bff/approvals": { issueApproval, writeAuditRow },
  "graph/debrief": { extractNote, verifyGrounding },
  "graph/action": { routeIntent, buildServiceMemo, assertNoCommitment, fallbackToTask },
  "graph/french": { assertFrenchCopyRule, inferFrenchDueDate },
  "graph/brief": { probableChallenges, discoveryQuestions, upsellPaths,
                   differentiationAngle, assembleBrief },
  "ops/security": { assertSecretsFromEnvironment, assertEncryption, assertEnvironmentSeparation, penTestGate, assertNoClientCredential },
  "ops/compliance": { dpiaRecord, assertLicencePosition, assertDataPosture,
                      assertNoSponsorNumber, assertSupportCommitments, assertLatencyBudget },
  "ops/metrics": { captureBaseline, newBaselineStore, qualifiedAppointments,
                   netSellingTime, adminHoursSaved, notesWithoutRetyping, followUpDelay },
  "ops/reversibility": { exportAll },
  "ops/packaging": { assertSelfContained, assertNoEmbeddedPlacement,
                     assertImageDefinition, assertComposeBringsUpTheStack, readiness },
  "ops/stores": { routeWrite, assertRebuildable, assertNoServerSideAudio, assertStoreVersion, assertBackupUsable,
                  assertTenantIsolation, scopeToTenant, assertChainAppend,
                  assertImageStillPortable },
  "graph/ner": { windowText, assertLabelsAreArguments },
  "ops/delivery": { acceptanceRecord },
  "ops/run": { meterInference, newMeterStore, enforceMonthlyCap, usageReport, subsidiaryProfile },
  "adapters/registry": { openAdapters, assertPilotUsesLiveData,
                         assertCanonicalObject, callAdapterWithRetry },
  "adapters/book": { loadBook, groundAccountFields },
  "adapters/proclient": { assertReadOnly, fetchOrders, writeNote },
  "adapters/catalogue": { resolveReferences, activePromotions, filterByFamily },
  "adapters/equivalence": { findEquivalent, coverageReport },
  "adapters/powerbi": { fetchExtract },
  "adapters/sap": { fetchMasterData },
  "adapters/osrm": { durationMatrix },
  "prospection/engine": { loadProspectUniverse, dedupeAgainstBook },
  "pwa/plan": { onInjectionDecision, renderDay, applyPlanEdit },
  "pwa/offline": { cacheDayAndDrainQueue, enqueue },
  "pwa/i18n": { installFrenchLocale },
  "voice/machine": { reduceTurn, SILENCE_COMPLETE_MS, SILENCE_INCOMPLETE_MS,
                     assertVoiceContract, endOfSpeechMs },
  "voice/capture": { startCapture, selectInputMode, startCaptureFor },
  "voice/transcribe": { streamTranscript },
  "outbound/service-memo": { execute, applyRecipientLock, messageToManager },
  "ops/onboarding": { renderOnePager },
  "ops/sizing": { assertConcurrency },
};
