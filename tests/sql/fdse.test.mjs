// Test della migrazione FDSE su Postgres in-process (PGlite): RLS, immutabilità,
// quattro momenti (partenza → inizio → fine servizio → arrivo), pseudonimizzazione
// di targa/conducente/utente, catena di hash, log accessi e malfunzionamenti.
// Eseguire con: npm run test:sql
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import fs from "node:fs";

const migration = fs.readFileSync(new URL("../../supabase/migrations/20261202_fdse.sql", import.meta.url), "utf8");
const db = new PGlite({ extensions: { pgcrypto } });

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";

let ok = 0, ko = 0;
function check(cond, msg) { if (cond) { ok++; console.log("  ✓", msg); } else { ko++; console.log("  ✗", msg); } }
async function expectFail(sql, params, msg) {
  try { await db.query(sql, params); check(false, msg + " (doveva fallire)"); }
  catch (e) { check(true, msg + " → " + e.message.split("\n")[0]); }
}
async function as(uid) {
  await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub', '${uid}', false); SET ROLE authenticated;`);
}
const stato = async id => (await db.query(`SELECT stato FROM fdse_fogli WHERE id=$1`, [id])).rows[0].stato;
const nuovoFoglio = async (extra = {}) => {
  const r = await db.query(`INSERT INTO fdse_fogli (autista_id, vettore_id, conducente_nome, targa, partenza_prevista_luogo,
    partenza_prevista_at, destinazione, utente_nominativo, tipo_servizio, partenza_tipo)
    VALUES ($1,$2,'Marco Camelin','AB123CD','Via Roma 1', now() + interval '1 hour','FCO',$3,$4,$5) RETURNING *`,
    [A, vid, extra.utente ?? "Mario Rossi", extra.tipo ?? "viaggio", extra.partenza ?? "rimessa"]);
  return r.rows[0];
};

await db.exec(`
  CREATE SCHEMA IF NOT EXISTS extensions;
  CREATE SCHEMA IF NOT EXISTS auth;
  CREATE ROLE authenticated; CREATE ROLE anon;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
    $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  GRANT USAGE ON SCHEMA auth, extensions TO authenticated, anon;
  CREATE TABLE autisti (id uuid PRIMARY KEY, nome text);
  CREATE TABLE corse (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
  CREATE TABLE ruoli (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nome text UNIQUE);
  CREATE TABLE ruolo_permessi (ruolo_id uuid, sezione text, can_view boolean, can_edit boolean, PRIMARY KEY (ruolo_id, sezione));
  INSERT INTO ruoli (nome) VALUES ('admin'),('autista'),('dispatcher');
  INSERT INTO autisti VALUES ('${A}','Marco'),('${B}','Altro');
`);
await db.exec(migration);
console.log("Migrazione applicata. Seconda esecuzione (idempotenza)…");
await db.exec(migration);
await db.exec(`
  GRANT USAGE ON SCHEMA public TO authenticated;
  GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
  GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated;
`);

const perm = await db.query(`SELECT count(*)::int n FROM ruolo_permessi WHERE sezione='fdse'`);
check(perm.rows[0].n === 3, "permessi sezione fdse inseriti");

await as(A);
const v = await db.query(`INSERT INTO fdse_vettori (owner_id, ragione_sociale, n_autorizzazione, comune_autorizzazione, indirizzo_rimessa)
  VALUES ($1,'NCC Test','123/A','Roma','Via Roma 1') RETURNING id`, [A]);
const vid = v.rows[0].id;

// ── Generazione ────────────────────────────────────────────────────────
const f = await db.query(`INSERT INTO fdse_fogli (autista_id, vettore_id, conducente_nome, targa, partenza_prevista_luogo,
  partenza_prevista_at, destinazione, utente_nominativo, codice, stato, partenza_km, certificazione_rif)
  VALUES ($1,$2,'Marco Camelin','AB123CD','Via Roma 1', now() + interval '1 hour','FCO','Mario Rossi','FALSO','chiuso', 999, 'ISO/IEC 27001: X')
  RETURNING *`, [A, vid]);
