/**
 * The ledger, and what it refuses to do without.
 *
 * Notes, approvals, audit rows and injection decisions lived in module level
 * arrays, which meant a restart lost the evidence and two processes disagreed
 * about what had happened. This is the store, and it is the only thing in the
 * product that outlives a process.
 *
 * Two rules shape it. Every statement runs with the tenant set on the session,
 * so the database enforces isolation rather than trusting a WHERE clause the
 * caller might forget, R54. And the audit chain is written inside the same
 * transaction as the thing it records, so there is no window in which an action
 * happened and its evidence did not, X7.
 *
 * Specification: R4.7.a, R5.2.a, R54, X7.a. Evidence: S14.1, S14.2, S16.3.
 */
import { Pool, type PoolClient } from "pg";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as path from "node:path";
import { sha256, type Account, type Prospect, type CatalogueEntry } from "../../../../packages/core/src/domain.js";

const SCHEMA = path.join(path.dirname(fileURLToPath(import.meta.url)), "schema.sql");

export interface LedgerConfig { url: string; tenantId: string }

export interface AuditInput {
  actor: string; action: string; approvalId?: string | null;
  payloadHash: string; outcome: string;
}

export class Ledger {
  private pool: Pool;
  private tenantId: string;
  private url: string;
  private lastPoolError: string | null = null;

  constructor(cfg: LedgerConfig) {
    if (!cfg.tenantId) throw new Error("a ledger without a tenant cannot enforce isolation, R54");
    this.pool = new Pool({ connectionString: cfg.url, max: 8, connectionTimeoutMillis: 5000 });
    this.tenantId = cfg.tenantId;
    this.url = cfg.url;

    // An idle pooled connection that dies emits on the pool, and an unhandled
    // error event takes the process down with it. Restarting the database used
    // to kill the copilot, which turns a thirty second store blip into an
    // outage for every representative holding a phone. The pool discards the
    // dead connection on its own; this exists so that discarding it is not
    // fatal, and so the failure is visible in the log instead of in a crash.
    this.pool.on("error", (e) => {
      this.lastPoolError = e.message;
      console.error(`ledger connection lost, will reconnect on next use: ${e.message}`);
    });
  }

  /**
   * Apply the schema. Idempotent, so start up does not need to know the order.
   *
   * Run as the owner. The application then connects as beta_app, which the
   * schema creates without the privileges that would let it bypass isolation
   * or rewrite the audit chain.
   */
  async migrate(appPassword = process.env["APP_DB_PASSWORD"] ?? "beta_app"): Promise<number> {
    const sql = readFileSync(SCHEMA, "utf8");
    const c = await this.pool.connect();
    try {
      await c.query("SELECT set_config('app.role_password', $1, false)", [appPassword]);
      await c.query(sql);
      const r = await c.query<{ version: number }>("SELECT max(version) AS version FROM schema_version");
      return r.rows[0]?.version ?? 0;
    } finally { c.release(); }
  }

