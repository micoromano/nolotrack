// Test delle migrazioni 20261208: tabella allegati (RLS, vincoli sulla chiave R2)
// e fdse_azione_per_autista() usata dal webhook WhatsApp (service role).
// Eseguire con: npm run test:sql
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import fs from "node:fs";

const leggi = f => fs.readFileSync(new URL(`../../supabase/migrations/${f}`, import.meta.url), "utf8");
const db = new PGlite({ extensions: { pgcrypto } });

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
const E = "33333333-3333-3333-3333-333333333333";

let ok = 0, ko = 0;
function check(cond, msg) { if (cond) { ok++; console.log("  ✓", msg); } else { ko++; console.log("  ✗", msg); } }
async function expectFail(sql, params, msg) {
  try { await db.query(sql, params); check(false, msg + " (doveva fallire)"); }
  catch (e) { check(true, msg + " → " + e.message.split("\n")[0]); }
}
async function as(uid) {
  await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub', '${uid}', false); SET ROLE authenticated;`);
}
async function asService() {
  await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub', '', false); SET ROLE service_role;`);
}

await db.exec(`
  CREATE SCHEMA IF NOT EXISTS extensions;
  CREATE SCHEMA IF NOT EXISTS auth;
  CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role BYPASSRLS;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
    $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  GRANT USAGE ON SCHEMA auth, extensions TO authenticated, anon, service_role;
  CREATE TABLE autisti (id uuid PRIMARY KEY, nome text);
  CREATE TABLE corse (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
  CREATE TABLE ruoli (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nome text UNIQUE);
  CREATE TABLE ruolo_permessi (ruolo_id uuid, sezione text, can_view boolean, can_edit boolean, PRIMARY KEY (ruolo_id, sezione));
  INSERT INTO ruoli (nome) VALUES ('admin'),('autista'),('dispatcher');
  INSERT INTO autisti VALUES ('${A}','Marco'),('${B}','Altro');
`);
await db.exec(leggi("20261202_fdse.sql"));
for (let i = 0; i < 2; i++) {
  await db.exec(leggi("20261208_allegati.sql"));
  await db.exec(leggi("20261208_fdse_servizio.sql"));
}
console.log("Migrazioni applicate due volte (idempotenti).");
await db.exec(`
  GRANT USAGE ON SCHEMA public TO authenticated, service_role;
  GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
  GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
`);

// ── Allegati ──────────────────────────────────────────────────────────
const chiave = (aut, ent = "spesa", id = E) => `${aut}/${ent}/${id}/${crypto.randomUUID()}.jpg`;
const ins = (aut, k, extra = {}) => db.query(
  `INSERT INTO allegati (autista_id, entita, entita_id, chiave_r2, nome_file, content_type, dimensione) VALUES ($1,$2,$3,$4,'f.jpg',$5,$6) RETURNING id`,
  [aut, extra.entita ?? "spesa", E, k, extra.tipo ?? "image/jpeg", extra.dim ?? 1000]);

await as(A);
const a1 = (await ins(A, chiave(A))).rows[0].id;
check(!!a1, "l'autista registra un proprio allegato");
await expectFail(`INSERT INTO allegati (autista_id, entita, entita_id, chiave_r2, nome_file, content_type, dimensione) VALUES ($1,'spesa',$2,$3,'f','image/jpeg',1)`,
  [B, E, chiave(B)], "allegato a nome di un altro autista rifiutato (RLS)");
await expectFail(`INSERT INTO allegati (autista_id, entita, entita_id, chiave_r2, nome_file, content_type, dimensione) VALUES ($1,'spesa',$2,$3,'f','image/jpeg',1)`,
  [A, E, chiave(B)], "chiave con il prefisso di un altro autista rifiutata");
await expectFail(`INSERT INTO allegati (autista_id, entita, entita_id, chiave_r2, nome_file, content_type, dimensione) VALUES ($1,'corsa',$2,$3,'f','image/jpeg',1)`,
  [A, E, chiave(A, "spesa")], "chiave di un'altra entità rifiutata");
await expectFail(`INSERT INTO allegati (autista_id, entita, entita_id, chiave_r2, nome_file, content_type, dimensione) VALUES ($1,'spesa',$2,$3,'f','text/html',1)`,
  [A, E, chiave(A)], "tipo file non ammesso rifiutato");
await expectFail(`INSERT INTO allegati (autista_id, entita, entita_id, chiave_r2, nome_file, content_type, dimensione) VALUES ($1,'spesa',$2,$3,'f','image/jpeg',10485761)`,
  [A, E, chiave(A)], "file oltre 10 MB rifiutato");
await expectFail(`INSERT INTO allegati (autista_id, entita, entita_id, chiave_r2, nome_file, content_type, dimensione) VALUES ($1,'utenti',$2,$3,'f','image/jpeg',1)`,
  [A, E, `${A}/utenti/${E}/x.jpg`], "entità non ammessa rifiutata");

await as(B);
check((await db.query(`SELECT * FROM allegati`)).rows.length === 0, "un altro autista non vede gli allegati");
check((await db.query(`DELETE FROM allegati WHERE id=$1`, [a1])).affectedRows === 0, "un altro autista non li cancella");
await as(A);
check((await db.query(`UPDATE allegati SET nome_file='x' WHERE id=$1`, [a1])).affectedRows === 0, "nessun UPDATE (manca la policy)");
check((await db.query(`DELETE FROM allegati WHERE id=$1`, [a1])).affectedRows === 1, "il proprietario cancella il suo allegato");

