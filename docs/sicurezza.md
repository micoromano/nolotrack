# Sicurezza — controlli tecnici

Misure nel codice che servono come evidenza per ISO/IEC 27001 (Annex A) e per
l'art. 4 del decreto FDSE 20/11/2026. Le parti organizzative (analisi dei rischi,
politiche, fornitori, incidenti, formazione) stanno nel sistema di gestione, non qui.

## Accessi amministrativi (A 8.2, 8.5 — decreto art. 4 c.1 b)

- **Verifica in due passaggi (TOTP)** obbligatoria per gli admin: `proxy.ts` manda su
  `/mfa` chi è admin con sessione `aal1`. Chi ha attivato un secondo fattore (anche non
  admin) deve sempre verificarlo. Logica in `lib/auth-admin.ts`.
- **Sezione admin protetta lato server**: `app/dashboard/admin/layout.tsx` (prima la voce
  era solo nascosta dalla navbar).
- **API admin** (`/api/admin/*`, non intercettate dal proxy): `verificaAccessoAdmin()`
  richiede admin + `aal2`.
- **Database**: `public.e_admin()` e `public.sessione_mfa()`
  (`supabase/migrations/20261203_sicurezza_admin.sql`); `configurazione_salario` ha RLS:
  lettura per gli autenticati, scrittura solo admin con MFA.

### Setup

1. Eseguire `supabase/migrations/20261203_sicurezza_admin.sql` nel SQL Editor.
2. Supabase → Authentication → Multi-Factor: verificare che **TOTP** sia abilitato.
3. Al primo accesso l'admin viene guidato ad attivare l'app di autenticazione.
4. **Smarrimento del telefono**: un altro admin (o il titolare dal pannello Supabase →
   Authentication → Users → utente → Factors) elimina il fattore; al login successivo
   l'utente ne attiva uno nuovo. Registrare l'operazione.

## Gestione delle modifiche e delle vulnerabilità (A 8.8, 8.25, 8.32)

- **CI** (`.github/workflows/ci.yml`) su ogni PR e su `master`: lint, `tsc`, test unitari,
  test SQL su PGlite, build, `npm audit` (blocca vulnerabilità alte/critiche nelle
  dipendenze di produzione).
- **Dependabot** (`.github/dependabot.yml`): PR settimanali per npm, mensili per le
  GitHub Actions.
- Consigliato: su GitHub proteggere `master` (PR obbligatoria + CI verde).

## Rischi residui noti

- `tar`, `glob`, `minimatch` vulnerabili solo dentro `@capacitor/cli` (dipendenza di
  sviluppo, usata in locale per `cap sync`): si risolvono con Capacitor 9, da provare
  sulle app native.
- Regola lint `react-hooks/set-state-in-effect` abbassata a warning: 11 pagine client
  caricano dati in `useEffect`; da migrare gradualmente.
- Il workflow `deploy.yml` (GitHub Pages su `main`) non è usato: il deploy è su Vercel.
