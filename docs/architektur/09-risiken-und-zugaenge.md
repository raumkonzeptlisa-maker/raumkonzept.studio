# 9. Technische Risiken und externe Zugänge

## 9.1 Risiken

Sortiert nach Dringlichkeit. W = Wahrscheinlichkeit, A = Auswirkung, jeweils als Einschätzung.

| Nr. | Risiko                                                                    | W       | A      | Gegenmaßnahme                                                                                   |
| --- | ------------------------------------------------------------------------- | ------- | ------ | ----------------------------------------------------------------------------------------------- |
| R1  | Der Umfang überfordert das Projekt                                        | hoch    | hoch   | Feste Abnahme je Phase, nutzbare Zwischenstände, neue Wünsche nur in spätere Phasen             |
| R2  | Wand- und Raumgeometrie versagt bei Sonderfällen                          | mittel  | hoch   | P3 vor Phase 3; notfalls nur gerade Wände in der ersten Fassung                                 |
| R3  | Inhalte ohne Nutzungsrecht (Modelle, Texturen, Herstellerdaten, Farbtöne) | hoch    | hoch   | Lizenzangabe ist Pflichtfeld; nur eigene, CC0- oder schriftlich erlaubte Inhalte                |
| R4  | SKP und DWG bleiben mangels Genehmigung oder Lizenz aus                   | hoch    | mittel | GLB, DXF und IFC als Hauptwege; SketchUp-Erweiterung                                            |
| R5  | Fehler in KI-geschriebenem Code bleiben unbemerkt                         | mittel  | hoch   | Tests mit unabhängig berechneten Sollwerten, Zufallstests, Sichtprüfung je Meilenstein          |
| R6  | Falscher Preis im Angebot                                                 | mittel  | hoch   | Dezimalrechnung, Referenzkalkulation, eingefrorene Angebote, Prüfung vor Versand                |
| R7  | Schwache Rechner: wenig Speicher, ältere Grafik                           | hoch    | mittel | Budgets auf dem schwächsten unterstützten Gerät messen; Qualitätsstufen                         |
| R8  | Unterschiede zwischen Windows- und Mac-Unterbau von Tauri                 | hoch    | mittel | P10 schon in Phase 1; WebGL2 als Basis; Electron als Ausweg                                     |
| R9  | Datenverlust beim Offline-Abgleich                                        | mittel  | hoch   | Journal, Konflikterkennung, unveränderliche Speicherstände, Wiederherstellungstests             |
| R10 | Kundendaten gelangen an Unbefugte                                         | niedrig | hoch   | Zwei Ebenen Mandantentrennung, automatische Zugriffstests, externe Prüfung vor Veröffentlichung |
| R11 | Eine Bibliothek wird nicht weiter gepflegt oder ändert ihre Schnittstelle | hoch    | mittel | Eigene Adapter; betrifft besonders `web-ifc` und Open-CASCADE-Pakete                            |
| R12 | Lizenzpflichten (GPL, LGPL, MPL) verletzt                                 | mittel  | hoch   | Automatische Lizenzprüfung; GPL-Code nie im Produkt; Rechtsprüfung vor Veröffentlichung         |
| R13 | KI liefert falsche Maße oder erfundene Produkte                           | hoch    | mittel | Nur Vorschläge; Maße kommen aus dem Kern, Produkte nur aus dem Katalog                          |
| R14 | Wissen hängt an einer Person                                              | mittel  | hoch   | Entscheidungen und Anleitungen im Repository, Backups außerhalb des Rechners                    |

## 9.2 Zugänge, Konten und Lizenzen

Konten legt die Projektinhaberin oder der Projektinhaber selbst an. Passwörter und Schlüssel gehören nie in Chat oder Repository.

