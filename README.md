# INTERIOR STUDIO

Professionelle Interior-Design- und 3D-Planungssoftware (Web zuerst, Desktop später).
Stand: **Phase 12** (Möbelsuche). Die Veröffentlichung ist vorbereitet, noch ohne Signatur, Updates und Server. Projekte mit Kunde, Geschossen, Räumen, Aufgaben, Terminen und Dateien lassen sich anlegen, bearbeiten, lokal speichern, als `.istudio`-Datei austauschen und in ein Studio legen. Ein Konto ist für die Arbeit auf dem eigenen Gerät nicht nötig. Der Server sichert sich verschlüsselt und lässt sich daraus wiederherstellen, läuft aber bisher nur zum Entwickeln. Wände, Türen, Fenster, Räume und Maße lassen sich zeichnen und maßstäblich als PDF ausgeben. Dasselbe Geschoss steht als 3D-Modell bereit, mit Möbeln aus Maßen und Regeln, Materialien, frei formbaren Körpern, Sonne, Leuchten und gerechneten Bildern. Mengen und Stücklisten entstehen daraus von selbst. Artikel aus der eigenen Bibliothek lassen sich aufstellen, auf Moodboards sammeln, kalkulieren und als PDF anbieten. Zeichnungen, Gebäude und Modelle aus anderen Programmen lassen sich übernehmen und ausgeben. Aus dem Projekt entstehen Bestellungen, Zuschnittplan und Nachkalkulation. Auftraggeber sehen Präsentationen und Angebote über einen Link und können sie freigeben.

Das **Handbuch** steht in der App hinter dem Fragezeichen oben rechts. Was vor einer Auslieferung fehlt, steht unter [Veröffentlichung](docs/veroeffentlichung.md), dazu der [Testbetrieb](docs/testbetrieb.md) und die [Sicherheitsprüfung](docs/sicherheit.md).

Grundlage ist die freigegebene [Architektur v0.5](docs/architektur/README.md). Entscheidungen stehen unter `docs/adr/`, Änderungen im [Änderungsprotokoll](CHANGELOG.md).

## Aufbau

```
apps/web/                   Web-App, später auch Oberfläche der Desktop-App
apps/desktop/               Desktop-App mit Tauri, zeigt apps/web
apps/server/                Server: Anmeldung, Studios, Rollen, Kunden, Planung, Bibliothek
packages/contracts/         gemeinsame Datenformen und Rechtetabelle von Server und App
packages/core/              Rechenkern ohne Oberfläche
packages/io/                Speichern, Import und Export
packages/render/            Darstellung von Plan und 3D-Modell
tests/e2e/                  Abläufe im echten Browser
tools/                      Schichtenregeln und Lizenzprüfung
prototypes/p1-szene/        Prototyp P1: Leistung der 3D-Szene (Wegwerf-Experiment)
prototypes/p2-manifold/     Prototyp P2: Boolesche Operationen mit Manifold (Wegwerf-Experiment)
docs/                       Architektur, Entscheidungsnotizen (ADR), Messprotokolle
```

## Kunden und Räume

- **Kunden** stehen in der Übersicht neben „Projekte“. Ohne Konto liegt das Verzeichnis auf diesem Gerät. Wer in einem Studio angemeldet ist, wählt oben rechts zwischen Gerät und Studio.
- **Zuordnen:** im Projekt im Panel „Kunde“ auswählen oder dort neu anlegen. Ändert sich der Kunde später im Verzeichnis, weist das Projekt darauf hin.
- **Räume:** erst ein Geschoss anlegen, dann im Panel „Räume“ hinzufügen.
- **Weitergeben:** „Ohne Kundendaten exportieren“ lässt den Kunden sowie alle Aufgaben, Termine, Dateien, Kalkulationen und Angebote weg. Was in Titeln, Räumen oder Notizen steht, bleibt darin.
- **Löschen:** Kunden erst archivieren, dann endgültig löschen. Die App fragt, ob die Kopien in Projekten auf diesem Gerät mit entfernt werden sollen.

Die Gründe stehen in [ADR-0019](docs/adr/ADR-0019-kunden-und-raeume.md).

## Grundriss

Im Projekt führt „Grundriss“ oben in der Mitte zur Zeichenfläche.

