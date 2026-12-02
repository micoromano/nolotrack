-- ═══════════════════════════════════════════════════════════════════════
-- FDSE — Foglio di Servizio Elettronico NCC
-- Riferimenti: art. 11 c. 4 L. 21/1992, DM interministeriale 229/2026
-- (sostituisce il DM 226/2024 annullato), parere Garante privacy 23/09/2026.
--
-- Principi implementati:
--   • un foglio = un servizio = un vettore, codice identificativo univoco
--     assegnato dal sistema
--   • creato PRIMA della partenza, registrato all'arrivo
--   • modifiche ammesse solo in bozza, sempre tracciate (dato originale
--     conservato nel registro eventi, con data/ora e autore)
--   • dopo la partenza nessuna modifica manuale: partenza/arrivo sono
--     registrati da funzioni server con orario del server (now())
--   • registro eventi append-only con catena di hash SHA-256
--     (nessun UPDATE/DELETE possibile, nemmeno con service role)
--   • pseudonimizzazione dei dati dell'utente alla chiusura del servizio;
--     il dato in chiaro è spostato in una tabella riservata e cancellabile
--     secondo il periodo di conservazione deciso dal titolare
--   • log minimizzati: i dati dell'utente non finiscono mai nel registro
--
-- Eseguire nel SQL Editor di Supabase (idempotente dove possibile).
-- ═══════════════════════════════════════════════════════════════════════

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- ───────────────────────────────────────────────────────────────────────
-- Vettore NCC (titolare dell'autorizzazione) — uno per account
-- ───────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fdse_vettori (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id               uuid NOT NULL UNIQUE REFERENCES autisti(id) ON DELETE RESTRICT,
  ragione_sociale        text NOT NULL,
  partita_iva            text,
  n_autorizzazione       text NOT NULL,
  comune_autorizzazione  text NOT NULL,
  n_iscrizione_rent      text,
  indirizzo_rimessa      text NOT NULL,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE fdse_vettori ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS fdse_vettori_select ON fdse_vettori;
DROP POLICY IF EXISTS fdse_vettori_insert ON fdse_vettori;
DROP POLICY IF EXISTS fdse_vettori_update ON fdse_vettori;
CREATE POLICY fdse_vettori_select ON fdse_vettori FOR SELECT TO authenticated USING (owner_id = auth.uid());
CREATE POLICY fdse_vettori_insert ON fdse_vettori FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid());
CREATE POLICY fdse_vettori_update ON fdse_vettori FOR UPDATE TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());

