-- ═══════════════════════════════════════════════════════════════════════
-- Hardening segnalato dal Security Advisor di Supabase (2026-12-08).
-- NON ancora applicata in produzione: da rivedere ed eseguire nel SQL Editor.
--
-- 1. Le funzioni trigger SECURITY DEFINER non devono essere chiamabili via
--    /rest/v1/rpc: i trigger scattano comunque anche senza EXECUTE.
-- 2. search_path fisso sulle funzioni che non lo impostano.
-- handle_new_user / rls_auto_enable sono funzioni preesistenti (trigger su
-- auth.users ed event trigger): verificare prima che nessun client le chiami.
-- Idempotente.
-- ═══════════════════════════════════════════════════════════════════════

REVOKE EXECUTE ON FUNCTION public.fdse_fogli_before_insert() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fdse_fogli_after_insert() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fdse_fogli_after_update() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;

ALTER FUNCTION public.fdse_eventi_immutabili() SET search_path = public, pg_temp;
ALTER FUNCTION public.fdse_accessi_guard() SET search_path = public, pg_temp;
ALTER FUNCTION public.fdse_campi_modificabili() SET search_path = public, pg_temp;
ALTER FUNCTION public.fdse_campi_personali() SET search_path = public, pg_temp;
ALTER FUNCTION public.fdse_fogli_no_delete() SET search_path = public, pg_temp;
ALTER FUNCTION public.handle_new_user() SET search_path = public, pg_temp;