const fg = f.rows[0];
check(fg.codice.startsWith("FDSE-") && fg.codice !== "FALSO", "codice assegnato dal sistema: " + fg.codice);
check(fg.stato === "bozza", "stato forzato a bozza");
check(fg.partenza_km === null, "campi automatici azzerati all'inserimento");
check(fg.tipo_servizio === "viaggio" && fg.partenza_tipo === "rimessa", "default tipo servizio e partenza");
check(fg.vettore_snapshot.n_autorizzazione === "123/A", "snapshot vettore salvato");

await expectFail(`INSERT INTO fdse_fogli (autista_id, vettore_id, conducente_nome, targa, partenza_prevista_luogo, partenza_prevista_at, destinazione, tipo_servizio)
  VALUES ($1,$2,'x','x','x',now(),'x','cumulativo')`, [A, vid], "tipo servizio non ammesso rifiutato");

// ── Modifiche in bozza ─────────────────────────────────────────────────
await db.query(`UPDATE fdse_fogli SET destinazione='CIA Ciampino', utente_nominativo='Mario Bianchi', targa='ZZ999ZZ' WHERE id=$1`, [fg.id]);
const ev1 = await db.query(`SELECT tipo, dati FROM fdse_eventi WHERE foglio_id=$1 ORDER BY id`, [fg.id]);
check(ev1.rows.map(r => r.tipo).join(",") === "creazione,modifica", "eventi creazione+modifica registrati");
check(ev1.rows[1].dati.destinazione.da === "FCO" && ev1.rows[1].dati.destinazione.a === "CIA Ciampino", "modifica tracciata con dato originale");
const regTxt = JSON.stringify(ev1.rows);
check(!/Mario|AB123CD|ZZ999ZZ|Camelin/.test(regTxt), "nessun dato personale (utente, targa, conducente) nel registro eventi");
check(ev1.rows[1].dati.targa?.modificato === true && ev1.rows[1].dati.targa?.storico_id, "modifica targa: solo riferimento allo storico riservato");
const sto = await db.query(`SELECT dati FROM fdse_storico_riservato WHERE foglio_id=$1`, [fg.id]);
check(sto.rows[0]?.dati?.targa?.da === "AB123CD" && sto.rows[0]?.dati?.utente_nominativo?.a === "Mario Bianchi",
  "valori originali dei campi personali conservati nello storico riservato");

await expectFail(`UPDATE fdse_fogli SET codice='X' WHERE id=$1`, [fg.id], "modifica codice bloccata");
await expectFail(`UPDATE fdse_fogli SET stato='partito' WHERE id=$1`, [fg.id], "cambio stato manuale bloccato");
await expectFail(`UPDATE fdse_fogli SET partenza_km=10 WHERE id=$1`, [fg.id], "scrittura km manuale bloccata");
await expectFail(`UPDATE fdse_fogli SET certificazione_rif='altro' WHERE id=$1`, [fg.id], "estremi certificazione non modificabili");
{ const r = await db.query(`DELETE FROM fdse_fogli WHERE id=$1`, [fg.id]); check(r.affectedRows === 0, "cancellazione foglio ignorata via RLS (0 righe)"); }
await db.exec(`RESET ROLE`);
await expectFail(`DELETE FROM fdse_fogli WHERE id=$1`, [fg.id], "cancellazione foglio bloccata anche con service role");
await as(A);

// ── Sequenza dei quattro momenti ───────────────────────────────────────
await expectFail(`SELECT fdse_inizio_servizio($1, 41.9, 12.5, 10, 'x')`, [fg.id], "inizio servizio prima della partenza bloccato");
await expectFail(`SELECT fdse_fine_servizio($1, 41.9, 12.5, 10, 'x', 100, false)`, [fg.id], "fine servizio da bozza bloccata");
await db.query(`SELECT fdse_partenza($1, 41.90, 12.49, 8, 'Via Roma 1, Roma', 12000, 'dichiarato')`, [fg.id]);
check(await stato(fg.id) === "partito", "partenza: stato partito con orario server");
await expectFail(`UPDATE fdse_fogli SET destinazione='altrove' WHERE id=$1`, [fg.id], "modifica dopo partenza bloccata");
await expectFail(`SELECT fdse_annulla($1, 'test')`, [fg.id], "annullamento dopo partenza bloccato");
await expectFail(`SELECT fdse_arrivo($1, 41.9, 12.5, 10, 'x', 12100)`, [fg.id], "arrivo prima della fine servizio bloccato");

