-- Keep AuditLog immutable against all UPDATEs and manual DELETEs while
-- allowing the scheduled retention job to prune rows older than retention_days
-- (default 90 days) via a transaction-local session flag.

CREATE OR REPLACE FUNCTION audit_log_immutable() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND current_setting('campuscure.audit_prune', true) = 'on' THEN
    RETURN OLD;
  END IF;

  RAISE EXCEPTION 'AuditLog is append-only: % is not permitted', TG_OP
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION prune_expired_audit_logs(retention_days integer DEFAULT 90)
RETURNS integer AS $$
DECLARE
  deleted_count integer;
BEGIN
  IF retention_days < 1 THEN
    RAISE EXCEPTION 'retention_days must be at least 1';
  END IF;

  PERFORM set_config('campuscure.audit_prune', 'on', true);

  DELETE FROM "AuditLog"
  WHERE "createdAt" < NOW() - make_interval(days => retention_days);

  GET DIAGNOSTICS deleted_count = ROW_COUNT;

  PERFORM set_config('campuscure.audit_prune', 'off', true);
  RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;
