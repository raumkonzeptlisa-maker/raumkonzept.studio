# INTERIOR STUDIO: Architektur v0.5

Stand: 1. Januar 2027. Status: **freigegeben am 1. Januar 2027**, einschließlich E1 bis E7. Die Umsetzung hat mit Meilenstein 1.1 begonnen.

Grundlage sind der Master Project Brief, die Spezifikation v0.4.1, der Entwurf PA-2 und die Messungen aus PA-1. Wo der Brief von früheren Beschlüssen abweicht, steht das offen in Abschnitt 2.

## 1. Die Architektur in Kürze

- **Ein Kern für alles.** Zeichnen, 3D, Möbel, Mengen und Preise rechnen in einem gemeinsamen TypeScript-Kern ohne Oberfläche. Browser und Desktop nutzen denselben Code.
- **Ein Projektdokument.** Plan, 3D-Modell, Stückliste und Kalkulation sind Ansichten desselben Dokuments. Ein platziertes Produkt erscheint dadurch automatisch in Materialliste, Kalkulation und Einkaufsliste.
- **Eine Datenbank für alles Projektübergreifende.** Kunden, Produkte, Preise, Aufgaben, Angebote und Bestellungen liegen in PostgreSQL.
- **Offline arbeitsfähig.** Projekte liegen lokal (Browser: IndexedDB, Desktop: SQLite) und werden mit dem Server abgeglichen.
- **Modularer Monolith.** Ein Server, ein Repository, klare Modulgrenzen.

## 2. Abweichungen zwischen Brief und v0.4.1

| Nr. | Thema          | v0.4.1 / PA-2                             | Brief                                                | Vorschlag                                                                                                                                                             |
| --- | -------------- | ----------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | Backend        | Supabase (beschlossen)                    | NestJS, PostgreSQL, Redis, BullMQ                    | **Brief übernehmen.** PostgreSQL und NestJS ab Phase 2, Redis und BullMQ erst mit dem ersten Hintergrundauftrag in Phase 7                                            |
| E2  | Geometriekern  | Manifold (beschlossen, gemessen)          | Open CASCADE                                         | **Beide, mit klarer Aufgabe.** Manifold für Wände, Öffnungen und Bretter. Open CASCADE nur bei Bedarf nachgeladen: STEP, exakte Rundungen und Fasen                   |
| E3  | Gestaltung     | CSS-Module (Vorschlag)                    | Tailwind, shadcn/ui                                  | **Brief übernehmen.** Die Design-Tokens aus PA-2 bleiben                                                                                                              |
| E4  | 3D-Anbindung   | Three.js direkt                           | React Three Fiber                                    | **Beide.** React Three Fiber für Kamera, Licht und Werkzeuge; Szenenobjekte verwaltet ein eigenes Paket direkt in Three.js, damit große Szenen React nicht ausbremsen |
| E5  | Nicht Fertiges | Menüpunkte mit Abzeichen „bald“           | keine Platzhalter, keine Schaltflächen ohne Funktion | **Brief übernehmen.** Ein Modul erscheint erst in der Navigation, wenn es funktioniert                                                                                |
| E6  | Reihenfolge    | Kalkulation und Angebot vor dem Rendering | Kalkulation erst in Phase 8                          | **Reihenfolge des Briefs, eine Ausnahme:** Mengenliste, Zuschlagskalkulation und Angebots-PDF schon am Ende von Phase 6. So entsteht früher ein nutzbares Werkzeug    |
| E7  | Zielrechner    | Windows, Chrome und Edge                  | Windows und macOS gleichwertig                       | **Brief übernehmen.** WebGL2 ist die Mindestbasis, WebGPU nur Zusatz (Grund in Dokument 5)                                                                            |

## 3. Was ist machbar?

Diese drei Kennzeichen gelten in allen Dokumenten:

| Kennzeichen | Bedeutung                                                                                    |
| ----------- | -------------------------------------------------------------------------------------------- |
| **R**       | Realisierbar mit vorhandenen, offen lizenzierten Bausteinen                                  |
| **L**       | Nur mit zusätzlicher Lizenz, Genehmigung oder API-Zugang                                     |
| **E**       | Eigenentwicklung: rechtlich und technisch möglich, aber ohne fertigen Baustein und aufwendig |

