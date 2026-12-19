# Prison Manager (Android) — prototipo 0.3

Gioco gestionale offline in italiano, con visuale isometrica 3D disegnata su canvas, edifici volumetrici, recinzione e personaggi animati. Include bisogni individuali, dialoghi, assistenza medica e turni di lavoro. Dal menu pausa puoi salvare, gestire i personaggi o ricominciare la partita dopo una conferma. Costruisci celle, mensa, cortile e infermeria; aumenta la fama per sbloccare docce e officina. I progressi e i personaggi vengono salvati localmente.

Per consentire gli aggiornamenti degli APK prodotti da GitHub Actions, genera un keystore di test con alias `prisonmanager-test` usando `keytool -genkeypair -keystore prisonmanager-test.keystore -alias prisonmanager-test -keyalg RSA -keysize 2048 -validity 10000`, poi codificalo in Base64 (`base64 -w 0 prisonmanager-test.keystore` su Linux). Aggiungi il risultato e la password scelta come secrets `ANDROID_SIGNING_KEY_BASE64` e `ANDROID_SIGNING_KEY_PASSWORD` in **Settings → Secrets and variables → Actions**. La password deve essere la stessa per keystore e chiave; non aggiungere il keystore al repository. Senza entrambi i secrets la build usa la firma debug temporanea del runner e Android richiederà di disinstallare la vecchia app prima di installare un nuovo APK.

## Creazione dell'APK

Il progetto include una GitHub Action che compila automaticamente l'APK di debug su un runner Android-ready.

Per provare subito la versione aggiornata, scarica [Prison Manager 3D APK](https://raw.githubusercontent.com/lucapaduano/Prison/copilot/prison-3d-graphics-restart/prison_manager_android/downloads/PrisonManager-3D-latest.apk). Su Android potrebbe essere necessario autorizzare l'installazione da questa sorgente.

1. Crea un repository GitHub e carica il contenuto di questa cartella.
2. Apri la scheda **Actions** del repository.
3. Avvia **Build Android APK** (oppure attendi un push con modifiche al progetto Android).
4. Apri l'esecuzione completata e scarica l'artifact **PrisonManager-debug-apk**.
5. Estrai `app-debug.apk` e installalo su Android. Se richiesto, autorizza l'installazione da quella sorgente.

## Requisiti di build
- JDK 17
- Gradle 8.7
- Android Gradle Plugin 8.5.2
- Android SDK Platform 35

Il gioco non richiede account, rete o permessi internet durante l'esecuzione. I salvataggi restano nella memoria locale dell'app.
