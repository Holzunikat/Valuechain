# Datenspeicherung in Backblaze B2 (Render Free)

Render Free hat keine persistente Disk: Bei Neustart, Redeploy oder Einschlafen (nach 15 Minuten ohne Zugriff) gehen lokale Dateien verloren. Valuechain hält die SQLite-Datenbank deshalb in einem S3-kompatiblen Objektspeicher. Empfohlen ist **Backblaze B2** (10 GB kostenlos). Cloudflare R2 oder AWS S3 funktionieren genauso.

Ablauf (gleich wie bei OneDrive, Code in `server/src/services/dbSync.ts` und `s3.ts`):

- **Start:** `valuechain.sqlite` wird aus dem Bucket geladen, erst danach wird die Datenbank geöffnet und migriert. Ist der Speicher nicht erreichbar (falscher Schlüssel, Bucket fehlt), startet die App **nicht**, damit keine leere Datenbank die echten Daten überschreibt. Fehlt nur die Datei, wird eine neue Datenbank angelegt und sofort hochgeladen.
- **Laufender Betrieb:** Änderungen werden spätestens rund 30 Sekunden später als konsistenter Snapshot hochgeladen.
- **Herunterfahren** (Redeploy, Einschlafen): ausstehende Änderungen werden vorher noch hochgeladen.
- **Tägliche Kopie** unter `sicherungen/valuechain-JJJJ-MM-TT.sqlite`.
- **Konflikte:** Vor jedem Upload wird der eTag geprüft. Hat eine andere Instanz die Datei inzwischen geändert (kurze Überlappung beim Deploy), wird deren Fassung unter `konflikte/` gesichert.
- **Health-Check** `/api/health` zeigt unter `sync`, ob der letzte Upload geklappt hat.

Es darf immer nur **eine** Instanz laufen.

Ordnerstruktur im Bucket:

```
valuechain/                  ← S3_PREFIX
  valuechain.sqlite          ← maßgebliche Datenbank
  sicherungen/               ← eine Kopie pro Tag
  konflikte/                 ← nur nach einem Konflikt
```

## Einrichtung bei Backblaze B2

1. Auf [backblaze.com](https://www.backblaze.com/sign-up/cloud-storage) ein Konto für **B2 Cloud Storage** anlegen. Bei der Registrierung als Region **EU Central** wählen (Daten in der EU).
2. **Buckets → Create a Bucket**
   - Name: eindeutig, z. B. `valuechain-holzunikat-2026` (nur Kleinbuchstaben, Ziffern, Bindestriche)
   - Files in Bucket are: **Private**
   - Default Encryption: **Enable**
   - Object Lock: **Disable**
3. Beim Bucket auf **Lifecycle Settings** klicken und **Keep only the last version of the file** wählen. Sonst behält B2 jede hochgeladene Fassung und der Gratis-Speicher füllt sich. Für Sicherungen sorgen die täglichen Kopien unter `sicherungen/`.
4. Den **Endpoint** des Buckets notieren, z. B. `s3.eu-central-003.backblazeb2.com`.
5. **Application Keys → Add a New Application Key**
   - Name: `valuechain`
   - Allow access to Bucket(s): **nur den eben angelegten Bucket**
   - Type of Access: **Read and Write**
   - Danach **keyID** und **applicationKey** kopieren. Der applicationKey wird nur einmal angezeigt.

## Umgebungsvariablen (Render)

| Variable | Beschreibung |
|---|---|
| `S3_ENDPOINT` | Endpoint des Buckets, z. B. `s3.eu-central-003.backblazeb2.com` |
| `S3_BUCKET` | Name des Buckets |
| `S3_ACCESS_KEY_ID` | keyID des Application Keys |
| `S3_SECRET_ACCESS_KEY` | applicationKey (geheim, nur in Render eintragen) |
| `S3_REGION` | optional, wird aus dem Endpoint abgeleitet (`eu-central-003`); bei Cloudflare R2 `auto` |
| `S3_PREFIX` | optional, Ordner im Bucket, Standard `valuechain` |

Die vier Pflichtwerte gehören zusammen: Ist nur ein Teil gesetzt, startet die App nicht. `S3_*` und `ONEDRIVE_*` dürfen nicht gleichzeitig gesetzt sein.

## Wiederherstellen einer Sicherung

1. Render-Dienst über **Suspend** anhalten.
2. Im Bucket (B2: *Browse Files*) die gewünschte Datei aus `valuechain/sicherungen/` herunterladen und als `valuechain/valuechain.sqlite` wieder hochladen.
3. Dienst mit **Resume** wieder starten. Er lädt die Datei beim Start.

## Typische Fehlermeldungen im Render-Log

| Meldung | Ursache |
|---|---|
| `HTTP 403, InvalidAccessKeyId` | keyID falsch, oder es wurde der Master Application Key verwendet (geht mit der S3-API nicht) |
| `HTTP 403, SignatureDoesNotMatch` | applicationKey falsch kopiert (oder keyID und applicationKey vertauscht) |
| `HTTP 403, AccessDenied` | der Application Key hat keinen Zugriff auf diesen Bucket oder nur Lesezugriff |
| `Bucket „…“ existiert nicht` | `S3_BUCKET` falsch geschrieben oder Endpoint einer anderen Region |
| `nur teilweise konfiguriert` | eine der vier `S3_*`-Variablen fehlt |
| `Bitte nur einen Datenspeicher konfigurieren` | die alten `ONEDRIVE_*`-Variablen in Render löschen |
