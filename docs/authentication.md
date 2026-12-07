# Authentifizierung und Administratorkonto

- Keine öffentliche Registrierung. Erstversion: ein Administratorkonto; Tabelle `users` mit `role` ist für weitere Benutzer vorbereitet.
- Passwörter: scrypt (N=16384, r=8, p=1, 16-Byte-Salt), Vergleich in konstanter Zeit.
- Sitzungen: serverseitig in SQLite (`sessions`), Cookie `vc.sid` mit `HttpOnly`, `Secure` (Produktion), `SameSite=Strict`, 12 h gleitende Gültigkeit. Bei Anmeldung wird die Sitzungs-ID neu erzeugt.
- CSRF: Synchronizer-Token pro Sitzung, das bei jeder schreibenden Anfrage im Header `X-CSRF-Token` mitgesendet werden muss. Der Login verlangt einen eigenen Header (`X-Requested-With`), der fremde Websites zu einem CORS-Preflight zwingt.
- Login-Rate-Limit: 10 Versuche je IP in 15 Minuten.
- Alle `/api`-Endpunkte außer `/api/health`, `/api/auth/login` und dem token-geschützten Backup-Endpunkt erfordern eine Sitzung.
- Sicherheits-Header über Helmet (u. a. Content-Security-Policy, HSTS, Frame-Schutz).
- Eingaben werden mit zod validiert; SQL ausschließlich mit Parametern. Importiertes BPMN wird auf BPMN-2.0-Namespace geprüft, DTD/Entity-Deklarationen werden abgelehnt; JSON-Sicherungen werden vollständig gegen ein Schema geprüft.
- Protokolle enthalten weder Prozessinhalte noch Zugangsdaten.

## Administrator anlegen

Beim ersten Start mit leerer Datenbank wird der Administrator aus `ADMIN_USERNAME`/`ADMIN_PASSWORD` angelegt. Lokal (ohne diese Variablen, nicht in Produktion) entsteht `admin` / `admin-passwort`.

## Passwort ändern

In der App: *Einstellungen → Konto*. Andere Sitzungen des Benutzers werden dabei abgemeldet.

## Passwort vergessen (Reset)

Auf Render im Dienst den Tab **Shell** öffnen und ausführen:

```bash
NEW_PASSWORD='neues-sicheres-passwort' npm run admin:reset-password -- admin
```

Das Skript nutzt `DATABASE_PATH`, setzt das Passwort (oder legt den Benutzer an) und beendet alle Sitzungen des Benutzers. Lokal funktioniert derselbe Befehl.
