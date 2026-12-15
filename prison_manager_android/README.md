# Prison Manager (Android) — prototipo 0.2

Gioco gestionale offline in italiano, con visuale isometrica 2D. Include costruzione di celle, mensa, cortile, infermeria e blocco guardie; assunzioni, accoglienza detenuti, economia giornaliera e salvataggio locale. Il menu **Personaggi** permette di gestire detenuti e guardie, fare colloqui, offrire assistenza medica e assegnare ai detenuti turni di manutenzione retribuiti.

## Creazione dell'APK

Il progetto include una GitHub Action che compila automaticamente l'APK di debug su un runner Android-ready.

1. Crea un repository GitHub e carica il contenuto di questa cartella.
2. Apri la scheda **Actions** del repository.
3. Avvia **Build Android APK** (oppure attendi il completamento del push su `main`).
4. Apri l'esecuzione completata e scarica l'artifact **PrisonManager-debug-apk**.
5. Estrai `app-debug.apk` e installalo su Android. Se richiesto, autorizza l'installazione da quella sorgente.

## Requisiti di build
- JDK 17
- Gradle 8.7
- Android Gradle Plugin 8.5.2
- Android SDK Platform 35

Il gioco non richiede account, rete o permessi internet durante l'esecuzione. I salvataggi restano nella memoria locale dell'app.
