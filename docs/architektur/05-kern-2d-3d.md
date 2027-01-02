# 5. Der eigene 2D-/3D-Kern

## 5.1 Ein Modell, mehrere Ansichten

```text
Command ─► Projektdokument ─► Abhängigkeitsgraph ─► Geometrie im Worker
                                                        │
                  ┌───────────────┬─────────────────────┼──────────────────┐
                  ▼               ▼                     ▼                  ▼
            Zeichenmodell     3D-Szene              Mengen            Exportadapter
          (Plan, Schnitt)   (Three.js)          (Stückliste)        (IFC, DXF, GLB)
```

Der Plan ist keine zweite Zeichnung, sondern eine Ableitung des Modells. Wird eine Wand im Plan verschoben, ändert sich das Dokument, und die 3D-Ansicht folgt. Es gibt keinen Abgleich zwischen 2D und 3D, der fehlschlagen könnte.

Der Abhängigkeitsgraph berechnet nur neu, was betroffen ist: Eine verschobene Tür betrifft eine Wand und ihre Räume, nicht das ganze Haus.

## 5.2 Einheiten und Koordinaten

- Intern: Millimeter, 64 Bit, x nach rechts, y nach hinten, z nach oben.
- Three.js rechnet in Metern mit y nach oben. Die Umrechnung geschieht an genau einer Stelle im Paket `render`, mit Faktor 0,001.
- Die Grafikkarte rechnet nur mit 32 Bit. Die Szene wird deshalb relativ zu einem Bezugspunkt nahe der Kamera dargestellt. Das verhindert Zittern bei großen Koordinaten.

## 5.3 Objektarten

| Objekt              | Wahrheit                                    | Geometrie                               | Kennzeichen |
| ------------------- | ------------------------------------------- | --------------------------------------- | ----------- |
| Wand, Boden, Decke  | Achse, Höhe, Schichtaufbau                  | Versatz der Achse, Gehrung, Extrusion   | E           |
| Öffnung             | Verweis auf Wand, Position, Maße            | Ausschnitt mit Manifold                 | E           |
| Raum                | begrenzende Wandseiten                      | abgeleitetes Polygon                    | E           |
| Plattenmöbel        | Parameter und Teileregeln                   | je Teil eine extrudierte Kontur         | E           |
| Freier Körper       | Liste von Arbeitsschritten (Extrusion usw.) | Manifold; Open CASCADE für exakte Fasen | E           |
| Netzkörper          | Punkte, Kanten, Flächen                     | Halbkanten-Struktur, direktes Ziehen    | E           |
| Importiertes Modell | Datei mit Fingerabdruck                     | unverändertes Netz                      | R           |

Drei Regeln aus v0.4.1 bleiben gültig:

- **Plattenmöbel:** Die Teile sind die Wahrheit. Stückliste und 3D-Modell können deshalb nicht auseinanderlaufen.
- **Räume:** Ein Raum merkt sich seine Wandseiten. Wird eine Wand gelöscht, warnt die App, statt still einen anderen Raum zu erzeugen.
- **Kein stiller Fehler:** Schlägt eine Geometrie fehl, bleibt das letzte gültige Ergebnis sichtbar und das Objekt wird markiert.

## 5.4 Aufgaben der Geometriekerne

| Kern                    | Aufgabe                                                       | Laden                         |
| ----------------------- | ------------------------------------------------------------- | ----------------------------- |
| Eigener TypeScript-Code | Wandachsen, Fangpunkte, Maße, Flächen                         | immer                         |
| Manifold                | Ausschnitte, Vereinigung, Schnitt, Extrusion, 2D-Querschnitte | im Worker beim Öffnen         |
| Open CASCADE            | STEP lesen und schreiben, exakte Rundungen und Fasen          | erst beim Aufruf der Funktion |

