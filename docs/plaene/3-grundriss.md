# Plan für Phase 3: Grundriss und Plan-PDF

Status: **umgesetzt** am 2. Januar 2027 mit den empfohlenen Entscheidungen. Ergebnis: [ADR-0023](../adr/ADR-0023-grundriss.md).
Grundlage: Architektur v0.5 (Dokument 5, 8 und 10), ADR-0003, ADR-0012.

## 1. Ziel

Ein Geschoss lässt sich maßgenau zeichnen: Wände, Türen, Fenster, Räume mit Fläche, Maße. Der Plan kommt als PDF im Maßstab heraus. Ein Raum von 4200 × 3600 mm hat genau 15,12 m², und 1 m misst im Ausdruck 1:50 genau 20 mm.

**Nicht in Phase 3:** gebogene Wände, Dachschrägen, mehrschalige Wände, Treppen, 3D (Phase 4), DXF und IFC (Phase 7), PDF als Unterlage zum Nachzeichnen.

## 2. Entscheidungen

| Nr. | Frage                       | Gewählt                                                                                  | Alternative                                                                   |
| --- | --------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| K1  | Was ist eine Wand?          | Gerade Achse mit Dicke. Gehrungen, Anschlüsse und Räume werden daraus abgeleitet         | Umriss speichern: Ecken und Flächen könnten auseinanderlaufen                 |
| K2  | Prototyp P3                 | Direkt als Kern mit 200 Testgrundrissen und unabhängiger Gegenrechnung, wie zuvor bei P5 | Erst Wegwerfcode: doppelte Arbeit ohne neue Erkenntnis                        |
| K3  | Womit rechnen?              | Eigener Code ohne Bibliothek. Manifold folgt mit 3D                                      | Manifold schon hier: lädt große Technik für ein ebenes Problem                |
| K4  | Was merkt sich ein Raum?    | Seine Wandseiten. Fehlt eine Wand, gilt er als offen, und die App sagt das               | Raum automatisch neu bilden: Name und Notiz hingen plötzlich am falschen Raum |
| K5  | Was zählt als Fläche?       | Lichte Fläche zwischen den Wandseiten, ohne Türnischen                                   | Flächen nach WoFlV oder DIN 277: brauchen Höhen und Regeln, eigener Schritt   |
| K6  | Was heißt „4200 eintippen“? | Beim Raum das lichte Maß. Bei einer einzelnen Wand wahlweise Achse oder Innenseite       | Immer Achse: Aufmaße sind lichte Maße                                         |
| K7  | PDF (Prototyp P7)           | Eigener kleiner Schreiber für Linien, Flächen und Text mit eingebauter Schrift           | Bibliothek: für Vektorpläne groß, und die verbreitete wird kaum gepflegt      |
| K8  | Maße                        | Maßketten hängen an Wandecken und Öffnungen und gehen bei Änderungen mit                 | Feste Zahlen: veralten unbemerkt                                              |
| K9  | Ältere Programmversionen    | Ein Projekt mit Wänden öffnen sie nur zum Lesen                                          | Bearbeiten erlauben: Ein gelöschtes Geschoss ließe Wände ohne Bezug zurück    |

## 3. Schritte und Nachweise

| Schritt              | Ergebnis                                                         | Nachweis                                                                        |
| -------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 3.1 Zeichenfläche    | Plan-Panel mit Verschieben, Zoom, Fang und Zahleneingabe         | Referenzraum per Tastatur und per Maus gleich; Fangpunkte werden benannt        |
| 3.2 Wände, Öffnungen | Wände zeichnen, verschieben, ändern; Türen, Fenster, Durchgänge  | 200 Testgrundrisse, mindestens 195 gültig; zufällige Änderungen samt Rückgängig |
| 3.3 Räume            | Flächen, Umfang, Raumstempel                                     | 15,12 m²; unabhängige Gegenrechnung; gelöschte Wand führt zur Warnung           |
| 3.4 Maße, Ebenen     | Maßketten, Ebenen ausblenden und sperren                         | Maß folgt der Wand; gesperrte Ebene lässt sich nicht anfassen                   |
| 3.5 Plan-PDF         | 1:20, 1:50, 1:100 auf A4 und A3, mit Plankopf und Maßstabsbalken | 1 m ergibt 20 mm im PDF; Datei öffnet sich in Vorschau und Browser; Umlaute     |

Ziel für die Geschwindigkeit: Ein Raum mit 12 Wänden und 6 Öffnungen ist unter 200 ms neu berechnet.

## 4. Risiken

| Risiko                               | Gegenmaßnahme                                                                                   |
| ------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Sonderfälle bei Wandanschlüssen (R2) | Testgrundrisse mit spitzen Winkeln, verschiedenen Dicken, freien Enden, Kreuzungen und Pfeilern |
| Stiller Fehler in einer Fläche       | Ungültige Umrisse ergeben keine Fläche, sondern einen benannten Hinweis                         |
| Zeichnen ohne Maus                   | Räume, Wände und Öffnungen stehen auch als Liste mit Zahlenfeldern bereit                       |
