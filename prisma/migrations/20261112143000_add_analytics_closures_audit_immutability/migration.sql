-- Daily POS close records make expected versus counted cash auditable.
CREATE TABLE "pos_closures" (
    "id" BIGSERIAL NOT NULL,
    "business_id" BIGINT NOT NULL,
    "closure_date" DATE NOT NULL,
    "total_sales" DECIMAL(12,2) NOT NULL,
    "total_returns" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "net_sales" DECIMAL(12,2) NOT NULL,
    "expected_cash" DECIMAL(12,2) NOT NULL,
    "counted_cash" DECIMAL(12,2) NOT NULL,
    "variance" DECIMAL(12,2) NOT NULL,
    "transaction_count" INTEGER NOT NULL,
    "notes" TEXT,
    "closed_by" BIGINT NOT NULL,
    "closed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "pos_closures_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "pos_closures_business_id_closure_date_key" ON "pos_closures"("business_id", "closure_date");
CREATE INDEX "idx_pos_closures_date" ON "pos_closures"("business_id", "closure_date");
ALTER TABLE "pos_closures" ADD CONSTRAINT "pos_closures_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "pos_closures" ADD CONSTRAINT "pos_closures_closed_by_fkey" FOREIGN KEY ("closed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Audit rows are append-only. Even application or console mistakes cannot rewrite history.
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs are immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_logs_immutable
BEFORE UPDATE OR DELETE ON "audit_logs"
FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();
