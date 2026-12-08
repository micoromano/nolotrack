-- ═══════════════════════════════════════════════════════════════════════
-- Sicurezza degli accessi amministrativi
--   • e_admin(): l'utente corrente ha il ruolo admin
--   • sessione_mfa(): la sessione è verificata con il secondo fattore (aal2)
--   • configurazione_salario: RLS — lettura per gli autenticati, scrittura
--     solo per admin con sessione MFA (prima chiunque poteva modificarla)
--
-- Requisiti: decreto FDSE 20/11/2026 art. 4 c.1 lett. b ("misure rafforzate
-- per gli accessi amministrativi"); ISO/IEC 27001 Annex A 8.2, 8.5.
-- Eseguire nel SQL Editor di Supabase. Idempotente.
-- ═══════════════════════════════════════════════════════════════════════

-- Ruolo admin: da autisti.ruolo_id → ruoli.nome; se ruolo_id manca si usa il
-- vecchio campo testuale autisti.ruolo (compatibilità con SP5).
CREATE OR REPLACE FUNCTION public.e_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM autisti a
      LEFT JOIN ruoli r ON r.id = a.ruolo_id
     WHERE a.id = auth.uid()
       AND coalesce(r.nome, a.ruolo) = 'admin'
  );
$$;

-- Livello di autenticazione della sessione corrente (claim "aal" del JWT Supabase)
CREATE OR REPLACE FUNCTION public.sessione_mfa() RETURNS boolean
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
$$;

REVOKE ALL ON FUNCTION public.e_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.e_admin() TO authenticated;
REVOKE ALL ON FUNCTION public.sessione_mfa() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sessione_mfa() TO authenticated;

-- ───────────────────────────────────────────────────────────────────────
-- configurazione_salario (riga unica globale)
-- ───────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS configurazione_salario (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tariffa_oraria  numeric(10, 4) NOT NULL DEFAULT 0,
  percentuale_cash  numeric(5, 4) NOT NULL DEFAULT 0,
  percentuale_carta numeric(5, 4) NOT NULL DEFAULT 0,
  percentuale_uber  numeric(5, 4) NOT NULL DEFAULT 0,
  aggiornato_il   timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE configurazione_salario ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS conf_salario_select ON configurazione_salario;
DROP POLICY IF EXISTS conf_salario_insert ON configurazione_salario;
DROP POLICY IF EXISTS conf_salario_update ON configurazione_salario;
-- Policy storiche (SP5): "ALL" per admin senza MFA e lettura anche per anon.
-- Le policy permissive si sommano in OR, quindi vanno tolte o aggirerebbero l'MFA.
DROP POLICY IF EXISTS "solo admin modifica configurazione" ON configurazione_salario;
DROP POLICY IF EXISTS "tutti leggono configurazione" ON configurazione_salario;

-- Tutti gli utenti autenticati la leggono: serve per calcolare lo stipendio.
CREATE POLICY conf_salario_select ON configurazione_salario
  FOR SELECT TO authenticated USING (true);

-- Solo un admin con sessione MFA la crea o la modifica. Nessuna policy DELETE.
CREATE POLICY conf_salario_insert ON configurazione_salario
  FOR INSERT TO authenticated
  WITH CHECK (public.e_admin() AND public.sessione_mfa());

CREATE POLICY conf_salario_update ON configurazione_salario
  FOR UPDATE TO authenticated
  USING (public.e_admin() AND public.sessione_mfa())
  WITH CHECK (public.e_admin() AND public.sessione_mfa());
