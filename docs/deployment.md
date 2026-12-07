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
   - Web Service `valuechain`, Node-Runtime, Plan **Starter**, Region **Frankfurt**, eine Instanz
   - Persistente Disk `valuechain-data` (1 GB) unter `/var/data`
   - Build: `npm ci --include=dev && npm run build`, Start: `npm start`
   - Health-Check: `/api/health`
   - Automatisches Deployment von `main`, **erst nachdem die GitHub-Checks erfolgreich waren** (`autoDeployTrigger: checksPass`)
3. Beim Anlegen fragt Render nach den Variablen ohne festen Wert:
   - `ADMIN_USERNAME` – z. B. `admin`
   - `ADMIN_PASSWORD` – starkes Passwort (mind. 10 Zeichen)
   - `BACKUP_TOKEN` – optional, zufälliger Wert mit mind. 32 Zeichen für externe Sicherungen (`openssl rand -hex 32`)
   - `SESSION_SECRET` wird automatisch erzeugt.
4. Nach dem ersten erfolgreichen Deploy unter der Render-URL (HTTPS) anmelden. Danach `ADMIN_PASSWORD` in Render löschen – das Konto bleibt in der Datenbank bestehen. Passwort anschließend in der App unter *Einstellungen → Konto* ändern.

Hinweise:

- Die SQLite-Datenbank liegt auf der persistenten Disk (`DATABASE_PATH=/var/data/valuechain.sqlite`). Migrationen laufen beim Start, nicht beim Build – Redeployments überschreiben keine Daten.
- Die App bindet an `0.0.0.0` und den von Render gesetzten `PORT`.
- Mit persistenter Disk ist kein Zero-Downtime-Deploy möglich; ein Deploy verursacht eine kurze Unterbrechung.
- Eigene Domain: im Render-Dienst unter *Settings → Custom Domains*; HTTPS-Zertifikate stellt Render automatisch aus.

## 3. Umgebungsvariablen

| Variable | Pflicht | Beschreibung |
|---|---|---|
| `NODE_ENV` | ja | `production` |
| `DATABASE_PATH` | ja | Pfad der SQLite-Datei auf der Disk |
| `SESSION_SECRET` | ja | ≥ 32 Zeichen, sonst startet die App nicht |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | beim ersten Start | Legt den Administrator an, wenn noch kein Benutzer existiert |
| `BACKUP_TOKEN` | nein | Aktiviert `/api/backup/database/token` für automatisierte externe Sicherungen |
| `INSECURE_COOKIES` | nein | Nur für lokale Tests des Produktionsbuilds ohne HTTPS (`true`) – nie auf Render setzen |

## 4. Umzug zu einem anderen Anbieter

Die Anwendung ist ein normaler Node.js-22-Dienst mit einer SQLite-Datei:

1. Datenbank sichern (*Einstellungen → Import, Export & Sicherung → Datenbank herunterladen*).
2. Auf dem neuen Server: Repository klonen, `npm ci --include=dev && npm run build`, Datei nach `DATABASE_PATH` kopieren, Umgebungsvariablen setzen, `npm start` (hinter einem HTTPS-Reverse-Proxy).

Alternativ eine neue Instanz starten und die JSON-Projektsicherung wiederherstellen.