| Zugang                                       | Zweck                           | Nötig ab              | Kosten                                                       | Pflicht?        |
| -------------------------------------------- | ------------------------------- | --------------------- | ------------------------------------------------------------ | --------------- |
| GitHub, privates Repository                  | Code, automatische Tests        | sofort                | tarifabhängig                                                | ja              |
| Node.js, pnpm, Rust                          | Entwicklung, Rust nur für Tauri | Phase 1               | keine                                                        | ja              |
| Windows-Rechner und Mac                      | Test der Desktop-App            | Phase 1               | vorhanden? Ersatz: Testrechner bei GitHub                    | ja              |
| Server, PostgreSQL und S3-Speicher in der EU | Datenbank und Dateien           | Phase 2               | Angebot einholen; zur Entwicklung genügt ein lokaler Betrieb | ja              |
| E-Mail-Versand                               | Anmeldung, Benachrichtigungen   | Phase 2               | Angebot einholen                                             | ja              |
| Echte Kalkulation und Lieferantenlisten      | Ersatz der Testwerte            | Phase 6               | keine                                                        | ja              |
| Schriftliche Erlaubnis je Hersteller         | Produktdaten und Modelle        | Phase 6               | verhandelbar                                                 | je Hersteller   |
| Genehmigung von Trimble                      | SKP-Import                      | Anfrage früh, Phase 7 | nicht ermittelt                                              | optional        |
| Mitgliedschaft Open Design Alliance          | DWG                             | Phase 7               | ab 3.000 US-Dollar im ersten Jahr                            | optional        |
| Autodesk Platform Services                   | RVT, MAX, DWG                   | offen                 | nutzungsabhängig                                             | optional        |
| Adobe Substance SDK                          | SBSAR                           | offen                 | Bedingungen prüfen                                           | optional        |
| EasternGraphics und OFML                     | Möbelkataloge                   | offen                 | anfragen                                                     | optional        |
| KI-Anbieter (Text, Bildanalyse, Bilder)      | Assistent                       | Phase 9               | nutzungsabhängig, mit Obergrenze                             | für Modul H     |
| Apple-Entwicklerkonto                        | Mac-App signieren               | Phase 10              | jährliche Gebühr                                             | für Mac-App     |
| Signaturzertifikat Windows                   | Installer ohne Warnung          | Phase 10              | Angebot einholen                                             | für Windows-App |
| Rechtsberatung                               | Lizenzen, Datenschutz, Angebote | vor 8 und 10          | Angebot einholen                                             | vor Verkauf     |

## 9.3 Was nicht realistisch ist, und die Alternative

| Erwartung                                                       | Einschätzung                                                                        | Alternative                                                                                        |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Voller Funktionsumfang von Revit, 3ds Max, Blender und weiteren | Nicht erreichbar. Jedes davon ist das Ergebnis jahrzehntelanger Arbeit großer Teams | Die Funktionen, die Innenraumgestaltung täglich braucht, dafür durchgängig verbunden               |
| RVT, MAX und VWX verlustfrei lesen und schreiben                | Nicht realistisch. Die Formate sind geschlossen                                     | IFC, DXF, FBX und GLB, mit Bericht über Verluste                                                   |
| Importierte 3D-Modelle automatisch parametrisch machen          | Nicht zuverlässig. Die Konstruktionslogik fehlt in der Datei                        | Als feste Modelle verwenden; Maße und Produktdaten ergänzen; wichtige Möbel parametrisch nachbauen |
| Bildqualität von V-Ray oder Cycles in Echtzeit im Browser       | Nicht auf üblichen Rechnern                                                         | Gute Arbeitsansicht, Pathtracing für Standbilder, Blender mit Cycles für Spitzenqualität           |
| Substance Designer nachbauen                                    | Eigenes Großprojekt                                                                 | Materialeditor mit Texturen, Maßstab und einigen prozeduralen Mustern; Import fertiger Texturen    |
| 3D Warehouse in der App durchsuchen                             | Keine freie Schnittstelle gefunden; Sammlungen daraus sind nicht erlaubt            | Eigene Bibliothek, Import einzelner Dateien, CC0-Quellen                                           |
| Alle Hersteller mit aktuellen Preisen                           | Es gibt keine gemeinsame freie Quelle                                               | CSV- und BMEcat-Import, Start mit den tatsächlich genutzten Lieferanten                            |
| Vollwertiges BIM mit Statik und Haustechnik                     | Außerhalb des Ziels                                                                 | IFC lesen, Räume und Einrichtung in IFC zurückgeben                                                |
| KI erzeugt fertige, maßhaltige Planung                          | Bildmodelle liefern Eindrücke, keine verlässlichen Maße                             | KI schlägt vor; der Kern prüft Maße, Kollisionen und Verfügbarkeit im Katalog                      |
| Sehr große Projekte auf Rechnern mit 8 GB Speicher              | Nur eingeschränkt                                                                   | Qualitätsstufen, vereinfachte Modelle, Teilprojekte; Grenzen werden gemessen und genannt           |

## 9.4 Nicht abschließend geprüft

- Genaue Bedingungen im SketchUp-SDK-Paket, im Adobe-SDK und in den Mitgliedsverträgen der ODA
- Autodesk-Preise je umgewandelter Datei
- Exportformate von Cadvilla sowie Exportmöglichkeiten von Spoak, Mydoma Studio und Studio Designer
- CNC-Ausgabe von interiorcad
- Verhalten von Tauri und die Leistungswerte auf echten Geräten
