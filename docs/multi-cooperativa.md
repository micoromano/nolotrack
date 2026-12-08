# Multi-cooperativa — piano di sviluppo

Piano funzionale: https://claude.ai/artifact/MSoFFrPA5rEX8SEjW3QB4y
Branch di lavoro: `feature/multi-cooperativa` (nessuna migration in produzione finché Marco non approva).

## Regole per chi sviluppa (persone o agenti)

- Una sotto-branch per filone: `feature/mc-<filone>`, PR verso `feature/multi-cooperativa`, mai verso `master`.
- Ogni migration in `supabase/migrations/2026121X_mc_<nome>.sql` + test PGlite in `tests/sql/mc-<nome>.test.mjs`.
- `npm run lint`, `npx tsc --noEmit`, `npm test`, `npm run test:sql` verdi prima di ogni PR.
- Mai applicare migration al progetto Supabase di produzione. Mai toccare env Vercel.
- Commit senza `Co-Authored-By`.

## Stato decisioni (da prendere con Marco)

| # | Decisione | Blocca |
|---|---|---|
| D1 | Autista in più cooperative con lo stesso account | Selettore cooperativa (F4). Lo schema lo supporta comunque |
| D2 | WhatsApp: numero unico o per cooperativa | F3 WhatsApp |
| D3 | Accesso del superadmin ai dati operativi | F4 pannello piattaforma, policy superadmin |
| D4 | Contratto a percentuale: base tariffario o incassato; quali spese | F3 stipendio |
| D5 | Prezzo: canone fisso o per autista | F5 fatturazione |
| D6 | Supabase Pro prima di F2 | F2 in produzione |
| D7 | Nome della prima cooperativa e admin | F2 backfill |
| D8 | Licenza NCC legata a una sola auto o auto scelta sul foglio | F3 FDSE |

## Fasi e filoni

### F1 — Fondamenta (non bloccata da decisioni) — IN CORSO
- `20261210_mc_fondamenta.sql`: `cooperative`, `membri_cooperativa`, `licenze_ncc`, funzioni `ruolo_in(coop)`, `mie_cooperative()`, `e_superadmin()`; RLS su queste tabelle.
- `tests/sql/mc-fondamenta.test.mjs`: due cooperative, admin/dispatcher/autista per ciascuna, isolamento completo.
- `lib/cooperativa.ts` (pura): ruoli, permessi per ruolo, risoluzione cooperativa attiva da cookie/header.

### F2 — Colonna cooperativa_id e nuove policy
- Inventario query/API/componenti che leggono o scrivono le tabelle operative (in corso, vedi sotto).
- Migration expand (colonna nullable + default), backfill, NOT NULL, swap policy.
- Tutte le API e le server action scrivono `cooperativa_id`.
- Test isolamento esteso a tutte le tabelle operative + test "ogni tabella ha cooperativa_id".

### F3 — Moduli
- FDSE: vettore = cooperativa, `licenza_id` sul foglio (dopo D8).
- Stipendio: `tariffari`, `contratti_autista`, calcolo orario/percentuale (dopo D4).
- R2: prefisso `<cooperativa_id>/` per i nuovi file.
- WhatsApp (dopo D2), PDF/email con intestazione cooperativa, push filtrate.

### F4 — Gestione
- `/dashboard/piattaforma` (superadmin, dopo D3), `/dashboard/cooperativa/membri` (inviti), selettore cooperativa web + app Expo (header `X-Cooperativa`).

### F5 — Conformità e vendita
- `audit_eventi`, export dati per cooperativa, DPA art. 28, fatturazione (dopo D5).

## Inventario F2

_Da completare con il risultato dell'analisi del codice._
