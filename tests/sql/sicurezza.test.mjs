// Test della migrazione 20261203_sicurezza_admin.sql su Postgres in-process (PGlite):
// ruolo admin, livello di autenticazione (aal) e RLS su configurazione_salario.
// Eseguire con: npm run test:sql
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";

const migration = fs.readFileSync(new URL("../../supabase/migrations/20261203_sicurezza_admin.sql", import.meta.url), "utf8");
const db = new PGlite();

const ADMIN = "11111111-1111-1111-1111-111111111111";
const AUTISTA = "22222222-2222-2222-2222-222222222222";
const LEGACY = "33333333-3333-3333-3333-333333333333"; // admin solo nel campo testuale autisti.ruolo

let ok = 0, ko = 0;
function check(cond, msg) { if (cond) { ok++; console.log("  ✓", msg); } else { ko++; console.log("  ✗", msg); } }
async function expectFail(sql, params, msg) {
  try { await db.query(sql, params); check(false, msg + " (doveva fallire)"); }
  catch (e) { check(true, msg + " → " + e.message.split("\n")[0]); }
}
async function as(uid, aal = "aal1") {
  await db.exec(`RESET ROLE;
    SELECT set_config('request.jwt.claim.sub', '${uid}', false);
    SELECT set_config('request.jwt.claims', '{"sub":"${uid}","aal":"${aal}"}', false);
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
    ('${ADMIN}','Marco','autista',(SELECT id FROM ruoli WHERE nome='admin')),
    ('${AUTISTA}','Luca','admin',(SELECT id FROM ruoli WHERE nome='autista')),
    ('${LEGACY}','Vecchio','admin',NULL);
  -- Stato di produzione prima della migrazione: policy storiche permissive (SP5)
  CREATE TABLE configurazione_salario (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tariffa_oraria numeric(10,4) NOT NULL DEFAULT 0,
    percentuale_cash numeric(5,4) NOT NULL DEFAULT 0, percentuale_carta numeric(5,4) NOT NULL DEFAULT 0,
    percentuale_uber numeric(5,4) NOT NULL DEFAULT 0, aggiornato_il timestamptz NOT NULL DEFAULT now());
  ALTER TABLE configurazione_salario ENABLE ROW LEVEL SECURITY;
  CREATE POLICY "solo admin modifica configurazione" ON configurazione_salario
    USING (EXISTS (SELECT 1 FROM autisti WHERE autisti.id = auth.uid() AND autisti.ruolo = 'admin'));
  CREATE POLICY "tutti leggono configurazione" ON configurazione_salario FOR SELECT USING (true);
`);
await db.exec(migration);
{
  const p = (await db.query(`SELECT policyname FROM pg_policies WHERE tablename = 'configurazione_salario' ORDER BY 1`)).rows.map(r => r.policyname);
  check(!p.includes("solo admin modifica configurazione") && !p.includes("tutti leggono configurazione"),
    "le policy storiche permissive vengono rimosse");
}
console.log("Migrazione applicata. Seconda esecuzione (idempotenza)…");
await db.exec(migration);
await db.exec(`
  GRANT USAGE ON SCHEMA public TO authenticated;
  GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
`);

const e = async () => (await db.query(`SELECT public.e_admin() a, public.sessione_mfa() m`)).rows[0];

await as(ADMIN);
check((await e()).a === true, "admin riconosciuto da ruolo_id");
await as(AUTISTA);
check((await e()).a === false, "ruolo_id prevale sul campo testuale (autista con ruolo='admin' non è admin)");
await as(LEGACY);
check((await e()).a === true, "senza ruolo_id vale il campo testuale autisti.ruolo");
await as(ADMIN, "aal1");
check((await e()).m === false, "sessione aal1: MFA non verificata");
await as(ADMIN, "aal2");
check((await e()).m === true, "sessione aal2: MFA verificata");

// Scritture
await as(ADMIN, "aal1");
await expectFail(`INSERT INTO configurazione_salario (tariffa_oraria) VALUES (12)`, [], "admin senza MFA non può creare la configurazione");
await as(ADMIN, "aal2");
await db.query(`INSERT INTO configurazione_salario (tariffa_oraria, percentuale_cash) VALUES (12, 0.3)`);
check((await db.query(`SELECT count(*)::int n FROM configurazione_salario`)).rows[0].n === 1, "admin con MFA crea la configurazione");

await as(AUTISTA, "aal2");
check((await db.query(`SELECT tariffa_oraria FROM configurazione_salario`)).rows[0]?.tariffa_oraria == 12, "l'autista legge la configurazione");
{ const r = await db.query(`UPDATE configurazione_salario SET tariffa_oraria = 99`); check(r.affectedRows === 0, "l'autista non può modificarla (0 righe)"); }
await expectFail(`INSERT INTO configurazione_salario (tariffa_oraria) VALUES (50)`, [], "l'autista non può crearne un'altra");
{ const r = await db.query(`DELETE FROM configurazione_salario`); check(r.affectedRows === 0, "nessuno può cancellarla (0 righe)"); }

await as(ADMIN, "aal1");
{ const r = await db.query(`UPDATE configurazione_salario SET tariffa_oraria = 13`); check(r.affectedRows === 0, "admin senza MFA non può modificarla (0 righe)"); }
await as(ADMIN, "aal2");
{ const r = await db.query(`UPDATE configurazione_salario SET tariffa_oraria = 13`); check(r.affectedRows === 1, "admin con MFA la modifica"); }

await db.exec(`RESET ROLE; SET ROLE anon;`);
await expectFail(`SELECT public.e_admin()`, [], "funzione non eseguibile da anon");

console.log(`\n${ok} ok, ${ko} falliti`);
if (ko) process.exit(1);
