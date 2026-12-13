-- Add a Self-Driving flag to customers.
-- Self-driving customers drive themselves instead of using an assigned driver.
-- The legacy `type` classification is intentionally untouched and no longer
-- surfaced in the customer UI. Additive only: no data is rewritten or dropped.

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS is_self_driving boolean NOT NULL DEFAULT false;

-- Defensive normalisation for a partial/pre-existing nullable column.
-- No-op on a clean install; preserves existing TRUE values.
UPDATE public.customers SET is_self_driving = false WHERE is_self_driving IS NULL;
ALTER TABLE public.customers ALTER COLUMN is_self_driving SET DEFAULT false;
ALTER TABLE public.customers ALTER COLUMN is_self_driving SET NOT NULL;

COMMENT ON COLUMN public.customers.is_self_driving IS
  'Customer drives the vehicle themselves; no assigned driver needed.';

-- Record the legacy decision in the DB so a future migration does not drop it.
COMMENT ON COLUMN public.customers.type IS
  'Legacy classification (individual/corporate/agent/agency). No longer captured in the UI; do not drop.';
