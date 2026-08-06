/**
 * Module map for the version one build, in the stack Travis named: Node and
 * React with TypeScript, a Fastify BFF, and a small Node outbound service as the execution
 * substrate per ADR 4.
 *
 * This file is the bridge the verification actually checks. A requirement in
 * requirements.ts names a `module` and an `fn`; the graph fails closed if the
 * module is absent, if the function is not exported by it, or if the module
 * belongs to a layer that is not allowed to perform that requirement's work.
 *
 * `layer` is not decoration. It encodes the credential boundary from the design:
 *   pwa      may hold no credential and perform no outbound action
 *   bff      holds one identity, its own Entra app registration, and may not send
 *   graph    reasons; decides nothing that touches the outside world
 *   adapter  reads; phase one writes only to SharePoint
 *   outbound holds the sending credentials; refuses a payload with no approval id
 *   ops      build and operations, not runtime
 */

export type Layer = "pwa" | "bff" | "graph" | "adapter" | "outbound" | "ops";

export interface ModuleSpec {
  id: string;
  layer: Layer;
  /** Path in the monorepo, so a reviewer can go and look. */
  path: string;
  /** Exported functions with their signatures. */
  exports: Record<string, string>;
  /** True when this module may trigger an action outside the system. */
  outbound?: boolean;
}