-- ───────────────────────────────────────────────────────────────────────
-- Fogli di servizio
-- ───────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fdse_fogli (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codice                   text NOT NULL UNIQUE,
  autista_id               uuid NOT NULL REFERENCES autisti(id) ON DELETE RESTRICT,
  vettore_id               uuid NOT NULL REFERENCES fdse_vettori(id) ON DELETE RESTRICT,
  corsa_id                 uuid REFERENCES corse(id) ON DELETE SET NULL,
  stato                    text NOT NULL DEFAULT 'bozza'
                           CHECK (stato IN ('bozza','in_corso','chiuso','annullato')),

  -- Snapshot dati vettore al momento della generazione
  vettore_snapshot         jsonb NOT NULL DEFAULT '{}'::jsonb,
  conducente_nome          text NOT NULL,
  targa                    text NOT NULL,

  -- Prenotazione / servizio previsto
  data_prenotazione        timestamptz NOT NULL DEFAULT now(),
  partenza_prevista_luogo  text NOT NULL,
  partenza_prevista_at     timestamptz NOT NULL,
  destinazione             text NOT NULL,
  partenza_da_rimessa      boolean NOT NULL DEFAULT false,
  committente              text,
  utente_nominativo        text,           -- NULL dopo la pseudonimizzazione
  utente_pseudonimo        text,
  n_pax                    integer NOT NULL DEFAULT 1 CHECK (n_pax > 0),
  note                     text,

  -- Rilevazioni automatiche (scritte solo dalle funzioni fdse_avvia / fdse_chiudi)
  partenza_at              timestamptz,
  partenza_lat             double precision,
  partenza_lng             double precision,
  partenza_accuratezza_m   double precision,
  partenza_indirizzo       text,
  partenza_km              numeric,
  arrivo_at                timestamptz,
  arrivo_lat               double precision,
  arrivo_lng               double precision,
  arrivo_accuratezza_m     double precision,
  arrivo_indirizzo         text,
  arrivo_km                numeric,
  km_fonte                 text CHECK (km_fonte IN ('dichiarato','telematica')),

  annullato_at             timestamptz,
  annullamento_motivo      text,
  pseudonimizzato_at       timestamptz,
  hash_chiusura            text,
  certificazione_rif       text,

  creato_da                uuid NOT NULL DEFAULT auth.uid(),
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS fdse_fogli_autista_idx ON fdse_fogli (autista_id, created_at DESC);
CREATE INDEX IF NOT EXISTS fdse_fogli_corsa_idx   ON fdse_fogli (corsa_id);
-- Un solo servizio in corso per conducente
CREATE UNIQUE INDEX IF NOT EXISTS fdse_fogli_un_solo_in_corso
  ON fdse_fogli (autista_id) WHERE stato = 'in_corso';

ALTER TABLE fdse_fogli ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS fdse_fogli_select ON fdse_fogli;
DROP POLICY IF EXISTS fdse_fogli_insert ON fdse_fogli;
DROP POLICY IF EXISTS fdse_fogli_update ON fdse_fogli;
CREATE POLICY fdse_fogli_select ON fdse_fogli FOR SELECT TO authenticated USING (autista_id = auth.uid());
CREATE POLICY fdse_fogli_insert ON fdse_fogli FOR INSERT TO authenticated WITH CHECK (autista_id = auth.uid());
-- L'UPDATE diretto è permesso solo in bozza (vedi trigger fdse_fogli_guard)
CREATE POLICY fdse_fogli_update ON fdse_fogli FOR UPDATE TO authenticated USING (autista_id = auth.uid()) WITH CHECK (autista_id = auth.uid());
-- Nessuna policy DELETE: i fogli non si cancellano, si annullano.

-- ───────────────────────────────────────────────────────────────────────
-- Dati riservati dell'utente (spostati qui alla pseudonimizzazione)
-- ───────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fdse_utenti_riservati (
  foglio_id          uuid PRIMARY KEY REFERENCES fdse_fogli(id) ON DELETE RESTRICT,
  utente_nominativo  text,
  pseudonimo         text NOT NULL,
  created_at         timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE fdse_utenti_riservati ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS fdse_utenti_riservati_select ON fdse_utenti_riservati;
CREATE POLICY fdse_utenti_riservati_select ON fdse_utenti_riservati FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM fdse_fogli f WHERE f.id = foglio_id AND f.autista_id = auth.uid()));
-- Inserimento solo tramite funzioni SECURITY DEFINER.

-- ───────────────────────────────────────────────────────────────────────
-- Registro eventi append-only con catena di hash
-- ───────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fdse_eventi (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  foglio_id   uuid NOT NULL REFERENCES fdse_fogli(id) ON DELETE RESTRICT,
  tipo        text NOT NULL CHECK (tipo IN
                ('creazione','modifica','partenza','arrivo','annullamento','pseudonimizzazione','esibizione')),
  dati        jsonb NOT NULL DEFAULT '{}'::jsonb,
  autore_id   uuid,
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
  hash_prec   text,
  hash        text NOT NULL
);

CREATE INDEX IF NOT EXISTS fdse_eventi_foglio_idx ON fdse_eventi (foglio_id, id);

ALTER TABLE fdse_eventi ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS fdse_eventi_select ON fdse_eventi;
CREATE POLICY fdse_eventi_select ON fdse_eventi FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM fdse_fogli f WHERE f.id = foglio_id AND f.autista_id = auth.uid()));
-- Nessuna policy INSERT/UPDATE/DELETE per authenticated: scrivono solo i trigger.

