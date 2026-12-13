-- ─────────────────────────────────────────────────────────────────────────────
-- Sri Jayam Travels — customer RLS hardening
--
-- Replaces the catch-all customers_authenticated_all policy with role-scoped
-- policies matching the UI permission matrix:
--   driver  → no customer access (page hidden, EmptyState shown)
--   manager → read + write (create/update/flag), NO delete
--   admin   → full control including delete
--
-- Must be applied after 20260915_security_hardening.sql (which creates
-- app_role(), is_staff(), is_admin() and the catch-all policy).
-- ─────────────────────────────────────────────────────────────────────────────

-- Drop the catch-all policy so role-scoped ones can take its place.
DROP POLICY IF EXISTS customers_authenticated_all ON public.customers;

-- Staff (admin + manager) can read all customers. Drivers read none.
CREATE POLICY customers_select ON public.customers
  FOR SELECT TO authenticated
  USING (public.is_staff());

-- Staff can create customers.
CREATE POLICY customers_insert ON public.customers
  FOR INSERT TO authenticated
  WITH CHECK (public.is_staff());

-- Staff can update/flag customers.
CREATE POLICY customers_update ON public.customers
  FOR UPDATE TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

-- Only admins can delete customers. Managers cannot.
CREATE POLICY customers_delete ON public.customers
  FOR DELETE TO authenticated
  USING (public.is_admin());
