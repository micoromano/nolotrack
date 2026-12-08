// Test della migrazione 20261209_cancellazione_account.sql (PGlite):
// RLS su richieste_cancellazione — l'utente crea/annulla solo la propria
// richiesta, una sola aperta, non può segnarla completata; l'admin le vede tutte.
// Eseguire con: npm run test:sql
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";

const sicurezza = fs.readFileSync(new URL("../../supabase/migrations/20261203_sicurezza_admin.sql", import.meta.url), "utf8");
const migration = fs.readFileSync(new URL("../../supabase/migrations/20261209_cancellazione_account.sql", import.meta.url), "utf8");
const db = new PGlite();

const ADMIN = "11111111-1111-1111-1111-111111111111";
const A = "22222222-2222-2222-2222-222222222222";
const B = "33333333-3333-3333-3333-333333333333";

let ok = 0, ko = 0;
function check(cond, msg) { if (cond) { ok++; console.log("  ✓", msg); } else { ko++; console.log("  ✗", msg); } }
async function expectFail(sql, params, msg) {
  try { await db.query(sql, params); check(false, msg + " (doveva fallire)"); }
  catch (e) { check(true, msg + " → " + e.message.split("\n")[0]); }
}
async function as(uid) {
  await db.exec(`RESET ROLE;
    SELECT set_config('request.jwt.claim.sub', '${uid}', false);
    SELECT set_config('request.jwt.claims', '{"sub":"${uid}","aal":"aal2"}', false);
    SET ROLE authenticated;`);
}

await db.exec(`
  CREATE SCHEMA IF NOT EXISTS auth;
  CREATE ROLE authenticated; CREATE ROLE anon;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
    $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS
    $$ SELECT coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  GRANT USAGE ON SCHEMA auth TO authenticated, anon;
  CREATE TABLE ruoli (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nome text UNIQUE);
  CREATE TABLE autisti (id uuid PRIMARY KEY, nome text, ruolo text, ruolo_id uuid REFERENCES ruoli(id));
  INSERT INTO ruoli (nome) VALUES ('admin'),('autista');
  INSERT INTO autisti VALUES
    ('${ADMIN}','Marco','admin',(SELECT id FROM ruoli WHERE nome='admin')),
    ('${A}','Luca','autista',(SELECT id FROM ruoli WHERE nome='autista')),
    ('${B}','Anna','autista',(SELECT id FROM ruoli WHERE nome='autista'));
`);
await db.exec(sicurezza);
await db.exec(migration);
console.log("Migrazione applicata. Seconda esecuzione (idempotenza)…");
await db.exec(migration);
await db.exec(`GRANT USAGE ON SCHEMA public TO authenticated; GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;`);

await as(A);
await db.query(`INSERT INTO richieste_cancellazione (autista_id, email) VALUES ($1, 'luca@x.it')`, [A]);
check(true, "l'utente crea la propria richiesta");
await expectFail(`INSERT INTO richieste_cancellazione (autista_id) VALUES ($1)`, [A], "una sola richiesta aperta per utente");
await expectFail(`INSERT INTO richieste_cancellazione (autista_id) VALUES ($1)`, [B], "non può chiedere la cancellazione per un altro utente");
await expectFail(`INSERT INTO richieste_cancellazione (autista_id, stato) VALUES ($1, 'completata')`, [A], "non può creare una richiesta già completata");

await expectFail(`UPDATE richieste_cancellazione SET stato = 'completata', esito = 'eliminato'`, [], "non può segnarla completata");
{ const r = await db.query(`SELECT count(*)::int n FROM richieste_cancellazione`);
  check(r.rows[0].n === 1, "vede solo la propria richiesta"); }

await as(B);
{ const r = await db.query(`SELECT count(*)::int n FROM richieste_cancellazione`);
  check(r.rows[0].n === 0, "un altro utente non vede le richieste altrui"); }
{ const r = await db.query(`UPDATE richieste_cancellazione SET stato = 'annullata', chiusa_at = now()`);
  check(r.affectedRows === 0, "un altro utente non può annullarla"); }

await as(ADMIN);
{ const r = await db.query(`SELECT count(*)::int n FROM richieste_cancellazione`);
  check(r.rows[0].n === 1, "l'admin vede tutte le richieste"); }
{ const r = await db.query(`DELETE FROM richieste_cancellazione`);
  check(r.affectedRows === 0, "nessuno può cancellare una richiesta (0 righe)"); }

await as(A);
{ const r = await db.query(`UPDATE richieste_cancellazione SET stato = 'annullata', chiusa_at = now() WHERE stato = 'richiesta'`);
  check(r.affectedRows === 1, "l'utente annulla la propria richiesta"); }
await db.query(`INSERT INTO richieste_cancellazione (autista_id) VALUES ($1)`, [A]);
check(true, "dopo l'annullamento può crearne una nuova");

console.log(`\n${ok} ok, ${ko} falliti`);
process.exit(ko ? 1 : 0);
