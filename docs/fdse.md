# Foglio di Servizio Elettronico (FDSE) — modulo NoloTrack

Riferimenti normativi: art. 11 c. 4 L. 21/1992; **Decreto MIT–Interno 20 novembre 2026**
"Definizione delle specifiche del foglio di servizio elettronico per il servizio NCC"
(GU Serie generale n. 281 del 2/12/2026, cod. 26A06278), che sostituisce e abroga il
DM 226/2024; parere del Garante privacy del 23/09/2026 (doc. web 10302983) sullo schema.

Obbligo **solo elettronico sei mesi dopo l'entrata in vigore** (art. 8); fino ad allora
resta il foglio cartaceo. Il testo non indica la data di entrata in vigore: la stampa
parla dei primi di giugno 2027.

## Setup

1. Eseguire `supabase/migrations/20261202_fdse.sql` nel SQL Editor di Supabase.
   Se era stata eseguita la prima versione della migrazione (bozza del decreto), cancellare
   prima le tabelle `fdse_*`: la struttura dei fogli è cambiata.
2. Impostare su Vercel gli estremi delle certificazioni dell'applicativo (art. 5 c.2):
   - `FDSE_CERT_ISO27001` — es. `IT-12345 · Ente XYZ (acc. Accredia) · scad. 2029-06-30`
   - `FDSE_CERT_ISO25010` — es. `Q-678 · Ente XYZ · scad. 2028-01-31`

   Finché non ci sono entrambe, i fogli vengono generati ma riportano "certificazioni non
   indicate" e la lista mostra un avviso: senza certificazioni i fogli **non dimostrano
   l'adempimento** (art. 5 c.3).
3. `SUPABASE_SERVICE_ROLE_KEY` e `NEXT_PUBLIC_APP_URL` servono alla pagina pubblica di
   verifica (QR) e alla registrazione degli eventi di esibizione.
4. In app: **FDSE → Configura vettore** (autorizzazione, comune, RENT, rimessa).
5. Collegamento con WhatsApp/app: eseguire anche `supabase/migrations/20261208_fdse_servizio.sql`.
6. Conservazione (la decide il titolare, art. 6 c.3), ad esempio con pg_cron:
   `SELECT fdse_purga_dati_riservati(60);` e `SELECT fdse_purga_log_accessi(365);`

## Flusso

```
bozza ──Partenza──▶ partito ──Inizio servizio──▶ in_servizio ──Fine servizio──┬─(rientro)──▶ rientro ──Arrivo──▶ chiuso
  │   (rimessa/area o                (prelievo)                (pseudonimizza) │
  │    fine servizio prec.)                                                    └─(proseguo)─▶ chiuso
  └──Annulla──▶ annullato
```

- Ogni comando registra **orario del server** e **posizione GPS**; partenza e arrivo anche i km
  (la fine servizio facoltativamente).
- **A tempo**: un solo foglio fino all'ultimo spostamento per lo stesso cliente.
- **Arrivo solo sull'ultimo foglio** (art. 5 c.1 c): se dopo la fine servizio si parte per un
  altro servizio, il foglio rimasto "in rientro" si chiude da solo alla nuova partenza.
- Un solo foglio aperto per conducente.

## Collegamento con il flusso del servizio

Codice: `lib/fdse-servizio.ts` (regole pure, `pianoFdse()`), `lib/fdse-servizio-server.ts`
(`registraMomentoFdse()`), migrazione `supabase/migrations/20261208_fdse_servizio.sql`.
Riusa le RPC esistenti: nessuna logica FDSE duplicata.

