# ADR-0024: Modell, Körper und Ansichten

Status: akzeptiert (Phase 4, Entscheidungen L1 bis L7)
Datum: 2027-01-02

## Entscheidung

- **Das Modell ist eine Ableitung wie der Plan.** `solidsOf` im Kern macht aus einem Geschoss senkrechte Körper: Wandstücke, Brüstung, Sturz, Boden, Scheibe, Türblatt, Möbel. Es gibt keinen Abgleich zwischen Plan und Modell, der fehlschlagen könnte.
- **Wandöffnungen entstehen ohne Manifold.** Die Wand besteht aus Stücken neben, unter und über der Öffnung. Das Ergebnis ist exakt und braucht kein WebAssembly. Manifold folgt dort, wo Körper wirklich verschnitten werden. ADR-0005 gilt weiter.
- **Ein Schnitt ist eine Rechnung im Kern.** Jede Hälfte bleibt ein geschlossener Körper.
- **Ein Körper besteht aus Beschreibung und Aufstellung.** Mehrere Aufstellungen teilen sich Name, Maße und Farbe. Mit der letzten Aufstellung verschwindet auch die Beschreibung.
- **Modelldateien liegen bei den Projektdateien.** Der Körper merkt sich ihren Fingerabdruck. Fehlt die Datei, steht an der Stelle ein Quader mit denselben Maßen, und die App nennt das Modell.
- **Überschneidungen sind Hinweise, keine Verbote.** Berühren ist erlaubt.
- **Drei Ebenen Zuständigkeit:** Der Kern rechnet in Millimetern, `packages/render` baut daraus Netze und rechnet an einer Stelle in Meter um, React Three Fiber führt nur Kamera und Licht (ADR-0007).

## Ergebnis des Prototyps P1

Gemessen mit der Szene der App, 40 Möbelmodellen und Schatten bei 1600 x 1000 Punkten, auf einem Mac mit Intel Iris Plus 650 (`prototypes/p1-szene`):

| Szene                              | Ziel          | Median je Bild | 95 % der Bilder | Auswahl (95 %) |
| ---------------------------------- | ------------- | -------------- | --------------- | -------------- |
| 50.000 Dreiecke                    | unter 16,7 ms | 13,3 ms        | 23,2 ms         | 1,2 ms         |
| 1 Million, ein Modell 40-mal       | unter 33,3 ms | 28,0 ms        | 35,0 ms         | 0,2 ms         |
| 1 Million, 40 verschiedene Modelle | unter 33,3 ms | 27,8 ms        | 35,4 ms         | 0,3 ms         |

Im Median sind alle Ziele erreicht, einzelne Bilder dauern länger. **Vorläufig bestanden**: Das Urteil auf dem Messrechner und unter Windows steht aus.

## Einzelheiten

| Thema                | Festlegung                                                                                                                               |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Große Koordinaten    | jedes Netz zählt ab einer eigenen Ecke, deshalb zittert auch weit vom Ursprung nichts                                                    |
| Neu bauen            | nur Teile, deren Körper, Farbe oder Modell sich geändert haben                                                                           |
| Auswahl              | bei Modellen über den Quader darum, nicht über jedes Dreieck. Eine Suchbibliothek ist dadurch nicht nötig                                |
| Ziehen im Modell     | Möbel sofort, Wände und Öffnungen erst nach dem Anklicken, sonst verschöbe jedes Drehen etwas                                            |
| An die Wand rücken   | bis 120 mm Abstand, mit dem Rücken zur Wand, auch im Plan                                                                                |
| Geschnittene Modelle | zeigen den Quader, denn das fremde Netz ließe sich nicht verlässlich schließen                                                           |
| GLB aufnehmen        | nur eine Datei, die alles enthält. Verweise nach außen, Komprimierung und mehr als eine Million Dreiecke lehnt die App mit Begründung ab |
| Desktop              | die Sicherheitsregel erlaubt zusätzlich `blob:` beim Laden, denn eingebettete Bilder kommen aus der Datei selbst                         |
| Alte Versionen       | `requiredFeatures: ['bodies']`: Sie öffnen Projekte mit Körpern oder Ansichten nur zum Lesen                                             |

## Folgen

- Decken, Dächer und mehrere Geschosse gleichzeitig fehlen.
- Beim Ziehen rücken Möbel nicht aneinander. Das folgt mit den Schränken in Phase 5.
- Ohne WebGL 2 gibt es keine 3D-Ansicht; die App sagt es, der Plan funktioniert weiter.
