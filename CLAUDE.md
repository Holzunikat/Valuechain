# CLAUDE.md – Valuechain (Business Process Manager)

Projektgedächtnis für Claude Code. Enthält alle wichtigen Entscheidungen aus der ursprünglichen Entwicklungssitzung.
Sprache der App, der Doku und der Commit-Messages: **Deutsch**.

## Projekt

- **Name:** Valuechain – Business Process Manager. Logo: Hand mit Stern (`client/public/favicon.svg`, `client/src/components/Logo.tsx`).
- **Repository:** GitHub `Holzunikat/valuechain`, Branch `main` = Produktion. Ohne ausdrücklichen Auftrag keine Pull Requests anlegen.
- **Hosting:** Render (Blueprint `render.yaml`): Region Frankfurt, Plan **Free** (keine Disk), eine Instanz, Health-Check `/api/health`, `autoDeployTrigger: checksPass`.
- **Datenspeicher:** SQLite-Datei in Backblaze B2 (S3-kompatibel, eigene SigV4-Signatur ohne SDK). Beim Start laden, Änderungen ca. alle 30 s und beim Herunterfahren hochladen, eTag-Konfliktschutz, tägliche Kopie. Siehe `docs/speicher-s3.md`, `server/src/services/s3.ts`, `dbSync.ts`. OneDrive (`onedrive.ts`, `docs/onedrive.md`) bleibt als Alternative, scheiterte aber an der Entra-Administratorzustimmung.
- **Status:** Erste vollständige Version ist fertig und gepusht (Commit „Valuechain: Business Process Manager (erste vollständige Version)“). Typecheck, Lint, 21 Tests und Build waren grün.
- **Zweck:** Ein echtes, produktiv nutzbares Werkzeug (kein Mockup) für eine Tischlerei/ein Unternehmen, um Wertschöpfungskette und BPMN-Prozesse zu pflegen.

## Unverhandelbare Regeln

1. **Keine Geheimnisse im Repository:** keine Produktionsdatenbank, keine vertraulichen Prozessdaten, keine Passwörter, API-Schlüssel, Session-Secrets oder `.env`-Dateien. Secrets gehören in die Render-Umgebungsvariablen. `.gitignore` schließt `data/`, `*.sqlite`, `.env*`, `dist`, `node_modules` und `backups` aus.
2. **Keine vertraulichen Inhalte oder Zugangsdaten loggen.** Der Error-Handler loggt keine Request-Bodies.
3. **Zwei streng getrennte Domänen:**
   - Unternehmensstruktur: `projects`, `value_chain_activities`, `processes`, `diagram_layouts`.
   - Prozessbibliothek: `bpmn_diagrams`, `diagram_element_metadata`, `diagram_versions`.
   - Die einzige Verbindung ist die Tabelle `process_diagram_links`. `bpmn_diagrams` hat **keine** Fremdschlüssel zur Organisation.
   - Umstrukturieren der Firma ändert **nie** BPMN-XML; ein Test sichert das ab.
   - Das Löschen einer Kategorie, Aktivität oder eines Prozesses löscht **nie** Diagramme.
   - „Verknüpfung entfernen“, „endgültig löschen“ und „als Kopie duplizieren“ bleiben getrennte Aktionen.
4. **Navigation mit genau 3 Ebenen:**
   - (1) Wertschöpfungskette `/`
   - (2) Prozessbereich `/bereich/:activityId`
   - (3) Arbeitsbereich `/prozess/:processId?d=&el=`
   - Zusätzlich gibt es die Einzelansicht `/diagramm/:diagramId`.
   - Breadcrumbs auf jeder Seite; von der Wertschöpfungskette sind es höchstens 2 Klicks bis zum Diagramm.
5. Daten müssen Reload, Redeploy, Neustart und Updates überstehen. Migrationen sind additiv und laufen **beim Start**, nicht beim Build.

## Tech-Stack

- **Basis:** Node 22, ES-Module (`"type": "module"`), TypeScript 5.9 (strict).
- **Frontend:**
  - React 19, react-router-dom 7, Vite 7, Tailwind 4 (`@tailwindcss/vite`), lucide-react.
  - Editor und Layout: bpmn-js 18.x, react-resizable-panels 2.1.9.
  - Export: jsPDF 3.
- **Backend:**
  - Express 5: Catch-all-Route `/{*splat}`, async-Fehler werden nativ behandelt.
  - better-sqlite3 12, express-session mit eigenem SQLite-Store, helmet 8, zod 3.
