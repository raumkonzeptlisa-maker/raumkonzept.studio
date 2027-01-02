# Plan für Phase 5: Modellierung und Rendering

Status: **umgesetzt** ([ADR-0025](../adr/ADR-0025-modellierung-und-rendering.md)) mit den empfohlenen Entscheidungen, wie am 2. Januar 2027 festgelegt.
Grundlage: Architektur v0.5 (Dokumente 1, 5 und 10), ADR-0005, ADR-0024.

## 1. Ziel

Möbel entstehen aus Maßen und Regeln, Oberflächen aus Materialien, Mengen aus dem Projekt selbst. Körper lassen sich frei formen. Aus jedem Blick wird ein Bild mit echtem Lichtverlauf.

**Nicht in Phase 5:** Artikel, Preise und Verschnitt (Phase 6), STEP-Dateien und Rundungen an Kanten (Phase 7), Zuschnittplan (Phase 8).

## 2. Entscheidungen

| Nr. | Frage                                     | Gewählt                                                                   | Alternative                                                                                    |
| --- | ----------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| M1  | Womit rechnen Möbelregeln?                | Eigene kleine Formelsprache mit deutschen Namen, ohne Ausführung von Code | JavaScript in der Datei: fremde Projekte könnten Befehle ausführen                             |
| M2  | Woher kommen Plan, Modell und Stückliste? | Aus derselben Teileliste, jedes Mal neu berechnet                         | Gespeicherte Stückliste: veraltet unbemerkt                                                    |
| M3  | Wo liegen Materialien?                    | Im Projekt, mit Bild in wirklicher Größe                                  | In einer Bibliothek: folgt in Phase 6 und füllt dann diese Tabelle                             |
| M4  | Wie ist ein freier Körper gespeichert?    | Als geschlossene Hülle aus ebenen Flächen                                 | Als Liste von Arbeitsschritten: braucht beim Öffnen jedes Mal das Rechenwerk                   |
| M5  | Womit wird verschnitten?                  | Manifold 4.0.0, geprüft mit Prototyp P2                                   | Open CASCADE: 23 bis 49 MB, nötig erst für STEP                                                |
| M6  | Womit entstehen gerechnete Bilder?        | Eigener Bildrechner auf dem Prozessor, in Hintergrundprozessen            | `three-gpu-pathtracer`: brachte auf diesem Mac die Grafikkarte samt Arbeitsansicht zum Absturz |
| M7  | Sonnenstand                               | Selbst berechnet nach dem Verfahren der NOAA                              | Dienst im Netz: funktioniert offline nicht                                                     |

## 3. Nachweise

| Schritt                       | Nachweis                                                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 5.1 Parametrische Möbel       | Referenzschrank ergibt genau 44 Teile ohne Überlappung; vier Vorlagen mit je 40 zufälligen Maßen                 |
| 5.2 Ziehen, Drücken, Boolesch | 150 zufällige Paare: Vereinigung, Abzug und Schnittmenge ergänzen sich im Rauminhalt; jede Hülle ist geschlossen |
| 5.3 Materialien               | Materialwechsel ändert Bild und Mengenliste                                                                      |
| 5.4 Licht und Sonne           | Sonnenstand gegen bekannte Werte; Lichtstrom und Beleuchtungsstärke gegen Formeln                                |
| 5.5 Bild                      | Abstandsgesetz, geschlossener Raum nach Ulbricht, Energieerhaltung, Fenster mit und ohne gezielte Suche gleich   |
| 5.6 Netz bearbeiten           | Fläche, Kante und Ecke verschieben; der Körper bleibt geschlossen und steht weiter am selben Ort                 |