| Gesto dell'autista | Momento sul foglio |
|---|---|
| App: **Registra partenza** (km, targa) | crea il foglio dalla corsa se manca → `fdse_partenza` |
| **▶️ Inizio corsa** (WhatsApp / app) | `fdse_inizio_servizio`; dall'app, con i km compilati e foglio assente o in bozza, anche creazione + partenza |
| **🏁 Fine corsa** (WhatsApp / app) | `fdse_fine_servizio` con `p_rientro = true` → foglio **in rientro**, dati pseudonimizzati |
| App: **Arrivo in rimessa** (km) | `fdse_arrivo` (solo sull'ultimo foglio); altrimenti il foglio si chiude alla partenza successiva |

- **Luoghi**: GPS del telefono (app) o **posizione condivisa** su WhatsApp. Il click su un
  bottone non porta la posizione: il bot chiede di inviarla e il momento si registra quando
  arriva il messaggio di tipo `location` (entro 3 minuti dal bottone).
- **Orari**: sempre quelli del server. Se il gesto arriva oltre `RITARDO_MAX_MS` (3 min, es.
  coda offline dell'app) il momento **non** si registra con un orario falso: l'app documenta
  il malfunzionamento in `fdse_malfunzionamenti` e l'autista usa il cartaceo.
- **Idempotenza**: `pianoFdse()` non ripete momenti già registrati (retry della coda, app +
  WhatsApp sullo stesso servizio); le RPC rifiutano comunque transizioni non valide.
- **Webhook WhatsApp**: scrive con la service role, quindi `auth.uid()` è NULL;
  `fdse_azione_per_autista()` (solo `service_role`) imposta l'identità del conducente per la
  sola transazione e richiama le RPC, così `autore_id` resta il conducente.
- **Robustezza**: senza tabelle FDSE, senza vettore configurato o con errori, il flusso del
  servizio (stato corsa, pagamento, messaggi al cliente) prosegue; l'esito FDSE è restituito a
  parte (`fdse` nella risposta di `/api/mobile/servizio`) o inviato come messaggio WhatsApp.
- Il foglio creato in automatico prende targa dall'ultimo foglio o dal registro targhe,
  conducente da `autisti.nome`, luogo/ora previsti, destinazione, utente e committente dalla
  corsa; `partenza_tipo` è `servizio_precedente` se c'è un foglio in rientro, altrimenti `rimessa`.
- Gli allegati (foto check-in/out, documenti) si collegano al foglio con `entita = 'fdse'`
  (vedi [`allegati.md`](allegati.md)).

## Decreto → implementazione

| Requisito | Dove |
|---|---|
| art. 1, 3 c.1 — dati: targa, conducente, data/luogo/km di partenza e arrivo, orari inizio/fine servizio, destinazione, utente | colonne di `fdse_fogli`; quattro momenti `partenza_*`, `inizio_*`, `fine_*`, `arrivo_*` |
| art. 3 c.2 — pseudonimizzazione senza ritardo a fine servizio di **targa, conducente e utente** | `fdse_pseudonimizza_interno` (chiamata da `fdse_fine_servizio` e `fdse_annulla`); chiaro in `fdse_dati_riservati` |
| art. 3 c.2 — consultazione completa in chiaro per gli organi di controllo | pagina `/fdse/verifica/[token]`, copia JSON, vista `/dashboard/fdse/controllo` (`conDatiInChiaro`) |
| art. 3 c.4 — servizio a tempo / a viaggio | `tipo_servizio` |
| art. 4 c.1 a — cifratura in transito e a riposo | HTTPS (Vercel) + cifratura a riposo di Supabase (AES-256) |
| art. 4 c.1 b — accessi, minimo privilegio | Supabase Auth + RLS per `autista_id`; funzioni interne revocate a `authenticated` |
| art. 4 c.1 c — integrità, rilevazione manomissioni | trigger di immutabilità + catena SHA-256 + `fdse_verifica_catena()` + sigillo `hash_chiusura` |
| art. 4 c.1 d — log inalterabile di **accessi** e operazioni | `fdse_eventi` (operazioni) + `fdse_accessi` (letture: lista, dettaglio, export, controllo, copia, QR) |
| art. 4 c.1 f — minimizzazione | nel registro eventi nessun dato personale né pseudonimo; campi personali modificati → `fdse_storico_riservato` |
| art. 5 c.1 a-b — codice automatico, un foglio per servizio e per vettore | trigger `fdse_fogli_before_insert` (`FDSE-AAAA-XXXXXXXXXX`) |
| art. 5 c.1 c-d — generato prima della partenza, comandi dedicati | stati e RPC `fdse_partenza` / `fdse_inizio_servizio` / `fdse_fine_servizio` / `fdse_arrivo` |
| art. 5 c.1 e, i, m — modifiche tracciate, dati originari conservati, versioni | evento `modifica` con `{da, a}`; nessuna modifica dopo la partenza; DELETE vietato |
| art. 5 c.1 f — marca temporale **o meccanismo equivalente** | orario del server + registro append-only con catena di hash + sigillo |
| art. 5 c.1 g — identificabilità del compilatore | `creato_da`, `autore_id` su ogni evento |
| art. 5 c.1 l — leggibile ed esportabile in formati aperti | `/api/fdse/[id]/export?formato=json\|csv` (`fdse-export/1`) |
| art. 5 c.1 n — fogli dall'ultima partenza dalla rimessa subito consultabili e trasmissibili | `fogliDaEsibire()` (rimessa o area) |
| art. 5 c.1 o — malfunzionamento documentato automaticamente, poi cartaceo | `lib/fdse-guasti.ts` (`fetchFdse`) → `fdse_malfunzionamenti`; avviso in app |
| art. 5 c.2-3 — estremi delle certificazioni su ogni foglio | `FDSE_CERT_ISO27001` + `FDSE_CERT_ISO25010` → `certificazione_rif` |
| art. 6 c.1 a — consultazione sul dispositivo + invio contestuale di copia | `/dashboard/fdse/controllo` + **Invia copia** (file JSON via condivisione del telefono) |
| art. 6 c.1 b — QR code per estrarre copia digitale | **QR controllo** → `/fdse/verifica/[token]` (+ `/copia`) |
| art. 6 c.2 — accesso gratuito per controlli successivi (polizia stradale, ente che ha rilasciato l'autorizzazione) | **procedura**: il titolare risponde con l'export JSON/CSV dei fogli richiesti |
| art. 6 c.3 — conservazione per il tempo strettamente necessario | `fdse_purga_dati_riservati`, `fdse_purga_log_accessi` |
| art. 7 — titolare = vettore; fornitore = responsabile ex art. 28 GDPR | **contrattuale** (DPA tra cooperativa/vettore e fornitore di NoloTrack) |

## Cosa il codice non copre (organizzativo o da fare)

- **Certificazioni** ISO/IEC 27001 (sistema di gestione dell'organizzazione che sviluppa e
  gestisce NoloTrack) e ISO/IEC 25010 (qualità del prodotto): non sono codice, vanno ottenute
  da un ente di certificazione. Vedi sotto.
- **Accessi amministrativi rafforzati** (art. 4 c.1 b): attivare MFA (TOTP) di Supabase per
  gli account admin — non ancora implementato nell'app.
- **Backup verificabili** (art. 4 c.1 e): i backup giornalieri di Supabase richiedono il piano
  Pro; serve una prova di ripristino periodica documentata.
- **Gestione vulnerabilità e incidenti** (art. 4 c.1 h-i): procedure dell'ISMS (Dependabot/
  `npm audit`, aggiornamenti, registro incidenti, notifica data breach 72h).
- **Accesso per controlli successivi** di enti territoriali e polizia: oggi via export del
  titolare; un portale dedicato è fuori scope finché il Ministero non fissa modalità.
- **Esclusione art. 2 c.4** (veicoli NCC autorizzati alla sosta negli stalli taxi, nei soli
  comuni che lo autorizzano): non gestita nel software, decide il vettore.
- Km da strumentazione di bordo (`km_fonte = 'telematica'`): previsto ma non integrato. Il
  decreto **non** lo richiede: l'acquisizione automatica riguarda luoghi e orari.

## Certificazioni richieste dal decreto

Art. 1 lett. a: gli applicativi rispettano i requisiti di qualità del software **ISO/IEC 25010**
e operano in un sistema di gestione della sicurezza delle informazioni certificato
**UNI CEI ISO/IEC 27001**, o standard equivalenti. Il decreto non cita il CAD né indica
l'ente certificatore.

## Test

- `npm test` — logica pura (`tests/unit/fdse.test.ts`)
- `npm run test:sql` — migrazione su Postgres in-process (PGlite): RLS, immutabilità, quattro
  momenti, pseudonimizzazione, catena di hash, log accessi, malfunzionamenti, conservazione.