- **Raum:** zwei gegenüberliegende Ecken anklicken oder das lichte Maß eintippen, zum Beispiel `4200 x 3600` oder `4,2 m x 3,6 m`. Liegt schon eine Wand am Rand, wird sie mitbenutzt.
- **Wand:** Ecke für Ecke anklicken oder die Länge eintippen. Ein zweiter Klick auf den letzten Punkt beendet den Zug.
- **Tür, Fenster, Durchgang:** auf eine Wand klicken. Türen öffnen zu der Seite, auf der der Zeiger steht.
- **Maß:** Ecken anklicken, dann daneben klicken. Das Maß geht mit, wenn sich die Wand bewegt.
- **Ändern:** ziehen oder im Panel „Eigenschaften“ Zahlen eintragen. Dort stehen auch Hinweise, Ebenen und eine Liste aller Bauteile.
- **Tastatur:** Pfeiltasten bewegen den Zeiger um 10 cm, mit Umschalttaste um 1 cm. Eingabetaste klickt, Esc bricht ab, Entf löscht.
- **Als PDF:** 1:20, 1:50 oder 1:100 auf A4 oder A3. Beim Drucken 100 % wählen. Der Maßstabsbalken im Plankopf zeigt, ob der Drucker verkleinert hat.

Die Fläche ist die lichte Fläche zwischen den Wänden, keine Wohnfläche nach WoFlV. Projekte mit Wänden öffnen ältere Programmversionen nur zum Lesen. Mehr in [ADR-0023](docs/adr/ADR-0023-grundriss.md).

## Modell

Im Projekt führt „Modell“ oben in der Mitte zur 3D-Ansicht. Sie zeigt dasselbe Geschoss wie der Grundriss.

- **Drehen:** ziehen; mit Umschalttaste oder rechter Maustaste verschieben, mit dem Mausrad näher heran. „Gehen“ stellt dich in Augenhöhe in den gewählten Raum.
- **Körper:** „Quader“ stellt einen Platzhalter mit eigenen Maßen auf, „Modell aus Datei“ nimmt ein GLB-Modell ins Projekt auf. Beides lässt sich in Plan und Modell ziehen und rückt an die Wand. Überschneidungen nennt das Panel „Eigenschaften“.
- **Schnitt:** waagerecht, quer oder längs. Das Panel „Ansichten“ speichert Blick und Schnitt im Projekt.
- **Als GLB:** gibt das Geschoss in Metern aus, zum Beispiel für Blender.
- **Möbel:** Wohnen, Schlafen, Küche, Bad und Leuchten, mit Suche. Die Formen sind schlicht und zeigen Maß, Farbe und Wirkung im Raum, kein bestimmtes Markenmöbel. In „Eigenschaften“ nimmt jedes Maß eine Zahl oder eine Formel, zum Beispiel `aufrunden(breite / 600)`.
- **Form bearbeiten:** in „Eigenschaften“ bei Quadern und Zylindern. Flächen ziehen und drücken, auch mit der Maus nach einem zweiten Klick auf den Körper; Aussparungen und Bohrungen setzen; Kanten und Ecken verschieben; einen anderen Körper abziehen.
- **Materialien:** Farbe oder Bild mit seiner wirklichen Größe, für Wände, Böden, Körper und Möbel.
- **Stoff wechseln:** Ein Modell aus einer Datei zeigt seine Teile. Jedes bekommt auf Wunsch ein eigenes Material oder die Farbe der Ausführung des Artikels. Die Datei selbst ändert sich nie.
- **Mengen:** Böden, Wände, Platten und Stücke, dazu die Stückliste, beides als Tabelle für Excel.
- **Licht und Bild:** „Licht“ stellt Ort, Zeit und Leuchten ein. „Bild“ rechnet aus dem jetzigen Blick ein PNG. Der Entwurf dauert auf einem älteren Notebook einige Minuten, die Arbeit geht währenddessen weiter.

Zum Ausprobieren legt „Musterwohnung anlegen“ in der Projektübersicht eine eingerichtete Wohnung mit vier Räumen an.

Die Gründe stehen in [ADR-0024](docs/adr/ADR-0024-3d-ansicht.md), [ADR-0025](docs/adr/ADR-0025-modellierung-und-rendering.md) und [ADR-0031](docs/adr/ADR-0031-moebel-und-stoffe.md).

## Bibliothek, Kalkulation und Angebot

