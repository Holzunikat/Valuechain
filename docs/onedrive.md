# Datenspeicherung in OneDrive (Render Free)

Render Free hat keine persistente Disk: Bei Neustart, Redeploy oder Einschlafen (nach 15 Minuten ohne Zugriff) gehen lokale Dateien verloren. Valuechain hält deshalb die SQLite-Datenbank in einem OneDrive-for-Business-Ordner:

- **Start:** `valuechain.sqlite` wird aus OneDrive geladen, erst danach wird die Datenbank geöffnet und migriert. Ist OneDrive nicht erreichbar, startet die App **nicht** (sonst könnte eine leere Datenbank die echten Daten überschreiben). Fehlt die Datei, wird eine neue Datenbank angelegt und sofort hochgeladen.
- **Laufender Betrieb:** Änderungen werden spätestens rund 30 Sekunden später als konsistenter Snapshot hochgeladen.
- **Herunterfahren** (Redeploy, Einschlafen): ausstehende Änderungen werden vorher noch hochgeladen.
- **Tägliche Kopie:** beim ersten Upload eines Tages zusätzlich unter `sicherungen/valuechain-JJJJ-MM-TT.sqlite`. Alte Kopien bei Bedarf in OneDrive von Hand löschen.
- **Konflikte:** Jeder Upload prüft den eTag. Hat eine andere Instanz die Datei inzwischen geändert (kurze Überlappung beim Deploy), wird deren Fassung unter `konflikte/` gesichert und dann überschrieben.
- **Health-Check** `/api/health` zeigt unter `sync` an, ob der letzte Upload geklappt hat (`ok`), ob Änderungen ausstehen (`pending`) und wann zuletzt gesichert wurde.

Grenzen: Änderungen der letzten Sekunden vor einem Absturz können verloren gehen. Es darf immer nur **eine** Instanz laufen. Die Datei in OneDrive nicht bearbeiten, solange der Dienst läuft.

Ordnerstruktur im OneDrive des Benutzers `ONEDRIVE_USER`:

```
Valuechain/
  valuechain.sqlite          ← maßgebliche Datenbank
  sicherungen/               ← eine Kopie pro Tag
  konflikte/                 ← nur nach einem Konflikt
```

## Einrichtung in Microsoft Entra

1. [entra.microsoft.com](https://entra.microsoft.com) als Administrator öffnen.
2. **Identität → Anwendungen → App-Registrierungen → Neue Registrierung**: Name `Valuechain`, *Nur Konten in diesem Organisationsverzeichnis*, keine Umleitungs-URI.
3. Auf der Übersicht **Anwendungs-ID (Client)** und **Verzeichnis-ID (Mandant)** notieren.
4. **API-Berechtigungen → Berechtigung hinzufügen → Microsoft Graph → Anwendungsberechtigungen → `Files.ReadWrite.All`**, danach **Administratorzustimmung erteilen**.
5. **Zertifikate & Geheimnisse → Neuer geheimer Clientschlüssel** (24 Monate). Den **Wert** kopieren und nur in Render eintragen. Ablaufdatum notieren und vorher einen neuen Schlüssel anlegen.

Hinweis: `Files.ReadWrite.All` als Anwendungsberechtigung gilt für alle OneDrives des Mandanten. Der Schlüssel gehört deshalb ausschließlich in die Render-Umgebungsvariablen.

## Umgebungsvariablen

| Variable | Beschreibung |
|---|---|
| `ONEDRIVE_TENANT_ID` | Verzeichnis-ID (Mandant) |
| `ONEDRIVE_CLIENT_ID` | Anwendungs-ID (Client) |
| `ONEDRIVE_CLIENT_SECRET` | Wert des geheimen Clientschlüssels |
| `ONEDRIVE_USER` | E-Mail-Adresse (UPN) des Benutzers, in dessen OneDrive gespeichert wird |
| `ONEDRIVE_FOLDER` | Ordner im OneDrive, Standard `Valuechain` |

Sind alle vier Pflichtwerte leer, läuft die App ohne OneDrive (lokale Entwicklung, Render mit Disk). Ist nur ein Teil gesetzt, startet sie nicht.

## Wiederherstellen einer Sicherung

1. Render-Dienst über **Suspend** anhalten.
2. In OneDrive `Valuechain/valuechain.sqlite` durch die gewünschte Datei aus `sicherungen/` ersetzen (gleicher Name).
3. Dienst mit **Resume** wieder starten. Er lädt die Datei beim Start.

## Wechsel von Render Starter mit Disk

Vor der Umstellung in der App die Datenbank herunterladen (*Einstellungen → Import, Export & Sicherung*), als `Valuechain/valuechain.sqlite` in OneDrive ablegen und erst dann auf Free umstellen.
