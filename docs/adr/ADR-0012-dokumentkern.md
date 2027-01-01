# ADR-0012: Dokumentkern mit Befehlen und Rückgängig

Status: akzeptiert (Umsetzung der freigegebenen Roadmap, Meilenstein 1.2)
Datum: 2027-01-01

## Entscheidung

- Das Projektdokument folgt Schema v1 aus v0.4.1. Umgesetzt sind Projekt, Kunde, Geschoss und Platzierung. Weitere Objektarten kommen in der Phase, die sie braucht.
- Jede Änderung ist ein benannter Befehl. Immer erzeugt daraus den Weg vor und zurück (Patches).
- Nach jedem Befehl werden nur das geänderte Objekt und seine Verweise geprüft. Beim Öffnen wird das ganze Dokument geprüft.
- Die Prüfung verändert das Dokument nie. Unbekannte Felder und Tabellen bleiben erhalten.
- Löschen ist verboten, solange ein anderes Objekt darauf verweist. Es wird nichts still mitgelöscht.
- Der Kern liest keine Uhr. Den Zeitpunkt übergibt der Aufrufer.

| Bibliothek | Version | Lizenz | Zweck                                         |
| ---------- | ------- | ------ | --------------------------------------------- |
| immer      | 11.2.26 | MIT    | Unveränderliche Daten, Patches für Rückgängig |
| zod        | 4.6.7   | MIT    | Prüfung des Schemas                           |
| uuid       | 14.0.3  | MIT    | Kennungen UUID v7                             |
| tsx        | 4.x     | MIT    | Messskript starten, nur Entwicklung           |

## Begründung

Patches machen Rückgängig für jeden Befehl ohne eigenen Gegenbefehl möglich. Sie lassen sich als JSON speichern und dienen in Meilenstein 1.3 als Journal.

Gemessen am 2027-01-01 auf einem MacBook mit i5-7267U, 8 GB und Node 22.24.0, mit 10.000 Möbeln und 3,6 MB JSON:

| Vorgang               | Median  | 95 % unter |
| --------------------- | ------- | ---------- |
| Verschieben           | 5,1 ms  | 8,5 ms     |
| Platzieren            | 5,0 ms  | 7,9 ms     |
| Löschen               | 16,4 ms | 21,6 ms    |
| Rückgängig            | 4,6 ms  | 7,0 ms     |
| JSON lesen und prüfen | 90,8 ms | 105,5 ms   |

Das ist noch nicht der festgelegte Messrechner und keine Messung im Browser.

## Folgen

- Eine neue Objektart braucht Einträge in `schema.ts`, ihre Verweise in `references.ts` und eigene Befehle.
- Beim Ziehen mit der Maus wird erst beim Loslassen ein Befehl ausgeführt.
- Ein neues Dokumentschema braucht eine Migration und ein Golden File der alten Version. Die Migrationskette ist bisher nur mit einem künstlichen Testschema geprüft, weil es erst eine Version gibt.
- Der Verlauf ist noch nicht begrenzt und endet mit der Sitzung. Das Speichern folgt in 1.3.
- Festgehaltene Produktrevisionen bleiben stehen, auch wenn das letzte Möbel damit gelöscht wird.
- Der Projektstatus im SQL-Entwurf nutzt jetzt dieselben Werte wie das Dokument.
