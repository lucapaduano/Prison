# Prison Manager (Android) — prototipo 0.1

Gioco gestionale offline in italiano, con visuale isometrica 2D. Include costruzione di celle, mensa, cortile, infermeria e blocco guardie; assunzioni, accoglienza detenuti, economia giornaliera e salvataggio locale.

## Creazione dell'APK

La GitHub Action in `.github/workflows` nella root del repository compila l'APK di debug su un runner Android-ready quando il progetto viene aggiornato o tramite avvio manuale.

1. Apri la scheda **Actions** del repository e seleziona **Build Android APK**.
2. Seleziona **Run workflow** per avviare manualmente la build, oppure attendi il completamento della build automatica.
3. Apri l'esecuzione completata e scarica l'artifact **PrisonManager-debug-apk**.
4. Estrai `app-debug.apk` e installalo su Android. Se richiesto, autorizza l'installazione da quella sorgente.

## Requisiti di build
- JDK 17
- Gradle 8.7
- Android Gradle Plugin 8.5.2
- Android SDK Platform 35

Il gioco non richiede account, rete o permessi internet durante l'esecuzione. I salvataggi restano nella memoria locale dell'app.
