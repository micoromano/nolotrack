-- ═══════════════════════════════════════════════════════════════════════
-- FDSE ↔ flusso del servizio (bottoni WhatsApp)
--
-- Il webhook WhatsApp è una route pubblica senza sessione utente: scrive con
-- la service role, quindi auth.uid() è NULL e le RPC FDSE (che verificano
-- f.autista_id = auth.uid() e registrano autore_id = auth.uid()) fallirebbero.
--
-- fdse_azione_per_autista() imposta l'identità del conducente SOLO per la
-- transazione corrente e richiama le RPC esistenti, senza duplicarne la
-- logica: orario del server, controlli di stato, pseudonimizzazione, sigillo
-- e catena di hash restano quelli di 20261202_fdse.sql.
-- Eseguibile solo dalla service role. Richiede 20261202_fdse.sql. Idempotente.
-- ═══════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.fdse_azione_per_autista(
  p_autista     uuid,
  p_azione      text,
  p_id          uuid,
  p_lat         double precision,
  p_lng         double precision,
  p_accuratezza double precision DEFAULT NULL,
  p_indirizzo   text DEFAULT NULL,
  p_km          numeric DEFAULT NULL,
  p_rientro     boolean DEFAULT true
) RETURNS fdse_fogli
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  f fdse_fogli;
BEGIN
  IF p_autista IS NULL OR NOT EXISTS (SELECT 1 FROM autisti WHERE id = p_autista) THEN
    RAISE EXCEPTION 'Conducente non valido';
  END IF;

  -- Identità del conducente per auth.uid(), valida fino a fine transazione
  PERFORM set_config('request.jwt.claim.sub', p_autista::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', p_autista::text, 'role', 'authenticated')::text, true);

  IF p_azione = 'inizio' THEN
    f := fdse_inizio_servizio(p_id, p_lat, p_lng, p_accuratezza, p_indirizzo);
  ELSIF p_azione = 'fine' THEN
    f := fdse_fine_servizio(p_id, p_lat, p_lng, p_accuratezza, p_indirizzo, p_km, coalesce(p_rientro, true));
  ELSIF p_azione = 'partenza' THEN
    f := fdse_partenza(p_id, p_lat, p_lng, p_accuratezza, p_indirizzo, p_km, 'dichiarato');
  ELSIF p_azione = 'arrivo' THEN
    f := fdse_arrivo(p_id, p_lat, p_lng, p_accuratezza, p_indirizzo, p_km);
  ELSE
    RAISE EXCEPTION 'Azione non valida: %', p_azione;
  END IF;
  RETURN f;
END;
$$;

REVOKE ALL ON FUNCTION public.fdse_azione_per_autista(uuid, text, uuid, double precision, double precision, double precision, text, numeric, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fdse_azione_per_autista(uuid, text, uuid, double precision, double precision, double precision, text, numeric, boolean)
  TO service_role;
