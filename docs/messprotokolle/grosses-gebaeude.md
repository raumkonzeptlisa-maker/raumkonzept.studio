# Messprotokoll: großes Gebäude

Gemessen am 02.01.2027 auf einem MacBook mit Intel Core i5-7267U (2 Kerne), 8 GB, macOS 13, Node 22.24. Wiederholen mit `pnpm --filter @interior-studio/core messung:gebaeude`.

Das Gebäude hat 4 Geschosse, 120 Räume und 1.440 Möbel, davon 960 mit Stückliste, zusammen 3.409 Objekte und 3,3 MB (als `.istudio` 0,27 MB).

## Rechenkern

| Vorgang                                     | Vorher     | Jetzt  |
| ------------------------------------------- | ---------- | ------ |
| Möbel verschieben, Dokument                 |            | 0,8 ms |
| Möbel verschieben, Plan des Geschosses      |            | 1,1 ms |
| Möbel verschieben, Überschneidungen         |            | 5,6 ms |
| Zeichnung nach dem Verschieben eines Möbels | rund 45 ms | 5,0 ms |
| Wand ändern, Plan des Geschosses            |            | 4,6 ms |
| Datei lesen und prüfen                      |            | 162 ms |
| Mengen                                      |            | 104 ms |
| Kalkulation                                 |            | 296 ms |
| Platz für fünf Möbel suchen                 | 738 ms     | 161 ms |
| Zuschnitt, erste Berechnung                 | 78,8 s     | 1,1 s  |
| Zuschnitt, nach dem Verschieben von Möbeln  | 78,8 s     | 65 ms  |

Der schnellere Zuschnitt liefert dasselbe Ergebnis: verglichen an 300 zufälligen Aufträgen.

## App im Browser (Chromium, Fenster 1280 × 800)

| Vorgang                                 | Ergebnis                                                     |
| --------------------------------------- | ------------------------------------------------------------ |
| Datei importieren                       | 0,5 s                                                        |
| Projekt öffnen                          | 0,7 s                                                        |
| 3D-Modell zum ersten Mal öffnen         | 3,8 s, danach 0,8 s                                          |
| 3D-Modell drehen, ein Geschoss          | 60 Bilder je Sekunde                                         |
| Möbel im Plan ziehen                    | kein Aussetzer über 50 ms, beim Loslassen einmal 60 ms       |
| Kalkulation mit 1.440 Zeilen öffnen     | 1,7 s Aussetzer                                              |
| Zeile der Kalkulation ändern            | vier Aussetzer von je rund 0,2 s                             |
| Zuschnitt mit über 1.400 Platten öffnen | unter 2 s. Zuerst 12 Platten je Material, der Rest per Knopf |

## Grenzen

- Nicht gemessen: Windows, Safari, Firefox, Projekte mit vielen Materialbildern und aufwendigen Modellen, das gerechnete Bild eines ganzen Geschosses.
- Die Kalkulation wird mit weit über 1.000 verschiedenen Möbeln träge. Für übliche Innenraumprojekte ist das kein Hindernis.