// ── fdse_azione_per_autista ───────────────────────────────────────────
await as(A);
const vid = (await db.query(`INSERT INTO fdse_vettori (owner_id, ragione_sociale, n_autorizzazione, comune_autorizzazione, indirizzo_rimessa)
  VALUES ($1,'NCC Test','123/A','Roma','Via Roma 1') RETURNING id`, [A])).rows[0].id;
await db.exec(`RESET ROLE`);
const corsa = (await db.query(`INSERT INTO corse DEFAULT VALUES RETURNING id`)).rows[0].id;
await as(A);
const fid = (await db.query(`INSERT INTO fdse_fogli (autista_id, vettore_id, corsa_id, conducente_nome, targa, partenza_prevista_luogo,
  partenza_prevista_at, destinazione, utente_nominativo) VALUES ($1,$2,$3,'Marco','AB123CD','Via Roma 1', now(),'FCO','Mario Rossi') RETURNING id`,
  [A, vid, corsa])).rows[0].id;
await db.query(`SELECT fdse_partenza($1, 41.9, 12.49, 8, 'Rimessa', 12000, 'dichiarato')`, [fid]);

await expectFail(`SELECT fdse_azione_per_autista($1, 'inizio', $2, 41.9, 12.5)`, [A, fid], "authenticated non può chiamare la funzione service");

await asService();
await expectFail(`SELECT fdse_inizio_servizio($1, 41.9, 12.5, NULL, NULL)`, [fid], "senza identità la RPC diretta fallisce (come oggi dal webhook)");
await expectFail(`SELECT fdse_azione_per_autista($1, 'inizio', $2, 41.9, 12.5)`, [B, fid], "con un altro conducente: foglio non trovato");
await expectFail(`SELECT fdse_azione_per_autista($1, 'decolla', $2, 41.9, 12.5)`, [A, fid], "azione non valida rifiutata");
await db.query(`BEGIN`);
await db.query(`SELECT fdse_azione_per_autista($1, 'inizio', $2, 41.91, 12.51, NULL, 'Via del Corso 1')`, [A, fid]);
await db.query(`COMMIT`);
const dopo = (await db.query(`SELECT stato, inizio_at, inizio_indirizzo FROM fdse_fogli WHERE id=$1`, [fid])).rows[0];
check(dopo.stato === "in_servizio" && dopo.inizio_at && dopo.inizio_indirizzo === "Via del Corso 1", "inizio servizio registrato dal webhook con orario server");
const ev = (await db.query(`SELECT tipo, autore_id FROM fdse_eventi WHERE foglio_id=$1 ORDER BY id`, [fid])).rows;
check(ev.at(-1).tipo === "inizio_servizio" && ev.at(-1).autore_id === A, "evento intestato al conducente (autore_id)");
const sub = (await db.query(`SELECT nullif(current_setting('request.jwt.claim.sub', true), '') AS s`)).rows[0].s;
check(sub === null, "identità del conducente valida solo nella transazione");

await expectFail(`SELECT fdse_azione_per_autista($1, 'inizio', $2, 41.9, 12.5)`, [A, fid], "inizio ripetuto rifiutato dal controllo di stato");
await db.query(`SELECT fdse_azione_per_autista($1, 'fine', $2, 41.8, 12.25, NULL, 'FCO', NULL, true)`, [A, fid]);
const fine = (await db.query(`SELECT stato, pseudonimizzato_at, targa FROM fdse_fogli WHERE id=$1`, [fid])).rows[0];
check(fine.stato === "rientro" && fine.pseudonimizzato_at && fine.targa !== "AB123CD", "fine servizio: in rientro e pseudonimizzato");
check((await db.query(`SELECT fdse_verifica_catena($1) AS ok`, [fid])).rows[0].ok === true, "catena di hash integra");
await expectFail(`SELECT fdse_azione_per_autista($1, 'arrivo', $2, 41.9, 12.49, NULL, NULL, 11000)`, [A, fid], "arrivo con km inferiori rifiutato");
await db.query(`SELECT fdse_azione_per_autista($1, 'arrivo', $2, 41.9, 12.49, NULL, 'Rimessa', 12080)`, [A, fid]);
check((await db.query(`SELECT stato FROM fdse_fogli WHERE id=$1`, [fid])).rows[0].stato === "chiuso", "arrivo: foglio chiuso e sigillato");

// Il webhook crea la bozza del foglio con la service role (nessuna sessione)
await asService();
const nuovo = (await db.query(`INSERT INTO fdse_fogli (autista_id, vettore_id, corsa_id, conducente_nome, targa, partenza_prevista_luogo,
  partenza_prevista_at, destinazione, partenza_tipo) VALUES ($1,$2,$3,'Marco','AB123CD','Via Roma 1', now(),'CIA','rimessa') RETURNING id, stato, creato_da, codice`,
  [A, vid, corsa])).rows[0];
check(nuovo.stato === "bozza" && nuovo.creato_da === A && nuovo.codice.startsWith("FDSE-"), "bozza creata dalla service role intestata al conducente");
await db.query(`SELECT fdse_azione_per_autista($1, 'partenza', $2, 41.9, 12.49, 5, 'Rimessa', 12080)`, [A, nuovo.id]);
check((await db.query(`SELECT stato FROM fdse_fogli WHERE id=$1`, [nuovo.id])).rows[0].stato === "partito", "partenza registrata tramite la funzione service");

console.log(`\n${ok} ok, ${ko} falliti`);
process.exit(ko ? 1 : 0);
