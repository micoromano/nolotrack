-- ═══════════════════════════════════════════════════════════════════════
-- FDSE — Foglio di Servizio Elettronico NCC
-- Riferimenti: art. 11 c. 4 L. 21/1992; Decreto MIT–Interno 20 novembre 2026
-- "Definizione delle specifiche del foglio di servizio elettronico per il
-- servizio NCC" (GU n. 281 del 2/12/2026), che sostituisce il DM 226/2024.
--
-- Mappa articoli → implementazione: docs/fdse.md
--
--   • art. 5 c.1 a-b  un foglio = un servizio = un vettore, codice assegnato
--                     dal sistema, niente compilazione cumulativa
--   • art. 1, 5 c.1 c-e  quattro momenti distinti, registrati dal conducente
--                     con comandi dedicati e orario del server:
--                       partenza (rimessa/area o fine servizio precedente)
--                       → inizio servizio (prelievo) → fine servizio
--                       → arrivo (rimessa/area, solo sull'ultimo foglio)
--   • art. 3 c.4      servizio "a viaggio" o "a tempo"
--   • art. 5 c.1 e,i,m  modifiche solo in bozza, tracciate con dato originale,
--                     data/ora e autore; dopo la partenza nessuna modifica
--   • art. 5 c.1 f    "meccanismo equivalente" alla marca temporale:
--                     orario del server + registro append-only con catena
--                     SHA-256 + sigillo di chiusura
--   • art. 3 c.2      pseudonimizzazione senza ritardo a fine servizio di
--                     targa, conducente e utente; il dato in chiaro resta in
--                     tabelle riservate, consultabili dagli organi di controllo
--   • art. 4 c.1 d    log inalterabile anche degli accessi in lettura
--   • art. 5 c.1 o    registro dei malfunzionamenti documentati
--                     automaticamente dall'applicativo
--   • art. 6 c.3      conservazione decisa dal titolare (funzioni di purga)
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
-- Dopo la pseudonimizzazione targa, conducente_nome e utente_nominativo
-- contengono gli pseudonimi; i valori in chiaro stanno in fdse_dati_riservati.
-- ───────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fdse_fogli (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codice                   text NOT NULL UNIQUE,
  autista_id               uuid NOT NULL REFERENCES autisti(id) ON DELETE RESTRICT,
  vettore_id               uuid NOT NULL REFERENCES fdse_vettori(id) ON DELETE RESTRICT,
  corsa_id                 uuid REFERENCES corse(id) ON DELETE SET NULL,
  stato                    text NOT NULL DEFAULT 'bozza'
                           CHECK (stato IN ('bozza','partito','in_servizio','rientro','chiuso','annullato')),
  tipo_servizio            text NOT NULL DEFAULT 'viaggio' CHECK (tipo_servizio IN ('viaggio','tempo')),

  -- Snapshot dati vettore al momento della generazione
  vettore_snapshot         jsonb NOT NULL DEFAULT '{}'::jsonb,
  conducente_nome          text NOT NULL,
  targa                    text NOT NULL,

  -- Prenotazione / servizio previsto
  data_prenotazione        timestamptz NOT NULL DEFAULT now(),
  partenza_tipo            text NOT NULL DEFAULT 'rimessa'
                           CHECK (partenza_tipo IN ('rimessa','area','servizio_precedente')),
  partenza_prevista_luogo  text NOT NULL,
  partenza_prevista_at     timestamptz NOT NULL,
  destinazione             text NOT NULL,
  committente              text,
  utente_nominativo        text,
  n_pax                    integer NOT NULL DEFAULT 1 CHECK (n_pax > 0),
  note                     text,

  -- Rilevazioni (scritte solo dalle funzioni di stato, con orario del server)
  partenza_at              timestamptz,
  partenza_lat             double precision,
  partenza_lng             double precision,
  partenza_accuratezza_m   double precision,
  partenza_indirizzo       text,
  partenza_km              numeric,
  inizio_at                timestamptz,
  inizio_lat               double precision,
  inizio_lng               double precision,
  inizio_accuratezza_m     double precision,
  inizio_indirizzo         text,
  fine_at                  timestamptz,
  fine_lat                 double precision,
  fine_lng                 double precision,
  fine_accuratezza_m       double precision,
  fine_indirizzo           text,
  fine_km                  numeric,
  arrivo_at                timestamptz,
  arrivo_lat               double precision,
  arrivo_lng               double precision,
  arrivo_accuratezza_m     double precision,
  arrivo_indirizzo         text,
  arrivo_km                numeric,
  km_fonte                 text CHECK (km_fonte IN ('dichiarato','telematica')),

  chiuso_at                timestamptz,
  chiusura_motivo          text,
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
-- Un solo foglio aperto (partito / in servizio / in rientro) per conducente
DROP INDEX IF EXISTS fdse_fogli_un_solo_in_corso;
CREATE UNIQUE INDEX IF NOT EXISTS fdse_fogli_un_solo_aperto
  ON fdse_fogli (autista_id) WHERE stato IN ('partito','in_servizio','rientro');

ALTER TABLE fdse_fogli ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS fdse_fogli_select ON fdse_fogli;
DROP POLICY IF EXISTS fdse_fogli_insert ON fdse_fogli;
DROP POLICY IF EXISTS fdse_fogli_update ON fdse_fogli;
CREATE POLICY fdse_fogli_select ON fdse_fogli FOR SELECT TO authenticated USING (autista_id = auth.uid());
CREATE POLICY fdse_fogli_insert ON fdse_fogli FOR INSERT TO authenticated WITH CHECK (autista_id = auth.uid());
-- L'UPDATE diretto è permesso solo in bozza (vedi trigger fdse_fogli_before_update)
CREATE POLICY fdse_fogli_update ON fdse_fogli FOR UPDATE TO authenticated USING (autista_id = auth.uid()) WITH CHECK (autista_id = auth.uid());
-- Nessuna policy DELETE: i fogli non si cancellano, si annullano.

-- ───────────────────────────────────────────────────────────────────────
-- Dati riservati (art. 3 c.2): valori in chiaro spostati qui alla
-- pseudonimizzazione, cancellabili secondo il periodo deciso dal titolare.
-- ───────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fdse_dati_riservati (
  foglio_id          uuid PRIMARY KEY REFERENCES fdse_fogli(id) ON DELETE RESTRICT,
  targa              text,
  conducente_nome    text,
  utente_nominativo  text,
  pseudonimi         jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at         timestamptz NOT NULL DEFAULT now(),
  purgato_at         timestamptz
);

ALTER TABLE fdse_dati_riservati ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS fdse_dati_riservati_select ON fdse_dati_riservati;
CREATE POLICY fdse_dati_riservati_select ON fdse_dati_riservati FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM fdse_fogli f WHERE f.id = foglio_id AND f.autista_id = auth.uid()));
-- Scritture solo tramite funzioni SECURITY DEFINER.

