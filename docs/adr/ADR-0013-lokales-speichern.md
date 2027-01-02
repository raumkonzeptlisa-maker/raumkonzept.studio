# ADR-0013: Lokales Speichern und Dateiformat

Status: akzeptiert (Umsetzung der freigegebenen Roadmap, Meilenstein 1.3)
Datum: 2027-01-01

## Entscheidung

- Projekte liegen in der Browserdatenbank IndexedDB. Jede Änderung wird sofort an ein Journal angehängt, nach 200 Einträgen entsteht ein neuer vollständiger Stand.
- Jeder Schreibvorgang ist eine Transaktion: Entweder wird alles geschrieben oder nichts.
- Jede gespeicherte Änderung hat eine fortlaufende Nummer. Erwartet ein Fenster eine andere, hat ein zweites Fenster geschrieben. Dann wird nichts überschrieben, sondern ein Konflikt gemeldet.
- Nach einem Absturz ist der letzte bestätigte Stand ohne Rückfrage da. Die in v0.4.1 vorgesehene Frage „Wiederherstellen?“ entfällt.
- Die Nummer des Speicherstands (`revision`) steigt beim Export, nicht bei jeder Änderung.
- `.istudio` ist ein ZIP mit `manifest.json` und `document.json`. Jede geschriebene Datei wird sofort probeweise gelesen. Aufgaben, Termine und Dateien ergänzt ADR-0020.
- Fremde Dateien liest ein eigener Worker mit Grenzen für Größe, Anzahl und Zeit.

| Bibliothek     | Version | Lizenz     | Zweck                                  |
| -------------- | ------- | ---------- | -------------------------------------- |
| idb            | 8.0.4   | ISC        | Dünne Hülle um IndexedDB               |
| fflate         | 0.8.4   | MIT        | ZIP lesen und schreiben                |
| fake-indexeddb | 6.2.9   | Apache-2.0 | Datenbank in Tests, nicht ausgeliefert |

## Begründung

Gemessen am 2027-01-01 in Firefox 162 auf einem MacBook mit i5-7267U und 8 GB, mit 10.000 Möbeln:

| Vorgang                                          | Zeit   |
| ------------------------------------------------ | ------ |
| Änderung ausführen und speichern, Median von 100 | 5 ms   |
| Langsamste der 100 Änderungen                    | 43 ms  |
| Projekt öffnen                                   | 231 ms |
| `.istudio` schreiben und prüfen                  | 779 ms |
| `.istudio` lesen und prüfen                      | 331 ms |

Zehnmal wurde Firefox mitten im Schreiben hart beendet. In allen zehn Fällen war jede bestätigte Änderung noch da. Das ist nicht der festgelegte Messrechner.

## Folgen

- Ein Browser darf Website-Daten löschen, etwa bei Platzmangel. Die Übersicht weist darauf hin und bietet an, Schutz anzufordern. Eine echte Sicherung ist nur der Export.
- Der Verlauf für Rückgängig endet beim Schließen des Projekts.
- Katalog und große Dateien fehlen im Dateiformat noch. Enthält eine Datei solche Teile, nennt der Import sie, übernimmt sie aber nicht.
- Eine gemeinsame Sicherung aller Projekte gibt es noch nicht.
- Vor der ersten echten Schemamigration muss der alte Stand gesichert werden. Das ist noch nicht gebaut, weil es erst Schema v1 gibt.
