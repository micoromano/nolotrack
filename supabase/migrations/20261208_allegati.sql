-- ═══════════════════════════════════════════════════════════════════════
-- Allegati (foto, scontrini, PDF) su Cloudflare R2
-- I file stanno nel bucket R2 privato; qui solo i metadati.
-- Chiave R2: <autista_id>/<entita>/<entita_id>/<uuid>.<ext>
-- Eseguire nel SQL Editor di Supabase. Idempotente.
-- ═══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS allegati (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  autista_id    uuid NOT NULL REFERENCES autisti(id) ON DELETE CASCADE,
  entita        text NOT NULL CHECK (entita IN ('corsa','spesa','carburante','fdse')),
  entita_id     uuid NOT NULL,
  chiave_r2     text NOT NULL UNIQUE,
  nome_file     text NOT NULL,
  content_type  text NOT NULL CHECK (content_type IN
                  ('image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf')),
  dimensione    bigint NOT NULL CHECK (dimensione > 0 AND dimensione <= 10485760),
  created_at    timestamptz NOT NULL DEFAULT now(),
  -- La chiave deve iniziare con l'autista e l'entità a cui l'allegato appartiene
  CONSTRAINT allegati_chiave_coerente
    CHECK (chiave_r2 LIKE autista_id::text || '/' || entita || '/' || entita_id::text || '/%')
);

CREATE INDEX IF NOT EXISTS allegati_entita_idx ON allegati (autista_id, entita, entita_id, created_at);

ALTER TABLE allegati ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS allegati_select ON allegati;
DROP POLICY IF EXISTS allegati_insert ON allegati;
DROP POLICY IF EXISTS allegati_delete ON allegati;

CREATE POLICY allegati_select ON allegati FOR SELECT TO authenticated USING (autista_id = auth.uid());
CREATE POLICY allegati_insert ON allegati FOR INSERT TO authenticated WITH CHECK (autista_id = auth.uid());
CREATE POLICY allegati_delete ON allegati FOR DELETE TO authenticated USING (autista_id = auth.uid());
-- Nessuna policy UPDATE: un allegato si elimina e si ricarica.