// secondo foglio non può partire mentre il primo è aperto
const f2 = await nuovoFoglio({ utente: null });
await expectFail(`SELECT fdse_partenza($1, 41.9, 12.5, 8, '', 12000, 'dichiarato')`, [f2.id], "un solo foglio aperto per conducente");

await db.query(`SELECT fdse_inizio_servizio($1, 41.89, 12.48, 6, 'Hotel Roma')`, [fg.id]);
check(await stato(fg.id) === "in_servizio", "inizio servizio (prelievo) registrato");
await expectFail(`SELECT fdse_fine_servizio($1, 41.8, 12.25, 12, 'FCO', 11000, true)`, [fg.id], "km fine servizio < km partenza bloccati");
await db.query(`SELECT fdse_fine_servizio($1, 41.80, 12.25, 12, 'Aeroporto FCO', 12032, true)`, [fg.id]);
let c = (await db.query(`SELECT * FROM fdse_fogli WHERE id=$1`, [fg.id])).rows[0];
check(c.stato === "rientro" && c.fine_at, "fine servizio con rientro: foglio resta aperto per l'arrivo");
check(c.targa.startsWith("T-") && c.conducente_nome.startsWith("C-") && c.utente_nominativo.startsWith("U-"),
  `targa, conducente e utente pseudonimizzati senza ritardo: ${c.targa} ${c.conducente_nome} ${c.utente_nominativo}`);
const ris = (await db.query(`SELECT * FROM fdse_dati_riservati WHERE foglio_id=$1`, [fg.id])).rows[0];
check(ris?.targa === "ZZ999ZZ" && ris?.conducente_nome === "Marco Camelin" && ris?.utente_nominativo === "Mario Bianchi",
  "dati in chiaro spostati in tabella riservata (consultabili dagli organi di controllo)");

await expectFail(`SELECT fdse_arrivo($1, 41.9, 12.49, 8, 'Rimessa', 12010)`, [fg.id], "km arrivo < km fine servizio bloccati");
await db.query(`SELECT fdse_arrivo($1, 41.90, 12.49, 8, 'Rimessa Via Roma 1', 12065)`, [fg.id]);
c = (await db.query(`SELECT * FROM fdse_fogli WHERE id=$1`, [fg.id])).rows[0];
check(c.stato === "chiuso" && c.arrivo_km == 12065 && c.chiusura_motivo === "arrivo", "arrivo in rimessa registrato e foglio chiuso");
check(typeof c.hash_chiusura === "string" && c.hash_chiusura.length === 64, "sigillo hash_chiusura presente");

const ev2 = await db.query(`SELECT tipo, dati FROM fdse_eventi WHERE foglio_id=$1 ORDER BY id`, [fg.id]);
check(ev2.rows.map(r => r.tipo).join(",") ===
  "creazione,modifica,partenza,inizio_servizio,fine_servizio,pseudonimizzazione,arrivo,chiusura", "sequenza eventi completa");
check(!/Mario|ZZ999ZZ|Camelin|T-|C-|U-/.test(JSON.stringify(ev2.rows)), "registro senza dati personali né pseudonimi");
check((await db.query(`SELECT fdse_verifica_catena($1) ok`, [fg.id])).rows[0].ok === true, "catena hash integra");

// ── Servizio a tempo, concatenato: la partenza del successivo chiude il foglio in rientro ──
const t1 = await nuovoFoglio({ tipo: "tempo" });
await db.query(`SELECT fdse_partenza($1, 41.9, 12.49, 5, '', 12065, 'dichiarato')`, [t1.id]);
await db.query(`SELECT fdse_inizio_servizio($1, 41.9, 12.48, 5, '')`, [t1.id]);
await db.query(`SELECT fdse_fine_servizio($1, 41.95, 12.5, 5, '', 12110, false)`, [t1.id]);
c = (await db.query(`SELECT * FROM fdse_fogli WHERE id=$1`, [t1.id])).rows[0];
check(c.stato === "chiuso" && c.arrivo_at === null && c.chiusura_motivo === "fine_servizio",
  "fine servizio senza rientro: foglio chiuso, arrivo non registrato (va sull'ultimo foglio)");