- **Werkzeuge:** Vitest 3, ESLint 9 (Flat Config) mit typescript-eslint und react-hooks; der Server wird mit esbuild nach `dist/server/index.js` gebündelt.

## Befehle

```bash
npm install
npm run dev               # tsx watch (Server) + Vite (Client) parallel
npm run typecheck
npm run lint
npm test                  # vitest run (tests/**/*.test.ts)
npm run build             # build:client (dist/client) + build:server (dist/server/index.js)
npm start                 # Produktionsserver
npm run generate:examples # erzeugt templates/diagrams/*.bpmn neu
NEW_PASSWORD='...' npm run admin:reset-password -- admin
npm run backup            # SQLite-Kopie (BACKUP_DIR, BACKUP_KEEP)
```

- **Lokaler Login** (nur außerhalb von Produktion und ohne env-Variablen): `admin` / `admin-passwort`.
- **Produktionsbuild lokal über http testen:** `INSECURE_COOKIES=true`. Sonst schlägt der Login wegen Secure-Cookies und `upgrade-insecure-requests` fehl.
- **Vor jedem Commit:** `npm run typecheck && npm run lint && npm test && npm run build`.

## Struktur

```
shared/      types.ts, bpmnText.ts, metadataFields.ts (deutsche Labels, QC_FIELDS), blankDiagram.ts
server/src/  config.ts, app.ts (helmet/CSP, Session, statische Dateien), bootstrap.ts (Admin + Seed), index.ts
  db/        migrations.ts (v1 = alle Tabellen), database.ts (WAL, foreign_keys)
  repositories/  projects, activities, processes, diagrams, users, rows  ← sämtliches SQL nur hier
  routes/    auth.ts, api.ts (zod-Validierung)
  services/  templates.ts, search.ts, backup.ts, s3.ts (S3/B2-Client), onedrive.ts (Graph-Client), dbSync.ts (Speicher-Sync)
  auth/      password.ts (scrypt), sessionStore.ts, middleware.ts (requireAuth, CSRF, Rate-Limit)
client/src/  App.tsx, AppContext.tsx, api/client.ts, pages/, components/, lib/
  features/valuechain/  ValueChainBoard (Drag & Drop per Ref), ActivityDialog, valueChainSvg.ts
  features/process/     Workspace.tsx, DiagramPanel, ElementPanel, ProcessInfoPanel, VersionsDialog, exportDocs.ts
  features/library/     LibraryDialog.tsx
  bpmn/      BpmnEditor.tsx, vcModule.ts (Palette, QC-Schleife, Kontextpad), activityTemplates.ts,
             validation.ts, translate.ts (Deutsch), typeLabels.ts, editorApi.ts
templates/   value-chains/{empty,porter,carpentry}.json, diagrams/*.bpmn (10 Beispiele), examples.json
scripts/     generate-examples.ts, reset-admin-password.mjs, backup-db.mjs, remote-backup.sh
tests/       server/api.test.ts, server/persistence.test.ts, client/validation.test.ts
docs/        architecture.md, deployment.md, authentication.md, backup.md, speicher-s3.md, onedrive.md
```

## Wichtige Implementierungsdetails

### Speichern und Versionen

- **Optimistische Sperre:** Ein Save sendet die Revision mit; bei Abweichung antwortet der Server mit `409 revision_conflict`. Der Editor bietet dann „Neu laden“ oder „Meine Version speichern“ an.
- **Autosave** nach 1200 ms. Entwürfe liegen in localStorage unter `vc.draft.<diagramId>`.
- „Gespeichert“ wird erst angezeigt, wenn der Server bestätigt hat.
- Beim Unmount werden ausstehende Speichervorgänge abgeschlossen; offene Elementdetails werden per PUT nachgesendet.
- **Versionen:** automatisch höchstens alle 10 Minuten, manuell, sowie „Stand vor Wiederherstellung“. Es werden die letzten 50 behalten.

### Sync zwischen Geräten (Knopf „Sync“ oben rechts)

- `client/src/components/SyncButton.tsx`, `client/src/lib/sync.ts`, Server `routes/sync.ts` + `services/syncState.ts`.
- Drücken: alle angemeldeten „Sync-Teilnehmer“ (BpmnEditor, ProcessInfoPanel) speichern Ausstehendes sofort; **das drückende Gerät gewinnt** (bei Revisionskonflikt wird die aktuelle Revision geholt und überschrieben, ein Entwurfsangebot wird übernommen). Danach `POST /api/sync` → Datenbank sofort nach B2 (statt nach ~30 s), Sync-Zähler (`stamp`, im Speicher, mit Boot-ID) steigt.
- Andere Geräte fragen `GET /api/sync` alle 15 s (nur bei sichtbarer Seite, sofort bei Fokus/Sichtbarkeit). Hat ein anderes Gerät (Browser-ID `vc.clientId` in localStorage) synchronisiert, wird die Seite über einen `key` in AppShell neu aufgebaut – aber erst, wenn nichts ungespeichert, kein Dialog offen und kein Eingabefeld fokussiert ist. Bis dahin zeigt ein Knopf „Neue Version vom …“ (Klick lädt sofort).
- Ein neuer Teil der App mit verzögertem Speichern muss sich per `registerSyncParticipant` anmelden.

