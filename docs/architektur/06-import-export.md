# 6. Dateiimport und Dateiexport

## 6.1 Ablauf beim Import

1. **Annehmen.** Dateityp am Inhalt erkennen, Größe prüfen, Original unverändert ablegen.
2. **Lesen.** Ein Formatadapter läuft abgeschottet im Worker mit Zeit- und Speichergrenze.
3. **Übersetzen.** Ergebnis ist ein Zwischenmodell mit Einheit, Achsen, Struktur, Netzen und Materialien.
4. **Prüfen.** Die Vorschau zeigt Maße, Einheit, Dreieckszahl und fehlende Texturen. Die Einheit wird bestätigt, wenn die Datei keine nennt.
5. **Übernehmen.** Ein einziger Command, also mit einem Schritt rückgängig zu machen.
6. **Berichten.** Der Bericht nennt, was übernommen, vereinfacht oder ausgelassen wurde.

Der Export nutzt dieselben Adapter in Gegenrichtung und nennt Verluste vorab.

## 6.2 Zwei Arten der Übernahme

| Art         | Ergebnis                                                | Formate                   |
| ----------- | ------------------------------------------------------- | ------------------------- |
| Intelligent | Wände, Türen und Räume werden bearbeitbare Objekte      | IFC; DXF mit Nachzeichnen |
| Als Modell  | Ein fertiges 3D-Objekt, platzierbar, nicht parametrisch | GLB, OBJ, FBX, STEP, SKP  |

Aus einem reinen Netz lassen sich keine Wände oder Möbelteile zuverlässig zurückgewinnen. Die App sagt das beim Import deutlich.

## 6.3 Formate

| Format        | Import | Export | Baustein                                                   | Kennzeichen | Phase | Einschränkung                                                                                |
| ------------- | ------ | ------ | ---------------------------------------------------------- | ----------- | ----- | -------------------------------------------------------------------------------------------- |
| `.istudio`    | ja     | ja     | eigen                                                      | E           | 1     | vollständig und verlustfrei                                                                  |
| CSV           | ja     | ja     | eigen                                                      | R           | 6     | mit Spaltenzuordnung                                                                         |
| PDF           | Bild   | ja     | Wahl in Prototyp P7                                        | R           | 3     | Import als Unterlage zum Nachzeichnen                                                        |
| PNG, JPG, SVG | ja     | ja     | Browser                                                    | R           | 3     | –                                                                                            |
| GLB / glTF    | ja     | ja     | Three.js                                                   | R           | 4     | bevorzugtes 3D-Format                                                                        |
| OBJ, STL      | ja     | ja     | Three.js                                                   | R           | 7     | ohne Einheit, OBJ nur mit einfachen Materialien                                              |
| DXF           | ja     | ja     | Lesen: Auswahl offen; Schreiben: `@tarikjabiri/dxf` prüfen | E           | 7     | `dxf-parser` ist seit 2021 ohne neue Version. Nachbearbeitung der Elemente ist eigene Arbeit |
| IFC           | ja     | ja     | `web-ifc`                                                  | R / E       | 7     | Lesen R. Export ist eigene Zuordnung, zuerst IFC4 mit Räumen, Wänden, Öffnungen, Möbeln      |
| FBX, 3DS, DAE | ja     | nein   | Three.js                                                   | R           | 7     | Materialien oft unvollständig                                                                |
| USDZ          | nein   | ja     | Three.js                                                   | R           | 7     | für Ansicht auf iPhone und iPad                                                              |
| STEP          | ja     | ja     | Open CASCADE                                               | R           | 7     | große Zusatzdatei, nur bei Bedarf                                                            |
| DWG           | ja     | ja     | ODA Drawings SDK                                           | L           | 7     | bis dahin Umweg über DXF                                                                     |
| SKP           | ja     | nein   | SketchUp SDK                                               | L           | 7     | Genehmigung von Trimble nötig, siehe Dokument 7                                              |
| RVT, MAX      | nein   | nein   | Autodesk Platform Services                                 | L           | offen | Umweg über IFC, FBX oder GLB                                                                 |
| SBSAR         | nein   | nein   | Substance SDK                                              | L           | offen | Umweg über exportierte Texturen                                                              |
| BMEcat        | ja     | nein   | eigen                                                      | E           | 6+    | je Lieferant eigene Prüfung                                                                  |
| OFML          | nein   | nein   | EasternGraphics                                            | L           | offen | Daten und Werkzeuge nur mit Vereinbarung                                                     |

**DWG:** Die freie Bibliothek LibreDWG gibt es auch als WASM-Paket, sie steht aber unter der GPL-3.0. Der Einbau in ein nicht quelloffenes Produkt ist damit praktisch ausgeschlossen. Die ODA nennt für die kleinste kommerzielle Stufe 3.000 US-Dollar im ersten Jahr und 2.250 US-Dollar danach, mit eingeschränkter kommerzieller Nutzung; die Stufe ohne diese Einschränkung kostet 7.500 und danach 4.500 US-Dollar ([ODA-Preise](https://www.opendesign.com/pricing.md)). Ob die kleine Stufe für eine Web-App genügt, muss die ODA bestätigen.

Stand nach Phase 7: [ADR-0027](../adr/ADR-0027-import-und-export.md). DXF, IFC und STEP schreibt eigener Code.

## 6.4 Qualitätsnachweis

Ein Format gilt erst als unterstützt, wenn echte Dateien aus mindestens drei Programmen getestet sind, Maße auf 1 mm stimmen, beschädigte Dateien sauber abgewiesen werden und der Hin- und Rückweg als Golden File vorliegt. Die Liste der getesteten Programme und Versionen wird veröffentlicht.