CREATE OR REPLACE FUNCTION fdse_hash_evento(
  p_prec text, p_foglio uuid, p_tipo text, p_dati jsonb, p_autore uuid, p_ts timestamptz
) RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = public, extensions, pg_temp
AS $$
  SELECT encode(extensions.digest(
    coalesce(p_prec, '') || '|' || p_foglio::text || '|' || p_tipo || '|' ||
    p_dati::text || '|' || coalesce(p_autore::text, '') || '|' ||
    extract(epoch FROM p_ts)::text,
    'sha256'), 'hex');
$$;

CREATE OR REPLACE FUNCTION fdse_eventi_before_insert() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  -- Serializza gli inserimenti per foglio, così la catena resta lineare
  PERFORM pg_advisory_xact_lock(hashtext('fdse:' || NEW.foglio_id::text));
  NEW.created_at := clock_timestamp();
  NEW.autore_id  := coalesce(NEW.autore_id, auth.uid());
  SELECT e.hash INTO NEW.hash_prec
    FROM fdse_eventi e WHERE e.foglio_id = NEW.foglio_id
    ORDER BY e.id DESC LIMIT 1;
  NEW.hash := fdse_hash_evento(NEW.hash_prec, NEW.foglio_id, NEW.tipo, NEW.dati, NEW.autore_id, NEW.created_at);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION fdse_eventi_immutabili() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Il registro FDSE è immutabile: % non consentito', TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS fdse_eventi_bi ON fdse_eventi;
CREATE TRIGGER fdse_eventi_bi BEFORE INSERT ON fdse_eventi
  FOR EACH ROW EXECUTE FUNCTION fdse_eventi_before_insert();
DROP TRIGGER IF EXISTS fdse_eventi_no_mod ON fdse_eventi;
CREATE TRIGGER fdse_eventi_no_mod BEFORE UPDATE OR DELETE ON fdse_eventi
  FOR EACH ROW EXECUTE FUNCTION fdse_eventi_immutabili();
DROP TRIGGER IF EXISTS fdse_eventi_no_truncate ON fdse_eventi;
CREATE TRIGGER fdse_eventi_no_truncate BEFORE TRUNCATE ON fdse_eventi
  FOR EACH STATEMENT EXECUTE FUNCTION fdse_eventi_immutabili();

-- Verifica integrità della catena per un foglio
CREATE OR REPLACE FUNCTION fdse_verifica_catena(p_foglio uuid) RETURNS boolean
LANGUAGE plpgsql STABLE
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  r record;
  prec text := NULL;
BEGIN
  FOR r IN SELECT * FROM fdse_eventi WHERE foglio_id = p_foglio ORDER BY id LOOP
    IF r.hash_prec IS DISTINCT FROM prec THEN RETURN false; END IF;
    IF r.hash <> fdse_hash_evento(r.hash_prec, r.foglio_id, r.tipo, r.dati, r.autore_id, r.created_at) THEN
      RETURN false;
    END IF;
    prec := r.hash;
  END LOOP;
  RETURN true;
END;
$$;

-- ───────────────────────────────────────────────────────────────────────
-- Trigger su fdse_fogli
-- ───────────────────────────────────────────────────────────────────────

-- Campi che il conducente può modificare a mano, e solo in bozza
CREATE OR REPLACE FUNCTION fdse_campi_modificabili() RETURNS text[]
LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY['targa','conducente_nome','partenza_prevista_luogo','partenza_prevista_at',
               'destinazione','partenza_da_rimessa','committente','utente_nominativo',
               'n_pax','note','corsa_id','updated_at'];
$$;