### Elementdetails

- Gespeichert über (`diagram_id`, Element-ID).
- Sind die Daten leer, wird die Zeile gelöscht.
- Details verwaister Elemente werden nach 5 Minuten Karenzzeit bereinigt.

### Vorlagen und Kopien

- **Vorlagen:** `applyValueChainTemplate` ersetzt die Aktivitäten, Diagramme bleiben erhalten. Bei der Vorlage „carpentry“ werden die Beispieldiagramme anhand ihres Namens neu verknüpft.
- **Prozess duplizieren** teilt die Diagrammreferenzen und kopiert keine Diagramme.
- **Diagramm duplizieren** kopiert auch die Metadaten (optional mit `linkToProcessId`).

### bpmn-js-Erweiterungen

- Palette-Provider mit Priorität 500; er gibt eine Updater-Funktion zurück. Beim Moduswechsel einfach/erweitert wird `palette._rebuild()` aufgerufen.
- QC-Schleife als Command-Handler `vc.qc-loop`, damit sie ein Undo-Schritt bleibt:
  - Platz wird mit `spaceTool.calculateAdjustments` und `modeling.createSpace` geschaffen.
  - Bestehende ausgehende Flüsse werden über das Gateway mit „Ja“ neu verbunden, sonst folgt die Aufgabe „Freigabe erteilen“.
- Die Palette ist scrollbar (`.djs-palette` mit max-height und overflow-y in index.css). `fitWithPalette` berücksichtigt die Palettenbreite. Ein ResizeObserver ruft `canvas.resized()` auf.
- Die bpmn.io-Wasserzeichen-Lizenz bleibt unverändert sichtbar und wird **nicht** abgeblendet.
- **iPad/Touch:** diagram-js versteht nur Mausereignisse. `bpmn/touch.ts` übersetzt Ein-Finger-Gesten im Canvas in Mausereignisse (inkl. mouseover/out für Drop-Ziele, Doppeltippen = dblclick) und macht Zwei-Finger-Zoom/-Verschieben selbst. Eingabefelder und `.djs-popup` sind ausgenommen. Canvas hat `touch-action: none` (`.vc-touch-canvas`).
- Arbeitsbereich zeigt immer **ein** Diagramm (Layout-Knöpfe auf Michaels Wunsch entfernt; `layout.mode` wird als `single` erzwungen). Kein Vorlagen-(Funken-) und kein Prüf-(Schild-)Knopf in der Diagrammleiste; QK-Schleife über Palette/Kontextmenü, Prüfung über den Reiter „Prüfung“. Seitenleiste per Pfeil ein-/ausklappbar. `fitWithPalette` rechnet mit Elementkoordinaten statt SVG-getBBox.
- Touch-Größen über `@media (pointer: coarse)` in index.css bzw. Tailwind-Variante `pointer-coarse:`; Eingabefelder auf Touch mind. 16 px (sonst zoomt iOS). Zu jedem Drag & Drop gibt es eine Alternative per Knopf/Menü; Größenänderung nutzt Pointer Events. Menüs schließen auf `pointerdown`.

### Sicherheit

- **CSP:** `style-src 'unsafe-inline'` ist nötig für bpmn-js. `upgradeInsecureRequests` ist nur bei Secure-Cookies aktiv. `trust proxy` = 1.
- **CSRF:** Token im Header `X-CSRF-Token`. Der Login verlangt zusätzlich `X-Requested-With: valuechain`.
- **Login:** höchstens 10 Versuche pro IP in 15 Minuten. Die Session-ID wird neu erzeugt. Bei unbekanntem Benutzer wird gegen einen Dummy-Hash verglichen.
- **Session-Cookie:** `vc.sid`, HttpOnly, SameSite=Strict, 12 Stunden.
- **Passwörter:** scrypt im Format `scrypt$N$r$p$salt$hash`, mindestens 10 Zeichen. Eine Passwortänderung beendet die anderen Sessions des Benutzers.
- **BPMN-Upload:** muss nach BPMN aussehen, DOCTYPE/ENTITY werden abgelehnt, höchstens 10 MB.