const t2 = await nuovoFoglio({ partenza: "servizio_precedente" });
await db.query(`SELECT fdse_partenza($1, 41.95, 12.5, 5, '', 12110, 'dichiarato')`, [t2.id]);
await db.query(`SELECT fdse_inizio_servizio($1, 41.95, 12.5, 5, '')`, [t2.id]);
await db.query(`SELECT fdse_fine_servizio($1, 41.8, 12.3, 5, '', 12150, true)`, [t2.id]);
const t3 = await nuovoFoglio({ partenza: "servizio_precedente" });
await db.query(`SELECT fdse_partenza($1, 41.8, 12.3, 5, '', 12150, 'dichiarato')`, [t3.id]);
c = (await db.query(`SELECT stato, chiusura_motivo FROM fdse_fogli WHERE id=$1`, [t2.id])).rows[0];
check(c.stato === "chiuso" && c.chiusura_motivo === "nuova_partenza_senza_rientro", "nuova partenza chiude il foglio rimasto in rientro");
check(await stato(t3.id) === "partito", "foglio successivo partito");

// ── Protezioni sul registro ────────────────────────────────────────────
{ const r = await db.query(`UPDATE fdse_eventi SET dati='{}' WHERE foglio_id=$1`, [fg.id]); check(r.affectedRows === 0, "update eventi ignorato via RLS (0 righe)"); }
await db.exec(`RESET ROLE`);
await expectFail(`UPDATE fdse_eventi SET dati='{}' WHERE foglio_id=$1`, [fg.id], "registro eventi non modificabile anche con service role");
await expectFail(`DELETE FROM fdse_eventi WHERE foglio_id=$1`, [fg.id], "registro eventi non cancellabile anche con service role");
await as(A);
await expectFail(`INSERT INTO fdse_eventi (foglio_id, tipo, hash) VALUES ($1,'modifica','x')`, [fg.id], "inserimento eventi diretto negato");

// annullamento bozza
await db.query(`SELECT fdse_annulla($1, 'cliente ha disdetto')`, [f2.id]);
c = (await db.query(`SELECT stato, targa, utente_nominativo FROM fdse_fogli WHERE id=$1`, [f2.id])).rows[0];
check(c.stato === "annullato" && c.targa.startsWith("T-") && c.utente_nominativo?.startsWith("U-"), "annullamento bozza: foglio conservato e pseudonimizzato");

// ── Log accessi ────────────────────────────────────────────────────────
await db.query(`SELECT fdse_registra_accesso($1, 'dettaglio')`, [fg.id]);
await db.query(`SELECT fdse_registra_accesso(NULL, 'lista')`);
await expectFail(`SELECT fdse_registra_accesso($1, 'verifica_qr')`, [fg.id], "canale riservato al server non usabile dal client");
check((await db.query(`SELECT count(*)::int n FROM fdse_accessi`)).rows[0].n === 2, "accessi in lettura registrati");
await expectFail(`INSERT INTO fdse_accessi (autista_id, canale) VALUES ($1,'lista')`, [A], "inserimento diretto nel log accessi negato");
await db.exec(`RESET ROLE`);
await expectFail(`DELETE FROM fdse_accessi`, [], "log accessi non cancellabile fuori dalla funzione di purga");
await expectFail(`SELECT fdse_purga_log_accessi(1)`, [], "purga log con periodo troppo breve rifiutata");
check((await db.query(`SELECT fdse_purga_log_accessi(365) n`)).rows[0].n === 0, "purga log rispetta il periodo");
await as(A);

// ── Malfunzionamenti ───────────────────────────────────────────────────
await db.query(`INSERT INTO fdse_malfunzionamenti (autista_id, inizio_at, fine_at, origine, errore)
  VALUES ($1, now() - interval '20 minutes', now() - interval '5 minutes', 'client', 'rete non raggiungibile')`, [A]);
check((await db.query(`SELECT count(*)::int n FROM fdse_malfunzionamenti`)).rows[0].n === 1, "malfunzionamento documentato");
await expectFail(`INSERT INTO fdse_malfunzionamenti (autista_id, inizio_at, origine) VALUES ($1, now() + interval '1 day', 'client')`, [A], "malfunzionamento con data futura rifiutato");
{ const r = await db.query(`UPDATE fdse_malfunzionamenti SET errore='x'`); check(r.affectedRows === 0, "update malfunzionamenti ignorato via RLS (0 righe)"); }
await db.exec(`RESET ROLE`);
await expectFail(`UPDATE fdse_malfunzionamenti SET errore='x'`, [], "registro malfunzionamenti non modificabile anche con service role");
await as(A);

