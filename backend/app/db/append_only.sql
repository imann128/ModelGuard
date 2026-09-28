-- FR9 baseline enforcement (Section 9, risk #1): "immutable" via DB-level
-- append-only rules, not just an application-layer convention. Even a bug or
-- a compromised app can't rewrite or erase history. Hash-chaining
-- (tamper-evidence) is a separate, later stretch goal; this is the
-- cheap-but-real baseline recommended in Section 9/10.
--
-- Run this after migrations have created the tables, against the same role
-- the app connects as (here: `modelguard`, from DATABASE_URL). Safe to
-- re-run (CREATE OR REPLACE / CREATE TRIGGER IF NOT EXISTS throughout).
--
-- Enforcement is trigger-based, not GRANT-based. An earlier version of this
-- script used `REVOKE UPDATE, DELETE FROM modelguard`, which looked right
-- and was empirically verified to block UPDATE/DELETE, but had two real
-- problems only found later:
--
-- 1. It never covered TRUNCATE. `modelguard`, as the tables' owner, could
--    still run `TRUNCATE audit_log` and wipe the entire trail in one
--    statement -- confirmed empirically, not hypothetical. REVOKE UPDATE,
--    DELETE does nothing to the separate TRUNCATE privilege.
-- 2. PostgreSQL's row-locking reads (`SELECT ... FOR KEY SHARE`, used
--    internally by foreign-key checks) require UPDATE privilege, not just
--    SELECT. So revoking UPDATE on `documents` also broke deleting a
--    `model` row referenced by any `document` -- the FK-integrity check
--    itself would fail with "permission denied for table documents" before
--    ever reaching the app's own logic. The app never deletes models today,
--    so this never surfaced in the test suite, but it's exactly the kind of
--    latent landmine a GRANT-based approach leaves behind.
--
-- A BEFORE UPDATE/DELETE/TRUNCATE trigger that unconditionally raises
-- avoids both: it blocks every real write regardless of the role's ACLs
-- (so UPDATE/DELETE can stay granted, which lets internal FK-check row
-- locks succeed), and TRUNCATE triggers are a first-class Postgres feature,
-- so the same mechanism covers it too. It's also strictly harder to
-- accidentally defeat than the REVOKE approach was: the old comment here
-- warned "do not run the app as a superuser, or this protection silently
-- stops working" -- a superuser bypasses REVOKE entirely, silently. A
-- trigger still fires for a superuser's UPDATE/DELETE/TRUNCATE; disabling
-- it takes an explicit `ALTER TABLE ... DISABLE TRIGGER`, not just an
-- elevated role.

CREATE OR REPLACE FUNCTION reject_append_only_write() RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION '% is append-only: % is not permitted (see app/db/append_only.sql)',
        TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['audit_log', 'workflow_transitions', 'documents']
    LOOP
        EXECUTE format(
            'CREATE OR REPLACE TRIGGER %I_append_only_row
             BEFORE UPDATE OR DELETE ON %I
             FOR EACH ROW EXECUTE FUNCTION reject_append_only_write()',
            t, t
        );
        EXECUTE format(
            'CREATE OR REPLACE TRIGGER %I_append_only_truncate
             BEFORE TRUNCATE ON %I
             FOR EACH STATEMENT EXECUTE FUNCTION reject_append_only_write()',
            t, t
        );
    END LOOP;
END $$;

-- Undo any REVOKE a previous run of the old script left in place, and make
-- sure UPDATE/DELETE are actually granted: the trigger above is what blocks
-- real writes now, and the grant is what lets FK-check row locks against
-- these tables succeed when a row they reference is deleted elsewhere.
GRANT UPDATE, DELETE ON audit_log, workflow_transitions, documents TO modelguard;
