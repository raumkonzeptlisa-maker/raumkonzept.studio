# Plan für Phase 4: 3D-Ansicht

Status: **umgesetzt** ([ADR-0024](../adr/ADR-0024-3d-ansicht.md)) mit den empfohlenen Entscheidungen, wie am 2. Januar 2027 festgelegt.
Grundlage: Architektur v0.5 (Dokumente 5 und 10), ADR-0005, ADR-0007, ADR-0023.

## 1. Ziel

Das gezeichnete Geschoss steht als Modell im Raum. Plan und Modell zeigen dasselbe Dokument: Was im einen geändert wird, steht sofort im anderen. Körper und fertige 3D-Modelle lassen sich platzieren, die App weist auf Überschneidungen hin.

**Nicht in Phase 4:** parametrische Möbel, Materialien mit Bildern, Sonne und fotorealistische Bilder (Phase 5), Produkte aus der Bibliothek (Phase 6), Decken und Dächer.

## 2. Entscheidungen

| Nr. | Frage                            | Gewählt                                                                                                | Alternative                                                                         |
| --- | -------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| L1  | Wie entstehen Wände mit Löchern? | Aus senkrechten Prismen über den Wandstücken des Plans: neben, unter und über jeder Öffnung            | Ausschnitt mit Manifold: lädt WebAssembly für ein Ergebnis, das hier exakt vorliegt |
| L2  | Was lässt sich platzieren?       | Quader mit eigenen Maßen und GLB-Modelle aus einer Datei                                               | Warten auf Möbel und Bibliothek: Platzierung und Kollision blieben ungeprüft        |
| L3  | Wo liegen Modelle?               | In den Projektdateien; der Körper merkt sich den Fingerabdruck. Fehlt die Datei, steht dort ein Quader | In der Zeichnung selbst: macht jeden Speicherstand groß                             |
| L4  | Kollision                        | Hinweis mit Namen, nie ein Verbot                                                                      | Sperren: verhindert Zwischenschritte beim Einrichten                                |
| L5  | Schnitte                         | Der Kern schneidet die Prismen selbst, die Schnittfläche ist dadurch geschlossen                       | Abschneiden auf der Grafikkarte: zeigt hohle Wände                                  |
| L6  | Gespeicherte Ansichten           | Kamera und Schnitt als Objekt im Projekt, mit Rückgängig                                               | Nur auf dem Gerät: fehlt im Studio und in der Datei                                 |
| L7  | Rahmen der Szene                 | React Three Fiber für Kamera und Griffe, die Objekte verwaltet `packages/render` (ADR-0007)            | bleibt wie freigegeben                                                              |

## 3. Nachweise

| Schritt                     | Nachweis                                                                                     |
| --------------------------- | -------------------------------------------------------------------------------------------- |
| 4.1 Szene aus dem Dokument  | Rauminhalt der Wände stimmt mit Grundfläche mal Höhe abzüglich Öffnungen überein             |
| 4.2 Kamera, Auswahl, Griffe | Auswahl gilt in Plan und Modell; Ziehen im Modell ergibt denselben Befehl wie im Plan        |
| 4.3 Platzierung, Kollision  | gedrehte Körper gegen Wände und einander, auch knapp daneben; Vergleich mit einer Stichprobe |
| 4.4 Schnitte, Ansichten     | geschnittener Rauminhalt beider Hälften ergibt zusammen das Ganze                            |
| 4.5 GLB                     | geschriebene Datei wird wieder gelesen und hat dieselben Maße in Metern                      |
| P1 Leistung                 | 50.000 und 1 Million Dreiecke auf diesem Mac gemessen; der Messrechner fehlt weiterhin       |
