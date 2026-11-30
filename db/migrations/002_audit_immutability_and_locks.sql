CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only and immutable; % is prohibited', TG_OP
    USING ERRCODE = '42501';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_no_update ON audit_logs;
CREATE TRIGGER trg_audit_logs_no_update
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_log_mutation();

CREATE OR REPLACE FUNCTION enforce_settlement_immutability()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.status = 'SETTLED' AND NEW.status <> 'REVERSED' THEN
    RAISE EXCEPTION 'Settled payout % cannot transition to %', OLD.id, NEW.status
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_settlement_immutability ON settlements;
CREATE TRIGGER trg_settlement_immutability
  BEFORE UPDATE ON settlements
  FOR EACH ROW
  EXECUTE FUNCTION enforce_settlement_immutability();
