# Sicherheitsprüfung

Eigene Prüfung des Codes am 02.01.2027. **Eine Prüfung durch Außenstehende hat es noch nicht gegeben.** Sie gehört vor den ersten Betrieb mit echten Kundendaten.

## Gefunden und behoben

| Nr. | Fund                                                                                                                            | Folge                                                                     | Jetzt                                                                                                         |
| --- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| 1   | Hinter einem Webserver sah der Server nur dessen Adresse. Die Bremse für Anmeldeversuche hätte alle Personen zusammengezählt    | Jemand Fremdes hätte mit falschen Passwörtern alle aussperren können      | Vom eigenen Rechner wird die weitergereichte Adresse gelesen, von anderen nicht. Zwei Tests in `auth.test.ts` |
| 2   | Im Browser fehlte die Inhaltssperre, die es in der Desktop-App schon gab                                                        | Eine eingeschleuste Zeile hätte Skripte von fremden Adressen laden können | Beide nutzen dieselben Regeln aus `tauri.conf.json`                                                           |
| 3   | Antworten des Servers ließen sich als Seite öffnen                                                                              | gering                                                                    | Jede Antwort verbietet Inhalte und Einbettung                                                                 |
| 4   | Die Desktop-App kannte die Endungen `.step`, `.stl` und `.usdz` nicht. Kein Sicherheitsfehler, aber die Ausgabe scheiterte dort | Ausgabe nicht möglich                                                     | Ergänzt. Ein Test vergleicht jede Endung, die die App ausgibt                                                 |

## Geprüft und in Ordnung

- **Rechte:** Jede Adresse des Servers verlangt eine Anmeldung, außer sie steht auf einer festen Liste. Ein Test geht alle durch. Zusätzlich trennt die Datenbank die Studios durch Zeilensperren.
- **Anmeldung:** Cookies sind für Skripte unlesbar und gehen nur an die eigene Seite. Anfragen fremder Seiten lehnt der Server ab. Falsches Passwort und unbekannte Adresse sehen gleich aus.
- **Links für Auftraggeber:** 256 Bit Zufall, gespeichert nur als Fingerabdruck, mit Ablauf. Der Schlüssel steht hinter `#` und damit in keinem Serverprotokoll.
- **Dateien:** Grenzen für Größe, Anzahl und entpackte Menge, keine Pfade nach außen, keine Programme und Skripte. Tabellen entschärfen Formeln.
- **Desktop-App:** Die Oberfläche kann keinen Pfad und keinen Server vorgeben. Der Sitzungsschlüssel liegt im Schlüsselspeicher des Systems.
- **Seite:** kein eingefügtes HTML, kein ausgeführter Text. Formeln rechnet ein eigener Leser.
- **Bibliotheken:** `pnpm audit --prod` ohne Fund am 02.01.2027. Vier mittlere Funde betreffen nur Werkzeuge zum Entwickeln (ESLint, Drizzle Kit).

## Bewusst gelockert

**Die Möbelsuche darf drei fremde Adressen erreichen** (Phase 12): `api.polyhaven.com`, `cdn.polyhaven.com` und `dl.polyhaven.org`. Vorher war jede fremde Adresse gesperrt.

| Gefahr                                                          | Gegenmittel                                                                                                                                |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Poly Haven erfährt Internetadresse und geladene Modelle         | Keine Verbindung vor der Zustimmung, sie lässt sich zurücknehmen. Suchtext, Projekte und Kundendaten gehen nicht hinaus                    |
| Jemand schiebt über diese Adressen schädliche Inhalte ein       | Skripte von dort bleiben verboten. Angenommen werden nur Liste, Modell und Bild in erwarteter Form und Größe, danach prüft der Modellleser |
| Eine eingeschleuste Zeile schickt Daten an eine dieser Adressen | Restrisiko. Die Adressen gehören nur Poly Haven, lesen könnte solche Daten also nur der Betreiber                                          |
| Die Sperre öffnet sich unbemerkt weiter                         | Ein Modultest vergleicht die Regeln mit den drei Adressen, der Selbsttest der Desktop-App im Programmfenster                               |

## Offen

- Prüfung durch Außenstehende, mit Angriffsversuchen auf einen laufenden Server.
- Bekannte Schwächen der Rust-Pakete: Das Werkzeug `cargo audit` ist nicht installiert.
- Kopfzeilen und Grenzen, die erst der Webserver setzt, siehe [Veröffentlichung](veroeffentlichung.md).
- Auf dem Gerät liegen Projekte unverschlüsselt. Schutz bieten das Benutzerkonto und die Festplattenverschlüsselung des Systems.
- Datenschutz: Verzeichnis der Verarbeitungen, Verträge mit Hoster und E-Mail-Dienst und die Datenschutzerklärung fehlen. In die Erklärung gehört auch die Verbindung zu Poly Haven.