- **Bibliothek** steht in der Übersicht neben „Kunden“. Artikel lassen sich einzeln anlegen oder unter „Importieren“ aus einer CSV-Tabelle übernehmen.
- **3D-Modell eines Artikels:** aus GLB, GLTF, OBJ, STL, FBX, DAE, 3DS oder STEP. Nennt das Format keine Einheit, fragt die App danach. Gespeichert wird immer als GLB.
- **Möbel suchen:** findet freie 3D-Modelle der Sammlung [Poly Haven](https://polyhaven.com) und macht daraus eigene Artikel, in der Bibliothek oder gleich im Modell. Die App verbindet sich erst nach Zustimmung.
- **Aufstellen:** im Modell im Panel „Bibliothek“. Flächenware wie Parkett wird mit „Als Material“ übernommen und dann einem Boden oder einer Wand zugewiesen.
- **Preis geändert?** Das Projekt behält seine Fassung. Im Panel „Artikel“ steht, was sich geändert hat, und „Neuere Fassung übernehmen“ holt es.
- **Kalkulation:** Mengen und Artikelpreise stehen schon da. Preise lassen sich überschreiben, Zeilen ergänzen oder aus dem Angebot nehmen.
- **Möbel nach Maß** rechnen mit den Werten unter „Bibliothek“, „Kosten“. Anfangs sind das Beispielwerte. Erst wenn sie als geprüft gespeichert sind, entsteht daraus ein Angebot.
- **Angebot:** Entwurf anlegen, Empfänger eintragen, als PDF sichern, als verschickt festhalten. Danach ändert es sich nicht mehr, Änderungen kommen in eine neue Fassung. Die App verschickt nichts selbst.
- **Briefkopf:** unter „Bibliothek“, „Absender“.
- **Moodboard:** Bilder, Texte und Farben ziehen, mit „Als Bild“ als PNG ausgeben.
- **Einkaufspreise** sehen im Studio nur Mitglieder mit dem Recht dazu. Eine exportierte Projektdatei enthält Kalkulation und Angebote, „Ohne Kundendaten“ beides nicht.

Die Gründe stehen in [ADR-0026](docs/adr/ADR-0026-bibliothek-und-kalkulation.md) und [ADR-0032](docs/adr/ADR-0032-moebelsuche.md).

## Aufgaben, Termine und Dateien

- **Planung** steht in der Übersicht neben „Projekte“ und zeigt Aufgaben und Termine nach Dringlichkeit. Abhaken geht direkt in der Liste. In einem Studio lassen sich Aufgaben an Mitglieder verteilen.
- **Im Projekt** gibt es dafür die Panels „Aufgaben“, „Termine“ und „Dateien“.
- **Keine Erinnerungen:** Die App meldet sich nicht von selbst. Ein Termin lässt sich als Kalenderdatei ausgeben und in den eigenen Kalender übernehmen. Spätere Änderungen wandern nicht von allein mit.
- **Dateien** auswählen oder hineinziehen, höchstens 25 MB je Datei und 200 MB je Projekt. Derselbe Name ergibt eine neue Fassung. Löschen ist endgültig, auch „Rückgängig“ holt nichts zurück.
- **Sichern:** Ohne Studio liegen Dateien nur auf diesem Gerät. Erst der Export als `.istudio` ist eine Sicherung, er enthält alles.

Die Gründe stehen in [ADR-0020](docs/adr/ADR-0020-aufgaben-termine-dateien.md).

## Projekte im Studio

- **Ins Studio legen:** im Projekt oben rechts oder in der Übersicht im Menü der Zeile. Danach sehen alle Mitglieder das Projekt mit Kunde, Dateien, Aufgaben, Terminen und Angeboten. Bestellungen und Kosten sehen nur Mitglieder mit dem Recht auf Einkaufspreise.
- **Abgleich:** geschieht von selbst. Neben „Gespeichert“ steht, ob das Studio auf dem gleichen Stand ist. Ohne Verbindung geht die Arbeit weiter, nur Aufgaben, Termine, Kalkulation und Angebote sind dann nicht zu sehen.
- **Gleichzeitig geändert:** Die App fragt, welcher Stand gelten soll. „Beide behalten“ ist immer sicher.
- **Frühere Stände** öffnen sich als eigenes Projekt.
- **Entfernen:** „Von diesem Gerät entfernen“ lässt das Projekt im Studio. Dort endgültig löschen können es Inhaber und Verwaltung, sobald es archiviert ist.

Die Gründe stehen in [ADR-0021](docs/adr/ADR-0021-abgleich.md).

## Vom Angebot zur Bestellung

- **Einkauf** (Arbeitsbereich „Kalkulation“): Der Bedarf entsteht aus dem Projekt. „Bestellung anlegen“ macht je Lieferant einen Entwurf. Verschickt wird das PDF von Hand, danach hält „Als bestellt festhalten“ den Stand fest.
- **Nachkalkulation:** Budget, Arbeitszeit und Belege eintragen. Bestellungen zählen von selbst.
- **Zuschnitt:** Plattengröße, Sägeblatt und Maserung einstellen. Heraus kommen eine Tabelle und ein Plan als PDF.
- **Präsentation** (Arbeitsbereich „Moodboard“): Bilder, Moodboards, Texte und Artikel zusammenstellen, vorführen, als PDF sichern oder als Link weitergeben. Der Link braucht ein Projekt im Studio und einen Server, den der Auftraggeber erreicht.
- **Buchhaltung** (in der Bibliothek): Angebote und Bestellungen eines Zeitraums als Tabelle. Rechnungen schreibt die App nicht.

Die Gründe stehen in [ADR-0028](docs/adr/ADR-0028-einkauf-zuschnitt-und-freigaben.md).

## KI-Assistent

Er richtet Räume ein, findet Artikel der Studiobibliothek und wertet Bilder aus. **Bisher ist kein Anbieter angeschlossen, darum ist er in der App nicht zu sehen.** Nach dem Anschluss schalten ihn Inhaber oder Verwaltung im Studio ein und setzen ein Monatslimit. Vor jeder Frage steht, was hinausgeht, und ins Projekt kommt nur, was jemand übernimmt. Mehr in [ADR-0029](docs/adr/ADR-0029-ki-assistent.md).

## Dateien aus anderen Programmen

| Format              | Hinein                                                                     | Hinaus                           |
| ------------------- | -------------------------------------------------------------------------- | -------------------------------- |
| DXF, PDF, PNG, JPG  | im Grundriss, Panel „Vorlagen“: liegt unter dem Plan                       | DXF und PDF im Grundriss         |
| IFC                 | im Grundriss „Gebäude aus IFC“: Wände, Öffnungen, Räume                    | im Modell unter „Andere Formate“ |
| STEP, OBJ, STL      | im Modell „Modell aus Datei“ oder beim Artikel                             | im Modell unter „Andere Formate“ |
| GLB                 | im Modell „Modell aus Datei“ oder beim Artikel                             | im Modell „Als GLB“              |
| GLTF, FBX, DAE, 3DS | im Modell „Modell aus Datei“ oder beim Artikel, Bilder bitte mit auswählen | nein                             |
| USDZ                | nein                                                                       | im Modell unter „Andere Formate“ |

DWG und SKP brauchen Lizenzen und fehlen darum. Mit Dateien aus AutoCAD, Revit, ArchiCAD und ähnlichen Programmen ist der Austausch **noch nicht geprüft**. Die Gründe stehen in [ADR-0027](docs/adr/ADR-0027-import-und-export.md).

## Voraussetzungen (Windows oder macOS)

- Node.js 22 oder neuer (LTS), danach `npm install -g pnpm`
- Nur für die Desktop-App: Rust 1.101 und auf dem Mac die Befehlszeilenwerkzeuge von Apple, unter Windows die C++-Buildtools von Visual Studio
- Git, ein Editor wie VS Code, ein aktueller Browser

## Befehle (im Hauptordner ausführen)

| Befehl                                                 | Wirkung                                                                                                              |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `pnpm install`                                         | Abhängigkeiten installieren                                                                                          |
| `pnpm dev`                                             | App zum Entwickeln starten                                                                                           |
| `pnpm dev:server`                                      | Server mit Datenbank zum Entwickeln starten, siehe [Anleitung](apps/server/README.md)                                |
| `pnpm build`                                           | App für die Auslieferung bauen                                                                                       |
| `pnpm e2e`                                             | Browsertests, vorher `pnpm build` und einmalig `pnpm --filter @interior-studio/e2e exec playwright install chromium` |
| `pnpm --filter @interior-studio/core messung`          | Leistung des Dokumentkerns messen, nur lokal                                                                         |
| `pnpm --filter @interior-studio/core messung:gebaeude` | dasselbe mit einem großen Gebäude                                                                                    |
| `pnpm lizenzen`                                        | Lizenzen aller Bibliotheken prüfen                                                                                   |
| `pnpm test`                                            | alle automatischen Tests                                                                                             |
| `pnpm lint`                                            | Codeprüfung                                                                                                          |
| `pnpm typecheck`                                       | Typprüfung                                                                                                           |
| `pnpm format`                                          | Code einheitlich formatieren                                                                                         |
| `pnpm p2:geraet`                                       | Rechnerdaten für das Messprotokoll ausgeben                                                                          |
| `pnpm p2:messung`                                      | alle P2-Messungen (siehe `prototypes/p2-manifold/README.md`)                                                         |
| `pnpm p2:tabellen`                                     | Messwerte als Tabellen für den Bericht ausgeben                                                                      |
| `pnpm p2:web`                                          | Browser-Testseite starten                                                                                            |

Desktop-App, jeweils mit installiertem Rust:

| Befehl                                             | Wirkung                             |
| -------------------------------------------------- | ----------------------------------- |
| `pnpm --filter @interior-studio/desktop dev`       | Desktop-App zum Entwickeln starten  |
| `pnpm --filter @interior-studio/desktop run build` | Desktop-App für dieses System bauen |
| `node tools/lizenzen.js --rust`                    | Lizenzen der Rust-Pakete prüfen     |

Wie der Selbsttest gebaut und gestartet wird, zeigt `.github/workflows/desktop.yml`.

## Regeln

1. Nur im Umfang des jeweils freigegebenen Auftrags arbeiten.
2. Tests zuerst; keine Funktion ohne Test.
3. Keine erfundenen Messwerte: Jede Zahl stammt aus einer ausgeführten Messung mit Angabe des Geräts.
4. Leistungsmessungen laufen nur lokal auf Gerät A, nicht in der CI.
