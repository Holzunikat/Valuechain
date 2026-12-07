# Sicherung und Wiederherstellung

Die Server-Datenbank ist die maßgebliche Datenquelle. Browser-Speicher wird nur für Oberflächeneinstellungen und Entwürfe zur Wiederherstellung unterbrochener Bearbeitungen genutzt.

## Manuell (in der App)

*Einstellungen → Import, Export & Sicherung*:

- **JSON-Projektsicherung** – Wertschöpfungskette, Unternehmensstruktur, komplette Prozessbibliothek inkl. BPMN-XML, Prozess-Diagramm-Verknüpfungen, Prozessinformationen, Elementdetails, Checklisten und Layouts. **Wiederherstellen** ersetzt den Projektinhalt vollständig (in einer Transaktion; vorher prüft der Server die Datei).
- **Datenbanksicherung (SQLite)** – konsistenter Snapshot der gesamten Datenbank über die SQLite-Online-Backup-API (auch im laufenden Betrieb).

## Automatisch in OneDrive (Render Free)

Mit OneDrive-Anbindung liegt die Datenbank ohnehin in OneDrive, zusätzlich entsteht täglich eine Kopie unter `Valuechain/sicherungen/`. Wiederherstellung siehe [onedrive.md](onedrive.md). OneDrive selbst bietet außerdem einen Versionsverlauf pro Datei.

## Automatisiert und außerhalb von Render (optional)

Eine Sicherung auf derselben Render-Disk schützt nicht vor deren Verlust. Daher regelmäßig auf einen Rechner/NAS außerhalb von Render herunterladen:

1. In Render die Variable `BACKUP_TOKEN` setzen (≥ 32 Zeichen, z. B. `openssl rand -hex 32`).
2. Auf einem Rechner mit `curl` (z. B. Büro-NAS) `scripts/remote-backup.sh` ablegen und per cron täglich ausführen:

```bash
15 2 * * * VALUECHAIN_URL=https://<ihr-dienst>.onrender.com BACKUP_TOKEN=<token> /opt/valuechain/remote-backup.sh /srv/backups/valuechain
```

Das Skript prüft, dass eine gültige SQLite-Datei geladen wurde, und behält die letzten 30 Sicherungen (`BACKUP_KEEP`).

Zusätzlich können Render-eigene Disk-Snapshots (*Disks → Snapshots*) genutzt werden; diese ersetzen aber keine externe Kopie.

Optional auf dem Server (z. B. vor riskanten Änderungen, Render-Shell):

```bash
npm run backup
```

legt eine Kopie unter `/var/data/backups` an (die neuesten 14 werden behalten).

## Wiederherstellung einer Datenbanksicherung

1. Render-Dienst über *Suspend* anhalten oder eine Wartungszeit wählen.
2. Über die Render-Shell die Sicherung nach `/var/data/valuechain.sqlite` kopieren (z. B. per `curl` von einem internen Speicherort) und eventuell vorhandene `valuechain.sqlite-wal`/`-shm`-Dateien löschen.
3. Dienst wieder starten. Migrationen werden beim Start automatisch nachgezogen.

Für den Wechsel zwischen Instanzen ist die JSON-Projektsicherung meist einfacher: neue Instanz starten, anmelden, Sicherung wiederherstellen.

## Was Daten übersteht

Browser-Neuladen, Ab- und Anmelden, Server-Neustarts, Render-Redeployments und Anwendungsupdates – die Datenbank liegt in OneDrive (bzw. auf einer persistenten Disk), Migrationen sind additiv und laufen beim Start.