CREATE OR REPLACE FUNCTION fdse_fogli_before_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v fdse_vettori;
BEGIN
  SELECT * INTO v FROM fdse_vettori WHERE id = NEW.vettore_id;
  IF v.id IS NULL OR v.owner_id <> NEW.autista_id THEN
    RAISE EXCEPTION 'Vettore NCC non valido per questo conducente';
  END IF;

  -- Valori assegnati dal sistema, non dal client
  NEW.codice := 'FDSE-' || to_char(now() AT TIME ZONE 'Europe/Rome', 'YYYY') || '-' ||
                upper(encode(extensions.gen_random_bytes(5), 'hex'));
  NEW.stato := 'bozza';
  NEW.data_prenotazione := now();
  NEW.created_at := now();
  NEW.updated_at := now();
  NEW.creato_da := coalesce(auth.uid(), NEW.autista_id);
  NEW.vettore_snapshot := jsonb_build_object(
    'ragione_sociale', v.ragione_sociale,
    'partita_iva', v.partita_iva,
    'n_autorizzazione', v.n_autorizzazione,
    'comune_autorizzazione', v.comune_autorizzazione,
    'n_iscrizione_rent', v.n_iscrizione_rent,
    'indirizzo_rimessa', v.indirizzo_rimessa
  );
  NEW.partenza_at := NULL; NEW.partenza_lat := NULL; NEW.partenza_lng := NULL;
  NEW.partenza_accuratezza_m := NULL; NEW.partenza_indirizzo := NULL; NEW.partenza_km := NULL;
  NEW.arrivo_at := NULL; NEW.arrivo_lat := NULL; NEW.arrivo_lng := NULL;
  NEW.arrivo_accuratezza_m := NULL; NEW.arrivo_indirizzo := NULL; NEW.arrivo_km := NULL;
  NEW.km_fonte := NULL; NEW.annullato_at := NULL; NEW.annullamento_motivo := NULL;
  NEW.pseudonimizzato_at := NULL; NEW.utente_pseudonimo := NULL; NEW.hash_chiusura := NULL;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION fdse_fogli_after_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  INSERT INTO fdse_eventi (foglio_id, tipo, dati, autore_id)
  VALUES (NEW.id, 'creazione', jsonb_build_object(
    'codice', NEW.codice,
    'targa', NEW.targa,
    'conducente_nome', NEW.conducente_nome,
    'partenza_prevista_luogo', NEW.partenza_prevista_luogo,
    'partenza_prevista_at', NEW.partenza_prevista_at,
    'destinazione', NEW.destinazione,
    'partenza_da_rimessa', NEW.partenza_da_rimessa,
    'n_pax', NEW.n_pax,
    -- minimizzazione: del dato utente si registra solo la presenza
    'utente_presente', NEW.utente_nominativo IS NOT NULL
  ), NEW.creato_da);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION fdse_fogli_before_update() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  -- Le funzioni interne (avvia/chiudi/annulla) impostano fdse.interno
  IF current_setting('fdse.interno', true) = 'on' THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF OLD.stato <> 'bozza' THEN
    RAISE EXCEPTION 'Foglio % in stato "%": modifiche manuali non consentite dopo la partenza', OLD.codice, OLD.stato;
  END IF;
  IF NEW.stato <> 'bozza' THEN
    RAISE EXCEPTION 'Il cambio di stato avviene solo tramite le azioni Avvia / Chiudi / Annulla';
  END IF;
  IF (to_jsonb(NEW) - fdse_campi_modificabili()) IS DISTINCT FROM (to_jsonb(OLD) - fdse_campi_modificabili()) THEN
    RAISE EXCEPTION 'Tentativo di modificare campi assegnati dal sistema';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION fdse_fogli_after_update() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  diff jsonb;
BEGIN
  IF current_setting('fdse.interno', true) = 'on' THEN
    RETURN NEW;
  END IF;

  SELECT coalesce(jsonb_object_agg(n.key,
           CASE WHEN n.key = 'utente_nominativo'
                THEN jsonb_build_object('modificato', true)      -- nessun dato personale nel log
                ELSE jsonb_build_object('da', o.value, 'a', n.value) END), '{}'::jsonb)
    INTO diff
    FROM jsonb_each(to_jsonb(NEW)) n
    JOIN jsonb_each(to_jsonb(OLD)) o ON o.key = n.key
   WHERE n.value IS DISTINCT FROM o.value AND n.key <> 'updated_at';

  IF diff <> '{}'::jsonb THEN
    INSERT INTO fdse_eventi (foglio_id, tipo, dati, autore_id)
    VALUES (NEW.id, 'modifica', diff, auth.uid());
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION fdse_fogli_no_delete() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'I fogli di servizio non possono essere cancellati: usare l''annullamento';
END;
$$;