Für Versatz und Vereinigung von Polygonen war Clipper2 beschlossen. Prototyp P3 prüft zuerst die in Manifold enthaltene Querschnittsfunktion, die in PA-1 bereits korrekt gerechnet hat. Reicht sie aus, entfällt eine Bibliothek.

## 5.5 Parametrik

Parameter dürfen Zahlen oder Formeln sein, zum Beispiel `(breite - 2 * plattendicke) / felder`. Ein eigener Auswerter ohne Codeausführung berechnet sie. Zirkelbezüge werden mit Angabe der Formel gemeldet. Der Referenzschrank mit 44 Teilen aus v0.4.1 bleibt der verbindliche Testfall.

## 5.6 2D-Plan

Der Kern erzeugt ein **Zeichenmodell** aus Linien, Flächen, Schraffuren, Texten und Maßen in echten Millimetern. Vier Ausgaben nutzen es: Bildschirm (Canvas), PDF, SVG und DXF. Was auf dem Bildschirm steht, entspricht dadurch dem Ausdruck.

Umfang für Phase 3: Objektfang (Endpunkt, Mitte, Schnittpunkt, Lot, Achse), Zahleneingabe beim Zeichnen, Maßketten, Raumstempel, Ebenen, Linienstärken, Maßstäbe 1:20, 1:50 und 1:100.

## 5.7 3D-Darstellung und Rendering

| Stufe           | Technik                        | Zweck                      | Kennzeichen |
| --------------- | ------------------------------ | -------------------------- | ----------- |
| Arbeitsansicht  | Three.js mit WebGL2            | flüssiges Arbeiten         | R           |
| Präsentation    | wie oben, höhere Qualität      | Kundentermin               | R           |
| Fotorealistisch | eigener Bildrechner (ADR-0025) | Bilder ohne Zusatzprogramm | R, Risiko   |
| Extern          | Blender mit Cycles             | höchste Qualität           | R, Auflagen |

**Warum WebGL2 die Basis ist:** WebGPU im Safari-Unterbau setzt macOS 26 voraus ([WebKit](https://bugs.webkit.org/show_bug.cgi?id=299237)). Tauri nutzt auf dem Mac genau diesen Unterbau. Auf älteren Macs, auch auf diesem mit macOS 13, gäbe es sonst keine 3D-Ansicht in der Desktop-App.

**Blender** steht unter der GPL. Vorgesehen ist ein getrenntes Programm, das über Dateien angesprochen wird, kein Einbau. Die Lizenzfolgen werden vor einer Auslieferung juristisch geprüft.

## 5.8 Leistungsbudgets

Zielwerte aus v0.4.1, **noch nicht gemessen**, soweit nicht anders angegeben. Messwerte mit einem ganzen Gebäude stehen im [Protokoll](../messprotokolle/grosses-gebaeude.md):

| Vorgang                                  | Ziel                 | Nachweis                                          |
| ---------------------------------------- | -------------------- | ------------------------------------------------- |
| Änderung am Dokument mit 10.000 Objekten | unter 5 ms           | P5                                                |
| Raum mit 12 Wänden und 6 Öffnungen       | unter 200 ms         | P3                                                |
| Referenzschrank neu berechnen            | unter 100 ms         | P4                                                |
| Boolesche Operation bis 20.000 Dreiecke  | unter 50 ms          | P2: 16,7 ms in der Sandbox; Messrechner steht aus |
| Raum mit Möbeln, rund 50.000 Dreiecke    | 60 Bilder je Sekunde | P1                                                |
| 1 Million Dreiecke                       | 30 Bilder je Sekunde | P1                                                |
| Auswahl per Klick                        | unter 16 ms          | P1                                                |

Mittel dafür: gleiche Möbel nur einmal im Grafikspeicher, räumlicher Suchindex, vereinfachte Modelle in der Ferne, komprimierte Texturen, Neuzeichnen nur bei Änderung. Die Bibliothek lädt Listen seitenweise und zeichnet nur sichtbare Einträge.
