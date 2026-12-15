# Prison Manager (Android) — prototipo 0.3

Gioco gestionale offline in italiano, con visuale isometrica 2D. Include detenuti e guardie visibili che si muovono, un menu di pausa, bisogni individuali, dialoghi, assistenza medica e turni di lavoro. Costruisci celle, mensa, cortile e infermeria; aumenta la fama per sbloccare docce e officina. I progressi e i personaggi vengono salvati localmente.

## Creazione dell'APK

Il progetto include una GitHub Action che compila automaticamente l'APK di debug su un runner Android-ready.

Per provare subito la versione corrente, scarica [Prison Manager v0.3 APK](https://raw.githubusercontent.com/lucapaduano/Prison/sturdy-sniffle/prison_manager_android/downloads/PrisonManager-v0.3.apk). Su Android potrebbe essere necessario autorizzare l'installazione da questa sorgente.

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
