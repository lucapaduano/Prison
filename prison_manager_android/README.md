# Prison Manager (Android) — prototipo 0.8

Gioco gestionale offline in italiano, con visuale isometrica 3D disegnata su canvas, edifici volumetrici, recinzione e personaggi animati. Ruota la visuale con il pulsante dedicato o con `R`, regola lo zoom con i pulsanti o con `+`/`-` e scegli la velocità con i controlli `-`/`+` nella barra in alto. Tocca una casella per costruire.

Ogni giornata dura 60 secondi a velocità 1×. Personaggi, pause e servizi seguono le velocità 0,5×, 1×, 2× e 4×. Quando hanno bisogno, detenuti e guardie si muovono verso pasti, cure, docce o riposo; pasti (€35) e cure (€100) vengono applicati e addebitati solo all'arrivo. Dal menu Personaggi puoi controllare i bisogni, intervenire manualmente, assegnare detenuti all'officina e mettere le guardie in servizio o fuori turno. La Biblioteca migliora ogni giorno l'umore; il Centro formazione aumenta i ricavi dei lavoratori idonei da €15 a €20. Le guardie fuori turno recuperano energia ma non contribuiscono alla sicurezza.

I detenuti passeggiano vicino al cortile accessibile, o alle celle se non c'è un cortile; i lavoratori raggiungono l'officina. Le guardie seguono un percorso di pattuglia oppure si fermano presso il blocco guardie fuori turno. I percorsi evitano gli edifici: un servizio isolato senza un accesso raggiungibile non è disponibile.

Il menu **Obiettivi** mostra il livello, l'esperienza e tre incarichi alla volta. Completandoli ottieni premi e nuovi obiettivi: i livelli continuano senza un traguardo finale, con nuove varianti di incarichi. Biblioteca e Centro formazione si sbloccano ai livelli 3 e 5; docce e officina restano legate alla fama. Ogni livello aumenta di €5 il sussidio giornaliero per detenuto. La mappa resta di 9×9 celle.

Nel menu pausa puoi attivare la nuova melodia originale generata offline, disattivata inizialmente, e regolarne il volume. Anche i tasti fisici controllano il volume multimediale. Il suono si interrompe quando l'app passa in secondo piano e può essere riattivato dal menu.

La **Situazione** apre una finestra separata con cassa, detenuti, guardie, fama e bilancio giornaliero previsto, esclusi eventi imprevisti e azioni dei personaggi. Il pulsante SALVA è stato rimosso dal footer perché il salvataggio è già disponibile nel menu pausa. Ogni detenuto produce ora €65 al giorno, a fronte di €12 di spese giornaliere. Costruisci celle, mensa, cortile e infermeria; aumenta la fama per sbloccare docce e officina.

Per consentire gli aggiornamenti degli APK prodotti da GitHub Actions, genera un keystore di test con alias `prisonmanager-test` usando `keytool -genkeypair -keystore prisonmanager-test.keystore -alias prisonmanager-test -keyalg RSA -keysize 2048 -validity 10000`, poi codificalo in Base64 (`base64 -w 0 prisonmanager-test.keystore` su Linux). Aggiungi il risultato e la password scelta come secrets `ANDROID_SIGNING_KEY_BASE64` e `ANDROID_SIGNING_KEY_PASSWORD` in **Settings → Secrets and variables → Actions**. La password deve essere la stessa per keystore e chiave; non aggiungere il keystore al repository. Senza entrambi i secrets la build usa la firma debug temporanea del runner e Android richiederà di disinstallare la vecchia app prima di installare un nuovo APK.

## Creazione dell'APK

Il progetto include una GitHub Action che compila automaticamente l'APK di debug su un runner Android-ready.

Per provare subito la versione aggiornata, scarica [Prison Manager v0.8.0 APK](https://raw.githubusercontent.com/lucapaduano/Prison/copilot/prison-manager-v0.8/prison_manager_android/downloads/PrisonManager-v0.8.0.apk). Su Android potrebbe essere necessario autorizzare l'installazione da questa sorgente.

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
