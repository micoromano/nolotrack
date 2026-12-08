-- ═══════════════════════════════════════════════════════════════════════
-- Richieste di cancellazione dell'account (App Store 5.1.1(v), Google Play
-- "Account deletion"): l'utente avvia la cancellazione dall'app o dal web,
-- l'amministratore la esegue entro 30 giorni da /dashboard/admin/cancellazioni.
--
-- La richiesta sopravvive alla cancellazione dell'utente (nessuna FK verso
-- autisti): resta la prova di quando è stata chiesta e completata.
-- Idempotente.
-- ═══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS richieste_cancellazione (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  autista_id     uuid NOT NULL,
  email          text,
  motivo         text CHECK (motivo IS NULL OR length(motivo) <= 1000),
  stato          text NOT NULL DEFAULT 'richiesta' CHECK (stato IN ('richiesta','completata','annullata')),
  esito          text CHECK (esito IS NULL OR esito IN ('eliminato','anonimizzato')),
  richiesta_at   timestamptz NOT NULL DEFAULT now(),
  chiusa_at      timestamptz
);

-- Una sola richiesta aperta per utente
CREATE UNIQUE INDEX IF NOT EXISTS richieste_cancellazione_una_aperta
  ON richieste_cancellazione (autista_id) WHERE stato = 'richiesta';

ALTER TABLE richieste_cancellazione ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS richieste_cancellazione_select ON richieste_cancellazione;
DROP POLICY IF EXISTS richieste_cancellazione_insert ON richieste_cancellazione;
DROP POLICY IF EXISTS richieste_cancellazione_annulla ON richieste_cancellazione;

-- L'utente vede le proprie richieste, l'admin tutte
CREATE POLICY richieste_cancellazione_select ON richieste_cancellazione FOR SELECT TO authenticated
  USING (autista_id = auth.uid() OR public.e_admin());

-- L'utente crea solo una richiesta per sé, in stato "richiesta"
CREATE POLICY richieste_cancellazione_insert ON richieste_cancellazione FOR INSERT TO authenticated
  WITH CHECK (autista_id = auth.uid() AND stato = 'richiesta' AND esito IS NULL AND chiusa_at IS NULL);

-- L'utente può solo annullare la propria richiesta aperta.
-- Il completamento lo scrive il server con la service role.
CREATE POLICY richieste_cancellazione_annulla ON richieste_cancellazione FOR UPDATE TO authenticated
  USING (autista_id = auth.uid() AND stato = 'richiesta')
  WITH CHECK (autista_id = auth.uid() AND stato = 'annullata' AND esito IS NULL);