-- Valori originali dei campi personali modificati in bozza (art. 5 c.1 m):
-- il registro eventi riporta solo il riferimento, non il dato.
CREATE TABLE IF NOT EXISTS fdse_storico_riservato (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  foglio_id   uuid NOT NULL REFERENCES fdse_fogli(id) ON DELETE RESTRICT,
  dati        jsonb,
  autore_id   uuid,
  created_at  timestamptz NOT NULL DEFAULT now(),
  purgato_at  timestamptz
);
CREATE INDEX IF NOT EXISTS fdse_storico_riservato_foglio_idx ON fdse_storico_riservato (foglio_id);

ALTER TABLE fdse_storico_riservato ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS fdse_storico_riservato_select ON fdse_storico_riservato;
CREATE POLICY fdse_storico_riservato_select ON fdse_storico_riservato FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM fdse_fogli f WHERE f.id = foglio_id AND f.autista_id = auth.uid()));

-- ───────────────────────────────────────────────────────────────────────
-- Registro eventi append-only con catena di hash
-- ───────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fdse_eventi (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  foglio_id   uuid NOT NULL REFERENCES fdse_fogli(id) ON DELETE RESTRICT,
  tipo        text NOT NULL,
  dati        jsonb NOT NULL DEFAULT '{}'::jsonb,
  autore_id   uuid,
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
  hash_prec   text,
  hash        text NOT NULL
);
ALTER TABLE fdse_eventi DROP CONSTRAINT IF EXISTS fdse_eventi_tipo_check;
ALTER TABLE fdse_eventi ADD CONSTRAINT fdse_eventi_tipo_check CHECK (tipo IN
  ('creazione','modifica','partenza','inizio_servizio','fine_servizio','arrivo','chiusura',
   'annullamento','pseudonimizzazione','esibizione'));

