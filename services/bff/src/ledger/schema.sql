-- The ledger.
--
-- Every table carries a tenant and every read is filtered by it in the database
-- rather than in the application, R54. Application side filtering is a promise;
-- row level security is a rule the database keeps even when a query forgets.
--
-- The audit chain is append only and each row carries the hash of the one
-- before it, so a deletion or an edit breaks the chain rather than passing
-- silently. That is what makes this evidence rather than a log.
--
-- Specification: R4.7.a, R5.2.a, R54, X7.a. Evidence: S14.1, S14.2, S16.3.

CREATE TABLE IF NOT EXISTS schema_version (
  version     integer PRIMARY KEY,
  applied_at  timestamptz NOT NULL DEFAULT now()
);

-- Visit notes, in the locked ProClient field order. The note is stored whole as
-- JSONB because ProClient owns its shape: modelling those fields as columns
-- here would make their order this system's opinion rather than theirs.
CREATE TABLE IF NOT EXISTS visit_note (
  id          text PRIMARY KEY,
  tenant_id   text NOT NULL,
  rep_id      text NOT NULL,
  account_id  text NOT NULL,
  note        jsonb NOT NULL,
  provenance  jsonb NOT NULL,
  -- The lawful basis the audio was captured under, S6.2.1. GDPR requires that
  -- consent can be demonstrated, not merely claimed, so it is stored beside the
  -- note it produced rather than inferred later from a log.
  capture_basis     text,
  consent_given_by  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS visit_note_rep ON visit_note (tenant_id, rep_id, created_at DESC);

-- An approval is the record that a human agreed to a specific payload. The
-- payload hash is what binds it: an approval that does not name what it
-- approved authorises anything.
CREATE TABLE IF NOT EXISTS approval (
  id            text PRIMARY KEY,
  tenant_id     text NOT NULL,
  rep_id        text NOT NULL,
  action_kind   text NOT NULL,
  payload_hash  text NOT NULL,
  granted_at    timestamptz NOT NULL DEFAULT now(),
  consumed_at   timestamptz
);

-- Append only, hash chained, X7.
CREATE TABLE IF NOT EXISTS audit_row (
  seq          bigserial PRIMARY KEY,
  tenant_id    text NOT NULL,
  actor        text NOT NULL,
  action       text NOT NULL,
  approval_id  text,
  payload_hash text NOT NULL,
  outcome      text NOT NULL,
  prev_hash    text NOT NULL,
  row_hash     text NOT NULL,
  at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_tenant_seq ON audit_row (tenant_id, seq);

-- R3.4. Accepted or declined, with the reason it was proposed, because the
-- injection ratio is the adoption measure and a decision nobody stored is a
-- decision nobody can measure.
CREATE TABLE IF NOT EXISTS injection_decision (
  id           bigserial PRIMARY KEY,
  tenant_id    text NOT NULL,
  rep_id       text NOT NULL,
  prospect_id  text NOT NULL,
  decision     text NOT NULL CHECK (decision IN ('accepted', 'declined')),
  reason       jsonb,
  decided_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS injection_tenant ON injection_decision (tenant_id, decided_at DESC);

-- Plans are keyed so the same day asked for twice is the same plan, R2.4.
--
-- One row per representative per week, with the key as a column rather than the
-- primary key. A plan is a working document the representative is entitled to
-- change, S6.1.1, so an edit updates the row and its key follows the content.
-- Modelling the key as the identity made every edit an insert and left the week
-- with several plans, one of which was the one nobody was driving.
CREATE TABLE IF NOT EXISTS day_plan (
  plan_key    text NOT NULL,
  tenant_id   text NOT NULL,
  rep_id      text NOT NULL,
  iso_week    text NOT NULL,
  plan        jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, rep_id, iso_week)
);

-- The book, the prospect universe and the product master.
--
-- These lived in a TypeScript file inside the application, which made the
-- product carry its own customers: the plan route imported them and fell back
-- to them, so it always had something to show whether or not anything had been
-- loaded. That is a demonstration wearing an application's clothes. Data lives
-- here, arrives through an explicit import, and when there is none the product
-- says so rather than inventing a day.
--
-- Source is kept per row because these arrive from different systems and a
-- reader needs to know which: ProClient owns the book, SAP owns the products.
CREATE TABLE IF NOT EXISTS account (
  id           text NOT NULL,
  tenant_id    text NOT NULL,
  rep_id       text NOT NULL,
  name         text NOT NULL,
  klass        text NOT NULL CHECK (klass IN ('A', 'B', 'C')),
  visits_ytd   integer NOT NULL DEFAULT 0,
  lat          double precision,
  lon          double precision,
  source       text NOT NULL DEFAULT 'import',
  loaded_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS account_rep ON account (tenant_id, rep_id);

CREATE TABLE IF NOT EXISTS prospect (
  id                text NOT NULL,
  tenant_id         text NOT NULL,
  name              text NOT NULL,
  segment           text NOT NULL,
  segment_priority  integer NOT NULL DEFAULT 0,
  lat               double precision,
  lon               double precision,
  region            text,
  signal            text,
  source            text NOT NULL DEFAULT 'import',
  loaded_at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id)
);

-- The grounding gate checks against this, so what is missing here is refused
-- on the visit screen. An empty table refuses everything, which is the correct
-- direction for that mistake to fail in.
CREATE TABLE IF NOT EXISTS product (
  ref        text NOT NULL,
  tenant_id  text NOT NULL,
  family     text,
  -- S6.2.2. A spoken reference resolves to a real product code, against the
  -- catalogue "in short and long designations". A rep says the short form in a
  -- workshop and the long form appears on the order, so both have to resolve.
  code               text,
  designation_short  text,
  designation_long   text,
  source     text NOT NULL DEFAULT 'import',
  loaded_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, ref)
);

-- Orders, for the order status voice action of S6.4.1 and R9.2.
--
-- Read only in phase one like everything else from the system of record, and
-- empty until an extract loads it. An empty portfolio is a real answer, so the
-- action reports it rather than pretending the feature is missing.
CREATE TABLE IF NOT EXISTS sales_order (
  id          text NOT NULL,
  tenant_id   text NOT NULL,
  rep_id      text NOT NULL,
  account_id  text,
  state       text NOT NULL,
  ordered_at  timestamptz,
  source      text NOT NULL DEFAULT 'import',
  loaded_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS sales_order_rep ON sales_order (tenant_id, rep_id);

-- R1.4 and S6.1.3. Cadence compliance per class per month, which the cockpit
-- consumes and version one does not display. Stored rather than shown, which is
-- what the requirement says and what nothing was doing.
CREATE TABLE IF NOT EXISTS cadence_compliance (
  tenant_id   text NOT NULL,
  rep_id      text NOT NULL,
  month       text NOT NULL,
  klass       text NOT NULL,
  done        integer NOT NULL,
  expected    double precision NOT NULL,
  compliant   boolean NOT NULL,
  computed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, rep_id, month, klass)
);

-- The boot check writes here and nowhere else.
--
-- Isolation is proved by writing a row as one tenant and confirming another
-- cannot see it, which means the check has to write something. It used to write
-- a visit note, so every restart left a junk note and a junk audit row behind,
-- in the two tables whose whole purpose is to be trustworthy. This table is
-- disposable and is the only one the application may delete from.
CREATE TABLE IF NOT EXISTS isolation_probe (
  id         text PRIMARY KEY,
  tenant_id  text NOT NULL,
  at         timestamptz NOT NULL DEFAULT now()
);

-- Row level security. The policy reads a session setting, so a connection that
-- never sets a tenant sees nothing rather than everything, which is the safe
-- direction for the mistake to fail in.
-- FORCE as well as ENABLE. A table's owner bypasses its own policies, and the
-- application connects as the owner in a single tenant install, so ENABLE
-- alone would leave the isolation switched off exactly where it is relied on.
ALTER TABLE visit_note          ENABLE ROW LEVEL SECURITY;
ALTER TABLE approval            ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_row           ENABLE ROW LEVEL SECURITY;
ALTER TABLE injection_decision  ENABLE ROW LEVEL SECURITY;
ALTER TABLE day_plan            ENABLE ROW LEVEL SECURITY;
ALTER TABLE account             ENABLE ROW LEVEL SECURITY;
ALTER TABLE prospect            ENABLE ROW LEVEL SECURITY;
ALTER TABLE product             ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_order         ENABLE ROW LEVEL SECURITY;
ALTER TABLE cadence_compliance  ENABLE ROW LEVEL SECURITY;
ALTER TABLE isolation_probe     ENABLE ROW LEVEL SECURITY;
ALTER TABLE visit_note          FORCE  ROW LEVEL SECURITY;
ALTER TABLE approval            FORCE  ROW LEVEL SECURITY;
ALTER TABLE audit_row           FORCE  ROW LEVEL SECURITY;
ALTER TABLE injection_decision  FORCE  ROW LEVEL SECURITY;
ALTER TABLE day_plan            FORCE  ROW LEVEL SECURITY;
ALTER TABLE account             FORCE  ROW LEVEL SECURITY;
ALTER TABLE prospect            FORCE  ROW LEVEL SECURITY;
ALTER TABLE product             FORCE  ROW LEVEL SECURITY;
ALTER TABLE sales_order         FORCE  ROW LEVEL SECURITY;
ALTER TABLE cadence_compliance  FORCE  ROW LEVEL SECURITY;
ALTER TABLE isolation_probe     FORCE  ROW LEVEL SECURITY;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['visit_note','approval','audit_row','injection_decision','day_plan','isolation_probe',
                     'account','prospect','product','sales_order','cadence_compliance'] LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (tenant_id = current_setting(''app.tenant_id'', true))
       WITH CHECK (tenant_id = current_setting(''app.tenant_id'', true))', t);
  END LOOP;
END $$;

-- The audit chain must not be rewritable, so the role the application uses may
-- insert and read but never update or delete it.
REVOKE UPDATE, DELETE ON audit_row FROM PUBLIC;

-- The application role.
--
-- A superuser bypasses row level security entirely, and so does any role with
-- BYPASSRLS, whatever the tables say. The compose file connected the
-- application as the database superuser, which meant every policy above was
-- enabled, forced, and silently inert. So the application gets its own role
-- that can do exactly what the two use cases need and nothing else.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'beta_app') THEN
    EXECUTE format(
      'CREATE ROLE beta_app LOGIN PASSWORD %L NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT',
      coalesce(current_setting('app.role_password', true), 'beta_app'));
  ELSE
    EXECUTE format('ALTER ROLE beta_app PASSWORD %L NOSUPERUSER NOBYPASSRLS',
      coalesce(current_setting('app.role_password', true), 'beta_app'));
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO beta_app;
GRANT SELECT, INSERT ON visit_note, approval, injection_decision, day_plan TO beta_app;
GRANT SELECT, INSERT, UPDATE ON cadence_compliance TO beta_app;
-- Reference data is read by the application and written only by the import,
-- which runs as the owner. The serving process cannot alter the book.
GRANT SELECT ON account, prospect, product, sales_order TO beta_app;
GRANT SELECT, INSERT ON audit_row TO beta_app;
GRANT SELECT ON schema_version TO beta_app;
GRANT UPDATE (consumed_at) ON approval TO beta_app;
GRANT SELECT, INSERT, DELETE ON isolation_probe TO beta_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO beta_app;
-- The chain is evidence, so the application may extend it and never rewrite it.
REVOKE UPDATE, DELETE ON audit_row FROM beta_app;
-- Evidence cannot be deleted by the application. A plan is not evidence: it is
-- a working document S6.1.1 entitles the representative to change, so the app
-- may update it in place. It may still not delete it.
REVOKE DELETE ON visit_note, approval, injection_decision, day_plan FROM beta_app;
GRANT UPDATE ON day_plan TO beta_app;

