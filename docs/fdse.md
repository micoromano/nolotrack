# Foglio di Servizio Elettronico (FDSE) — modulo NoloTrack

Riferimenti normativi: art. 11 c. 4 L. 21/1992; DM interministeriale MIT–Interno
n. 229 del 24/11/2026 (GU 2/12/2026), che sostituisce il DM 226/2024 annullato;
parere del Garante privacy del 23/09/2026 (doc. web 10302983).
Obbligo solo elettronico dopo 6 mesi dall'entrata in vigore (circa giugno 2027).

> Il modulo è stato sviluppato sulla base del parere del Garante sullo schema
> di decreto. **Prima della messa in produzione va confrontato con il testo
> definitivo del DM 229/2026** (eventuali allegati tecnici, formato del QR,
> requisiti di certificazione).

## Setup

1. Eseguire `supabase/migrations/20261202_fdse.sql` nel SQL Editor di Supabase.
2. Impostare (facoltativo finché la certificazione non c'è) `FDSE_CERTIFICAZIONE_RIF`
   con gli estremi della certificazione dell'applicativo: compare su ogni foglio.
3. `SUPABASE_SERVICE_ROLE_KEY` e `NEXT_PUBLIC_APP_URL` servono alla pagina pubblica
   di verifica (QR).
4. In app: **FDSE → Configura vettore** (autorizzazione, comune, RENT, rimessa).

Conservazione dei dati in chiaro dell'utente: la decide il titolare. Esempio
con pg_cron (60 giorni): `SELECT fdse_purga_dati_riservati(60);`

## Flusso

```
bozza ──[Inizio servizio: GPS + km, orario server]──▶ in_corso ──[Fine servizio: GPS + km]──▶ chiuso
  │                                                                                          (pseudonimizzazione
  └──[Annulla]──▶ annullato                                                                    + sigillo hash)
```

## Requisiti → implementazione

| Requisito (parere Garante / schema DM) | Dove |
|---|---|
| Un foglio = un servizio = un vettore, codice univoco assegnato dal sistema | trigger `fdse_fogli_before_insert` (codice `FDSE-AAAA-XXXXXXXXXX`) |
| Generato prima della partenza, registrato all'arrivo | stati `bozza → in_corso → chiuso` |
| Modifiche prima della partenza tracciate senza perdere il dato originale | trigger `fdse_fogli_after_update` → evento `modifica` con `{da, a}` |
| Nessuna modifica manuale dopo la partenza | trigger `fdse_fogli_before_update` + RPC `fdse_avvia`/`fdse_chiudi` |
| Orari e posizione acquisiti automaticamente, con marca temporale | `now()` del DB + GPS del dispositivo; registro eventi con hash concatenati |
| Log non alterabili | `fdse_eventi` append-only (blocco UPDATE/DELETE/TRUNCATE anche per service role) + `fdse_verifica_catena()` |
| Pseudonimizzazione senza ritardo a fine servizio | `fdse_pseudonimizza_interno` chiamata da `fdse_chiudi` / `fdse_annulla` |
| Log minimizzati | il nominativo dell'utente non entra mai nel registro eventi |
| Esibizione in tempo reale: dispositivo, invio copia, QR | `/dashboard/fdse` → **QR controllo**; pagina `/fdse/verifica/[token]` (token 256 bit, valido 15 min, solo hash in DB) |
| Fogli dall'ultima partenza dalla rimessa | `fogliDaEsibire()` in `lib/fdse.ts` |
| Ogni foglio riporta gli estremi della certificazione | `certificazione_rif` da `FDSE_CERTIFICAZIONE_RIF` |
| Malfunzionamento → PEC a MIT e Polizia stradale + cartaceo | **procedura organizzativa**, non automatizzata |

## Limiti noti / da completare

- **Km**: oggi sono letti dal conducente al momento dell'avvio/chiusura (`km_fonte = 'dichiarato'`).
  Il decreto parla di acquisizione automatica (tachigrafo/strumentazione di bordo): serve
  un'integrazione telematica (OBD/box) che chiami `fdse_avvia(..., 'telematica')`.
- **Marca temporale qualificata** (eIDAS) non ancora integrata: l'orario è quello del DB,
  protetto dalla catena di hash. Prevedere un TSA (Aruba/InfoCert/Namirial) sul sigillo di chiusura.
- **Certificazione CAD**: soggetto certificatore e procedura da verificare sul testo del DM.
- **Accessi di enti territoriali e CED Motorizzazione**: non ancora esposti (serviranno ruoli dedicati).
- Integrazione con il flusso WhatsApp (bottoni Inizio/Fine corsa) non ancora collegata al FDSE.

## Test

- `npm test` — logica pura (`tests/unit/fdse.test.ts`)
- `npm run test:sql` — migrazione su Postgres in-process (PGlite): RLS, immutabilità,
  transizioni, pseudonimizzazione, rilevazione manomissioni.
