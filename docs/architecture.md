# Architektur und Datenmodell

## Grundprinzip: zwei getrennte Domänen

| Domäne A – Unternehmensstruktur | Domäne B – Prozessbibliothek |
|---|---|
| `projects`, `value_chain_activities`, `processes`, `diagram_layouts` | `bpmn_diagrams`, `diagram_element_metadata`, `diagram_versions` |
| Wertschöpfungskette, Kategorien, Reihenfolge, Farben, Prozessinformationen | BPMN-XML, Pools, Swimlanes, Elemente, Elementdetails, Checklisten, Versionen |

Die einzige Verbindung ist die Tabelle **`process_diagram_links`** (`process_id`, `diagram_id`, `display_order`) über stabile UUIDs.

Daraus folgt:

- Umbenennen, Verschieben, Umsortieren oder Umstrukturieren der Wertschöpfungskette ändert **nie** BPMN-XML (abgesichert durch einen automatisierten Test).
- Ein Diagramm kann von beliebig vielen Prozessen referenziert werden, ohne Kopie.
- `bpmn_diagrams` hat **keinen** Fremdschlüssel auf Aktivitäten oder Prozesse. Das Löschen einer Aktivität oder eines Prozesses entfernt per `ON DELETE CASCADE` nur Prozesse bzw. Verknüpfungen – Diagramme bleiben (ggf. als „nicht zugeordnet") in der Bibliothek.
- Elementdetails werden über (`diagram_id`, BPMN-Element-ID) gespeichert; das sichtbare Diagramm bleibt schlank. Details zu gelöschten Elementen werden beim Speichern nach einer Karenzzeit bereinigt.
- Prozessübergreifende Verweise erfolgen über BPMN-**Aufrufaktivitäten** (Call Activity) mit Referenz auf ein Bibliotheksdiagramm, nicht über Sequenzflüsse zwischen Diagrammen.

## Tabellen

| Tabelle | Zweck |
|---|---|
| `users` | Benutzer (zunächst ein Administrator), scrypt-Hash |
| `sessions` | Serverseitige Sitzungen (express-session-Store) |
| `projects` | Projekt/Unternehmen inkl. Einstellungen (Gewinnspanne, Beschriftungen) |
| `value_chain_activities` | Aktivitäten: Typ `primary`/`supporting`, Reihenfolge, Farbe, Anzeige-Konfiguration (Breite/Höhe) |
| `processes` | Prozesse je Aktivität: Name, Beschreibung, Verantwortlich, Status, Reihenfolge, Metadaten (Ziel, Auslöser, Input, Output, Version, verwandte Prozesse) |
| `bpmn_diagrams` | Bibliothek: Name, Beschreibung, BPMN-XML, Version, Revision |
| `process_diagram_links` | n:m-Beziehung Prozess ↔ Diagramm mit Reihenfolge |
| `diagram_element_metadata` | Aktivitätsdetails je Diagramm-Element (JSON) |
| `diagram_layouts` | Gespeichertes Arbeitsbereich-Layout je Prozess |
| `diagram_versions` | Versionsstände (automatisch max. alle 10 min, manuell, vor Wiederherstellung; letzte 50) |
| `user_settings` | Benutzereinstellungen |
| `schema_migrations` | Angewendete Migrationen |

Migrationen liegen versioniert in `server/src/db/migrations.ts` und werden beim Start transaktional angewendet (nicht beim Build).

## Datenintegrität

- UUIDs als Schlüssel, Fremdschlüssel aktiviert (`PRAGMA foreign_keys = ON`), WAL-Modus.
- Mehrschrittige Änderungen (Vorlagen, Wiederherstellung, Duplizieren, Sortieren) laufen in Transaktionen.
- Optimistische Sperre: Jedes Speichern sendet die Basis-Revision; bei Abweichung antwortet der Server mit `409 revision_conflict`, der Editor bietet „Neu laden" oder „Meine Version speichern" an.
- „Gespeichert" wird erst angezeigt, nachdem der Server die Speicherung bestätigt hat. Ungespeicherte Änderungen werden zusätzlich als lokaler Entwurf im Browser abgelegt und beim nächsten Öffnen zur Wiederherstellung angeboten.

## Datenbankzugriff und PostgreSQL

Alle SQL-Zugriffe sind in `server/src/repositories/*` gekapselt; Routen (`server/src/routes`) enthalten nur Validierung (zod) und Aufrufe. Das Frontend kennt ausschließlich die REST-API. Für eine Migration zu PostgreSQL müssen nur die Repositories (synchrone better-sqlite3-Aufrufe → asynchroner Treiber) und die Migrationen angepasst werden; die Daten lassen sich per JSON-Projektsicherung übertragen.

## REST-API (Auszug)

| Methode | Pfad | Zweck |
|---|---|---|
| `POST` | `/api/auth/login`, `/api/auth/logout`, `/api/auth/password` | Anmeldung, Abmeldung, Passwort ändern |
| `GET` | `/api/auth/me` | Aktueller Benutzer + CSRF-Token |
| `GET` | `/api/health` | Health-Check (öffentlich) |
| `GET/PATCH` | `/api/projects`, `/api/projects/:id` | Projekte |
| `GET` | `/api/projects/:id/value-chain` | Wertschöpfungskette inkl. Prozessübersicht |
| `PUT` | `/api/projects/:id/value-chain/order` | Reihenfolge und Kategorie aller Aktivitäten |
| `POST` | `/api/projects/:id/value-chain/template` | Vorlage laden (Diagramme bleiben erhalten) |
| `POST/GET/PATCH/DELETE` | `/api/projects/:id/activities`, `/api/activities/:id` (+ `/duplicate`, `/process-order`) | Aktivitäten |
| `POST/GET/PATCH/DELETE` | `/api/activities/:id/processes`, `/api/processes/:id` (+ `/duplicate`, `/layout`, `/diagram-order`) | Prozesse |
| `POST/DELETE` | `/api/processes/:id/diagrams`, `/api/processes/:id/links[/:diagramId]` | Diagramm anlegen/verknüpfen/Verknüpfung entfernen |
| `GET/POST` | `/api/projects/:id/diagrams` | Prozessbibliothek |
| `GET/PATCH/DELETE` | `/api/diagrams/:id` | Diagramm |
| `PUT` | `/api/diagrams/:id/xml` | BPMN speichern (mit Revision) |
| `POST` | `/api/diagrams/:id/duplicate` | Unabhängige Kopie |
| `GET/POST` | `/api/diagrams/:id/versions[/:vid/restore]` | Versionen |
| `PUT` | `/api/diagrams/:id/elements/:elementId/metadata` | Elementdetails |
| `GET` | `/api/projects/:id/search?q=` | Globale Suche |
| `GET/POST` | `/api/projects/:id/backup`, `/api/projects/:id/restore` | JSON-Sicherung/Wiederherstellung |
| `GET` | `/api/backup/database` | SQLite-Snapshot (Sitzung) |
| `GET` | `/api/backup/database/token` | SQLite-Snapshot (Bearer `BACKUP_TOKEN`) |

Fehler haben das Format `{ "error": { "code": "...", "message": "..." } }` mit passenden HTTP-Statuscodes (400, 401, 403, 404, 409, 413, 429, 500).

## BPMN-Abdeckung

Der Editor basiert auf bpmn-js. Einfacher Modus: Start-/Endereignis, Aufgabe, manuelle, Benutzer-, Service-, Sende- und Empfangsaufgabe, exklusives und paralleles Gateway, Teilprozess, Pool, Swimlane (über das Kontextmenü eines Pools), Sequenz- und Nachrichtenfluss, Textanmerkung, Qualitätskontroll-Vorlage. Erweiterter Modus: zusätzlich Zwischen-, Nachrichten-, Timer-, Signal-, Bedingungs-, Fehler- und Terminierungsereignisse, angeheftete Ereignisse (über „Elementtyp ändern"), inklusive/ereignisbasierte/komplexe Gateways, Skript- und Geschäftsregelaufgaben, Aufrufaktivitäten, zu-/aufgeklappte Teilprozesse, Datenobjekte, Datenspeicher, Gruppen und Black-Box-Pools. Es wird keine vollständige Abdeckung der BPMN-2.0-Spezifikation beansprucht – unterstützt wird, was bpmn-js modellieren kann.