DROP TRIGGER IF EXISTS fdse_fogli_bi ON fdse_fogli;
CREATE TRIGGER fdse_fogli_bi BEFORE INSERT ON fdse_fogli
  FOR EACH ROW EXECUTE FUNCTION fdse_fogli_before_insert();
DROP TRIGGER IF EXISTS fdse_fogli_ai ON fdse_fogli;
CREATE TRIGGER fdse_fogli_ai AFTER INSERT ON fdse_fogli
  FOR EACH ROW EXECUTE FUNCTION fdse_fogli_after_insert();
DROP TRIGGER IF EXISTS fdse_fogli_bu ON fdse_fogli;
CREATE TRIGGER fdse_fogli_bu BEFORE UPDATE ON fdse_fogli
  FOR EACH ROW EXECUTE FUNCTION fdse_fogli_before_update();
DROP TRIGGER IF EXISTS fdse_fogli_au ON fdse_fogli;
CREATE TRIGGER fdse_fogli_au AFTER UPDATE ON fdse_fogli
  FOR EACH ROW EXECUTE FUNCTION fdse_fogli_after_update();
DROP TRIGGER IF EXISTS fdse_fogli_bd ON fdse_fogli;
CREATE TRIGGER fdse_fogli_bd BEFORE DELETE ON fdse_fogli
  FOR EACH ROW EXECUTE FUNCTION fdse_fogli_no_delete();