| R: realisierbar                                  | L: Lizenz oder Zugang nötig                           | E: eigene Entwicklung                           |
| ------------------------------------------------ | ----------------------------------------------------- | ----------------------------------------------- |
| Dashboard, Kunden, Projekte, Aufgaben, Dokumente | DWG lesen und schreiben                               | 2D-Zeichenkern mit Objektfang und Bemaßung      |
| 3D-Ansicht, PBR-Materialien, Licht, Schatten     | RVT (Revit) und MAX (3ds Max) direkt                  | Wand-, Raum- und Öffnungslogik                  |
| GLB, OBJ, STL, CSV und PDF                       | SKP (SketchUp) in einer eigenen Anwendung             | Parametrische Möbel mit Stückliste              |
| IFC lesen                                        | SBSAR (Substance)                                     | Freies Modellieren wie in SketchUp              |
| Kalkulation, Angebote, Einkaufslisten            | OFML-Herstellerdaten, geschützte Farbsysteme          | DXF vollständig, IFC-Export, Plattenoptimierung |
| Browser- und Desktop-App                         | KI-Dienste (Textmodell, Bildanalyse, Bildgenerierung) | Versionierung, Offline-Abgleich                 |

Kein Zugang gefunden: Spoak, Mydoma Studio und Studio Designer bieten nach meiner Recherche keine öffentliche Schnittstelle. „AutoCut CT“ und „Turbo Cut“ konnte ich keinem Hersteller eindeutig zuordnen.

## 4. Entscheidungen

Nötig vor Phase 1:

1. **E1 bis E7** aus Abschnitt 2: erledigt, siehe ADR-0004 bis ADR-0010.
2. **Repository-Sichtbarkeit.** Es ist derzeit öffentlich und ohne Lizenz. Empfehlung: vor dem ersten Produktcode auf privat stellen. Je nach GitHub-Tarif wird dabei die Veröffentlichung über GitHub Pages abgeschaltet.
3. **Entwicklungs- und Messrechner.** Frühere Dokumente nennen Windows. Dieser Mac ist ein Zweikern-Intel mit 8 GB Arbeitsspeicher und macOS 13. Welcher Rechner gilt als Maßstab?

Nötig vor Phase 3:

4. **Bedienkonzept:** Mit welchem Programm besteht die meiste Erfahrung (SketchUp, AutoCAD, Vectorworks)?

Nötig vor Phase 6:

5. **Echte Kalkulation** mit Stundensätzen und Zuschlägen, damit die Testwerte aus v0.4.1 ersetzt werden können.
6. **„AutoCut CT“ und „Turbo Cut“:** nur im ersten Brief genannt. Falls weiterhin gewünscht, wird je ein Link zum Produkt benötigt.

## 5. Dokumente

| Nr. | Dokument                                          | Inhalt                                                    |
| --- | ------------------------------------------------- | --------------------------------------------------------- |
| 1   | [Systemarchitektur](01-systemarchitektur.md)      | Aufbau, Technik, Offline, Sicherheit                      |
| 2   | [Module](02-module.md)                            | Umfang und Abhängigkeiten der Module A bis H              |
| 3   | [Datenmodell](03-datenmodell.md)                  | Dokument und Datenbank, dazu [SQL](03-schema-entwurf.sql) |
| 4   | [Repository](04-repository.md)                    | Ordner, Schichtenregeln, Tests                            |
| 5   | [2D-/3D-Kern](05-kern-2d-3d.md)                   | Geometrie, Parametrik, Darstellung, Leistung              |
| 6   | [Import und Export](06-import-export.md)          | Formate, Ablauf, Sicherheit                               |
| 7   | [Integrationsmatrix](07-integrationsmatrix.md)    | Alle 18 genannten Programme und Quellen                   |
| 8   | [Roadmap](08-roadmap.md)                          | Zehn Phasen mit Meilensteinen                             |
| 9   | [Risiken und Zugänge](09-risiken-und-zugaenge.md) | Risiken, Grenzen mit Alternativen, Konten, Lizenzen       |
| 10  | [Benutzeroberfläche](10-benutzeroberflaeche.md)   | Arbeitsbereiche, Panels, Bedienung                        |

### Wo steht die Antwort?

| Frage aus dem Brief                         | Antwort in                                      |
| ------------------------------------------- | ----------------------------------------------- |
| 1. Technologien                             | Dokument 1, Abschnitt 1.3                       |
| 2. Gemeinsame Codebasis für Web und Desktop | Dokument 1, Abschnitte 1.1 und 1.2; Dokument 4  |
| 3. 2D-/3D-Kern                              | Dokument 5                                      |
| 4. CAD, BIM und Rendering                   | Dokument 5, Abschnitte 5.4 und 5.7; Dokument 6  |
| 5. Programme und Hersteller                 | Dokumente 6 und 7                               |
| 6. Datenbank und Produktverwaltung          | Dokument 3; Ablauf in Dokument 2, Abschnitt 2.4 |
| 7. Benutzeroberfläche                       | Dokument 10                                     |
| 8. Roadmap                                  | Dokument 8                                      |
| 9. Herausforderungen, Lizenzen, Risiken     | Dokument 9                                      |
| 10. Was zuerst                              | Dokument 8, Abschnitt 8.5                       |

Jede Entscheidung steht als eigene Notiz unter `docs/adr/`.
