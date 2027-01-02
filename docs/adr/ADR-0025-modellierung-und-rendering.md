# ADR-0025: Möbel, Materialien, freie Körper, Licht und Bilder

Status: akzeptiert (Phase 5, Entscheidungen M1 bis M7)
Datum: 2027-01-02

## Entscheidung

- **Möbel sind Regeln, Teile sind das Ergebnis.** Ein Möbel speichert Maße, Formeln und je Teil eine Regel. Plan, Modell und Stückliste lesen dieselbe berechnete Liste. Die Formelsprache führt keinen Code aus und meldet Kreise mit ihrem Weg.
- **Vorlagen werden kopiert.** Ein späteres Programm ändert damit kein bestehendes Projekt.
- **Mengen werden nie gespeichert.** Wandflächen zählen innen, ohne Öffnungen und Leibungen. Freie Körper zählen in Kubikmetern.
- **Ein freier Körper ist eine geschlossene Hülle** aus ebenen Flächen mit Löchern. Jede Änderung prüft, dass sie geschlossen ist und Inhalt hat, auch beim Öffnen fremder Dateien. Zum Ansehen braucht es kein WebAssembly, nur zum Umformen.
- **Umformen ist immer ein Verschnitt.** Ziehen, Drücken, Aussparen und Aufsetzen verbinden den Körper mit einem Prisma. Manifold liefert dabei stets geschlossene Körper. Wächst der Körper, bleibt der Rest an seinem Platz.
- **Bilder rechnet die App selbst, auf dem Prozessor.** `packages/render/src/trace` verfolgt Lichtwege in Hintergrundprozessen. Das ersetzt das in Architektur 5.7 vorgesehene `three-gpu-pathtracer`.
- **Licht hat echte Einheiten:** Lumen, Kelvin, Lux. Arbeitsansicht und Bild nutzen dieselben Werte. Den Sonnenstand berechnet der Kern aus Ort und Zeit.

## Ergebnis des Prototyps P6: Pathtracing im Browser

`three-gpu-pathtracer` ab 0.0.29 setzt WebGPU voraus, das die Desktop-App unter macOS 13 nicht hat. Die letzte WebGL-Fassung 0.0.28 scheiterte auf dem Mac mit Intel Iris Plus schon beim Übersetzen und riss die Arbeitsansicht mit. **Nicht bestanden** für die Zielgeräte.

Der eigene Rechner braucht keine Grafikkarte und lief am selben Gerät stabil, die Arbeitsansicht blieb bedienbar. Gemessen auf dem Mac mit 2 Kernen, Testraum mit einem Schrank aus 54 Teilen, 960 x 540 Punkte, 24 Lichtwege je Punkt: **2 Minuten 39 Sekunden** (ein Lauf). Ein Kern schafft in einem ähnlich großen Testraum rund 95.000 Lichtwege je Sekunde.

## P4 und P11

- **P4 bestanden:** Möbel, Teile und Stückliste können nicht auseinanderlaufen, weil es nur eine Liste gibt.
- **P11 verschoben auf Phase 7:** Open CASCADE wird erst für STEP gebraucht. Ohne STEP-Dateien zum Vergleichen wäre die Wahl geraten.

## Einzelheiten

| Thema             | Festlegung                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Genauigkeit       | Umgeformte Punkte liegen auf 0,001 mm, eine Fläche gilt bis 0,02 mm Abweichung als eben                                   |
| Rundungen         | Kreise sind Vielecke mit 48 Seiten, das Modell zeigt sie glatt                                                            |
| Überschneidung    | Freie Körper zählen dabei als Quader um ihre Form. Ein Hinweis kann deshalb zu früh kommen                                |
| Lampen im Modell  | Höchstens 12 leuchten gleichzeitig, im gerechneten Bild alle                                                              |
| Fenster im Bild   | Jedes Fenster wird gezielt nach Himmel befragt, sonst rauschen Innenräume stark                                           |
| Glätten           | Nur das auftreffende Licht, nicht das Bild auf der Fläche. Kanten bleiben scharf                                          |
| Sehr raues Metall | erscheint etwas zu dunkel, weil das Modell nur einfache Streuung kennt                                                    |
| Desktop           | Die Sicherheitsregel erlaubt zusätzlich `wasm-unsafe-eval`. Das gilt nur für WebAssembly, nicht für JavaScript aus Texten |

## Folgen

- Gekrümmte Glasflächen, Spiegelungen von Licht durch Glas auf Wände und Nebel fehlen.
- Große Bilder dauern auf schwachen Geräten lange. Ein Bild lässt sich jederzeit mit „So genügt es“ abschließen.
- Ein Umformen kann überkreuzte Flächen nicht erkennen, wenn Ecken von Hand weit verschoben werden.
