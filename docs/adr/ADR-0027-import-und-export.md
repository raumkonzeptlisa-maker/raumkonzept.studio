# ADR-0027: Import und Export fremder Formate

Status: akzeptiert (Phase 7, Entscheidungen L1 bis L8)
Datum: 2027-01-02

## Entscheidung

- **Schreiben ist eigener Code, Lesen übernehmen gepflegte Bibliotheken.** DXF, IFC und STEP schreibt `packages/io` selbst aus demselben Plan. DXF liest es auch selbst. IFC liest `web-ifc`, STEP liest Open CASCADE, Netzformate liest Three.js.
- **Zwei Wege hinein.** Aus IFC entstehen bearbeitbare Wände, Öffnungen und Räume. Alles andere kommt als fertiges Modell ins Projekt. DXF, PDF und Bilder liegen als Vorlage unter dem Plan, und ihre Linien fangen den Zeiger.
- **Ein Import ist ein Schritt.** Ein Gebäude mit allen Geschossen lässt sich mit einmal Rückgängig entfernen. Passt ein Teil nicht, fehlt nur dieses Teil, und der Dialog nennt es vorher.
- **Was sich nicht übersetzen lässt, bleibt sichtbar.** Gebogene Wände, Treppen und Möbel aus IFC kommen auf Wunsch als ein Modell je Geschoss mit.
- **Gelesen wird abseits der Oberfläche.** DXF, IFC und STEP laufen in einem Worker mit Zeitgrenze. Nichts wird aus dem Netz nachgeladen, auch wenn eine Datei Adressen nennt.
- **Große Bibliotheken laden erst bei Gebrauch.** Open CASCADE belegt 22 MB, `web-ifc` 5 MB.

## Neue Bibliotheken

| Bibliothek | Version | Lizenz                                                        | Zweck                 |
| ---------- | ------- | ------------------------------------------------------------- | --------------------- |
| web-ifc    | 0.0.81  | MPL-2.0                                                       | IFC lesen             |
| occt-wasm  | 5.32.1  | (MIT OR Apache-2.0) AND LGPL-2.1-only WITH OCCT-exception-1.0 | STEP lesen            |
| pdfjs-dist | 6.5.438 | Apache-2.0                                                    | PDF-Seite als Vorlage |

Prototyp P11 ist damit entschieden: `occt-wasm` liest Namen, Farben und Baugruppen, ist kleiner als `replicad-opencascadejs` und nennt den genauen Quellstand von Open CASCADE. Es liegt als eigene, austauschbare WASM-Datei bei.

Die Lizenzprüfung erlaubt die LGPL nur mit genau dieser Ausnahme. Jeder Build legt `lizenzen.txt` mit allen Lizenztexten bei, die App zeigt sie in der Übersicht unter „Lizenzen“. Eine rechtliche Prüfung vor der Veröffentlichung ersetzt das nicht (Risiko R12).

## Einzelheiten

| Thema          | Festlegung                                                                                                                                                  |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Einheiten      | DXF, IFC und STEP in Millimetern, GLB, OBJ und USDZ in Metern, STL in Millimetern mit Z nach oben                                                           |
| Ohne Einheit   | Bei OBJ, STL und 3DS schlägt die App eine Einheit vor und zeigt die Maße vor dem Übernehmen                                                                 |
| IFC schreiben  | IFC4 mit Geschossen, Wänden samt Achse und Dicke, Öffnungen, Türen mit Anschlag, Fenstern, Räumen mit Fläche, Möbeln und Leuchten. Kennungen bleiben gleich |
| IFC lesen      | Eine Wand gilt als gerade, wenn sie mindestens 85 % ihres Rechtecks füllt. Lage nach Landeskoordinaten rückt in die Nähe des Nullpunkts                     |
| Nicht aus IFC  | Decken, Dächer und Beläge. Die App kennt dafür keine Bauteile, der Dialog nennt die Anzahl                                                                  |
| STEP schreiben | AP214, ein benanntes Teil je Bauteil, geschlossene Körper mit ebenen Flächen. Runde Möbel sind Vielecke                                                     |
| Modelle        | GLB-Modelle stehen in IFC und STEP als Quader in ihren Maßen. Die App sagt das nach dem Ausgeben                                                            |
| Kundendaten    | Keine dieser Dateien enthält den Kunden. Projektnummer, Projekttitel und Raumnamen stehen darin                                                             |
| Schnitt        | Gilt für GLB, OBJ, STL und USDZ. IFC und STEP enthalten immer das ganze Geschoss                                                                            |

## Nicht gebaut

- **DWG und SKP:** Dafür braucht es Lizenzen von ODA und Trimble. Umweg über DXF, IFC, DAE oder GLB.
- **Erweiterung für SketchUp:** Ohne SketchUp lässt sie sich weder bauen noch prüfen.

## Folgen

- Nach der eigenen Regel (Dokument 6, Abschnitt 6.4) gilt ein Format erst mit echten Dateien aus drei Programmen als unterstützt. Dieser Nachweis **fehlt noch**. Geprüft sind Hin- und Rückweg, selbst erzeugte Dateien und beschädigte Dateien.
- Neue Fassungen von `web-ifc` können die Schnittstelle ändern. Nur `ifc-read.ts` kennt sie.
