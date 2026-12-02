// Test della migrazione FDSE su Postgres in-process (PGlite): RLS, immutabilità,
// transizioni di stato, pseudonimizzazione e catena di hash.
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

const f = await db.query(`INSERT INTO fdse_fogli (autista_id, vettore_id, conducente_nome, targa, partenza_prevista_luogo,
  partenza_prevista_at, destinazione, utente_nominativo, codice, stato, partenza_km)
  VALUES ($1,$2,'Marco','AB123CD','Via Roma 1', now() + interval '1 hour','FCO','Mario Rossi','FALSO','chiuso', 999)
  RETURNING *`, [A, vid]);
const fg = f.rows[0];
check(fg.codice.startsWith("FDSE-") && fg.codice !== "FALSO", "codice assegnato dal sistema: " + fg.codice);
check(fg.stato === "bozza", "stato forzato a bozza");
check(fg.partenza_km === null, "campi automatici azzerati all'inserimento");
check(fg.vettore_snapshot.n_autorizzazione === "123/A", "snapshot vettore salvato");

await db.query(`UPDATE fdse_fogli SET destinazione='CIA Ciampino', utente_nominativo='Mario Bianchi' WHERE id=$1`, [fg.id]);
const ev1 = await db.query(`SELECT tipo, dati FROM fdse_eventi WHERE foglio_id=$1 ORDER BY id`, [fg.id]);
check(ev1.rows.map(r => r.tipo).join(",") === "creazione,modifica", "eventi creazione+modifica registrati");
check(ev1.rows[1].dati.destinazione.da === "FCO" && ev1.rows[1].dati.destinazione.a === "CIA Ciampino", "modifica tracciata con dato originale");
check(!JSON.stringify(ev1.rows).includes("Mario"), "nessun nominativo utente nel registro eventi");

await expectFail(`UPDATE fdse_fogli SET codice='X' WHERE id=$1`, [fg.id], "modifica codice bloccata");
await expectFail(`UPDATE fdse_fogli SET stato='in_corso' WHERE id=$1`, [fg.id], "cambio stato manuale bloccato");
await expectFail(`UPDATE fdse_fogli SET partenza_km=10 WHERE id=$1`, [fg.id], "scrittura km manuale bloccata");
{ const r = await db.query(`DELETE FROM fdse_fogli WHERE id=$1`, [fg.id]); check(r.affectedRows === 0, "cancellazione foglio ignorata via RLS (0 righe)"); }
await db.exec(`RESET ROLE`);
await expectFail(`DELETE FROM fdse_fogli WHERE id=$1`, [fg.id], "cancellazione foglio bloccata anche con service role");
await as(A);

await expectFail(`SELECT fdse_chiudi($1, 41.9, 12.5, 10, 'x', 100)`, [fg.id], "chiusura da bozza bloccata");
await db.query(`SELECT fdse_avvia($1, 41.90, 12.49, 8, 'Via Roma 1, Roma', 12000, 'dichiarato')`, [fg.id]);
const st1 = await db.query(`SELECT stato, partenza_at, partenza_km FROM fdse_fogli WHERE id=$1`, [fg.id]);
check(st1.rows[0].stato === "in_corso" && st1.rows[0].partenza_at, "avvio: stato in_corso con orario server");

await expectFail(`UPDATE fdse_fogli SET destinazione='altrove' WHERE id=$1`, [fg.id], "modifica dopo partenza bloccata");
await expectFail(`SELECT fdse_annulla($1, 'test')`, [fg.id], "annullamento dopo partenza bloccato");

// secondo foglio non può partire mentre il primo è in corso
const f2 = await db.query(`INSERT INTO fdse_fogli (autista_id, vettore_id, conducente_nome, targa, partenza_prevista_luogo,
  partenza_prevista_at, destinazione) VALUES ($1,$2,'Marco','AB123CD','x', now(),'y') RETURNING id`, [A, vid]);
await expectFail(`SELECT fdse_avvia($1, 41.9, 12.5, 8, '', 12000, 'dichiarato')`, [f2.rows[0].id], "un solo servizio in corso per conducente");

await expectFail(`SELECT fdse_chiudi($1, 41.80, 12.25, 12, 'FCO', 11000)`, [fg.id], "km arrivo < km partenza bloccati");
await db.query(`SELECT fdse_chiudi($1, 41.80, 12.25, 12, 'Aeroporto FCO', 12032)`, [fg.id]);
const st2 = await db.query(`SELECT * FROM fdse_fogli WHERE id=$1`, [fg.id]);
const c = st2.rows[0];
check(c.stato === "chiuso" && c.arrivo_km == 12032, "chiusura registrata");
check(c.utente_nominativo === null && c.utente_pseudonimo?.startsWith("U-"), "utente pseudonimizzato: " + c.utente_pseudonimo);
check(typeof c.hash_chiusura === "string" && c.hash_chiusura.length === 64, "sigillo hash_chiusura presente");
const ris = await db.query(`SELECT * FROM fdse_utenti_riservati WHERE foglio_id=$1`, [fg.id]);
check(ris.rows[0]?.utente_nominativo === "Mario Bianchi", "dato in chiaro spostato in tabella riservata");

