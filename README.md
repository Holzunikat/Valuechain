# Valuechain – Business Process Manager

Schlanke Web-Anwendung für kleine und mittlere Unternehmen, um die gesamte Prozesslandschaft zu **visualisieren, strukturieren und dokumentieren** – mit Michael Porters **Wertschöpfungskette** als Einstieg und **BPMN 2.0** als Modellierungsstandard. Die Startvorlage ist auf eine **Tischlerei / Möbelmanufaktur** zugeschnitten, die Struktur ist aber vollständig anpassbar und branchenunabhängig.

> Modellierung und Dokumentation – keine Workflow-Ausführung.

## Funktionsumfang

| Ebene | Inhalt |
|---|---|
| **1 – Wertschöpfungskette** | Interaktive, frei editierbare Porter-Wertkette (unterstützende Aktivitäten oben, primäre als Pfeile darunter, optionale Gewinnspanne). Bearbeitungsmodus mit Drag & Drop (auch zwischen primär/unterstützend), Farbe, Größe, Beschreibung, Duplizieren, Löschen. Vorlagen: leer, Porter-Original, Tischlerei. Prozesse lassen sich direkt aus der Wertkette öffnen. |
| **2 – Prozessbereiche** | Karten- oder Listenansicht, Suche, Drag-&-Drop-Sortierung, Anlegen/Bearbeiten/Duplizieren/Verschieben/Löschen, Diagramme anlegen oder aus der Bibliothek verknüpfen. |
| **3 – BPMN-Arbeitsbereich** | Mehrere unabhängige BPMN-2.0-Diagramme je Prozess: Einzel-, Nebeneinander-, Untereinander-, Raster- und Vollbildansicht, verschiebbare Trenner, maximieren, eigenes Zoomen/Verschieben je Diagramm, gespeichertes Layout je Prozess. Seitenleiste mit Prozessinformationen, Elementdetails (Arbeitsanweisung, Maschinen, Werkzeuge, Checklisten, Qualitätsprüfung …) und BPMN-Prüfung. |

Weitere Funktionen:

- **Unabhängige Prozessbibliothek** – Diagramme existieren unabhängig von der Unternehmensstruktur, können mehreren Prozessen zugeordnet werden und bleiben beim Löschen von Bereichen erhalten. Klare Trennung zwischen *Verknüpfung entfernen*, *endgültig löschen* und *als unabhängige Kopie duplizieren*.
- **bpmn-js-Editor** mit einfachem und erweitertem Modus, deutscher Oberfläche, Pools/Swimlanes (auch Black-Box-Pools), Nachrichtenflüssen, Undo/Redo, Tastenkürzeln, Copy & Paste, Raster-Ausrichtung und Autospeichern.
- **Vorlagen**: Tischlerei-Aktivitäten, Kommunikationsvorlagen (Kundenanfrage empfangen, Angebot versenden …) und die **Qualitätskontroll-Schleife** (Prüfung → „Qualität in Ordnung?" → Ja/Nein → Korrekturmaßnahme → erneute Prüfung) als *ein* rückgängig machbarer Schritt.
- **BPMN-Prüfung** auf Deutsch – unterscheidet Fehler (ungültiges BPMN) von Hinweisen (unvollständiger Entwurf).
- **Globale Suche** über Aktivitäten, Prozesse, Diagramme, BPMN-Elemente, Rollen, Maschinen, Werkzeuge und Schlagwörter (Strg+K) mit Sprung direkt zum Element.
- **Import/Export**: BPMN-XML, SVG, PNG, PDF (Diagramme, mehrere Diagramme gemeinsam, Prozessdokumentation, Wertschöpfungskette), vollständige JSON-Projektsicherung, SQLite-Datenbanksicherung.
- **Sicherheit**: Login mit scrypt-Passwort-Hashing, serverseitige Sitzungen in SQLite, HttpOnly/Secure/SameSite-Cookies, CSRF-Token, Login-Rate-Limit, CSP, Eingabevalidierung, parametrisierte SQL-Abfragen.
- **Datenhaltung**: Server ist die maßgebliche Quelle; Revisionsnummern zur Konflikterkennung, automatische Versionen, lokale Entwurfswiederherstellung nach Abbrüchen.
- **10 Beispielprozesse** (vollständig modelliert): Kundenanfrage bis Auftragsbestätigung, Materialbeschaffung, Wareneingangskontrolle, Arbeitsvorbereitung, Möbelproduktion, Qualitätskontrolle, Lieferung und Montage, Rechnungsstellung, Reklamationsmanagement, Maschinenwartung.

## Technik

React 19 · TypeScript · Vite · Tailwind CSS 4 · bpmn-js 18 · Node.js 22 · Express 5 · SQLite (better-sqlite3) · Vitest · GitHub Actions · Render.
Ein einziger Dienst: Express liefert das gebaute Frontend und die REST-API unter derselben Origin aus.

```
client/     React-Frontend (Seiten, bpmn-js-Erweiterungen, Export)
server/     Express-API, Authentifizierung, Datenbankzugriff, Migrationen
shared/     Gemeinsame TypeScript-Typen und Hilfsfunktionen
templates/  Wertschöpfungsketten-Vorlagen (JSON) und Beispieldiagramme (BPMN)
scripts/    Beispielgenerator, Admin-Passwort-Reset, Backup-Skripte
tests/      Automatisierte Tests (API, Persistenz, Validierung)
docs/       Architektur, Deployment, Sicherung, Authentifizierung
```

## Lokale Entwicklung

Voraussetzung: Node.js 22.

```bash
npm ci
```

```bash
npm run dev
```

- Frontend: http://localhost:5173 (Vite, leitet `/api` an den Server weiter)
- Server: http://localhost:3000
- Beim ersten Start wird `data/valuechain.sqlite` angelegt, ein Entwicklungs-Administrator **admin / admin-passwort** erzeugt (nur außerhalb der Produktion, sofern keine `ADMIN_*`-Variablen gesetzt sind) und das Projekt mit Tischlerei-Vorlage und Beispielprozessen befüllt.

Weitere Befehle:

| Befehl | Zweck |
|---|---|
| `npm run build` | Frontend und Server bauen (`dist/`) |
| `npm start` | Gebaute Anwendung starten |
| `npm test` | Automatisierte Tests |
| `npm run typecheck` / `npm run lint` | Typprüfung / Linting |
| `npm run generate:examples` | Beispieldiagramme neu erzeugen |
| `npm run admin:reset-password` | Administrator anlegen bzw. Passwort zurücksetzen |
| `npm run backup` | SQLite-Sicherung erstellen |

## Dokumentation

- [Architektur und Datenmodell](docs/architecture.md)
- [GitHub- und Render-Einrichtung, Deployment](docs/deployment.md)
- [Authentifizierung und Administratorkonto](docs/authentication.md)
- [Sicherung und Wiederherstellung](docs/backup.md)

## Lizenzen

Eigener Code: proprietär (privates Repository). Verwendete Bibliotheken unterliegen ihren eigenen Lizenzen; insbesondere verlangt die [bpmn.io-Lizenz](https://bpmn.io/license/), dass das bpmn.io-Wasserzeichen im Editor sichtbar bleibt. Alle weiteren Abhängigkeiten stehen unter MIT-, ISC-, BSD- oder Apache-2.0-Lizenzen.
