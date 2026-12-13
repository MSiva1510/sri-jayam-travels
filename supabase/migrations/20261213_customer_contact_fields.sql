-- ─────────────────────────────────────────────────────────────────────────────
-- Sri Jayam Travels — customer extended contact fields
--
-- Additive only:
--   * state            text          (customer's state, e.g. Tamil Nadu)
--   * billing_address  text          (separate billing address for GST/invoice)
--   * emergency_name   text          (emergency contact person name)
--   * emergency_contact text         (emergency contact mobile, 10 digits)
--
-- Existing rows keep NULL for these columns; frontend falls back safely until
-- the migration is applied. Must be applied before the web build that writes
-- these fields, otherwise saves will fail on the missing columns.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS state text,
  ADD COLUMN IF NOT EXISTS billing_address text,
  ADD COLUMN IF NOT EXISTS emergency_name text,
  ADD COLUMN IF NOT EXISTS emergency_contact text;

COMMENT ON COLUMN public.customers.state IS 'Customer state / region (e.g. Tamil Nadu).';
COMMENT ON COLUMN public.customers.billing_address IS 'Separate billing address for invoices and GST billing.';
COMMENT ON COLUMN public.customers.emergency_name IS 'Emergency contact person name.';
COMMENT ON COLUMN public.customers.emergency_contact IS 'Emergency contact mobile number (10 digits).';
