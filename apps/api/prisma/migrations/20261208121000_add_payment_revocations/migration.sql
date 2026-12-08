-- Remboursements constatés après attribution des crédits (audit de sécurité du 8 décembre 2026).
ALTER TYPE "ledger_transaction_type" ADD VALUE IF NOT EXISTS 'commission_reversal';
ALTER TYPE "ledger_transaction_type" ADD VALUE IF NOT EXISTS 'credit_purchase_refund';
ALTER TYPE "credit_order_status" ADD VALUE IF NOT EXISTS 'refunded';

ALTER TABLE "payments"
  ADD COLUMN "revocation_checked_at" TIMESTAMPTZ(3),
  ADD COLUMN "revoked_at" TIMESTAMPTZ(3);

CREATE INDEX "payments_revocation_watch_idx" ON "payments" ("revoked_at", "revocation_checked_at");