INSERT INTO schema_version (version) VALUES (7) ON CONFLICT DO NOTHING;

-- Added at version 3, so an existing install gains the columns rather than
-- needing the table rebuilt.
ALTER TABLE visit_note ADD COLUMN IF NOT EXISTS capture_basis text;
ALTER TABLE visit_note ADD COLUMN IF NOT EXISTS consent_given_by text;

-- Added at version 4, so an existing install gains the columns.
ALTER TABLE product ADD COLUMN IF NOT EXISTS code text;
ALTER TABLE product ADD COLUMN IF NOT EXISTS designation_short text;
ALTER TABLE product ADD COLUMN IF NOT EXISTS designation_long text;

-- Version 6 reshapes day_plan around one row per representative per week. An
-- existing install has plan_key as its primary key, so the constraint moves.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'day_plan' AND constraint_type = 'PRIMARY KEY'
      AND constraint_name = 'day_plan_pkey'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.key_column_usage
    WHERE table_name = 'day_plan' AND constraint_name = 'day_plan_pkey'
      AND column_name = 'iso_week'
  ) THEN
    DELETE FROM day_plan a USING day_plan b
      WHERE a.ctid < b.ctid AND a.tenant_id = b.tenant_id
        AND a.rep_id = b.rep_id AND a.iso_week = b.iso_week;
    ALTER TABLE day_plan DROP CONSTRAINT day_plan_pkey;
    ALTER TABLE day_plan ADD PRIMARY KEY (tenant_id, rep_id, iso_week);
  END IF;
END $$;
ALTER TABLE day_plan ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
