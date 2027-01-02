# Plan für Phase 7: Import und Export

Status: **umgesetzt** ([ADR-0027](../adr/ADR-0027-import-und-export.md)) bis auf 7.4, 7.5 und den Nachweis mit fremden Dateien.
Grundlage: Architektur v0.5 (Dokumente 6 und 8).

## 1. Entscheidungen

| Nr. | Frage                          | Gewählt                                            | Alternative                                                   |
| --- | ------------------------------ | -------------------------------------------------- | ------------------------------------------------------------- |
| L1  | Womit DXF lesen und schreiben? | Eigener Code                                       | `dxf-parser`: seit 2021 ohne neue Version                     |
| L2  | Was wird aus einer Zeichnung?  | Vorlage zum Nachzeichnen, Linien fangen den Zeiger | Wände raten: fehlerhaft, ohne dass es auffällt                |
| L3  | Was wird aus IFC?              | Bearbeitbare Geschosse, der Rest als Modell        | Alles als Modell: nichts lässt sich ändern                    |
| L4  | Womit IFC schreiben?           | Eigener Code                                       | `web-ifc`: schreibt nur einzelne Zeilen, die Zuordnung bliebe |
| L5  | Welches Open-CASCADE-Paket?    | `occt-wasm`                                        | `replicad-opencascadejs`: 49 MB                               |
| L6  | Wohin mit fremden Modellen?    | Umwandeln in GLB                                   | Original behalten: jede Ansicht bräuchte jeden Leser          |
| L7  | Was, wenn die Einheit fehlt?   | Vorschlag mit sichtbaren Maßen                     | Stillschweigend annehmen                                      |
| L8  | Was tun mit schiefen Teilen?   | Nennen und als Modell zeigen                       | Ganzen Import ablehnen                                        |

## 2. Nachweise

| Schritt               | Nachweis                                                                                                               |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 7.1 DXF und Vorlagen  | Hin- und Rückweg, Blöcke, Bögen, Zeichensätze; im Browser Verschieben, Maßstab nach Strecke, PDF-Seite im Maßstab      |
| 7.2 IFC               | Hin- und Rückweg über `web-ifc` mit Maßen, Lage, Räumen und allen vier Türanschlägen; im Browser zwei Geschosse        |
| 7.3 STEP              | Open CASCADE erkennt jeden geschriebenen Körper als gültig und mit gleichem Rauminhalt; Baugruppen mit Drehung gelesen |
| Netzformate           | OBJ, STL, FBX und GLTF im Modultest; DAE mit Bild, 3DS und OBJ im Browser                                              |
| Beschädigte Dateien   | Für jedes Format abgewiesen, das Projekt bleibt unverändert                                                            |
| 7.4 SketchUp, 7.5 DWG | Nicht gebaut, Lizenzen fehlen                                                                                          |
| Fremde Programme      | **Offen:** Dateien aus AutoCAD, Revit, ArchiCAD und anderen; Öffnen der eigenen Dateien dort                           |
