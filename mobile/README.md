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
| Dettaglio servizio | `src/app/corsa/[id].tsx` | Flusso Inizio corsa → Fine corsa → Pagamento → Fine servizio, navigatore, chiama/WhatsApp cliente |
| Nuova corsa | `src/app/nuova-corsa.tsx` | Inserimento rapido, funziona offline |
| Impostazioni | `src/app/impostazioni.tsx` | Face ID/impronta, stato sincronizzazione, errori, logout |

**Offline-first** (`src/lib/coda.ts`): ogni modifica aggiorna subito la cache
locale e va in una coda persistente; la coda si svuota da sola quando torna la
rete. Le azioni del servizio passano da `POST /api/mobile/servizio` della web
app, che è idempotente (un retry non fa danni) e invia gli stessi messaggi
WhatsApp di cortesia al cliente del bot. Le nuove corse hanno l'id generato sul
telefono, quindi anche il loro invio è idempotente.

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
1. Eseguire `supabase/migrations/20261202_push_nativi.sql`.
2. Deploy della web app con le route `/api/mobile/*`.
3. Variabili `EXPO_PUBLIC_*` anche su EAS: `npx eas-cli@latest env:create` (oppure in `eas.json`), perché `.env` non viene caricato nelle build cloud.

## Sviluppo

L'app usa moduli nativi (notifiche, biometria, SQLite): serve una **development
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
- Bundle id: `com.nolotrack.autista` (diverso dal guscio Capacitor `com.nolotrack.app`, così possono convivere sullo stesso telefono).
- Store: account Apple Developer come organizzazione (D-U-N-S della SAS), privacy policy già su `/privacy`, cancellazione account da offrire in app prima della submission su App Store.

## Prossimi passi

- Foto check-in/out veicolo e scontrini con upload su Cloudflare R2 (URL firmati).
- Foglio di servizio elettronico (FDSE) dal dettaglio servizio.
- Cancellazione account in-app (obbligatoria per App Store).
- Indirizzi con Places Autocomplete anche nella nuova corsa.
