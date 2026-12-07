# GitHub- und Render-Einrichtung

## 1. GitHub-Repository

Der Quellcode liegt im privaten Repository **Holzunikat/Valuechain** (Branch `main` = Produktion).

- Das Repository darf **keine** Produktionsdatenbanken, Unternehmensprozesse, Passwörter, API-Schlüssel oder `.env`-Dateien enthalten (`.gitignore` schließt `data/`, `*.sqlite`, `.env` aus).
- Entwicklung optional in eigenen Branches, Änderungen per Pull Request nach `main`.
- **GitHub Actions** (`.github/workflows/ci.yml`) führen bei jedem Push und Pull Request Typprüfung, Linting, Tests und Build aus.
- Empfohlen: unter *Settings → Branches* eine Branch-Schutzregel für `main` mit dem Pflicht-Check **CI / check**.

## 2. Render-Dienst anlegen (Blueprint)

1. Bei [render.com](https://render.com) anmelden und GitHub verbinden (Zugriff auf das private Repository erlauben).
2. **New → Blueprint** wählen, Repository `Holzunikat/Valuechain` auswählen. Render liest `render.yaml`:
   - Web Service `valuechain`, Node-Runtime, Plan **Free**, Region **Frankfurt**, eine Instanz
   - Keine Disk: die Datenbank liegt in OneDrive (siehe [onedrive.md](onedrive.md))
   - Build: `npm ci --include=dev && npm run build`, Start: `npm start`
   - Health-Check: `/api/health`
   - Automatisches Deployment von `main`, **erst nachdem die GitHub-Checks erfolgreich waren** (`autoDeployTrigger: checksPass`)
3. Beim Anlegen fragt Render nach den Variablen ohne festen Wert:
   - `ADMIN_USERNAME` – z. B. `admin`
   - `ADMIN_PASSWORD` – starkes Passwort (mind. 10 Zeichen)
   - `ONEDRIVE_TENANT_ID`, `ONEDRIVE_CLIENT_ID`, `ONEDRIVE_CLIENT_SECRET`, `ONEDRIVE_USER` – aus der Entra-App-Registrierung (siehe [onedrive.md](onedrive.md))
   - `BACKUP_TOKEN` – optional, zufälliger Wert mit mind. 32 Zeichen für externe Sicherungen (`openssl rand -hex 32`)
   - `SESSION_SECRET` wird automatisch erzeugt.
4. Nach dem ersten erfolgreichen Deploy unter der Render-URL (HTTPS) anmelden. Danach `ADMIN_PASSWORD` in Render löschen – das Konto bleibt in der Datenbank bestehen. Passwort anschließend in der App unter *Einstellungen → Konto* ändern.

Hinweise:

- Die SQLite-Datenbank liegt in OneDrive. Unter `DATABASE_PATH` (`/tmp/valuechain/…`) liegt nur die Arbeitskopie, die beim Start geladen und laufend zurückgeschrieben wird. Migrationen laufen beim Start, nicht beim Build – Redeployments überschreiben keine Daten.
- Render Free schläft nach 15 Minuten ohne Zugriff ein; der erste Aufruf danach dauert etwa eine Minute.
- Alternativ mit bezahltem Plan und Disk: `plan: starter`, Disk unter `/var/data`, `DATABASE_PATH=/var/data/valuechain.sqlite` und die `ONEDRIVE_*`-Variablen leer lassen.
- Die App bindet an `0.0.0.0` und den von Render gesetzten `PORT`.
- Eigene Domain: im Render-Dienst unter *Settings → Custom Domains*; HTTPS-Zertifikate stellt Render automatisch aus.

## 3. Umgebungsvariablen

| Variable | Pflicht | Beschreibung |
|---|---|---|
| `NODE_ENV` | ja | `production` |
| `DATABASE_PATH` | ja | Pfad der SQLite-Datei (mit OneDrive nur Arbeitskopie) |
| `ONEDRIVE_*` | auf Render Free | Speicherung in OneDrive, siehe [onedrive.md](onedrive.md) |
| `SESSION_SECRET` | ja | ≥ 32 Zeichen, sonst startet die App nicht |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | beim ersten Start | Legt den Administrator an, wenn noch kein Benutzer existiert |
| `BACKUP_TOKEN` | nein | Aktiviert `/api/backup/database/token` für automatisierte externe Sicherungen |
| `INSECURE_COOKIES` | nein | Nur für lokale Tests des Produktionsbuilds ohne HTTPS (`true`) – nie auf Render setzen |

## 4. Umzug zu einem anderen Anbieter

Die Anwendung ist ein normaler Node.js-22-Dienst mit einer SQLite-Datei:

1. Datenbank sichern (*Einstellungen → Import, Export & Sicherung → Datenbank herunterladen*).
2. Auf dem neuen Server: Repository klonen, `npm ci --include=dev && npm run build`, Datei nach `DATABASE_PATH` kopieren, Umgebungsvariablen setzen, `npm start` (hinter einem HTTPS-Reverse-Proxy).

Alternativ eine neue Instanz starten und die JSON-Projektsicherung wiederherstellen.