CREATE INDEX IF NOT EXISTS fdse_eventi_foglio_idx ON fdse_eventi (foglio_id, id);

ALTER TABLE fdse_eventi ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS fdse_eventi_select ON fdse_eventi;
CREATE POLICY fdse_eventi_select ON fdse_eventi FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM fdse_fogli f WHERE f.id = foglio_id AND f.autista_id = auth.uid()));
-- Nessuna policy INSERT/UPDATE/DELETE per authenticated: scrivono solo trigger e funzioni.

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
  RAISE EXCEPTION 'Registro FDSE immutabile: % non consentito', TG_OP;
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
-- Log degli accessi (art. 4 c.1 d): chi ha consultato cosa e da quale canale.
-- Append-only; la cancellazione dei log scaduti passa solo da
-- fdse_purga_log_accessi (service role).
-- ───────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fdse_accessi (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  autista_id  uuid NOT NULL,
  foglio_id   uuid REFERENCES fdse_fogli(id) ON DELETE RESTRICT,
  canale      text NOT NULL CHECK (canale IN ('dettaglio','lista','export','controllo_dispositivo','copia','verifica_qr')),
  attore_id   uuid,
  esibizione_id uuid,
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS fdse_accessi_autista_idx ON fdse_accessi (autista_id, created_at DESC);

ALTER TABLE fdse_accessi ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS fdse_accessi_select ON fdse_accessi;
CREATE POLICY fdse_accessi_select ON fdse_accessi FOR SELECT TO authenticated USING (autista_id = auth.uid());

CREATE OR REPLACE FUNCTION fdse_accessi_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('fdse.purga', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Log accessi FDSE immutabile: % non consentito', TG_OP;
END;
$$;
DROP TRIGGER IF EXISTS fdse_accessi_no_mod ON fdse_accessi;
CREATE TRIGGER fdse_accessi_no_mod BEFORE UPDATE OR DELETE ON fdse_accessi
  FOR EACH ROW EXECUTE FUNCTION fdse_accessi_guard();

-- Registra una consultazione da parte dell'utente autenticato (titolare)
CREATE OR REPLACE FUNCTION fdse_registra_accesso(p_foglio uuid, p_canale text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Non autenticato'; END IF;
  IF p_canale NOT IN ('dettaglio','lista','export','controllo_dispositivo','copia') THEN
    RAISE EXCEPTION 'Canale non valido';
  END IF;
  IF p_foglio IS NOT NULL AND NOT EXISTS (SELECT 1 FROM fdse_fogli WHERE id = p_foglio AND autista_id = auth.uid()) THEN
    RAISE EXCEPTION 'Foglio non trovato';
  END IF;
  INSERT INTO fdse_accessi (autista_id, foglio_id, canale, attore_id)
  VALUES (auth.uid(), p_foglio, p_canale, auth.uid());
END;
$$;

-- ───────────────────────────────────────────────────────────────────────
-- Malfunzionamenti (art. 5 c.1 o): documentati in automatico dall'app.
-- Il client annota l'inizio del guasto quando una chiamata fallisce e lo
-- invia appena il servizio torna raggiungibile; ricevuto_at è del server.
-- ───────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fdse_malfunzionamenti (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  autista_id   uuid NOT NULL REFERENCES autisti(id) ON DELETE RESTRICT,
  inizio_at    timestamptz NOT NULL,
  fine_at      timestamptz,
  origine      text NOT NULL CHECK (origine IN ('client','server')),
  errore       text,
  ricevuto_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (fine_at IS NULL OR fine_at >= inizio_at)
);
CREATE INDEX IF NOT EXISTS fdse_malfunzionamenti_autista_idx ON fdse_malfunzionamenti (autista_id, inizio_at DESC);

ALTER TABLE fdse_malfunzionamenti ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS fdse_malfunzionamenti_select ON fdse_malfunzionamenti;
DROP POLICY IF EXISTS fdse_malfunzionamenti_insert ON fdse_malfunzionamenti;
CREATE POLICY fdse_malfunzionamenti_select ON fdse_malfunzionamenti FOR SELECT TO authenticated USING (autista_id = auth.uid());
CREATE POLICY fdse_malfunzionamenti_insert ON fdse_malfunzionamenti FOR INSERT TO authenticated
  WITH CHECK (autista_id = auth.uid() AND inizio_at <= now() + interval '5 minutes');
DROP TRIGGER IF EXISTS fdse_malfunzionamenti_no_mod ON fdse_malfunzionamenti;
CREATE TRIGGER fdse_malfunzionamenti_no_mod BEFORE UPDATE OR DELETE ON fdse_malfunzionamenti
  FOR EACH ROW EXECUTE FUNCTION fdse_eventi_immutabili();

-- ───────────────────────────────────────────────────────────────────────
-- Trigger su fdse_fogli
-- ───────────────────────────────────────────────────────────────────────

-- Campi che il conducente può modificare a mano, e solo in bozza
CREATE OR REPLACE FUNCTION fdse_campi_modificabili() RETURNS text[]
LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY['targa','conducente_nome','tipo_servizio','partenza_tipo','partenza_prevista_luogo',
               'partenza_prevista_at','destinazione','committente','utente_nominativo',
               'n_pax','note','corsa_id','updated_at'];
$$;

-- Campi personali soggetti a pseudonimizzazione (art. 3 c.2: lettere a, b, e)
CREATE OR REPLACE FUNCTION fdse_campi_personali() RETURNS text[]
LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY['targa','conducente_nome','utente_nominativo'];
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
  NEW.inizio_at := NULL; NEW.inizio_lat := NULL; NEW.inizio_lng := NULL;
  NEW.inizio_accuratezza_m := NULL; NEW.inizio_indirizzo := NULL;
  NEW.fine_at := NULL; NEW.fine_lat := NULL; NEW.fine_lng := NULL;
  NEW.fine_accuratezza_m := NULL; NEW.fine_indirizzo := NULL; NEW.fine_km := NULL;
  NEW.arrivo_at := NULL; NEW.arrivo_lat := NULL; NEW.arrivo_lng := NULL;
  NEW.arrivo_accuratezza_m := NULL; NEW.arrivo_indirizzo := NULL; NEW.arrivo_km := NULL;
  NEW.km_fonte := NULL; NEW.chiuso_at := NULL; NEW.chiusura_motivo := NULL;
  NEW.annullato_at := NULL; NEW.annullamento_motivo := NULL;
  NEW.pseudonimizzato_at := NULL; NEW.hash_chiusura := NULL;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION fdse_fogli_after_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  -- Minimizzazione: nessun dato personale (targa, conducente, utente) nel registro
  INSERT INTO fdse_eventi (foglio_id, tipo, dati, autore_id)
  VALUES (NEW.id, 'creazione', jsonb_build_object(
    'codice', NEW.codice,
    'tipo_servizio', NEW.tipo_servizio,
    'partenza_tipo', NEW.partenza_tipo,
    'partenza_prevista_luogo', NEW.partenza_prevista_luogo,
    'partenza_prevista_at', NEW.partenza_prevista_at,
    'destinazione', NEW.destinazione,
    'n_pax', NEW.n_pax,
    'certificazione_rif', NEW.certificazione_rif,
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
  -- Le funzioni di stato impostano fdse.interno
  IF current_setting('fdse.interno', true) = 'on' THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF OLD.stato <> 'bozza' THEN
    RAISE EXCEPTION 'Foglio % in stato "%": modifiche manuali non consentite dopo la partenza', OLD.codice, OLD.stato;
  END IF;
  IF NEW.stato <> 'bozza' THEN
    RAISE EXCEPTION 'Il cambio di stato avviene solo tramite i comandi dell''applicativo';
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
  personali jsonb;
  storico_id bigint;
BEGIN
  IF current_setting('fdse.interno', true) = 'on' THEN
    RETURN NEW;
  END IF;

  -- Campi ordinari: dato originale e nuovo nel registro
  SELECT coalesce(jsonb_object_agg(n.key, jsonb_build_object('da', o.value, 'a', n.value)), '{}'::jsonb)
    INTO diff
    FROM jsonb_each(to_jsonb(NEW)) n
    JOIN jsonb_each(to_jsonb(OLD)) o ON o.key = n.key
   WHERE n.value IS DISTINCT FROM o.value
     AND n.key <> 'updated_at'
     AND NOT (n.key = ANY (fdse_campi_personali()));

  -- Campi personali: originale conservato nello storico riservato,
  -- nel registro solo il riferimento
  SELECT jsonb_object_agg(n.key, jsonb_build_object('da', o.value, 'a', n.value))
    INTO personali
    FROM jsonb_each(to_jsonb(NEW)) n
    JOIN jsonb_each(to_jsonb(OLD)) o ON o.key = n.key
   WHERE n.value IS DISTINCT FROM o.value
     AND n.key = ANY (fdse_campi_personali());

  IF personali IS NOT NULL THEN
    INSERT INTO fdse_storico_riservato (foglio_id, dati, autore_id)
    VALUES (NEW.id, personali, auth.uid())
    RETURNING id INTO storico_id;
    SELECT diff || coalesce(jsonb_object_agg(k, jsonb_build_object('modificato', true, 'storico_id', storico_id)), '{}'::jsonb)
      INTO diff
      FROM jsonb_object_keys(personali) k;
  END IF;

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
-- Funzioni interne: pseudonimizzazione e sigillo
-- ───────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION fdse_pseudonimizza_interno(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  f fdse_fogli;
  p_targa text := 'T-' || upper(encode(extensions.gen_random_bytes(5), 'hex'));
  p_cond  text := 'C-' || upper(encode(extensions.gen_random_bytes(5), 'hex'));
  p_ut    text;
BEGIN
  SELECT * INTO f FROM fdse_fogli WHERE id = p_id;
  IF f.pseudonimizzato_at IS NOT NULL THEN RETURN; END IF;
  p_ut := CASE WHEN f.utente_nominativo IS NULL THEN NULL
               ELSE 'U-' || upper(encode(extensions.gen_random_bytes(5), 'hex')) END;

  INSERT INTO fdse_dati_riservati (foglio_id, targa, conducente_nome, utente_nominativo, pseudonimi)
  VALUES (p_id, f.targa, f.conducente_nome, f.utente_nominativo,
          jsonb_strip_nulls(jsonb_build_object('targa', p_targa, 'conducente_nome', p_cond, 'utente_nominativo', p_ut)))
  ON CONFLICT (foglio_id) DO NOTHING;

  PERFORM set_config('fdse.interno', 'on', true);
  UPDATE fdse_fogli
     SET targa = p_targa,
         conducente_nome = p_cond,
         utente_nominativo = p_ut,
         pseudonimizzato_at = now()
   WHERE id = p_id;

  -- Nel registro: solo quali campi, non gli pseudonimi né i valori
  INSERT INTO fdse_eventi (foglio_id, tipo, dati, autore_id)
  VALUES (p_id, 'pseudonimizzazione',
          jsonb_build_object('campi', to_jsonb(array_remove(ARRAY['targa','conducente_nome',
            CASE WHEN p_ut IS NULL THEN NULL ELSE 'utente_nominativo' END], NULL))),
          auth.uid());
END;
$$;

CREATE OR REPLACE FUNCTION fdse_sigilla_interno(p_id uuid, p_motivo text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  f fdse_fogli;
  ultimo_hash text;
BEGIN
  PERFORM set_config('fdse.interno', 'on', true);
  UPDATE fdse_fogli SET stato = 'chiuso', chiuso_at = now(), chiusura_motivo = p_motivo
   WHERE id = p_id;

  INSERT INTO fdse_eventi (foglio_id, tipo, dati, autore_id)
  VALUES (p_id, 'chiusura', jsonb_build_object('motivo', p_motivo), auth.uid());

  SELECT hash INTO ultimo_hash FROM fdse_eventi WHERE foglio_id = p_id ORDER BY id DESC LIMIT 1;
  SELECT * INTO f FROM fdse_fogli WHERE id = p_id;
  -- Sigillo: hash dei dati finali (pseudonimizzati) + ultimo anello della catena
  UPDATE fdse_fogli SET hash_chiusura = encode(extensions.digest(
    jsonb_build_object(
      'codice', f.codice, 'vettore', f.vettore_snapshot, 'tipo_servizio', f.tipo_servizio,
      'conducente', f.conducente_nome, 'targa', f.targa, 'utente', f.utente_nominativo,
      'destinazione', f.destinazione, 'certificazione', f.certificazione_rif,
      'partenza', jsonb_build_object('tipo', f.partenza_tipo, 'at', f.partenza_at, 'lat', f.partenza_lat, 'lng', f.partenza_lng, 'km', f.partenza_km),
      'inizio', jsonb_build_object('at', f.inizio_at, 'lat', f.inizio_lat, 'lng', f.inizio_lng),
      'fine', jsonb_build_object('at', f.fine_at, 'lat', f.fine_lat, 'lng', f.fine_lng, 'km', f.fine_km),
      'arrivo', jsonb_build_object('at', f.arrivo_at, 'lat', f.arrivo_lat, 'lng', f.arrivo_lng, 'km', f.arrivo_km),
      'catena', ultimo_hash
    )::text, 'sha256'), 'hex')
  WHERE id = p_id;
END;
$$;

-- Controlli comuni alle azioni del conducente
CREATE OR REPLACE FUNCTION fdse_foglio_per_azione(p_id uuid, p_stato_atteso text) RETURNS fdse_fogli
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
  IF f.stato <> p_stato_atteso THEN
    RAISE EXCEPTION 'Azione non consentita nello stato attuale (%)', f.stato;
  END IF;
  RETURN f;
END;
$$;

-- ───────────────────────────────────────────────────────────────────────
-- Azioni del conducente (art. 5 c.1 d: comandi dedicati dell'applicativo)
-- ───────────────────────────────────────────────────────────────────────

-- Rimuove le vecchie firme della prima versione
DROP FUNCTION IF EXISTS fdse_avvia(uuid, double precision, double precision, double precision, text, numeric, text);
DROP FUNCTION IF EXISTS fdse_chiudi(uuid, double precision, double precision, double precision, text, numeric);

-- Partenza: dalla rimessa/area o dalla fine del servizio precedente.
-- Un eventuale foglio rimasto "in rientro" si chiude senza arrivo: l'arrivo
-- si registra solo sull'ultimo foglio prima del rientro (art. 5 c.1 c).
CREATE OR REPLACE FUNCTION fdse_partenza(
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
  r record;
BEGIN
  f := fdse_foglio_per_azione(p_id, 'bozza');
  IF p_lat IS NULL OR p_lng IS NULL THEN RAISE EXCEPTION 'Posizione di partenza obbligatoria'; END IF;
  IF p_km IS NULL OR p_km < 0 THEN RAISE EXCEPTION 'Chilometri di partenza obbligatori'; END IF;
  IF p_km_fonte NOT IN ('dichiarato','telematica') THEN RAISE EXCEPTION 'Fonte km non valida'; END IF;

  FOR r IN SELECT id FROM fdse_fogli WHERE autista_id = f.autista_id AND stato = 'rientro' FOR UPDATE LOOP
    PERFORM fdse_sigilla_interno(r.id, 'nuova_partenza_senza_rientro');
  END LOOP;

  PERFORM set_config('fdse.interno', 'on', true);
  UPDATE fdse_fogli SET
    stato = 'partito',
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
    'at', f.partenza_at, 'tipo', f.partenza_tipo, 'lat', p_lat, 'lng', p_lng, 'accuratezza_m', p_accuratezza,
    'indirizzo', f.partenza_indirizzo, 'km', p_km, 'km_fonte', p_km_fonte
  ), auth.uid());

  RETURN f;
END;
$$;

-- Inizio servizio: prelievo dell'utente
CREATE OR REPLACE FUNCTION fdse_inizio_servizio(
  p_id uuid,
  p_lat double precision,
  p_lng double precision,
  p_accuratezza double precision,
  p_indirizzo text
) RETURNS fdse_fogli
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  f fdse_fogli;
BEGIN
  f := fdse_foglio_per_azione(p_id, 'partito');
  IF p_lat IS NULL OR p_lng IS NULL THEN RAISE EXCEPTION 'Posizione di inizio servizio obbligatoria'; END IF;

  PERFORM set_config('fdse.interno', 'on', true);
  UPDATE fdse_fogli SET
    stato = 'in_servizio',
    inizio_at = now(),
    inizio_lat = p_lat,
    inizio_lng = p_lng,
    inizio_accuratezza_m = p_accuratezza,
    inizio_indirizzo = nullif(trim(p_indirizzo), '')
  WHERE id = p_id
  RETURNING * INTO f;

  INSERT INTO fdse_eventi (foglio_id, tipo, dati, autore_id)
  VALUES (p_id, 'inizio_servizio', jsonb_build_object(
    'at', f.inizio_at, 'lat', p_lat, 'lng', p_lng, 'accuratezza_m', p_accuratezza, 'indirizzo', f.inizio_indirizzo
  ), auth.uid());
  RETURN f;
END;
$$;

-- Fine servizio: arrivo dell'utente a destinazione (per i servizi a tempo:
-- fine dell'ultimo spostamento per lo stesso cliente). Pseudonimizzazione
-- senza ritardo. Con p_rientro il foglio resta aperto fino all'arrivo in
-- rimessa; altrimenti si chiude subito.
CREATE OR REPLACE FUNCTION fdse_fine_servizio(
  p_id uuid,
  p_lat double precision,
  p_lng double precision,
  p_accuratezza double precision,
  p_indirizzo text,
  p_km numeric,
  p_rientro boolean
) RETURNS fdse_fogli
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  f fdse_fogli;
BEGIN
  f := fdse_foglio_per_azione(p_id, 'in_servizio');
  IF p_lat IS NULL OR p_lng IS NULL THEN RAISE EXCEPTION 'Posizione di fine servizio obbligatoria'; END IF;
  IF p_km IS NOT NULL AND p_km < f.partenza_km THEN
    RAISE EXCEPTION 'I km (%) non possono essere inferiori a quelli di partenza (%)', p_km, f.partenza_km;
  END IF;

  PERFORM set_config('fdse.interno', 'on', true);
  UPDATE fdse_fogli SET
    stato = CASE WHEN p_rientro THEN 'rientro' ELSE stato END,
    fine_at = now(),
    fine_lat = p_lat,
    fine_lng = p_lng,
    fine_accuratezza_m = p_accuratezza,
    fine_indirizzo = nullif(trim(p_indirizzo), ''),
    fine_km = p_km
  WHERE id = p_id
  RETURNING * INTO f;

  INSERT INTO fdse_eventi (foglio_id, tipo, dati, autore_id)
  VALUES (p_id, 'fine_servizio', jsonb_build_object(
    'at', f.fine_at, 'lat', p_lat, 'lng', p_lng, 'accuratezza_m', p_accuratezza,
    'indirizzo', f.fine_indirizzo, 'km', p_km, 'rientro', coalesce(p_rientro, false)
  ), auth.uid());

  PERFORM fdse_pseudonimizza_interno(p_id);

  IF NOT coalesce(p_rientro, false) THEN
    PERFORM fdse_sigilla_interno(p_id, 'fine_servizio');
  END IF;

  SELECT * INTO f FROM fdse_fogli WHERE id = p_id;
  RETURN f;
END;
$$;

-- Arrivo: rientro in rimessa o nelle aree previste, sull'ultimo foglio
CREATE OR REPLACE FUNCTION fdse_arrivo(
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
BEGIN
  f := fdse_foglio_per_azione(p_id, 'rientro');
  IF p_lat IS NULL OR p_lng IS NULL THEN RAISE EXCEPTION 'Posizione di arrivo obbligatoria'; END IF;
  IF p_km IS NULL OR p_km < greatest(f.partenza_km, coalesce(f.fine_km, 0)) THEN
    RAISE EXCEPTION 'I km di arrivo (%) non possono essere inferiori a quelli già registrati (%)',
      p_km, greatest(f.partenza_km, coalesce(f.fine_km, 0));
  END IF;

  PERFORM set_config('fdse.interno', 'on', true);
  UPDATE fdse_fogli SET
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

  PERFORM fdse_sigilla_interno(p_id, 'arrivo');
  SELECT * INTO f FROM fdse_fogli WHERE id = p_id;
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
  f := fdse_foglio_per_azione(p_id, 'bozza');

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
-- Conservazione (art. 6 c.3): il periodo lo decide il titolare.
-- Da eseguire con service role, ad esempio da pg_cron:
--   SELECT fdse_purga_dati_riservati(60);
--   SELECT fdse_purga_log_accessi(365);
-- ───────────────────────────────────────────────────────────────────────
DROP TABLE IF EXISTS fdse_utenti_riservati;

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
  UPDATE fdse_dati_riservati
     SET targa = NULL, conducente_nome = NULL, utente_nominativo = NULL, purgato_at = now()
   WHERE purgato_at IS NULL
     AND created_at < now() - make_interval(days => p_giorni);
  GET DIAGNOSTICS n = ROW_COUNT;
  UPDATE fdse_storico_riservato
     SET dati = NULL, purgato_at = now()
   WHERE purgato_at IS NULL
     AND created_at < now() - make_interval(days => p_giorni);
  RETURN n;
END;
$$;

CREATE OR REPLACE FUNCTION fdse_purga_log_accessi(p_giorni integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  n integer;
BEGIN
  IF p_giorni IS NULL OR p_giorni < 30 THEN
    RAISE EXCEPTION 'Periodo minimo di conservazione dei log: 30 giorni';
  END IF;
  PERFORM set_config('fdse.purga', 'on', true);
  DELETE FROM fdse_accessi WHERE created_at < now() - make_interval(days => p_giorni);
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('fdse.purga', 'off', true);
  RETURN n;
END;
$$;

-- ───────────────────────────────────────────────────────────────────────
-- Permessi
-- ───────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION fdse_purga_dati_riservati(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION fdse_purga_log_accessi(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION fdse_pseudonimizza_interno(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION fdse_sigilla_interno(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION fdse_foglio_per_azione(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION fdse_partenza(uuid, double precision, double precision, double precision, text, numeric, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION fdse_inizio_servizio(uuid, double precision, double precision, double precision, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION fdse_fine_servizio(uuid, double precision, double precision, double precision, text, numeric, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION fdse_arrivo(uuid, double precision, double precision, double precision, text, numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION fdse_annulla(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION fdse_registra_accesso(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION fdse_partenza(uuid, double precision, double precision, double precision, text, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION fdse_inizio_servizio(uuid, double precision, double precision, double precision, text) TO authenticated;
GRANT EXECUTE ON FUNCTION fdse_fine_servizio(uuid, double precision, double precision, double precision, text, numeric, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION fdse_arrivo(uuid, double precision, double precision, double precision, text, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION fdse_annulla(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION fdse_registra_accesso(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION fdse_verifica_catena(uuid) TO authenticated;

-- Permessi sezione (SP5)
INSERT INTO ruolo_permessi (ruolo_id, sezione, can_view, can_edit)
SELECT id, 'fdse', true, true FROM ruoli WHERE nome IN ('admin','autista')
ON CONFLICT DO NOTHING;
INSERT INTO ruolo_permessi (ruolo_id, sezione, can_view, can_edit)
SELECT id, 'fdse', false, false FROM ruoli WHERE nome = 'dispatcher'
ON CONFLICT DO NOTHING;
