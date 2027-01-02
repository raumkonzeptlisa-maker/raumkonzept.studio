# ADR-0020: Aufgaben, Termine und Dateien

Status: akzeptiert (Meilenstein 2.3, Entscheidungen H1 bis H5)
Datum: 2027-01-02

## Entscheidung

- **Aufgaben, Termine und Dateien stehen nicht im Projektdokument.** Ein „Rückgängig“ beim Zeichnen darf keine erledigte Aufgabe wieder öffnen und keine gelöschte Datei zurückholen. Sie haben eigene Bereiche im lokalen Speicher und auf dem Server eigene Tabellen.
- **Zwei Orte, eine Oberfläche**, wie bei den Kunden (ADR-0019): auf dem Gerät mit Bezug zum Projekt, im Studio mit Bezug zum Kunden. Beide erfüllen dieselbe Schnittstelle `EntryRegister`. Für Projekte im Studio gilt ADR-0021.
- **Dateien liegen auf dem Gerät**, bei Projekten im Studio auch dort (ADR-0021). Gleicher Inhalt liegt einmal da, erkannt an SHA-256, und verschwindet mit der letzten Verwendung.
- **Die `.istudio`-Datei ist die Sicherung und enthält alles.** „Ohne Kundendaten exportieren“ lässt Aufgaben, Termine und Dateien ganz weg, denn in Fotos und Notizen erkennt die App nichts Persönliches.
- **Die Planung ist eine Liste nach Dringlichkeit**, kein Monatskalender. Die App erinnert nicht und gleicht nichts mit anderen Kalendern ab. Einzelne Termine gibt sie als `.ics` aus.

## Einzelheiten

| Thema                 | Festlegung                                                                                                                                                                                           |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Zeiten                | Termine als Zeitpunkt in Weltzeit, angezeigt in der Zeitzone des Geräts; Fälligkeiten und ganztägige Termine als reiner Tag, der sich nie verschiebt                                                 |
| Gleichzeitiges Ändern | wie bei den Kunden über eine Fassungsnummer, samt Hinweis auf die nicht gespeicherte Eingabe                                                                                                         |
| Rechte im Studio      | Mitarbeit ändert nur Aufgaben, die sie angelegt hat oder für die sie zuständig ist, löscht nur selbst angelegte und ändert keine Termine                                                             |
| Weggefallene Verweise | geht ein Mitglied oder verschwindet ein Kunde, leert die Datenbank nur diesen Verweis; Aufgabe und Termin bleiben                                                                                    |
| Protokoll             | nur die Namen der geänderten Felder, nie der Inhalt                                                                                                                                                  |
| Grenzen               | 25 MB je Datei, 200 MB und 2000 Dateien je Projekt                                                                                                                                                   |
| Erlaubte Arten        | feste Liste in `packages/core/src/files.ts`; die Desktop-App führt dieselbe Liste, ein Test vergleicht beide                                                                                         |
| Vorschau              | nur JPEG, PNG und WebP; alles andere wird gesichert, nie geöffnet oder ausgeführt                                                                                                                    |
| Gleicher Name         | wird eine weitere Fassung, frühere bleiben abrufbar                                                                                                                                                  |
| Dateiformat           | `planning.json` und `blobs/<2 Zeichen>/<SHA-256>`, beide über das Manifest geprüft; ältere Dateien öffnen sich unverändert, ältere Programme nennen die neuen Teile und übernehmen sie nicht         |
| Verpacken             | in einem Worker und mit eigenem ZIP-Schreiber, der Inhalte nur anhängt statt sie im Speicher zu sammeln; die Desktop-App bekommt die Datei in Stücken, schreibt daneben und tauscht erst am Ende aus |
| Lokaler Speicher      | Version 3 ergänzt nur `tasks`, `appointments`, `files` und `blobs`                                                                                                                                   |
| Archivierte Projekte  | ihre Einträge fehlen in der Planung, bis das Projekt zurückkommt                                                                                                                                     |

## Messung

Ein Projekt mit acht Dateien zu je 25 MB, zusammen 209,7 MB. Gerät: Mac mit 2 Kernen und 8 GB.

| Schritt                     | Browser (Chromium) | Mac-App     |
| --------------------------- | ------------------ | ----------- |
| Dateien ablegen             | 1,8 s              | 2,3 s       |
| Verpacken, prüfen, sichern  | 4,2 s              | 7,4 s       |
| Einlesen                    | 2,0 s              | 3,1 s       |
| Längste Pause der Bedienung | 29 ms              | 476 ms      |
| Arbeitsspeicher, Höchstwert | 473 MB             | rund 990 MB |

Der Inhalt war danach in beiden Fällen bytegleich, in der Mac-App auch nach einem Neustart. Die Grenze von 200 MB bleibt. Höher sollte sie ohne neue Messung nicht werden.

## Folgen

- Fällt das Gerät aus oder räumt der Browser auf, sind Dateien ohne Export verloren. Das Panel „Dateien“ sagt das.
- In der Mac-App stockt die Bedienung bei sehr großen Projekten beim Sichern kurz, weil jedes Stück über die Brücke zum Programm läuft.
- Das Studio lädt alle Aufgaben und Termine. Bei vielen tausend Einträgen wird eine Auswahl auf dem Server nötig.
