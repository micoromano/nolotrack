# NoloTrack Autista (Expo)

App nativa iOS + Android per gli autisti NCC. Un solo codice per entrambe le
piattaforme (Expo SDK 58 + Expo Router), stesso progetto Supabase della web
app. È l'app da pubblicare sugli store; il guscio Capacitor (`android/`, `ios/`
nella root) resta per l'uso interno.

## Cosa fa

| Schermata | File | Funzione |
|---|---|---|
| Login | `src/app/login.tsx` | Email/password Supabase (stesse credenziali del web) |
| Servizi | `src/app/index.tsx` | Corse del giorno, navigazione tra giorni, totale, pull-to-refresh |
| Dettaglio servizio | `src/app/corsa/[id].tsx` | Flusso Inizio corsa → Fine corsa → Pagamento → Fine servizio, navigatore, chiama/WhatsApp cliente, foglio di servizio (FDSE), foto |
| Nuova corsa | `src/app/nuova-corsa.tsx` | Inserimento rapido, funziona offline |
| Elimina account | `src/app/elimina-account.tsx` | Richiesta di cancellazione (obbligatoria per App Store e Play), annullabile |
| Impostazioni | `src/app/impostazioni.tsx` | Face ID/impronta, stato sincronizzazione, errori, logout |

**Offline-first** (`src/lib/coda.ts`): ogni modifica aggiorna subito la cache
locale e va in una coda persistente; la coda si svuota da sola quando torna la
rete. Le azioni del servizio passano da `POST /api/mobile/servizio` della web
app, che è idempotente (un retry non fa danni) e invia gli stessi messaggi
WhatsApp di cortesia al cliente del bot. Le nuove corse hanno l'id generato sul
telefono, quindi anche il loro invio è idempotente.

**Foglio di servizio elettronico (FDSE)** (`src/components/foglio-servizio.tsx`,
`src/lib/fdse.ts`, `src/lib/posizione.ts`): il dettaglio servizio mostra stato e
orari del foglio della corsa (`GET /api/mobile/fdse`).
- **Partenza** (dalla rimessa o dal servizio precedente): km + targa, GPS, solo
  online → `POST /api/mobile/fdse` (crea il foglio dalla corsa se manca).
- **Inizio corsa / Fine corsa**: l'app rileva il GPS e lo mette nella coda
  insieme all'istante del gesto; il server registra *inizio servizio* / *fine
  servizio* (orario del server, pseudonimizzazione a fine servizio). Se mancano
  foglio e partenza e i km sono compilati, l'Inizio corsa crea il foglio e
  registra partenza + inizio insieme.
- Dopo la fine servizio il foglio resta **in rientro**: sull'ultimo servizio
  prima di tornare in rimessa si registra l'**Arrivo** con i km; altrimenti si
  chiude da solo alla partenza successiva.
- Se la coda arriva al server più di 3 minuti dopo il gesto (telefono offline),
  il momento **non** viene scritto con un orario sbagliato: il server documenta
  il malfunzionamento (`fdse_malfunzionamenti`) e l'app avvisa di usare il cartaceo.
- Se il modulo FDSE non è attivo sul server (tabelle assenti) la card non compare
  e il flusso del servizio funziona come prima.

**Foto** (`src/components/foto-corsa.tsx`, `src/lib/allegati.ts`):
`expo-image-picker` (fotocamera o galleria) → copia nella cartella documenti →
coda offline → URL firmato R2 (`POST /api/allegati/upload`) → `PUT` del file
(`expo-file-system` `File.upload`) → conferma (`POST /api/allegati`). Le foto in
attesa si vedono subito (semitrasparenti) e non bloccano le altre azioni della
coda; se R2 non è configurato restano sul telefono finché non lo è.

**Push**: Expo push token salvato in `push_tokens_nativi` (app = `expo`).
`/api/push/send` invia anche all'app; con `corsaId` nel payload il tap apre il
dettaglio del servizio.

## Setup

```bash
cd mobile
npm install
cp .env.example .env          # URL/anon key Supabase + URL del deploy web
npx eas-cli@latest login
npx eas-cli@latest init       # crea il progetto EAS e scrive projectId in app.json
```

Lato web/Supabase (una volta):
1. Eseguire `supabase/migrations/20261202_push_nativi.sql` e, per FDSE e foto,
   `20261202_fdse.sql`, `20261208_fdse_servizio.sql`, `20261208_allegati.sql`.
2. Deploy della web app con le route `/api/mobile/*`.
3. Variabili `EXPO_PUBLIC_*` per le build cloud (dove `.env` non viene caricato): sono già nel profilo `base` di `eas.json` (produzione: `www.nolotrack.it` e il progetto Supabase; la chiave anon è pubblica). Per un altro ambiente: profilo dedicato o `npx eas-cli@latest env:create`.

## Sviluppo

L'app usa moduli nativi (notifiche, biometria, SQLite, posizione, fotocamera): serve una **development
build**, Expo Go non basta.

```bash
npm run build:dev                      # build di sviluppo su EAS (installa sul telefono)
npx expo start --dev-client            # poi avvia il bundler
npm run typecheck && npm run lint      # prima di ogni commit
```

## Pubblicazione

```bash
npm run build:preview     # APK/IPA interni (TestFlight / link di installazione)
npm run build:prod        # build per gli store
npx eas-cli@latest submit --platform ios|android
```

- Credenziali push: `npx eas-cli@latest credentials` (chiave APNs e FCM v1 caricate su EAS).
- Firebase Android: `npx eas-cli@latest env:create --type file --name GOOGLE_SERVICES_JSON --value ./google-services.json`
  (letto da `app.config.ts`; il file non va committato). In locale: `GOOGLE_SERVICES_JSON=./google-services.json`.
- Cancellazione account: in App Store Connect e Play Console indicare `https://nolotrack.it/eliminazione-account`.
- Permessi dichiarati in `app.json`: posizione "in uso" (luoghi del foglio FDSE), fotocamera e foto (allegati). Nessuna localizzazione in background.
- Bundle id: `com.nolotrack.autista` (diverso dal guscio Capacitor `com.nolotrack.app`, così possono convivere sullo stesso telefono).
- Store: account Apple Developer come organizzazione (D-U-N-S della SAS), privacy policy già su `/privacy`, cancellazione account da offrire in app prima della submission su App Store.

## Prossimi passi

- Esibizione del foglio agli organi di controllo (QR) direttamente dall'app (oggi dal web).
- Indirizzi con Places Autocomplete anche nella nuova corsa.