const ev2 = await db.query(`SELECT tipo FROM fdse_eventi WHERE foglio_id=$1 ORDER BY id`, [fg.id]);
check(ev2.rows.map(r => r.tipo).join(",") === "creazione,modifica,partenza,arrivo,pseudonimizzazione", "sequenza eventi completa");
const cat = await db.query(`SELECT fdse_verifica_catena($1) ok`, [fg.id]);
check(cat.rows[0].ok === true, "catena hash integra");

{ const r = await db.query(`UPDATE fdse_eventi SET dati='{}' WHERE foglio_id=$1`, [fg.id]); check(r.affectedRows === 0, "update eventi ignorato via RLS (0 righe)"); }
await db.exec(`RESET ROLE`);
await expectFail(`UPDATE fdse_eventi SET dati='{}' WHERE foglio_id=$1`, [fg.id], "registro eventi non modificabile anche con service role");
await expectFail(`DELETE FROM fdse_eventi WHERE foglio_id=$1`, [fg.id], "registro eventi non cancellabile anche con service role");
await as(A);
await expectFail(`INSERT INTO fdse_eventi (foglio_id, tipo, hash) VALUES ($1,'modifica','x')`, [fg.id], "inserimento eventi diretto negato");

// annullamento bozza
await db.query(`SELECT fdse_annulla($1, 'cliente ha disdetto')`, [f2.rows[0].id]);
const an = await db.query(`SELECT stato, utente_pseudonimo FROM fdse_fogli WHERE id=$1`, [f2.rows[0].id]);
check(an.rows[0].stato === "annullato", "annullamento bozza ok");

// isolamento tra utenti
await as(B);
const vis = await db.query(`SELECT count(*)::int n FROM fdse_fogli`);
check(vis.rows[0].n === 0, "l'utente B non vede i fogli di A");
await expectFail(`SELECT fdse_avvia($1, 1, 1, 1, '', 1, 'dichiarato')`, [f2.rows[0].id], "B non può agire sui fogli di A");
const insB = await db.query(`SELECT count(*)::int n FROM fdse_eventi`);
check(insB.rows[0].n === 0, "l'utente B non vede gli eventi di A");
await expectFail(`INSERT INTO fdse_fogli (autista_id, vettore_id, conducente_nome, targa, partenza_prevista_luogo, partenza_prevista_at, destinazione)
  VALUES ($1,$2,'x','x','x',now(),'x')`, [B, vid], "B non può usare il vettore di A");

// esibizione: scadenza massima 60 minuti
await as(A);
await db.query(`INSERT INTO fdse_esibizioni (token_hash, autista_id, scade_at) VALUES ('h1',$1, now()+interval '15 minutes')`, [A]);
await expectFail(`INSERT INTO fdse_esibizioni (token_hash, autista_id, scade_at) VALUES ('h2',$1, now()+interval '1 day')`, [A], "token esibizione oltre 60 min rifiutato");

// esibizione registrata da service role (superuser qui)
await db.exec(`RESET ROLE`);
await db.query(`INSERT INTO fdse_eventi (foglio_id, tipo, dati) VALUES ($1,'esibizione','{"canale":"qr"}')`, [fg.id]);
const cat2 = await db.query(`SELECT fdse_verifica_catena($1) ok`, [fg.id]);
check(cat2.rows[0].ok === true, "catena integra dopo evento di esibizione");

// manomissione: anche il superuser deve disattivare i trigger, e la catena lo rivela
await db.exec(`ALTER TABLE fdse_eventi DISABLE TRIGGER USER`);
await db.query(`UPDATE fdse_eventi SET dati = jsonb_set(dati,'{km}','99999') WHERE foglio_id=$1 AND tipo='arrivo'`, [fg.id]);
await db.exec(`ALTER TABLE fdse_eventi ENABLE TRIGGER USER`);
const cat3 = await db.query(`SELECT fdse_verifica_catena($1) ok`, [fg.id]);
check(cat3.rows[0].ok === false, "manomissione rilevata dalla verifica della catena");

const pur = await db.query(`SELECT fdse_purga_dati_riservati(1) n`);
check(pur.rows[0].n === 0, "purga rispetta il periodo di conservazione");

console.log(`\n${ok} ok, ${ko} falliti`);
process.exit(ko ? 1 : 0);
