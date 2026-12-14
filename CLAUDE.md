@AGENTS.md

# NoloTrack — Guida completa per Claude

App di gestione NCC (Noleggio Con Conducente) per Marco Camelin, autista romano.
Rimpiazza il workflow Excel (BASE_CALCOLI.xlsx + template rapportino).

---

## Stack tecnico

| Tecnologia | Versione | Note |
|---|---|---|
| Next.js | 16 (App Router) | `proxy.ts` esporta `proxy`, NON `middleware` |
| TypeScript | 5.x | strict mode |
| Tailwind CSS | v4 | sintassi `@theme inline`, oklch colors |
| shadcn/ui | @base-ui/react | Button NON ha `asChild` → usare `buttonVariants()` + `Link` |
| Supabase | — | PostgreSQL + Auth, credenziali in `.env.local` |
| @react-pdf/renderer | v4 | client-side only, dynamic import con `ssr: false` |
| @phosphor-icons/react | v2 | `weight="fill"` on active state |
| nodemailer | — | Gmail SMTP per invio email |
| @googlemaps/js-api-loader | — | Places Autocomplete indirizzi |

### Font
- IBM Plex Sans (body)
- IBM Plex Mono (numeri/codice)
- DM Serif Display (`font-heading`, titolo brand)

### UI Design System
- **Tema**: Azure portal dark mode
- **Palette chiave**: `oklch(0.11 0 0)` sidebar, `oklch(0.16 0 0)` background, `oklch(0.63 0.19 248)` primary blue (#0078d4)
- **Card**: `bg-card border border-border rounded-lg`
- **Input**: `bg-background border border-border rounded-lg px-3 py-2.5 focus:ring-2 focus:ring-primary/30 focus:border-primary`
- **Icon tiles**: `w-9 h-9 rounded-xl flex items-center justify-center bg-{color}/15 text-{color}`
- Phosphor icons: `weight="fill"` quando attivo, `"regular"` altrimenti
- Client components: `import from "@phosphor-icons/react"`
- Server components: `import from "@phosphor-icons/react/dist/ssr"`

---

## Variabili d'ambiente (.env.local)

```
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=...   # Places Autocomplete
GMAIL_USER=...                         # Gmail SMTP mittente
GMAIL_APP_PASSWORD=...                 # App Password Gmail (no 2FA password)
NEXT_PUBLIC_APP_URL=...                 # Origine pubblica, usata per link email/invito, callback URL WhatsApp e canonical/OG del sito vetrina
SUPABASE_SERVICE_ROLE_KEY=...           # Usata dal webhook WhatsApp (route pubblica, nessuna sessione utente)
META_WHATSAPP_TOKEN=...                 # Meta Cloud API — access token permanente
META_WHATSAPP_PHONE_NUMBER_ID=...       # Meta Cloud API — Phone Number ID
META_WHATSAPP_VERIFY_TOKEN=...          # Stringa a scelta, usata per la verifica webhook (hub.verify_token)
META_WHATSAPP_APP_SECRET=...            # Opzionale ma consigliato — verifica firma X-Hub-Signature-256
NEXT_PUBLIC_CONTACT_PHONE=...           # Opzionale — numero mostrato sul sito vetrina pubblico (tel:/wa.me)
NEXT_PUBLIC_WHATSAPP_DISPLAY_NUMBER=... # Opzionale — numero WhatsApp mostrato sul sito vetrina (link wa.me)
NEXT_PUBLIC_CONTACT_CITY=...            # Opzionale — zona di servizio mostrata sul sito vetrina (default "Roma e provincia")
NEXT_PUBLIC_NCC_LICENSE=...             # Opzionale — numero di licenza NCC mostrato sul sito vetrina
FDSE_CERT_ISO27001=...                  # Estremi certificazione ISO/IEC 27001 (numero, ente, scadenza), stampati su ogni foglio di servizio
FDSE_CERT_ISO25010=...                  # Estremi certificazione ISO/IEC 25010 dell'applicativo, stampati su ogni foglio di servizio
R2_ACCOUNT_ID=...                       # Cloudflare R2 (allegati): ID account → endpoint https://<id>.r2.cloudflarestorage.com
R2_ACCESS_KEY_ID=...                    # Token API R2 limitato al bucket (Object Read & Write)
R2_SECRET_ACCESS_KEY=...
R2_BUCKET=...                           # Bucket privato, es. nolotrack-allegati
R2_JURISDICTION=eu                      # Bucket creato con giurisdizione UE (endpoint <id>.eu.r2.cloudflarestorage.com)
CRON_SECRET=...                         # ≥16 caratteri: Vercel Cron lo invia come Bearer ai job in vercel.json (pulizia orfani R2, salute Supabase)
ALERT_EMAIL=...                         # Opzionale — destinatario delle mail "Supabase non risponde" (default: GMAIL_USER)
```

---

## Middleware

`proxy.ts` nella root — esporta `export async function proxy`:
- Matcher esclude obbligatoriamente `auth` (per Google OAuth callback `/auth/callback`)
- Pattern: `/((?!_next/static|_next/image|favicon.ico|api/auth|auth).*)`
- **MFA**: su `/dashboard/**` manda a `/mfa?next=…` gli admin con sessione `aal1` e chiunque abbia
  un secondo fattore da verificare (`statoMfa()` in `lib/auth-admin.ts`)
- Le API (`/api/**`) non passano dal proxy: le API admin usano `verificaAccessoAdmin()` (admin + `aal2`)
- `app/dashboard/admin/layout.tsx` blocca lato server chi non è admin

---

## Database Supabase

### Tabelle esistenti

**`autisti`**
```sql
id uuid PK, nome text, email text, ruolo text, created_at timestamptz
```

**`turni`**
```sql
id uuid PK, autista_id uuid FK autisti, data date, ora_inizio time, ora_fine time,
ore_lavorate numeric GENERATED, note text
-- UNIQUE(autista_id, data)
```

**`corse`**
```sql
id uuid PK, autista_id uuid FK autisti, data date, ora_partenza time,
origine text, destinazione text,
tipo_pagamento text CHECK IN ('cash','carta','uber','noninc'),
importo numeric, note text,
mancia numeric NOT NULL DEFAULT 0
-- mancia: importo separato dal tipo_pagamento, ricevuto con qualsiasi metodo.
-- Riduce sempre il saldo cassa (saldoOggi = saldoPrev + cashOggi - speseOggi - manceOggi)
-- perché l'autista la trattiene in contanti. Esclusa dal calcolo commissioni stipendio.
-- SQL in mance_sql.sql
```

**`spese`** (RLS)
```sql
id uuid PK, autista_id uuid FK autisti, data date, descrizione text,
importo numeric, created_at timestamptz
-- Policy: autista_id = auth.uid()
```

**`configurazione_salario`** (RLS) — `supabase/migrations/20261203_sicurezza_admin.sql`
```sql
id uuid PK, tariffa_oraria numeric, percentuale_cash numeric,
percentuale_carta numeric, percentuale_uber numeric, aggiornato_il timestamptz
-- Percentuali come decimali: 0.35 = 35%
-- Riga unica globale (no autista_id)
-- SELECT: tutti gli autenticati; INSERT/UPDATE: solo e_admin() AND sessione_mfa(); niente DELETE
```

**Funzioni di sicurezza** — `public.e_admin()` (ruolo admin da `ruolo_id`, fallback `autisti.ruolo`),
`public.sessione_mfa()` (claim JWT `aal = 'aal2'`). Dettagli in [`docs/sicurezza.md`](docs/sicurezza.md).

**`carburante`** (RLS) — SQL in `carburante_sql.sql`
```sql
id uuid PK, autista_id uuid FK autisti, data date, targa text,
km numeric nullable, litri numeric, prezzo_litro numeric, importo numeric,
note text, created_at timestamptz
-- Policy: autista_id = auth.uid()
```

**`targhe`** (RLS) — SQL in `targhe_sql.sql`
```sql
id uuid PK, autista_id uuid FK autisti, targa text, created_at timestamptz
-- UNIQUE(autista_id, targa)
-- Policy: autista_id = auth.uid()
```

**`whatsapp_templates`** (RLS) — SP7, SQL in `supabase/migrations/20260707_sp7_whatsapp.sql`
```sql
id uuid PK, autista_id uuid FK autisti, nome text, categoria text CHECK IN ('autista','cliente','libero'),
corpo text, created_at timestamptz
-- UNIQUE(autista_id, nome) — corpo con placeholder {{chiave}}
-- Policy: autista_id = auth.uid()
```

**`whatsapp_log`** (RLS) — SP7
```sql
id uuid PK, autista_id uuid FK autisti nullable, corsa_id uuid FK corse nullable,
destinatario_tipo text CHECK IN ('autista','cliente'), telefono text,
direzione text CHECK IN ('in','out'), tipo text CHECK IN ('testo','template','interactive_bottoni','interactive_lista','bottone_click'),
contenuto text, wa_message_id text, stato text CHECK IN ('inviato','consegnato','letto','errore','ricevuto'),
errore_msg text, created_at timestamptz
-- SELECT/INSERT: autista_id = auth.uid(); il webhook pubblico scrive con SUPABASE_SERVICE_ROLE_KEY (bypassa RLS)
```

**FDSE — Foglio di servizio elettronico** (Decreto MIT–Interno 20/11/2026, GU 281/2026) — SQL in `supabase/migrations/20261202_fdse.sql`, dettagli in [`docs/fdse.md`](docs/fdse.md)
- `fdse_vettori` (uno per `owner_id`), `fdse_fogli`, `fdse_eventi` (append-only, catena SHA-256, nessun dato personale),
  `fdse_dati_riservati` (targa/conducente/utente in chiaro dopo la pseudonimizzazione), `fdse_storico_riservato`,
  `fdse_accessi` (log letture, append-only), `fdse_malfunzionamenti`, `fdse_esibizioni` (hash token QR)
- Stati `bozza → partito → in_servizio → (rientro →) chiuso | annullato`. Cambi di stato SOLO via RPC
  `fdse_partenza` / `fdse_inizio_servizio` / `fdse_fine_servizio` / `fdse_arrivo` / `fdse_annulla` (orario server).
  UPDATE diretto ammesso solo in `bozza` e solo sui campi di `fdse_campi_modificabili()`; DELETE sempre vietato.
- Lato client usare `fetchFdse()` (`lib/fdse-guasti.ts`) per le chiamate FDSE: documenta in automatico i malfunzionamenti.
- Test migrazione: `npm run test:sql` (PGlite)

**FDSE ↔ flusso servizio** — `supabase/migrations/20261208_fdse_servizio.sql`: `fdse_azione_per_autista()` (solo
`service_role`) per il webhook WhatsApp. Logica in `lib/fdse-servizio.ts` (`pianoFdse`, pura) e
`lib/fdse-servizio-server.ts` (`registraMomentoFdse`): Inizio corsa → inizio servizio, Fine corsa → fine servizio
(foglio in rientro), partenza/arrivo con km dall'app. Mai bloccante per il flusso del servizio. Vedi `docs/fdse.md`.

**`allegati`** (RLS) — `supabase/migrations/20261208_allegati.sql`, dettagli in [`docs/allegati.md`](docs/allegati.md)
```sql
id uuid PK, autista_id uuid FK autisti, entita text CHECK IN ('corsa','spesa','carburante','fdse'),
entita_id uuid, chiave_r2 text UNIQUE, nome_file text, content_type text, dimensione bigint (≤ 10 MB), created_at
-- chiave_r2 = '<autista_id>/<entita>/<entita_id>/<uuid>.<ext>' (CHECK); SELECT/INSERT/DELETE autista_id = auth.uid()
-- I file sono su Cloudflare R2 (bucket privato), mai su Supabase
```

**`richieste_cancellazione`** (RLS) — `supabase/migrations/20261209_cancellazione_account.sql`
```sql
id uuid PK, autista_id uuid (senza FK: sopravvive alla cancellazione), email text, motivo text,
stato text CHECK IN ('richiesta','completata','annullata'), esito text CHECK IN ('eliminato','anonimizzato'),
richiesta_at timestamptz, chiusa_at timestamptz
-- una sola 'richiesta' aperta per utente; l'utente crea/annulla la propria, l'admin (e_admin()) legge tutte;
-- il completamento lo scrive /api/admin/cancellazioni/[id] con la service role
```
Cancellazione (`lib/cancellazione.ts` pura, `lib/cancellazione-server.ts`): file R2 sempre eliminati; senza dati FDSE
`auth.admin.deleteUser` (cascade su corse/turni/spese…), con dati FDSE (ON DELETE RESTRICT, conservazione per legge)
profilo anonimizzato + accesso bannato. Un admin non può eseguire la cancellazione di sé stesso.

**`autisti.telefono`** (SP7) — numero WhatsApp dell'autista, usato per avviare il flusso servizio
**`corse.stato_servizio`** (SP7) — `'da_iniziare' | 'in_corso' | 'attesa_pagamento' | 'pagato' | 'completato'`, avanzato dai bottoni WhatsApp

---

## Logica di business

### Saldo cassa (foglio BASE_CALCOLI.xlsx)
```
saldoPrev = SUM(cash corse con data < oggi) - SUM(spese con data < oggi)
saldoOggi = saldoPrev + cashOggi - speseOggi
```
- **Carte e Uber**: mostrati separatamente, NON entrano nel saldo cassa
- **NoInc**: "Non incassato" — registrato ma escluso dal saldo

### Calcolo stipendio
```
stipendio_base = ore_lavorate × tariffa_oraria
comm_cash  = totale_cash  × percentuale_cash
comm_carta = totale_carta × percentuale_carta
comm_uber  = totale_uber  × percentuale_uber
stipendio_totale = stipendio_base + comm_cash + comm_carta + comm_uber
```

---

## Struttura pagine

```
app/
├── page.tsx                    — sito vetrina pubblico (nessun form, nessuna auth), dati da lib/site-config.ts
├── privacy/page.tsx            — informativa privacy pubblica (richiesta da Meta per WhatsApp Business API)
├── termini/page.tsx            — termini di servizio pubblici
├── eliminazione-account/page.tsx — PUBBLICA: come chiedere la cancellazione (richiesta da Google Play)
├── non-disponibile/page.tsx    — PUBBLICA: pagina di cortesia quando Supabase non risponde (riprova automatica + segnalazione)
├── robots.ts / sitemap.ts      — indicizzazione SEO del sito vetrina (Route Handler Metadata API)
├── login/page.tsx              — email/password + Google OAuth
├── mfa/page.tsx                — verifica in due passaggi TOTP (attivazione per admin + verifica codice)
├── auth/callback/route.ts      — callback OAuth Supabase
├── dashboard/
│   ├── layout.tsx              — sm:pl-56 pt-12 sm:pt-0 pb-20 sm:pb-0
│   ├── page.tsx                — riepilogo giornaliero (SERVER component)
│   ├── turni/
│   │   ├── page.tsx            — lista turni filtrata per mese (?mese=YYYY-MM | tutti) + export PDF mensile
│   │   ├── client.tsx          — MeseSelect (drop-down mese) + PdfTurniButton
│   │   └── nuovo/page.tsx      — form nuovo/modifica turno
│   ├── corse/
│   │   ├── page.tsx            — lista corse con badge pagamento
│   │   └── nuova/page.tsx      — form + Places Autocomplete
│   ├── fdse/                   — foglio di servizio elettronico NCC (lista, controllo su strada, nuovo, [id], [id]/modifica, vettore)
│   ├── cassa/page.tsx          — ledger saldo progressivo, filtro mese
│   ├── spese/page.tsx          — CRUD spese standalone
│   ├── carburante/page.tsx     — registro rifornimenti + targhe dinamiche
│   ├── stipendio/page.tsx      — calcolo busta paga + config salario
│   ├── report/
│   │   ├── page.tsx            — rapportino giornaliero + PDF download
│   │   └── pdf.tsx             — PDF component (esporta RapportinoDoc + Props)
│   ├── invia/page.tsx          — composizione email + allegati PDF
│   ├── account/                — "Il tuo account": email + richiesta di cancellazione (link da navbar)
│   ├── admin/cancellazioni/    — richieste di cancellazione da eseguire entro 30 giorni (admin + MFA)
│   └── whatsapp/
│       ├── page.tsx            — hub: webhook/callback URL, avvio flusso servizio, invio cliente/libero, storico
│       └── template/page.tsx   — CRUD template con placeholder {{chiave}}
├── fdse/verifica/[token]/     — PUBBLICA (token QR): vista in sola lettura per gli organi di controllo (+ /copia JSON)
└── api/
    ├── account/cancellazione/  — GET stato / POST richiesta ({conferma:"ELIMINA"}) / DELETE annulla — cookie o Bearer
    ├── admin/cancellazioni/[id] — POST esegue la cancellazione (admin + aal2, service role)
    ├── cron/pulizia-r2/        — GET da Vercel Cron (vercel.json, ogni notte): elimina file R2 non confermati da >24h
    ├── cron/salute-supabase/   — GET da Vercel Cron (ogni giorno): keep-alive anti-ibernazione + mail se Supabase non risponde
    ├── salute/segnala/         — POST pubblica: il client segnala Supabase giù; mail solo se il server conferma (max 1/30 min)
    ├── allegati/               — GET elenco (URL firmati) / POST conferma, upload/ (URL PUT firmato), [id] GET download / DELETE — cookie o Bearer
    ├── mobile/                 — Bearer (app Expo): servizio (stato + FDSE), fdse (stato foglio, partenza/arrivo), push-token
    ├── fdse/                   — POST crea foglio, PATCH [id] (bozza), POST [id]/azione, GET [id]/export, POST esibizione (token QR), GET esibizione/copia, POST malfunzionamenti
    ├── invia-email/route.ts    — POST Nodemailer Gmail SMTP
    └── whatsapp/
        ├── webhook/route.ts    — GET verifica Meta, POST eventi (bottoni/testo/ricevute stato)
        ├── invia/route.ts      — POST azioni: avvia_flusso_autista | messaggio_libero | usa_template
        ├── templates/route.ts  — GET/POST template (+ [id]/route.ts per PUT/DELETE)
        └── status/route.ts     — GET stato configurazione + callback URL

components/
├── navbar.tsx                  — sidebar desktop (11 voci) + bottom tabs mobile (scroll orizzontale)
├── place-autocomplete.tsx      — Google Places wrapper (lazy load)
├── allegati.tsx                — upload/anteprima allegati R2 (spese, carburante, corse, FDSE); Capacitor → scattaFoto()
└── ui/                         — shadcn components

lib/
├── site-config.ts               — dati pubblici del sito vetrina (nome, contatti, licenza NCC), letti da env var opzionali
├── supabase/
│   ├── client.ts               — createClient() per client components
│   └── server.ts               — createClient() per server components
├── pdf-allegati.tsx            — generatori PDF base64 (rapportino/stipendio/carburante)
├── email-content.ts            — generatori testo email per anteprima
├── allegati.ts / allegati-server.ts — validazione file, chiavi R2, verifica entità
├── r2.ts                       — URL presigned SigV4 (aws4fetch), HEAD/DELETE su R2
├── fdse-servizio.ts / fdse-servizio-server.ts — collegamento flusso servizio ↔ foglio FDSE
├── supabase/richiesta.ts       — utente da cookie o da Authorization: Bearer
├── whatsapp.ts                 — client Meta Cloud API (invio testo/bottoni/lista, firma webhook, placeholder)
└── utils.ts                    — cn(), isoDataLocale(), rangeMese()

types/index.ts                  — TipoPagamento, Corsa, Turno, Spesa, ConfigurazioneSalario, WhatsappTemplate, WhatsappLog
```

---

## Navbar

**Desktop sidebar** (9 voci, w-56, fissa a sinistra):
Home (primary), Turni (sky), Corse (emerald), Cassa (amber), Spese (rose), Carburante (orange), Stipendio (green), Report (violet), Invia (cyan)

**Mobile** (top bar logo + bottom tabs 5 voci):
Home, Corse, Cassa, Stipendio, Invia

**Active state**: `weight="fill"` sull'icona, sfondo `bg-sidebar-accent`, stripe `w-0.5 bg-primary` a sinistra (desktop) o top (mobile)

---

## PDF Generation

- `app/dashboard/report/pdf.tsx` — `RapportinoDoc` (esportato) per singolo giorno
- `lib/pdf-allegati.tsx` — funzioni async che fetchano dati da Supabase e restituiscono `{ filename, content: base64 }`:
  - `generaPDFRapportino(userId, dataInizio, dataFine)` — multi-pagina, un giorno per pagina
  - `generaPDFStipendio(userId, dataInizio, dataFine)` — riepilogo mensile
  - `generaPDFCarburante(userId, dataInizio, dataFine)` — tabella rifornimenti
  - `generaPDFTurni(userId, dataInizio, dataFine)` — registro turni del mese
- Stile PDF: sfondo bianco, accento `#0078d4`, font Helvetica

---

## Invio Email (Gmail SMTP)

- Route: `POST /api/invia-email`
- Body: `{ to, subject, body, attachments?: [{filename, content: base64}] }`
- Auth: verifica sessione Supabase + controlla env GMAIL_USER/GMAIL_APP_PASSWORD
- Ritorna 503 se Gmail non configurato (usato come health-check dal frontend)

**Setup App Password Gmail:**
1. myaccount.google.com → Sicurezza → Verifica in 2 passaggi (attivare)
2. Cerca "Password per le app" → Crea per "NoloTrack"
3. Copiare in `.env.local` senza spazi

---

## Google Places Autocomplete

- Componente: `components/place-autocomplete.tsx`
- Carica Google Maps JS API lazy (una sola volta per pagina)
- Restrizione: `componentRestrictions: { country: "it" }`
- Usato nei campi Origine e Destinazione di `/dashboard/corse/nuova`
- Fallback a input normale se API key non presente

---

## WhatsApp (Meta Cloud API) — SP7

**Flusso servizio → autista** (macchina a stati guidata da bottoni interattivi, id formato `step:<fase>:<corsaId>` / `pagamento:<tipo>:<corsaId>`):

```
da_iniziare --[▶️ Inizio corsa]--> in_corso --[🏁 Fine corsa]--> attesa_pagamento
  --[lista: Cash/Carta/Uber/Non incassato]--> pagato --[✅ Fine servizio]--> completato
```

- Ogni step aggiorna `corse.stato_servizio` (e `tipo_pagamento` alla scelta del pagamento) e logga in `whatsapp_log`.
- Al passaggio a `in_corso` e a `completato`, se `corse.cliente_tel` è valorizzato, viene inviato automaticamente un messaggio di cortesia al cliente.
- **FDSE**: dopo Inizio corsa / Fine corsa, se il foglio della corsa è pronto il bot chiede di condividere la posizione;
  il messaggio `location` (entro 3 min dal bottone) registra inizio / fine servizio con orario del server.

**Setup webhook Meta:**
1. Meta for Developers → app → WhatsApp → Configuration → Callback URL = `{NEXT_PUBLIC_APP_URL}/api/whatsapp/webhook`, Verify token = `META_WHATSAPP_VERIFY_TOKEN`
2. Iscriversi al campo webhook `messages`
3. Copiare Token e Phone Number ID da "API Setup" in `META_WHATSAPP_TOKEN` / `META_WHATSAPP_PHONE_NUMBER_ID`
4. `META_WHATSAPP_APP_SECRET` abilita la verifica della firma `X-Hub-Signature-256` (fortemente consigliato in produzione)

**Template locali** (non i template Meta ufficiali, che richiedono approvazione): CRUD in `/dashboard/whatsapp/template`, corpo con placeholder `{{chiave}}` sostituiti lato server prima dell'invio (`lib/whatsapp.ts` → `estraiPlaceholder` / `riempiPlaceholder`).

**Route API:**
- `GET/POST /api/whatsapp/webhook` — pubblica, usa `SUPABASE_SERVICE_ROLE_KEY` per scrivere (nessuna sessione utente)
- `POST /api/whatsapp/invia` — autenticata, azioni `avvia_flusso_autista` / `messaggio_libero` / `usa_template`
- `GET/POST /api/whatsapp/templates`, `PUT/DELETE /api/whatsapp/templates/[id]` — CRUD template, RLS per autista
- `GET /api/whatsapp/status` — configurazione + callback URL per la UI

---

## Sito vetrina pubblico

`/fdse/verifica/[token]` è pubblica ma accessibile solo con token valido (hash in DB, scadenza 15 min).

`/`, `/privacy`, `/termini`, `/eliminazione-account` (+ `/robots.txt`, `/sitemap.xml`) sono pubblici — `proxy.ts` li esclude esplicitamente dal redirect a `/login` (bypassano del tutto la sessione Supabase, per superficie d'attacco minima). Tutto il resto (incluso `/dashboard/**`) resta protetto come prima.

Obiettivo: dare a Meta/WhatsApp Business API un sito vetrina reale, statico, senza form né endpoint dinamici, che il crawler riesca a trovare e indicizzare (da qui `robots.ts`/`sitemap.ts` + meta tag canonical/OpenGraph in `app/page.tsx`) e che esponga i contenuti richiesti in fase di verifica business: nome attività, descrizione del servizio, contatti diretti (tel/email/WhatsApp via `tel:`/`mailto:`/`wa.me`, mai un form), privacy policy e termini di servizio.

- Nessun'iscrizione: le pagine pubbliche non hanno form né chiamate a Supabase — sono interamente server-rendered statiche (`○` in `next build`).
- Header di sicurezza globali (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`) impostati in `next.config.ts` per l'intera app.
- Contenuti (telefono, email, città, licenza NCC) centralizzati in `lib/site-config.ts`: i campi opzionali spariscono dalla UI finché la relativa env var non è impostata, per non pubblicare dati inventati.

---

## App mobile

Guscio nativo Capacitor (Android/iOS) che carica il deploy web esistente via
`server.url` — vedi [`docs/app-mobile.md`](docs/app-mobile.md) per
architettura, build locale e requisiti di pubblicazione sugli store.

**Push** (`POST /api/push/send`): invia su tutti i canali disponibili — web push (VAPID,
`push_subscriptions`), guscio Capacitor FCM/APNs (`lib/push-nativo.ts`, `push_tokens_nativi.app='capacitor'`)
e app Expo (`lib/push-expo.ts`, `app='expo'`). Risponde 503 solo se nessun canale è configurato
(niente VAPID, FCM, APNs e nessun device Expo registrato).

### App autista Expo (`mobile/`)

App nativa iOS/Android (Expo SDK 58, Expo Router, `src/app/`) per gli autisti:
servizi del giorno, flusso stato servizio, coda offline, Face ID, push Expo.
Progetto npm separato (`cd mobile && npm install`), escluso da tsconfig/eslint/Vercel della web app.
API dedicate con auth Bearer (`lib/supabase/bearer.ts`): `POST /api/mobile/servizio`
(macchina a stati in `lib/servizio.ts`, idempotente; con GPS aggiorna il foglio FDSE), `GET/POST /api/mobile/fdse`
(stato foglio, partenza/arrivo con km) e `POST/DELETE /api/mobile/push-token`. Foto della corsa su R2 tramite
`/api/allegati*` nella coda offline. Dipendenze Expo: `EXPO_OFFLINE=1 npx expo install <pkg>`.
Dettagli in [`mobile/README.md`](mobile/README.md).

## Errori Supabase transitori (52x, ibernazione)

`lib/salute-supabase.ts` (puro): `creaFetchConRiprova()` è passato come `global.fetch` ai client Supabase
(browser, server, proxy) e ripete con attese 1s/3s/6s gli errori Cloudflare/gateway — scritture solo per
521/523/525/526, dove la richiesta non è mai arrivata all'origine. Se anche l'ultimo tentativo fallisce il client
browser chiama `POST /api/salute/segnala`. `proxy.ts`: se `auth.getUser()` fallisce per Supabase giù
(`erroreServizioAuth`) manda a `/non-disponibile?next=…` invece che al login. Server: `lib/salute-supabase-server.ts`
(`verificaSupabase`, `inviaAlert` via Gmail SMTP verso `ALERT_EMAIL`/`GMAIL_USER`).

## Pattern da rispettare

**Date**: MAI `d.toISOString().split("T")[0]` per ottenere una data `YYYY-MM-DD` lato client —
converte in UTC e in Italia la mezzanotte locale diventa il giorno prima (bug "il 31 non conta").
Usare `isoDataLocale(d)` e `rangeMese("YYYY-MM")` da `lib/utils.ts`.

```tsx
// Link-button corretto (Button non ha asChild)
import { buttonVariants } from "@/components/ui/button";
<Link href="..." className={cn(buttonVariants({ size: "sm" }), "text-xs")}>...</Link>

// Supabase query che può fallire (tabella non ancora creata)
const [res] = await Promise.allSettled([supabase.from("tabella").select(...)]);
const data = res.status === "fulfilled" ? res.value.data ?? [] : [];

// Icona con sfondo colorato
<div className="w-9 h-9 rounded-xl flex items-center justify-center bg-amber-400/15 text-amber-400">
  <CurrencyEur size={18} weight="fill" />
</div>

// Server component con Phosphor
import { House } from "@phosphor-icons/react/dist/ssr";
```

---

## Qualità e CI

- `.github/workflows/ci.yml`: lint, `tsc`, `npm test`, `npm run test:sql` (tutti i `tests/sql/*.test.mjs`
  su PGlite via `tests/sql/run.mjs`), build, `npm audit --omit=dev --audit-level=high`
- `.github/dependabot.yml`: aggiornamenti settimanali npm, mensili GitHub Actions
- Nuove tabelle/policy: aggiungere una migrazione in `supabase/migrations/` e un test in `tests/sql/`

## Regole commit

- **NO Co-Authored-By** nei messaggi di commit
- Commit in italiano o inglese, concisi
- Non committare `.env.local`
