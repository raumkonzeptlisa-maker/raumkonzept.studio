# ADR-0023: Wände, Räume und Plan-PDF

Status: akzeptiert (Phase 3, Entscheidungen K1 bis K9)
Datum: 2027-01-02

## Entscheidung

- **Gespeichert wird nur die Wandachse mit Dicke.** Gehrungen, Anschlüsse, Umrisse und Flächen leitet `packages/core/src/space` daraus ab. So können Umriss und Fläche nie auseinanderlaufen.
- **Ein Raum merkt sich seine Wandseiten**, nicht seinen Umriss. Fehlt eine Wand, gilt er als offen, und die App sagt es. Name, Nummer und Notiz bleiben. Passt nach einer neuen oder verschobenen Wand noch mindestens die Hälfte der Seiten, behält der Raum seine Fläche.
- **Fläche heißt lichte Fläche** zwischen den Wandseiten, ohne Türnischen.
- **Eigene Geometrie ohne Bibliothek.** Für gerade Wände in der Ebene genügen Schnittpunkte und Winkel. Manifold folgt mit 3D.
- **Ein Zeichenmodell für Bildschirm und PDF.** `drawPlan` liefert Flächen, Linien, Bögen und Texte in echten Millimetern, Striche und Schrift in Millimetern auf dem Papier. Zeichenfläche und PDF zeichnen dieselbe Liste.
- **Eigener PDF-Schreiber** (`packages/io/src/pdf`) mit den eingebauten Schriften Helvetica und Helvetica-Bold. Keine neue Abhängigkeit.
- **Die Vorschau ist das Ergebnis.** Während einer Bewegung führt die App den Befehl probeweise aus und zeichnet das entstandene Dokument. Was zu sehen ist, entsteht beim Klick genau so.

## Ergebnisse der Prototypen

| Prototyp | Frage                               | Ergebnis                                                                                                                                                                                       |
| -------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P3       | Bleiben Wände und Räume stabil?     | 200 von 200 Testgrundrissen gültig, gefordert waren 195. Eine unabhängige Gegenrechnung bestätigt Flächen und lückenlose Wände. 3000 zufällige Änderungen lassen sich vollständig zurücknehmen |
| P7       | Liefert das PDF maßstäbliche Pläne? | 1 m misst 50, 20 und 10 mm in 1:20, 1:50 und 1:100. Ein eigener Leser im Test misst nach                                                                                                       |

## Einzelheiten

| Thema           | Festlegung                                                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Kreuzende Wände | die dickste läuft durch, die anderen enden an ihr                                                                                    |
| Spitze Ecken    | über vier halbe Wanddicken wird die Spitze gekappt                                                                                   |
| Ungültiges      | überlappende oder zu kurze Wände und falsch sitzende Öffnungen bleiben erlaubt, werden aber benannt                                  |
| Maßketten       | hängen an Wandecken oder Öffnungskanten; die Maßlinie behält ihren Abstand zum nächsten Messpunkt                                    |
| Ebenen          | Wände, Öffnungen, Räume, Maße; ausgeblendet fehlen sie auch im PDF. Die Sperre schützt vor Versehen in der Oberfläche, nicht im Kern |
| Sonderzeichen   | das PDF kennt westeuropäische Zeichen. Andere zeigt es vereinfacht, und die App nennt sie                                            |
| Kundenname      | steht nur auf ausdrücklichen Wunsch im Plankopf                                                                                      |
| Arbeitsbereiche | „Projekt“ und „Grundriss“ haben je eine eigene Anordnung der Panels und eine eigene Adresse                                          |
| Alte Versionen  | `requiredFeatures: ['floor-plan']`: Sie öffnen Projekte mit Wänden nur zum Lesen                                                     |

## Folgen

- Gebogene und mehrschalige Wände, Dachschrägen und Treppen fehlen. Sie brauchen ein neues Feld an der Wand, kein neues Modell.
- Wohnfläche nach WoFlV und Flächen nach DIN 277 brauchen eigene Regeln und stehen nirgends im Plan.
- Die Schrift im PDF ist nicht eingebettet. Für PDF/A oder andere Schriftsysteme wäre das nötig.