// ── Isolamento tra utenti ──────────────────────────────────────────────
await as(B);
check((await db.query(`SELECT count(*)::int n FROM fdse_fogli`)).rows[0].n === 0, "l'utente B non vede i fogli di A");
check((await db.query(`SELECT count(*)::int n FROM fdse_dati_riservati`)).rows[0].n === 0, "l'utente B non vede i dati riservati di A");
check((await db.query(`SELECT count(*)::int n FROM fdse_accessi`)).rows[0].n === 0, "l'utente B non vede il log accessi di A");
await expectFail(`SELECT fdse_partenza($1, 1, 1, 1, '', 1, 'dichiarato')`, [t3.id], "B non può agire sui fogli di A");
await expectFail(`SELECT fdse_registra_accesso($1, 'dettaglio')`, [fg.id], "B non può registrare accessi ai fogli di A");
check((await db.query(`SELECT count(*)::int n FROM fdse_eventi`)).rows[0].n === 0, "l'utente B non vede gli eventi di A");
await expectFail(`INSERT INTO fdse_fogli (autista_id, vettore_id, conducente_nome, targa, partenza_prevista_luogo, partenza_prevista_at, destinazione)
  VALUES ($1,$2,'x','x','x',now(),'x')`, [B, vid], "B non può usare il vettore di A");

// ── Esibizione ─────────────────────────────────────────────────────────
await as(A);
await db.query(`INSERT INTO fdse_esibizioni (token_hash, autista_id, scade_at) VALUES ('h1',$1, now()+interval '15 minutes')`, [A]);
await expectFail(`INSERT INTO fdse_esibizioni (token_hash, autista_id, scade_at) VALUES ('h2',$1, now()+interval '1 day')`, [A], "token esibizione oltre 60 min rifiutato");

await db.exec(`RESET ROLE`);
await db.query(`INSERT INTO fdse_eventi (foglio_id, tipo, dati) VALUES ($1,'esibizione','{"canale":"qr"}')`, [fg.id]);
check((await db.query(`SELECT fdse_verifica_catena($1) ok`, [fg.id])).rows[0].ok === true, "catena integra dopo evento di esibizione");

// manomissione: anche il superuser deve disattivare i trigger, e la catena lo rivela
await db.exec(`ALTER TABLE fdse_eventi DISABLE TRIGGER USER`);
await db.query(`UPDATE fdse_eventi SET dati = jsonb_set(dati,'{km}','99999') WHERE foglio_id=$1 AND tipo='arrivo'`, [fg.id]);
await db.exec(`ALTER TABLE fdse_eventi ENABLE TRIGGER USER`);
check((await db.query(`SELECT fdse_verifica_catena($1) ok`, [fg.id])).rows[0].ok === false, "manomissione rilevata dalla verifica della catena");

// ── Conservazione ──────────────────────────────────────────────────────
check((await db.query(`SELECT fdse_purga_dati_riservati(1) n`)).rows[0].n === 0, "purga rispetta il periodo di conservazione");
await db.query(`UPDATE fdse_dati_riservati SET created_at = now() - interval '90 days' WHERE foglio_id=$1`, [fg.id]);
await db.query(`UPDATE fdse_storico_riservato SET created_at = now() - interval '90 days' WHERE foglio_id=$1`, [fg.id]);
check((await db.query(`SELECT fdse_purga_dati_riservati(60) n`)).rows[0].n === 1, "purga dei dati riservati scaduti");
const pur = (await db.query(`SELECT r.targa, r.purgato_at, s.dati FROM fdse_dati_riservati r JOIN fdse_storico_riservato s USING (foglio_id) WHERE r.foglio_id=$1`, [fg.id])).rows[0];
check(pur.targa === null && pur.purgato_at && pur.dati === null, "dati in chiaro e storico cancellati, record conservato");

console.log(`\n${ok} ok, ${ko} falliti`);
if (ko) process.exit(1);