export const MODULES: ModuleSpec[] = [
  // ------------------------------------------------------------------ pwa --
  {
    id: "pwa/plan",
    layer: "pwa",
    path: "apps/mobile/src/features/plan/plan.controller.ts",
    exports: {
      onInjectionDecision:
        "(stopId: string, decision: 'accept' | 'decline', reason?: string) => Promise<void>",
      renderDay: "(plan: DayPlan) => ReactElement",
      applyPlanEdit: "(plan: PlannedStop[], edit: PlanEdit) => PlannedStop[]",
    },
  },
  {
    id: "pwa/offline",
    layer: "pwa",
    path: "apps/mobile/src/platform/offline/queue.ts",
    exports: {
      cacheDayAndDrainQueue: "(repId: string, date: string) => Promise<DrainReport>",
      enqueue: "(item: QueuedCapture) => Promise<void>",
    },
  },
  {
    id: "pwa/i18n",
    layer: "pwa",
    path: "apps/mobile/src/platform/i18n/index.ts",
    exports: {
      installFrenchLocale: "() => void",
    },
  },
  {
    id: "voice/machine",
    layer: "pwa",
    path: "apps/mobile/src/features/voice/turnMachine.ts",
    exports: {
      assertVoiceContract: "(cfg: VoiceConfig) => VoiceConfig",
      endOfSpeechMs: "(phraseComplete: boolean) => number",
      reduceTurn: "(state: TurnState, event: TurnEvent) => TurnState",
      SILENCE_COMPLETE_MS: "800",
      SILENCE_INCOMPLETE_MS: "1500",
    },
  },
  {
    id: "voice/transcribe",
    layer: "pwa",
    path: "apps/mobile/src/features/voice/transcribe.ts",
    exports: {
      streamTranscript:
        "(handle: CaptureHandle, chunks: string[], onPartial: (t: string) => void) => string",
    },
  },
  {
    id: "voice/capture",
    layer: "pwa",
    path: "apps/mobile/src/features/voice/capture.ts",
    exports: {
      selectInputMode: "(noiseDb: number, voiceAvailable: boolean) => 'voice' | 'text'",
      startCaptureFor: "(target: VisitTarget, visitId: string) => CaptureHandle",
      startCapture: "(visitId: string, consent: ConsentFlag) => Promise<CaptureHandle>",
    },
  },

  // ------------------------------------------------------------------ bff --
  {
    id: "bff/auth",
    layer: "bff",
    path: "services/bff/src/auth/entra.ts",
    exports: {
      resolveRepFromToken: "(req: FastifyRequest) => RepIdentity",
      assertLeastPrivilege: "(requested: string[]) => string[]",
      requireConditionalAccess: "(ctx: AccessContext) => AccessContext",
      offboard: "(repId: string, activeTokens: string[]) => Offboarding",
      assertActive: "(repId: string) => string",
      onBehalfOf: "(userToken: string, scope: GraphScope) => string",
      requireMfa: "(claims: Record<string,string>) => void",
    },
  },
  {
    id: "bff/plan",
    layer: "bff",
    path: "services/bff/src/plan/plan.service.ts",
    exports: {
      recordInjectionOutcome:
        "(repId: string, stopId: string, outcome: 'accepted' | 'declined', reason?: string) => Promise<void>",
      generatePlan: "(repId: string, isoWeek: string) => Promise<DayPlan[]>",
    },
  },
  {
    id: "bff/graph",
    layer: "bff",
    path: "services/bff/src/m365/graph.service.ts",
    exports: {
      syncCalendar: "(repId: string, plan: DayPlan) => Promise<SyncReport>",
      createMailDraft: "(repId: string, draft: MailDraft) => Promise<DraftRef>",
      createTask: "(repId: string, task: TaskSpec) => Promise<TaskRef>",
      createAppointment: "(repId: string, appt: AppointmentSpec) => Promise<EventRef>",
    },
  },
  {
    id: "bff/notes",
    layer: "bff",
    path: "services/bff/src/notes/notes.service.ts",
    exports: {
      assertNoteDocument: "(d: NoteDocument) => NoteDocument",
      assertAtomicNoteCommit: "(parts: { note: boolean; transcript: boolean; auditRow: boolean; sameTransaction: boolean }) => true",
      persistNote: "(repId: string, note: VisitNote) => NoteRef",
      fallbackToSharePoint: "(note: VisitNote, reason: string) => NoteRef",
    },
  },
  {
    id: "bff/orders",
    layer: "bff",
    path: "services/bff/src/orders/orders.service.ts",
    exports: {
      portfolioOrderStatus: "(repId: string, accountId?: string) => Promise<OrderStatus[]>",
    },
  },
  {
    id: "bff/approvals",
    layer: "bff",
    path: "services/bff/src/approvals/approvals.service.ts",
    exports: {
      issueApproval: "(repId: string, action: ActionEnvelope) => Promise<ApprovalId>",
      writeAuditRow: "(row: AuditRow) => Promise<void>",
    },
  },

  // ---------------------------------------------------------------- graph --
  {
    id: "graph/debrief",
    layer: "graph",
    path: "services/reasoning/src/graphs/debrief.ts",
    exports: {
      extractNote: "(transcript: string, ctx: AccountContext) => Promise<VisitNote>",
      verifyGrounding: "(note: VisitNote, sources: AdapterPayloads) => GroundingReport",
    },
  },
  {
    id: "graph/action",
    layer: "graph",
    path: "services/reasoning/src/graphs/action.ts",
    exports: {
      routeIntent: "(utterance: string) => Promise<Intent>",
      buildServiceMemo: "(intent: Intent, ctx: AccountContext) => Promise<ActionEnvelope>",
      assertNoCommitment: "(draft: string) => void",
      fallbackToTask: "(utterance: string) => ActionEnvelope",
    },
  },
  {
    id: "graph/brief",
    layer: "graph",
    path: "services/reasoning/src/graphs/brief.ts",
    exports: {
      probableChallenges: "(account: Account, history: Visit[]) => string[]",
      discoveryQuestions: "(account: Account) => string[]",
      upsellPaths: "(account: Account, sales: SalesRow[]) => string[]",
      differentiationAngle: "(installedCompetitor: Brand) => string",
      assembleBrief: "(parts: BriefParts, budgetMs: number, elapsedMs: number) => Brief",
    },
  },
  {
    id: "graph/french",
    layer: "graph",
    path: "services/reasoning/src/french/index.ts",
    exports: {
      assertFrenchCopyRule: "(prose: string) => void",
      inferFrenchDueDate: "(phrase: string, today: Date) => Date",
    },
  },

  // -------------------------------------------------------------- adapter --
  {
    id: "adapters/registry",
    layer: "adapter",
    path: "packages/adapters/src/registry.ts",
    exports: {
      assertCanonicalObject: "(name: string, fields: string[]) => true",
      callAdapterWithRetry: "(fault: AdapterFault | null, maxAttempts: number, run: (n: number) => boolean) => AttemptOutcome",
      assertPilotUsesLiveData: "(mode: 'sample' | 'live', purpose: 'demo' | 'pilot') => true",
      openAdapters: "(mode: 'sample' | 'live') => AdapterSet",
    },
  },
  {
    id: "adapters/book",
    layer: "adapter",
    path: "packages/adapters/src/book.ts",
    exports: {
      loadBook: "(repId: string) => Promise<Account[]>",
      groundAccountFields: "(note: VisitNote, book: Account[]) => VisitNote",
    },
  },
  {
    id: "adapters/proclient",
    layer: "adapter",
    path: "packages/adapters/src/proclient.ts",
    exports: {
      assertReadOnly: "(op: 'read' | 'write', connector: ConnectorState) => void",
      fetchOrders: "(repId: string, all: OrderStatus[]) => OrderStatus[]",
      writeNote: "(note: VisitNote, approvalId: ApprovalId, connector: ConnectorState) => NoteRef",
    },
  },
  {
    id: "adapters/catalogue",
    layer: "adapter",
    path: "packages/adapters/src/catalogue.ts",
    exports: {
      resolveReferences: "(spoken: string[], catalogue: Record<string,string>) => ProductRef[]",
      activePromotions: "(today: Date, promos: Promo[]) => Promo[]",
      filterByFamily: "(family: string, refs: CatalogueRef[]) => CatalogueRef[]",
    },
  },
  {
    id: "adapters/equivalence",
    layer: "adapter",
    path: "packages/adapters/src/equivalence.ts",
    exports: {
      findEquivalent: "(competitorRef: string, brand: Brand) => Equivalence | null",
      coverageReport: "(brand: Brand) => { covered: number; total: number; gaps: string[] }",
    },
  },
  {
    id: "adapters/powerbi",
    layer: "adapter",
    path: "packages/adapters/src/powerbi.ts",
    exports: { fetchExtract: "(name: string, mode: AccessMode) => Row[]" },
  },
  {
    id: "adapters/sap",
    layer: "adapter",
    path: "packages/adapters/src/sap.ts",
    exports: { fetchMasterData: "(kind: 'product' | 'order', via: 'api' | 'extract') => Row[]" },
  },
  {
    id: "adapters/osrm",
    layer: "adapter",
    path: "packages/adapters/src/osrm.ts",
    exports: {
      durationMatrix: "(points: GeoPoint[]) => Promise<number[][]>",
    },
  },
  {
    id: "prospection/engine",
    layer: "adapter",
    path: "packages/prospection/src/engine.ts",
    exports: {
      dedupeAgainstBook: "(prospects: T[], book: Account[]) => T[]",
      loadProspectUniverse: "(region: string) => Promise<Prospect[]>",
    },
  },

  // -------------------------------------------------------------- planner --
  {
    id: "planner/cadence",
    layer: "bff",
    path: "packages/planner/src/cadence.ts",
    exports: {
      cadenceDebt: "(account: Account, today: Date) => number",
      rankByDebt: "(accounts: Account[], today: Date) => Account[]",
      complianceByClass: "(visits: Visit[], month: string) => ComplianceRow[]",
    },
  },
  {
    id: "planner/assemble",
    layer: "bff",
    path: "packages/planner/src/assemble.ts",
    exports: {
      takeDayCandidates: "(ranked: Account[], minPerDay: number) => Account[]",
      computeSlack: "(order: Stop[], budget: DayBudget) => number",
    },
  },
  {
    id: "planner/sequence",
    layer: "bff",
    path: "packages/planner/src/sequence.ts",
    exports: {
      assertFixedStopsHeld: "(before: PlannedStop[], after: PlannedStop[]) => PlannedStop[]",
      tourCost: "(matrix: number[][], order: number[], closed: boolean) => number",
      heldKarpOrder: "(matrix: number[][]) => number[]",
    },
  },
  {
    id: "planner/inject",
    layer: "bff",
    path: "packages/planner/src/inject.ts",
    exports: {
      rankProspects: "(prospects: Prospect[], route: Stop[]) => Prospect[]",
      buildInjectionReason: "(p: Prospect, deltaKm: number) => InjectionReason",
    },
  },

  // ------------------------------------------------------------- outbound --
  // Was n8n. Version one needs exactly one outbound path, the customer service
  // memo, and it is synchronous: a representative taps approve and the memo
  // goes. n8n is a workflow engine built for scheduled and webhook driven batch
  // orchestration, so version one was carrying an engine, a licence, a
  // dedicated host and a JSON in version control discipline to serve one call.
  // Replaced by a small Node service in the same language as the rest.
  //
  // The credential boundary is unchanged and is the reason this is its own
  // deployable rather than a function inside the BFF: the sending credential
  // stays out of the process that serves interactive requests, and the browser,
  // the graphs and the adapters still may never hold one.
  //
  // n8n/send-approved-email was here too. Removed earlier: the tree shows no
  // leaf claiming it, because nothing in the written scope asks the SYSTEM to
  // send the recap email. S6.1.5 puts the send with the representative in the
  // evening ritual. Keeping an unused outbound workflow would widen the
  // credential surface for no requirement.
  {
    id: "outbound/service-memo",
    layer: "outbound",
    path: "services/outbound/src/service-memo.ts",
    outbound: true,
    exports: {
      applyRecipientLock: "(p: OutboundPayload, lock: RecipientLock) => OutboundPayload",
      messageToManager: "(repId: string, managerAddress: string, body: string, approvalId: string) => OutboundPayload",
      execute: "(payload: ActionEnvelope & { approvalId: ApprovalId }) => Promise<void>",
    },
  },

  // ------------------------------------------------------------------ ops --
  {
    id: "ops/security",
    layer: "ops",
    path: "ops/security/controls.ts",
    exports: {
      assertEncryption: "(channel: { tls: boolean; atRest: boolean }) => void",
      assertEnvironmentSeparation: "(env: 'test' | 'prod', dataset: 'sample' | 'production') => void",
      assertSecretsFromEnvironment: "(config: Record<string, string>) => true",
      assertNoClientCredential: "(bundle: Record<string, string>) => true",
      penTestGate: "(report: { passed: boolean; date: string } | null) => void",
    },
  },
  {
    id: "ops/compliance",
    layer: "ops",
    path: "ops/compliance/dpia.ts",
    exports: {
      dpiaRecord: "(purpose: string, register: string[]) => void",
      assertLicencePosition: "(p: LicencePosition) => LicencePosition",
      assertDataPosture: "(d: DataPosture) => DataPosture",
      assertNoSponsorNumber: "(artefacts: Record<string, string>, number: string) => true",
      assertSupportCommitments: "(c: SupportCommitments) => SupportCommitments",
      assertLatencyBudget: "(measuredMs: number, budgetMs: number, stack: 'eu' | 'demo') => true",
    },
  },
  {
    id: "ops/metrics",
    layer: "ops",
    path: "ops/metrics/basket.ts",
    exports: {
      captureBaseline: "(name: string, value: number, store?: BaselineStore) => void",
      qualifiedAppointments: "(visits: Visit[], repId: string, days: number) => number",
      netSellingTime: "(visits: Visit[]) => number",
      adminHoursSaved: "(before: number, after: number) => number",
      notesWithoutRetyping: "(notes: NoteRef[]) => number",
      followUpDelay: "(pairs: { visitAt: string; followUpAt: string }[], store?: BaselineStore) => number",
      newBaselineStore: "() => BaselineStore",
    },
  },
  {
    id: "ops/packaging",
    layer: "ops",
    path: "ops/packaging/image.ts",
    exports: {
      assertSelfContained: "(spec: ImageSpec) => ImageSpec",
      assertNoEmbeddedPlacement: "(spec: ImageSpec) => ImageSpec",
      assertImageDefinition: "(a: Artefacts) => true",
      assertComposeBringsUpTheStack: "(a: Artefacts) => true",
      readiness: "(stores: Record<string, boolean>) => Health",
    },
  },
  {
    id: "ops/stores",
    layer: "ops",
    path: "ops/stores/discipline.ts",
    exports: {
      routeWrite: "(w: StoreWrite) => StoreKind",
      assertNoServerSideAudio: "(where: { streamedToTranscription: boolean; persistedServerSide: boolean; queuedOnDevice: boolean }) => true",
      assertStoreVersion: "(onDisk: number, expected: number, store: string) => true",
      assertBackupUsable: "(b: BackupRecord, required: string[]) => true",
      assertTenantIsolation: "(opts: { rowLevelSecurity: boolean; tenantContext: string | null }) => true",
      scopeToTenant: "(rows: T[], tenantId: string) => T[]",
      assertChainAppend: "(opts: { inTransaction: boolean; guardedBy: string }) => true",
      assertImageStillPortable: "(spec: { externalDependencies: string[]; configuredBy: string }) => true",
      assertRebuildable: "(analytical: string[], derivableFrom: string[]) => true",
    },
  },
  {
    id: "graph/ner",
    layer: "graph",
    path: "services/reasoning/ner/window.ts",
    exports: {
      windowText: "(text: string, maxLen: number, overlap: number) => NerWindow[]",
      assertLabelsAreArguments: "(labels: string[], retrainRequired: boolean) => string[]",
    },
  },
  {
    id: "ops/reversibility",
    layer: "ops",
    path: "ops/reversibility/export.ts",
    exports: { exportAll: "(stores: Record<string, unknown[]>) => Record<string, string>" },
  },
  {
    id: "ops/delivery",
    layer: "ops",
    path: "ops/delivery/acceptance.ts",
    exports: { acceptanceRecord: "(milestone: string, criteria: { name: string; met: boolean }[]) => AcceptanceRef" },
  },
  {
    id: "ops/run",
    layer: "ops",
    path: "ops/run/metering.ts",
    exports: {
      meterInference: "(subsidiary: string, usage: TokenUsage, store: MeterStore) => UsageLedger",
      newMeterStore: "() => MeterStore",
      enforceMonthlyCap: "(ledger: UsageLedger, rates: Rates, capAmount: number) => number",
      usageReport: "(subsidiary: string, quarter: string, store: MeterStore) => UsageReport",
      subsidiaryProfile: "(p: SubsidiaryProfile) => SubsidiaryProfile & { seats: number }",
    },
  },
  {
    id: "ops/onboarding",
    layer: "ops",
    path: "ops/onboarding/onePager.ts",
    exports: { renderOnePager: "(rep: RepIdentity) => Buffer" },
  },
  {
    id: "ops/sizing",
    layer: "ops",
    path: "ops/load/sizing.ts",
    exports: { assertConcurrency: "(target: number, harness: number) => void" },
  },
];

export const MODULE_BY_ID = new Map(MODULES.map((m) => [m.id, m]));

/**
 * Layer rules, checked by the graph. These are the credential boundary and the
 * phase one read only posture expressed as data rather than as a comment.
 */
export const LAYER_RULES = {
  /** Only these layers may cause an action outside the system. */
  outboundLayers: new Set<Layer>(["outbound"]),
  /** The browser may never hold a credential, so it may never be outbound. */
  neverOutbound: new Set<Layer>(["pwa", "graph", "adapter"]),
} as const;
