-- Alertes de sécurité adressées au titulaire du compte (audit de sécurité du 8 décembre 2026).
ALTER TYPE "notification_type" ADD VALUE IF NOT EXISTS 'mfa_enabled';
ALTER TYPE "notification_type" ADD VALUE IF NOT EXISTS 'withdrawal_method_added';
ALTER TYPE "notification_type" ADD VALUE IF NOT EXISTS 'credits_refunded';
ALTER TYPE "security_event_type" ADD VALUE IF NOT EXISTS 'withdrawal_method_added';
ALTER TYPE "security_event_type" ADD VALUE IF NOT EXISTS 'credits_refunded';