  /**
   * A connection with the tenant set, inside a transaction.
   *
   * The setting is local to the transaction, so a pooled connection handed to
   * the next request cannot carry the previous tenant with it. That is the
   * failure this shape exists to make impossible.
   */
  private async tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
    const c = await this.pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.tenant_id', $1, true)", [this.tenantId]);
      const out = await fn(c);
      await c.query("COMMIT");
      return out;
    } catch (e) {
      await c.query("ROLLBACK").catch(() => undefined);
      throw e;
    } finally { c.release(); }
  }

  /** Answers only if the database answers. R47.3: readiness is not an env var. */
  async probe(): Promise<{ up: boolean; detail: string }> {
    try {
      const r = await this.pool.query<{ v: number }>("SELECT max(version) AS v FROM schema_version");
      // A recovered store should stop reporting the failure it recovered from.
      this.lastPoolError = null;
      return { up: true, detail: `schema v${r.rows[0]?.v ?? 0}` };
    } catch (e) {
      return { up: false, detail: this.lastPoolError ?? (e as Error).message };
    }
  }

  /**
   * The audit chain, appended inside the caller's transaction.
   *
   * Each row hashes the row before it. A deleted or edited row breaks the chain
   * at verification rather than disappearing quietly, which is the whole reason
   * to keep the previous hash instead of just a timestamp.
   */
  private async appendAudit(c: PoolClient, row: AuditInput): Promise<string> {
    const prev = await c.query<{ row_hash: string }>(
      "SELECT row_hash FROM audit_row WHERE tenant_id = $1 ORDER BY seq DESC LIMIT 1",
      [this.tenantId],
    );
    const prevHash = prev.rows[0]?.row_hash ?? "genesis";
    const rowHash = sha256(JSON.stringify({
      t: this.tenantId, a: row.actor, k: row.action,
      ap: row.approvalId ?? null, p: row.payloadHash, o: row.outcome, prev: prevHash,
    }));
    await c.query(
      `INSERT INTO audit_row (tenant_id, actor, action, approval_id, payload_hash, outcome, prev_hash, row_hash)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [this.tenantId, row.actor, row.action, row.approvalId ?? null,
       row.payloadHash, row.outcome, prevHash, rowHash],
    );
    return rowHash;
  }

  /** R4.7. The note and its evidence, or neither. */
  async saveNote(args: {
    id: string; repId: string; accountId: string;
    note: Record<string, unknown>; provenance: Record<string, string>;
    approvalId?: string; payloadHash: string;
    captureBasis?: string; consentGivenBy?: string;
  }): Promise<{ id: string; auditHash: string }> {
    return this.tx(async (c) => {
      await c.query(
        `INSERT INTO visit_note
           (id, tenant_id, rep_id, account_id, note, provenance, capture_basis, consent_given_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
        [args.id, this.tenantId, args.repId, args.accountId,
         JSON.stringify(args.note), JSON.stringify(args.provenance),
         args.captureBasis ?? null, args.consentGivenBy ?? null],
      );
      const auditHash = await this.appendAudit(c, {
        actor: args.repId, action: "note.persist", approvalId: args.approvalId ?? null,
        payloadHash: args.payloadHash,
        // The basis is in the chained outcome, so a later edit to the note row
        // cannot quietly change what it was recorded under.
        outcome: args.captureBasis ? `stored:${args.captureBasis}` : "stored",
      });
      return { id: args.id, auditHash };
    });
  }

  /** R5.2. An approval names the payload it approved, or it authorises anything. */
  async saveApproval(args: {
    id: string; repId: string; actionKind: string; payloadHash: string;
  }): Promise<void> {
    await this.tx(async (c) => {
      await c.query(
        `INSERT INTO approval (id, tenant_id, rep_id, action_kind, payload_hash)
         VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING`,
        [args.id, this.tenantId, args.repId, args.actionKind, args.payloadHash],
      );
    });
  }

  /** R3.4. The decision, with why it was proposed. */
  async saveInjectionDecision(args: {
    repId: string; prospectId: string; decision: "accepted" | "declined"; reason?: unknown;
  }): Promise<{ recorded: number }> {
    return this.tx(async (c) => {
      await c.query(
        `INSERT INTO injection_decision (tenant_id, rep_id, prospect_id, decision, reason)
         VALUES ($1,$2,$3,$4,$5)`,
        [this.tenantId, args.repId, args.prospectId, args.decision,
         args.reason === undefined ? null : JSON.stringify(args.reason)],
      );
      await this.appendAudit(c, {
        actor: args.repId, action: "injection.decide", payloadHash: sha256(args.prospectId),
        outcome: args.decision,
      });
      const n = await c.query<{ n: string }>(
        "SELECT count(*) AS n FROM injection_decision WHERE tenant_id = $1", [this.tenantId]);
      return { recorded: Number(n.rows[0]?.n ?? 0) };
    });
  }

  /** R2.4. The same day asked for twice is the same plan. */
  async savePlan(args: {
    planKey: string; repId: string; isoWeek: string; plan: unknown; replace?: boolean;
  }): Promise<{ reused: boolean }> {
    return this.tx(async (c) => {
      // One plan per representative per week. Asking twice returns the same
      // plan, R2.4; an edit updates it in place, S6.1.1. The two are not in
      // tension: idempotency is about a retry producing one plan, not about a
      // representative being unable to correct the day.
      const r = await c.query(
        `INSERT INTO day_plan (plan_key, tenant_id, rep_id, iso_week, plan)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (tenant_id, rep_id, iso_week) DO UPDATE
           SET plan_key = EXCLUDED.plan_key, plan = EXCLUDED.plan, updated_at = now()
           WHERE $6::boolean
         RETURNING plan_key`,
        [args.planKey, this.tenantId, args.repId, args.isoWeek,
         JSON.stringify(args.plan), args.replace ?? false],
      );
      return { reused: r.rowCount === 0 };
    });
  }

  /** The week's plan as it now stands, edits included. */
  async loadPlan(repId: string, isoWeek: string): Promise<{ stops: unknown[] } | null> {
    return this.tx(async (c) => {
      const r = await c.query<{ plan: { stops?: unknown[] } }>(
        "SELECT plan FROM day_plan WHERE rep_id = $1 AND iso_week = $2",
        [repId, isoWeek]);
      const plan = r.rows[0]?.plan;
      return plan ? { stops: plan.stops ?? [] } : null;
    });
  }

  /**
   * Walk the chain and report the first row that does not follow from the one
   * before it. An audit trail nobody can verify is a log with a serious name.
   */
  async verifyAuditChain(): Promise<{ ok: boolean; rows: number; brokenAtSeq?: number }> {
    return this.tx(async (c) => {
      const r = await c.query<{
        seq: string; actor: string; action: string; approval_id: string | null;
        payload_hash: string; outcome: string; prev_hash: string; row_hash: string;
      }>("SELECT * FROM audit_row WHERE tenant_id = $1 ORDER BY seq", [this.tenantId]);
      let prevHash = "genesis";
      for (const row of r.rows) {
        const expect = sha256(JSON.stringify({
          t: this.tenantId, a: row.actor, k: row.action, ap: row.approval_id,
          p: row.payload_hash, o: row.outcome, prev: prevHash,
        }));
        if (row.prev_hash !== prevHash || row.row_hash !== expect) {
          return { ok: false, rows: r.rows.length, brokenAtSeq: Number(row.seq) };
        }
        prevHash = row.row_hash;
      }
      return { ok: true, rows: r.rows.length };
    });
  }

  /**
   * Count rows with no tenant predicate at all.
   *
   * This exists to test R54 honestly. Every other read here filters by tenant
   * in its own WHERE clause, so those reads would return the right answer even
   * with row level security switched off entirely, and a test built on them
   * proves the application's diligence rather than the database's rule.
   */
  async countAllVisible(table: "visit_note" | "audit_row" | "injection_decision"): Promise<number> {
    return this.tx(async (c) => {
      const r = await c.query<{ n: string }>(`SELECT count(*) AS n FROM ${table}`);
      return Number(r.rows[0]?.n ?? 0);
    });
  }

  /**
   * Refuse to serve if isolation is not actually in force.
   *
   * Checked empirically rather than by reading the catalogue, because the
   * catalogue said row level security was enabled and forced the whole time it
   * was doing nothing. The question that matters is whether this connection can
   * see a row belonging to somebody else, so that is the question asked.
   */
  async assertIsolationEnforced(): Promise<void> {
    const meta = await this.pool.query<{ super: boolean; bypass: boolean; who: string }>(
      "SELECT rolsuper AS super, rolbypassrls AS bypass, rolname AS who FROM pg_roles WHERE rolname = current_user",
    );
    const role = meta.rows[0];
    if (role?.super || role?.bypass) {
      throw new Error(
        `the ledger connection uses ${role.who}, which bypasses row level security: ` +
        "every tenant policy would be inert, R54. Connect as the application role.",
      );
    }

    // Write as a second tenant, then confirm this one cannot see it from a
    // query that never mentions tenant_id. The probe table is disposable, so
    // proving the rule costs nothing that anybody later has to trust.
    const probeTenant = `__probe__${this.tenantId}`;
    const probe = new Ledger({ url: this.url, tenantId: probeTenant });
    const id = `probe:${sha256(probeTenant)}`;
    try {
      await probe.writeProbe(id);
      const visible = await this.tx(async (c) => Number(
        (await c.query<{ n: string }>("SELECT count(*) AS n FROM isolation_probe")).rows[0]!.n));
      if (visible !== 0) {
        throw new Error(
          `row level security is not filtering: this tenant can see ${visible} row(s) ` +
          "belonging to another tenant, R54",
        );
      }
    } finally {
      await probe.clearProbe(id).catch(() => undefined);
      await probe.close();
    }
  }

  /**
   * The rep's book, from the system of record.
   *
   * Returns nothing when nothing has been imported, and that is the point: the
   * application used to import a TypeScript file of accounts and fall back to
   * it, so it always had a day to show whether or not any client data existed.
   */
  async accountsFor(repId: string): Promise<Account[]> {
    return this.tx(async (c) => {
      const r = await c.query<{
        id: string; rep_id: string; name: string; klass: "A" | "B" | "C";
        visits_ytd: number; lat: number | null; lon: number | null; source: string;
      }>(
        "SELECT id, rep_id, name, klass, visits_ytd, lat, lon, source FROM account WHERE rep_id = $1 ORDER BY id",
        [repId],
      );
      return r.rows.map((a) => ({
        id: a.id, repId: a.rep_id, name: a.name, klass: a.klass, visitsYtd: a.visits_ytd,
        source: a.source,
        ...(a.lat !== null && a.lon !== null ? { geo: { lat: a.lat, lon: a.lon } } : {}),
      })) as Account[];
    });
  }

  async prospects(region?: string): Promise<Prospect[]> {
    return this.tx(async (c) => {
      const r = await c.query<{
        id: string; name: string; segment: string; segment_priority: number;
        lat: number | null; lon: number | null; signal: string | null; source: string;
      }>(
        `SELECT id, name, segment, segment_priority, lat, lon, signal, source FROM prospect
         ${region ? "WHERE region = $1" : ""} ORDER BY segment_priority DESC, id`,
        region ? [region] : [],
      );
      return r.rows
        .filter((p) => p.lat !== null && p.lon !== null)
        .map((p) => ({
          id: p.id, name: p.name, segment: p.segment, segmentPriority: p.segment_priority,
          geo: { lat: p.lat!, lon: p.lon! }, source: p.source,
          ...(p.signal ? { signal: p.signal } : {}),
        })) as Prospect[];
    });
  }

  /** What grounding is allowed to consult. Empty means everything is refused. */
  async products(): Promise<CatalogueEntry[]> {
    return this.tx(async (c) => {
      const r = await c.query<{
        ref: string; family: string | null; code: string | null;
        designation_short: string | null; designation_long: string | null;
      }>("SELECT ref, family, code, designation_short, designation_long FROM product ORDER BY ref");
      return r.rows.map((p) => ({
        ref: p.ref,
        ...(p.family ? { family: p.family } : {}),
        ...(p.code ? { code: p.code } : {}),
        ...(p.designation_short ? { designationShort: p.designation_short } : {}),
        ...(p.designation_long ? { designationLong: p.designation_long } : {}),
      }));
    });
  }

  /** How much reference data exists, so the interface can explain an empty day. */
  async referenceCounts(): Promise<{ accounts: number; prospects: number; products: number }> {
    return this.tx(async (c) => {
      const r = await c.query<{ a: string; p: string; pr: string }>(`
        SELECT (SELECT count(*) FROM account) AS a,
               (SELECT count(*) FROM prospect) AS p,
               (SELECT count(*) FROM product) AS pr`);
      return {
        accounts: Number(r.rows[0]!.a), prospects: Number(r.rows[0]!.p), products: Number(r.rows[0]!.pr),
      };
    });
  }

  /**
   * Load reference data. Runs as the owner, never as the serving process.
   *
   * Upsert rather than replace, so a partial extract does not delete the rest
   * of a rep's book, and re running the same file changes nothing.
   */
  async importReference(data: {
    accounts?: Account[]; prospects?: Prospect[]; products?: CatalogueEntry[];
    source?: string;
  }): Promise<{ accounts: number; prospects: number; products: number }> {
    const source = data.source ?? "import";
    return this.tx(async (c) => {
      for (const a of data.accounts ?? []) {
        await c.query(
          `INSERT INTO account (id, tenant_id, rep_id, name, klass, visits_ytd, lat, lon, source)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
           ON CONFLICT (tenant_id, id) DO UPDATE SET
             rep_id = EXCLUDED.rep_id, name = EXCLUDED.name, klass = EXCLUDED.klass,
             visits_ytd = EXCLUDED.visits_ytd, lat = EXCLUDED.lat, lon = EXCLUDED.lon,
             source = EXCLUDED.source, loaded_at = now()`,
          [a.id, this.tenantId, a.repId, a.name, a.klass, a.visitsYtd,
           a.geo?.lat ?? null, a.geo?.lon ?? null, source],
        );
      }
      for (const p of data.prospects ?? []) {
        await c.query(
          `INSERT INTO prospect (id, tenant_id, name, segment, segment_priority, lat, lon, signal, source)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
           ON CONFLICT (tenant_id, id) DO UPDATE SET
             name = EXCLUDED.name, segment = EXCLUDED.segment,
             segment_priority = EXCLUDED.segment_priority, lat = EXCLUDED.lat,
             lon = EXCLUDED.lon, signal = EXCLUDED.signal, source = EXCLUDED.source,
             loaded_at = now()`,
          [p.id, this.tenantId, p.name ?? p.id, p.segment, p.segmentPriority,
           p.geo?.lat ?? null, p.geo?.lon ?? null, p.signal ?? null, source],
        );
      }
      for (const pr of data.products ?? []) {
        await c.query(
          `INSERT INTO product (ref, tenant_id, family, code, designation_short, designation_long, source)
           VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (tenant_id, ref) DO UPDATE SET
             family = EXCLUDED.family, code = EXCLUDED.code,
             designation_short = EXCLUDED.designation_short,
             designation_long = EXCLUDED.designation_long,
             source = EXCLUDED.source, loaded_at = now()`,
          [pr.ref, this.tenantId, pr.family ?? null, pr.code ?? null,
           pr.designationShort ?? null, pr.designationLong ?? null, source],
        );
      }
      return {
        accounts: (data.accounts ?? []).length,
        prospects: (data.prospects ?? []).length,
        products: (data.products ?? []).length,
      };
    });
  }

  /**
   * The representative's own orders, R9.2.
   *
   * Read only, like everything else from the system of record. The table is
   * empty until an extract loads it, and an empty portfolio is a real answer.
   */
  async ordersFor(repId: string): Promise<{ repId: string; id: string; state: string }[]> {
    return this.tx(async (c) => {
      const r = await c.query<{ id: string; rep_id: string; state: string; account_id: string | null }>(
        "SELECT id, rep_id, state, account_id FROM sales_order WHERE rep_id = $1 ORDER BY id",
        [repId]);
      return r.rows.map((o) => ({ id: o.id, repId: o.rep_id, state: o.state }));
    });
  }

  /**
   * R1.4. Cadence compliance per class per month.
   *
   * Stored, not shown: S6.1.3 sends it to the cockpit and version one does not
   * display it. Upserted per month so recomputing a day does not accumulate
   * rows for the same period.
   */
  async saveCompliance(
    repId: string, month: string,
    rows: { klass: string; done: number; expected: number; compliant: boolean }[],
  ): Promise<void> {
    await this.tx(async (c) => {
      for (const r of rows) {
        await c.query(
          `INSERT INTO cadence_compliance (tenant_id, rep_id, month, klass, done, expected, compliant)
           VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (tenant_id, rep_id, month, klass) DO UPDATE
             SET done = EXCLUDED.done, expected = EXCLUDED.expected,
                 compliant = EXCLUDED.compliant, computed_at = now()`,
          [this.tenantId, repId, month, r.klass, r.done, r.expected, r.compliant],
        );
      }
    });
  }

  /** Used only by the boot isolation check. */
  async writeProbe(id: string): Promise<void> {
    await this.tx(async (c) => {
      await c.query("INSERT INTO isolation_probe (id, tenant_id) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING",
        [id, this.tenantId]);
    });
  }

  async clearProbe(id: string): Promise<void> {
    await this.tx(async (c) => { await c.query("DELETE FROM isolation_probe WHERE id = $1", [id]); });
  }

  /** Only for tests that need to prove a privilege is absent. */
  async rawForTest(sql: string): Promise<void> { await this.tx(async (c) => { await c.query(sql); }); }

  async close(): Promise<void> { await this.pool.end(); }
}

/** The ledger for this process, or nothing if none is configured. */
let current: Ledger | null = null;

export function openLedger(): Ledger | null {
  if (current) return current;
  const url = process.env["LEDGER_URL"]?.trim();
  if (!url) return null;
  current = new Ledger({ url, tenantId: process.env["TENANT_ID"]?.trim() || "beta" });
  return current;
}

export function resetLedgerForTest(l: Ledger | null): void { current = l; }