### Konfiguration (`config.ts`)

- In Produktion muss `SESSION_SECRET` mindestens 32 Zeichen lang sein, sonst startet die App nicht. `BACKUP_TOKEN` muss ebenfalls mindestens 32 Zeichen haben.
- `DATABASE_PATH` hat den Standardwert `data/valuechain.sqlite`; auf Render ist es `/tmp/valuechain/valuechain.sqlite` (nur Arbeitskopie).
- `ONEDRIVE_TENANT_ID`, `ONEDRIVE_CLIENT_ID`, `ONEDRIVE_CLIENT_SECRET`, `ONEDRIVE_USER` (alle oder keiner), optional `ONEDRIVE_FOLDER` (Standard `Valuechain`). Ohne sie läuft die App rein lokal.
- `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (alle oder keiner), optional `S3_REGION` (aus Endpoint abgeleitet, sonst `auto`) und `S3_PREFIX` (Standard `valuechain`). `S3_*` und `ONEDRIVE_*` schließen sich aus.
- Startet nicht, wenn ein externer Speicher konfiguriert, aber nicht erreichbar ist (Schutz vor Überschreiben mit leerer DB).

### Sicherung

- **JSON-Projektsicherung:** wird mit zod geprüft, IDs werden neu vergeben, alles läuft in einer Transaktion.
- **SQLite-Snapshot:** über `db.backup`, abrufbar per `/api/backup/database` (Session) oder `/api/backup/database/token` (Bearer `BACKUP_TOKEN`).
- **Externe Sicherung:** `scripts/remote-backup.sh` per cron außerhalb von Render.

## Bekannte Stolpersteine (gelöst – nicht wieder einbauen)

- `bpmn-moddle` hat keinen Default-Export: `import { BpmnModdle } from 'bpmn-moddle'`.
- Die Ergebnis-Typen des bpmn-js-Modelers sind unpraktisch; Modeler-Instanzen werden als `any` typisiert.
- Eigene CSS-Klassen müssen in `@layer components` stehen, sonst überschreiben sie Tailwind-4-Utilities.
- Drag & Drop: In `dragover` über einen **Ref** prüfen, nicht über React-State. Playwright-Tests brauchen echte `mouse.move`-Schritte, weil `dragTo` zu schnell ist.
- Render-Build: `NODE_ENV=production` überspringt devDependencies, deshalb lautet der Build-Befehl `npm ci --include=dev && npm run build`.
- Für das Reset-Skript in Produktion `.mjs` verwenden, nicht tsx.
- Beispielprozess „Wareneingang“: Der Nachrichtenfluss kreuzte Elemente. Positionen in `scripts/generate-examples.ts` anpassen, nicht in den `.bpmn`-Dateien.

## Render-Einrichtung (vom Benutzer durchzuführen)

1. Render → **New → Blueprint** → Repository `Holzunikat/valuechain` wählen.
2. Variablen setzen: `ADMIN_USERNAME` und `ADMIN_PASSWORD` (mindestens 10 Zeichen), die vier `S3_*`-Werte vom Backblaze-B2-Bucket (siehe `docs/speicher-s3.md`); keine `ONEDRIVE_*`-Werte gleichzeitig. Optional `BACKUP_TOKEN` (`openssl rand -hex 32`). `SESSION_SECRET` erzeugt Render automatisch.
3. Nach dem ersten Login das Passwort in der App ändern (*Einstellungen → Konto*) und `ADMIN_PASSWORD` in Render löschen.
4. Empfohlen: Branch-Schutz für `main` mit Pflicht-Check „CI / check“ sowie tägliche externe Sicherung mit `remote-backup.sh`.

Details stehen in `docs/deployment.md`, `docs/authentication.md` und `docs/backup.md`.

## Offene Punkte und Ideen

- Ersten Lauf der GitHub Actions (CI) prüfen; das war beim Push noch nicht sichtbar.
- Render-Deployment ist noch nicht durchgeführt (Aufgabe des Benutzers).
- Mehrbenutzerbetrieb: Die Tabelle `users` hat bereits `role`; Verwaltungsoberfläche und Rechte fehlen noch.
- Das Client-Bundle ist groß (~1,4 MB, vor allem bpmn-js). Optional Code-Splitting per dynamischem Import des Editors.
- Möglicher Umstieg auf PostgreSQL: Nur Repositories und Migrationen anpassen; Daten per JSON-Sicherung übertragen.
