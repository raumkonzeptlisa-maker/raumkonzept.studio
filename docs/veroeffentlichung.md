# Veröffentlichung

Was bereit ist, was noch fehlt und in welcher Reihenfolge es geht.

## Stand

| Teil                  | Stand                                                                     |
| --------------------- | ------------------------------------------------------------------------- |
| Installer für macOS   | `.dmg` gebaut und geprüft, auf einem Intel-Mac, **nicht signiert**        |
| Installer für Windows | entsteht bei GitHub, **nicht signiert**, auf keinem echten PC installiert |
| Lizenztexte           | vollständig, auch für die Rust-Pakete, in der App unter „Lizenzen“        |
| Automatische Updates  | nicht eingebaut                                                           |
| Server                | fertig zum Entwickeln, kein Betrieb eingerichtet                          |
| E-Mail                | landet in einem Ordner, kein Versand                                      |

## Installer bauen

`pnpm --filter @interior-studio/desktop run build` baut für das System, auf dem der Befehl läuft. Der Ablauf „desktop“ bei GitHub baut beide und legt die Installer 14 Tage lang zum Herunterladen ab.

Ein Mac-Programm läuft nur auf der Bauart, für die es gebaut ist, oder mit Übersetzung durch das System. Für beide zugleich: `tauri build --target universal-apple-darwin` auf einem Mac mit beiden Rust-Zielen. **Noch nicht ausprobiert.**

Ohne Konto zeigt die App keine Anmeldung. Die Adresse des Servers steht beim Bauen fest, in `ISTUDIO_SERVER_URL`.

## Signieren

Ohne Signatur warnen beide Systeme beim ersten Öffnen. Nötig sind Zugänge, die nur die Inhaberin oder der Inhaber des Produkts beschaffen kann:

- **macOS:** Apple-Entwicklerkonto, Zertifikat „Developer ID Application“, Beglaubigung durch Apple. Tauri liest beides aus Umgebungsvariablen.
- **Windows:** Signaturzertifikat oder ein Signaturdienst. Tauri bekommt den Befehl in `bundle.windows.signCommand`.

Zertifikate und Passwörter gehören in die Geheimnisse des GitHub-Ablaufs, nie ins Repository.

## Updates

Vorerst von Hand: den neuen Installer über die alte App installieren. Projekte liegen getrennt davon und hängen an der Kennung `app.interior-studio`, sie darf sich darum nie ändern. **Der Weg von einer Version zur nächsten ist noch nicht erprobt.**

Automatische Updates brauchen die Erweiterung `tauri-plugin-updater`, ein eigenes Schlüsselpaar und eine Adresse für die neuen Versionen. Sie folgen nach der Signatur.

## Version erhöhen

1. `version` in `apps/desktop/package.json` und `apps/desktop/src-tauri/Cargo.toml` ändern. Die erste steht im Installer.
2. Alle Prüfungen laufen lassen, siehe [README](../README.md).
3. Hat sich das Format der Projekte geändert, öffnen ältere Apps neue Projekte nur zum Lesen. Das gehört in die Mitteilung zur Version.

## Server in Betrieb nehmen

1. Rechner in der EU mieten, PostgreSQL 18 und Node 22 einrichten, vier Datenbankkonten anlegen, siehe [Server](../apps/server/README.md).
2. Den E-Mail-Versand in `mailer.ts` anschließen. Ohne ihn kommen weder Einladungen noch Links zum Passwort an.
3. Davor einen Webserver setzen, der `apps/web/dist` ausliefert und `/api` weiterreicht. Der Server selbst ist nur vom eigenen Rechner erreichbar.
4. Tägliche Sicherung an einen zweiten Ort einrichten und **eine Wiederherstellung üben**.
5. Erst danach echte Kundendaten eintragen.

Der Webserver muss Folgendes tun, die App kann es nicht selbst:

| Aufgabe                                                              | Warum                                               |
| -------------------------------------------------------------------- | --------------------------------------------------- |
| nur HTTPS, mit `Strict-Transport-Security`                           | sonst wäre die Anmeldung mitlesbar                  |
| `X-Forwarded-For` um die Adresse der Person ergänzen                 | sonst zählt die Anmeldebremse alle zusammen         |
| `Content-Security-Policy: frame-ancestors 'none'`                    | niemand soll die App in eine fremde Seite einbetten |
| `X-Content-Type-Options: nosniff` und `Referrer-Policy: no-referrer` | übliche Absicherung                                 |
| Anfragen bis 26 MB und 10 Minuten Dauer zulassen                     | große Dateien über langsame Leitungen               |
| Anfragen je Adresse begrenzen                                        | der Server bremst nur Anmeldungen                   |
| `index.html` nicht zwischenspeichern, `assets/` dauerhaft            | sonst sucht ein alter Stand nach gelöschten Dateien |
| `.wasm` als `application/wasm` ausliefern                            | sonst öffnen sich STEP und IFC langsamer            |

## Vor der ersten Auslieferung klären

- Lizenzpflichten von Open CASCADE (LGPL 2.1 mit Ausnahme) und web-ifc (MPL 2.0), am besten mit Rechtsberatung.
- Impressum, Datenschutzerklärung samt Möbelsuche bei Poly Haven, Nutzungsbedingungen, Name und Marke.
- Testbetrieb nach [Plan](testbetrieb.md) ohne offenen schweren Fehler.