-- ───────────────────────────────────────────────────────────────────────
-- Pseudonimizzazione (interna)
-- ───────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION fdse_pseudonimizza_interno(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  f fdse_fogli;
  pseudo text;
BEGIN
  SELECT * INTO f FROM fdse_fogli WHERE id = p_id;
  IF f.pseudonimizzato_at IS NOT NULL THEN RETURN; END IF;

  pseudo := 'U-' || upper(encode(extensions.gen_random_bytes(6), 'hex'));
  INSERT INTO fdse_utenti_riservati (foglio_id, utente_nominativo, pseudonimo)
  VALUES (p_id, f.utente_nominativo, pseudo)
  ON CONFLICT (foglio_id) DO NOTHING;

  PERFORM set_config('fdse.interno', 'on', true);
  UPDATE fdse_fogli
     SET utente_nominativo = NULL,
         utente_pseudonimo = pseudo,
         pseudonimizzato_at = now()
   WHERE id = p_id;

  INSERT INTO fdse_eventi (foglio_id, tipo, dati, autore_id)
  VALUES (p_id, 'pseudonimizzazione', jsonb_build_object('pseudonimo', pseudo), auth.uid());
END;
$$;

-- ───────────────────────────────────────────────────────────────────────
-- Azioni del conducente
-- ───────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION fdse_avvia(
  p_id uuid,
  p_lat double precision,
  p_lng double precision,
  p_accuratezza double precision,
  p_indirizzo text,
  p_km numeric,
  p_km_fonte text DEFAULT 'dichiarato'
) RETURNS fdse_fogli
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  f fdse_fogli;
BEGIN
  SELECT * INTO f FROM fdse_fogli WHERE id = p_id FOR UPDATE;
  IF f.id IS NULL OR f.autista_id <> auth.uid() THEN
    RAISE EXCEPTION 'Foglio non trovato';
  END IF;
  IF f.stato <> 'bozza' THEN
    RAISE EXCEPTION 'Il servizio può essere avviato solo da bozza (stato attuale: %)', f.stato;
  END IF;
  IF p_lat IS NULL OR p_lng IS NULL THEN
    RAISE EXCEPTION 'Posizione di partenza obbligatoria';
  END IF;
  IF p_km IS NULL OR p_km < 0 THEN
    RAISE EXCEPTION 'Chilometri di partenza obbligatori';
  END IF;
  IF p_km_fonte NOT IN ('dichiarato','telematica') THEN
    RAISE EXCEPTION 'Fonte km non valida';
  END IF;

  PERFORM set_config('fdse.interno', 'on', true);
  UPDATE fdse_fogli SET
    stato = 'in_corso',
    partenza_at = now(),
    partenza_lat = p_lat,
    partenza_lng = p_lng,
    partenza_accuratezza_m = p_accuratezza,
    partenza_indirizzo = nullif(trim(p_indirizzo), ''),
    partenza_km = p_km,
    km_fonte = p_km_fonte
  WHERE id = p_id
  RETURNING * INTO f;

  INSERT INTO fdse_eventi (foglio_id, tipo, dati, autore_id)
  VALUES (p_id, 'partenza', jsonb_build_object(
    'at', f.partenza_at, 'lat', p_lat, 'lng', p_lng, 'accuratezza_m', p_accuratezza,
    'indirizzo', f.partenza_indirizzo, 'km', p_km, 'km_fonte', p_km_fonte
  ), auth.uid());

  RETURN f;
END;
$$;

CREATE OR REPLACE FUNCTION fdse_chiudi(
  p_id uuid,
  p_lat double precision,
  p_lng double precision,
  p_accuratezza double precision,
  p_indirizzo text,
  p_km numeric
) RETURNS fdse_fogli
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  f fdse_fogli;
  ultimo_hash text;
BEGIN
  SELECT * INTO f FROM fdse_fogli WHERE id = p_id FOR UPDATE;
  IF f.id IS NULL OR f.autista_id <> auth.uid() THEN
    RAISE EXCEPTION 'Foglio non trovato';
  END IF;
  IF f.stato <> 'in_corso' THEN
    RAISE EXCEPTION 'Si può chiudere solo un servizio in corso (stato attuale: %)', f.stato;
  END IF;
  IF p_lat IS NULL OR p_lng IS NULL THEN
    RAISE EXCEPTION 'Posizione di arrivo obbligatoria';
  END IF;
  IF p_km IS NULL OR p_km < f.partenza_km THEN
    RAISE EXCEPTION 'I km di arrivo (%) non possono essere inferiori a quelli di partenza (%)', p_km, f.partenza_km;
  END IF;

  PERFORM set_config('fdse.interno', 'on', true);
  UPDATE fdse_fogli SET
    stato = 'chiuso',
    arrivo_at = now(),
    arrivo_lat = p_lat,
    arrivo_lng = p_lng,
    arrivo_accuratezza_m = p_accuratezza,
    arrivo_indirizzo = nullif(trim(p_indirizzo), ''),
    arrivo_km = p_km
  WHERE id = p_id
  RETURNING * INTO f;

  INSERT INTO fdse_eventi (foglio_id, tipo, dati, autore_id)
  VALUES (p_id, 'arrivo', jsonb_build_object(
    'at', f.arrivo_at, 'lat', p_lat, 'lng', p_lng, 'accuratezza_m', p_accuratezza,
    'indirizzo', f.arrivo_indirizzo, 'km', p_km
  ), auth.uid());

  -- Garante: pseudonimizzazione senza ritardo alla chiusura del singolo servizio
  PERFORM fdse_pseudonimizza_interno(p_id);

  -- Sigillo del foglio: hash dei dati finali + ultimo anello della catena
  SELECT hash INTO ultimo_hash FROM fdse_eventi WHERE foglio_id = p_id ORDER BY id DESC LIMIT 1;
  SELECT * INTO f FROM fdse_fogli WHERE id = p_id;
  PERFORM set_config('fdse.interno', 'on', true);
  UPDATE fdse_fogli SET hash_chiusura = encode(extensions.digest(
    jsonb_build_object(
      'codice', f.codice, 'vettore', f.vettore_snapshot, 'conducente', f.conducente_nome,
      'targa', f.targa, 'destinazione', f.destinazione, 'utente', f.utente_pseudonimo,
      'partenza', jsonb_build_object('at', f.partenza_at, 'lat', f.partenza_lat, 'lng', f.partenza_lng, 'km', f.partenza_km),
      'arrivo', jsonb_build_object('at', f.arrivo_at, 'lat', f.arrivo_lat, 'lng', f.arrivo_lng, 'km', f.arrivo_km),
      'catena', ultimo_hash
    )::text, 'sha256'), 'hex')
  WHERE id = p_id
  RETURNING * INTO f;

  RETURN f;
END;
$$;

CREATE OR REPLACE FUNCTION fdse_annulla(p_id uuid, p_motivo text) RETURNS fdse_fogli
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  f fdse_fogli;
BEGIN
  SELECT * INTO f FROM fdse_fogli WHERE id = p_id FOR UPDATE;
  IF f.id IS NULL OR f.autista_id <> auth.uid() THEN
    RAISE EXCEPTION 'Foglio non trovato';
  END IF;
  IF f.stato <> 'bozza' THEN
    RAISE EXCEPTION 'Si può annullare solo un foglio non ancora partito (stato attuale: %)', f.stato;
  END IF;

  PERFORM set_config('fdse.interno', 'on', true);
  UPDATE fdse_fogli SET
    stato = 'annullato',
    annullato_at = now(),
    annullamento_motivo = nullif(trim(p_motivo), '')
  WHERE id = p_id;

  INSERT INTO fdse_eventi (foglio_id, tipo, dati, autore_id)
  VALUES (p_id, 'annullamento', jsonb_build_object('motivo', nullif(trim(p_motivo), '')), auth.uid());

  PERFORM fdse_pseudonimizza_interno(p_id);

  SELECT * INTO f FROM fdse_fogli WHERE id = p_id;
  RETURN f;
END;
$$;

-- ───────────────────────────────────────────────────────────────────────
-- Esibizione agli organi di controllo (QR code)
-- Si conserva solo l'hash del token, mai il token in chiaro.
-- ───────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fdse_esibizioni (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash         text NOT NULL UNIQUE,
  autista_id         uuid NOT NULL REFERENCES autisti(id) ON DELETE RESTRICT,
  created_at         timestamptz NOT NULL DEFAULT now(),
  scade_at           timestamptz NOT NULL,
  accessi            integer NOT NULL DEFAULT 0,
  ultimo_accesso_at  timestamptz
);

ALTER TABLE fdse_esibizioni ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS fdse_esibizioni_select ON fdse_esibizioni;
DROP POLICY IF EXISTS fdse_esibizioni_insert ON fdse_esibizioni;
CREATE POLICY fdse_esibizioni_select ON fdse_esibizioni FOR SELECT TO authenticated USING (autista_id = auth.uid());
CREATE POLICY fdse_esibizioni_insert ON fdse_esibizioni FOR INSERT TO authenticated
  WITH CHECK (autista_id = auth.uid() AND scade_at <= now() + interval '60 minutes');

-- ───────────────────────────────────────────────────────────────────────
-- Conservazione: cancella i dati in chiaro degli utenti più vecchi di N giorni.
-- Il periodo lo decide il titolare (vettore). Da eseguire con service role,
-- ad esempio da pg_cron:  SELECT fdse_purga_dati_riservati(60);
-- ───────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION fdse_purga_dati_riservati(p_giorni integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  n integer;
BEGIN
  IF p_giorni IS NULL OR p_giorni < 1 THEN
    RAISE EXCEPTION 'Numero di giorni non valido';
  END IF;
  UPDATE fdse_utenti_riservati
     SET utente_nominativo = NULL
   WHERE utente_nominativo IS NOT NULL
     AND created_at < now() - make_interval(days => p_giorni);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

REVOKE ALL ON FUNCTION fdse_purga_dati_riservati(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION fdse_pseudonimizza_interno(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION fdse_avvia(uuid, double precision, double precision, double precision, text, numeric, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION fdse_chiudi(uuid, double precision, double precision, double precision, text, numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION fdse_annulla(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION fdse_avvia(uuid, double precision, double precision, double precision, text, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION fdse_chiudi(uuid, double precision, double precision, double precision, text, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION fdse_annulla(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION fdse_verifica_catena(uuid) TO authenticated;

-- Permessi sezione (SP5)
INSERT INTO ruolo_permessi (ruolo_id, sezione, can_view, can_edit)
SELECT id, 'fdse', true, true FROM ruoli WHERE nome IN ('admin','autista')
ON CONFLICT DO NOTHING;
INSERT INTO ruolo_permessi (ruolo_id, sezione, can_view, can_edit)
SELECT id, 'fdse', false, false FROM ruoli WHERE nome = 'dispatcher'
ON CONFLICT DO NOTHING;
