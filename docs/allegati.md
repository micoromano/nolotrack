# Allegati su Cloudflare R2

Foto (check-in/out veicolo, danni), scontrini e PDF collegati a **corse**, **spese**,
**rifornimenti** e **fogli FDSE**. I file stanno in un bucket R2 **privato**; Supabase
resta per database e autenticazione e conserva solo i metadati (`allegati`).

## Flusso

```
client ──POST /api/allegati/upload──▶ server: valida tipo/dimensione, verifica che l'elemento
       ◀── uploadUrl (PUT firmato, 5 min) ── sia dell'utente, costruisce la chiave
client ──PUT file──▶ R2 (Content-Type firmato)
client ──POST /api/allegati {chiave}──▶ server: chiave dell'utente/entità? HEAD su R2 (esiste,
                                         ≤ 10 MB, stesso tipo) → insert in `allegati`
client ──GET /api/allegati?entita&entitaId──▶ elenco con URL di download firmati (10 min)
client ──DELETE /api/allegati/[id]──▶ elimina l'oggetto R2 e poi la riga
```

- Chiave: `<autista_id>/<entita>/<entita_id>/<uuid>.<ext>` (`lib/allegati.ts` →
  `costruisciChiave`, `chiaveAppartiene`). Il database ricontrolla la coerenza con il
  vincolo `allegati_chiave_coerente`.
- Tipi ammessi: JPEG, PNG, WebP, HEIC/HEIF, PDF. Max 10 MB (anche come CHECK in tabella).
- Firma S3 SigV4 con [`aws4fetch`](https://github.com/mhart/aws4fetch) (`lib/r2.ts`), nessun SDK AWS.
- Le route accettano la sessione cookie del web **e** `Authorization: Bearer` dell'app Expo
  (`lib/supabase/richiesta.ts`).
- La conferma è idempotente (retry della coda offline dell'app).
- Se R2 non è configurato le route rispondono 503 (upload) o `configurato: false` (elenco):
  il componente web e l'app lo mostrano senza errori. Se manca la tabella: `disponibile: false`.

## Interfaccia

- Web: `components/allegati.tsx` in modifica spesa, modifica rifornimento, modifica corsa e
  dettaglio foglio FDSE. Nel guscio Capacitor il pulsante **Foto** usa `scattaFoto()` (fotocamera
  nativa); nel browser un input file.
- App Expo: card **Foto** nel dettaglio servizio (`mobile/src/components/foto-corsa.tsx`),
  upload tramite coda offline.

## Setup (Marco)

1. Eseguire `supabase/migrations/20261208_allegati.sql`.
2. Cloudflare → R2 → **Create bucket** `nolotrack-allegati` (location automatica o EU,
   *Public access* disattivato).
3. R2 → **Manage API tokens** → *Create API token*: permesso **Object Read & Write**, limitato
   al solo bucket `nolotrack-allegati`. Copiare Access Key ID e Secret Access Key.
4. Bucket → Settings → **CORS policy**:

```json
[
  {
    "AllowedOrigins": ["https://nolotrack.it", "https://www.nolotrack.it"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["Content-Type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

   (aggiungere l'URL delle preview Vercel solo se serve provarle; l'app Expo non è soggetta a CORS).
5. Vercel → Environment Variables (Production e Preview): `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
   `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` e, se il bucket è stato creato con giurisdizione UE
   (consigliato per GDPR), `R2_JURISDICTION=eu`; poi redeploy.
6. Facoltativo: regola di lifecycle sul bucket per oggetti orfani (upload mai confermati) — es.
   eliminare dopo N giorni gli oggetti senza riga in `allegati` richiede un job; per ora la
   conferma elimina gli oggetti non validi e un upload non confermato resta orfano.

## Test

- `tests/unit/allegati.test.ts`: validazione, chiavi, URL firmati.
- `tests/sql/allegati-fdse-servizio.test.mjs`: RLS e vincoli della tabella.
