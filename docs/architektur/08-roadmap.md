# 8. Roadmap

Die zehn Phasen folgen dem Brief. Eine Phase beginnt erst, wenn die Abnahme der vorigen erfüllt ist. Die Prototypen klären Risiken, **bevor** Produktcode darauf aufbaut.

## 8.1 Prototypen als Tore

| Prototyp | Frage                                              | Vor Phase | Stand                                                       |
| -------- | -------------------------------------------------- | --------- | ----------------------------------------------------------- |
| P2       | Ist Manifold schnell und robust genug?             | 3         | Vorläufig bestanden. Es fehlen Messrechner und Browser-Test |
| P5       | Tragen Dokument, Rückgängig und Speichern?         | 1         | In v0.4.1 geplant; laut PA-2 direkt als Produkttests        |
| P10      | Läuft die App in Tauri auf Windows und macOS?      | 2         | macOS bestanden, Windows offen (ADR-0015)                   |
| P3       | Bleiben Wände und Räume bei Änderungen stabil?     | 3         | offen, höchstes Geometrierisiko                             |
| P7       | Welche PDF-Bibliothek liefert maßstäbliche Pläne?  | 3         | offen                                                       |
| P1       | Welche Szenengröße läuft flüssig?                  | 4         | offen                                                       |
| P4       | Stimmen Möbel, Teile und Stückliste immer überein? | 5         | offen                                                       |
| P6       | Taugt Pathtracing im Browser?                      | 5         | offen                                                       |
| P11      | Welches Open-CASCADE-Paket?                        | 5         | neu                                                         |

## 8.2 Phasen

| Phase                              | Meilensteine                                                                                                                                                                                                                                         | Abgenommen, wenn                                                                                                                                       |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **1 Fundament und Dashboard**      | 1.1 Pakete, Schichtenregeln, CI · 1.2 Dokumentkern mit Rückgängig · 1.3 lokales Speichern und `.istudio` · 1.4 Designsystem hell und dunkel, Arbeitsbereiche mit verschiebbaren Panels · 1.5 Dashboard mit echten lokalen Projekten · 1.6 Tauri-Test | 10.000 zufällige Änderungen lassen sich vollständig rückgängig machen; Absturz verliert keine bestätigte Änderung; App startet im Browser und in Tauri |
| **2 Projekte und Datenbank**       | 2.1 Server, PostgreSQL, Anmeldung, Rollen · 2.2 Kunden, Projekte, Räume, Status · 2.3 Aufgaben, Termine, Dokumente · 2.4 Abgleich und Konflikterkennung · 2.5 Backup                                                                                 | Ein Nutzer kann nachweislich keine fremden Daten lesen; Offline-Änderung wird abgeglichen; Backup wurde wiederhergestellt                              |
| **3 CAD und 2D**                   | 3.1 Zeichenfläche, Fang, Zahleneingabe · 3.2 Wände, Türen, Fenster · 3.3 Räume, Flächen, Raumstempel · 3.4 Bemaßung, Ebenen · 3.5 Plan-PDF im Maßstab                                                                                                | Referenzraum ergibt genau 15,12 m²; mindestens 195 von 200 Testgrundrissen gültig; 1 m im Plan 1:50 misst gedruckt 20 mm                               |
| **4 3D-Kern**                      | 4.1 Szene aus dem Dokument · 4.2 Kamera, Auswahl, Transformation · 4.3 Platzierung mit Kollisionshinweis · 4.4 Schnitte und gespeicherte Ansichten · 4.5 GLB                                                                                         | Jede Änderung im Plan erscheint in 3D und umgekehrt; Leistungsbudgets auf dem Messrechner eingehalten                                                  |
| **5 Modellierung und Rendering**   | 5.1 Parametrische Möbel · 5.2 Ziehen und Drücken, Boolesche Operationen · 5.3 Materialeditor · 5.4 Licht, Sonne, Umgebung · 5.5 Rendering · 5.6 Netzbearbeitung                                                                                      | Referenzschrank ergibt 44 Teile ohne Überlappung; Materialwechsel ändert Bild und Mengenliste                                                          |
| **6 Bibliotheken**                 | 6.1 Produkte, Varianten, Revisionen · 6.2 Materialien und Farben · 6.3 CSV-Import · 6.4 Suche mit 100.000 Produkten · 6.5 Moodboards · **6.6 Mengenliste, Kalkulation, Angebots-PDF**                                                                | Sofa-Ablauf aus Dokument 2 läuft automatisch durch; Referenzkalkulation ergibt 2.860,65 € brutto (Testwert)                                            |
| **7 Import und Export**            | 7.1 DXF · 7.2 IFC · 7.3 OBJ, STL, FBX, STEP · 7.4 SketchUp-Erweiterung · 7.5 DWG und SKP, nur bei vorliegender Lizenz                                                                                                                                | Je Format sind die Nachweise aus Dokument 6 erfüllt                                                                                                    |
| **8 Kunden, Kalkulation, Einkauf** | 8.1 Budget, Margen, Nachkalkulation · 8.2 Einkaufsliste, Bestellungen · 8.3 Kundenfreigaben, Präsentationen · 8.4 Zuschnittliste, Plattenoptimierung · 8.5 Export für die Buchhaltung                                                                | Ein echtes Projekt läuft von Anfrage bis Bestellung durch; Kundenlink zeigt nachweislich keine Einkaufspreise                                          |
| **9 KI**                           | 9.1 Anbieteradapter, Kostenlimit, Einwilligung · 9.2 Bildanalyse, Stil, Farben · 9.3 Produktsuche im eigenen Katalog · 9.4 Raumkonzepte · 9.5 Bildgenerierung                                                                                        | Jeder Produktvorschlag verweist auf ein vorhandenes Produkt; keine Änderung ohne Bestätigung                                                           |
| **10 Veröffentlichung**            | 10.1 Leistung mit großen Projekten · 10.2 signierte Installer, Updates · 10.3 Sicherheitsprüfung · 10.4 Handbuch · 10.5 Testbetrieb                                                                                                                  | Installation und Update auf beiden Systemen; kein offener schwerer Fehler                                                                              |

## 8.3 Nutzbare Zwischenstände

| Nach Phase | Damit lässt sich arbeiten                                          |
| ---------- | ------------------------------------------------------------------ |
| 2          | Kunden- und Projektverwaltung                                      |
| 3          | Aufmaß und Grundrisse mit Flächen und Plan-PDF                     |
| 4          | Räume in 3D zeigen und mit GLB-Möbeln einrichten                   |
| 6          | **Erster durchgehender Ablauf:** Raum, Möbel, Kalkulation, Angebot |
| 8          | Vollständiger Projektablauf bis zur Bestellung                     |

## 8.4 Aufwand

v0.4.1 schätzte den kleineren Umfang aus Raumplanung, Möbelkonstruktion, Kalkulation und Rendering auf 14 bis 16 Vollzeitmonate einer Person. Netzbearbeitung, IFC, Server, KI und Veröffentlichung kommen hier hinzu. Dafür gibt es noch keine belastbare Schätzung. Sie folgt je Phase, sobald die zugehörigen Prototypen ausgewertet sind.

Der Funktionsumfang der genannten Programme ist über Jahrzehnte entstanden. Ziel ist deshalb der durchgängige Ablauf für Innenräume, nicht die vollständige Abdeckung jedes einzelnen Programms.

## 8.5 Was zuerst entsteht und warum

Die Reihenfolge richtet sich danach, was später am teuersten zu ändern wäre.

| Rang | Grundlage                                   | Warum so früh                                                       |
| ---- | ------------------------------------------- | ------------------------------------------------------------------- |
| 1    | Dokumentmodell, IDs, Einheiten, Commands    | Jedes Modul baut darauf auf. Rückgängig lässt sich kaum nachrüsten  |
| 2    | Speichern, Wiederherstellen, Migration      | Ohne sichere Daten ist keine Funktion brauchbar                     |
| 3    | Zentrales Befehlsverzeichnis, Arbeitsrahmen | Verhindert uneinheitliche Werkzeuge und Schaltflächen ohne Funktion |
| 4    | Produktverweise mit fester Revision         | Sie verbinden Zeichnung, Kalkulation und Präsentation               |
| 5    | Rechte und Mandantentrennung                | Nachträglicher Einbau ist eine typische Ursache für Datenlecks      |
| 6    | Wand- und Raumlogik                         | Höchstes technisches Risiko, Voraussetzung für 3D und Flächen       |
| 7    | 3D-Szene aus demselben Dokument             | Beweist, dass Plan und Modell wirklich eins sind                    |

Rendering, KI und zusätzliche Dateiformate folgen bewusst später. Sie beeindrucken früh, ändern am Fundament aber nichts.

## 8.6 Erster Schritt nach der Freigabe

1. Node.js und pnpm auf dem Entwicklungsrechner einrichten. Auf diesem Mac sind beide nicht installiert.
2. P2 auf dem Messrechner und im Browser abschließen.
3. Entscheidungen als ADR-0004 und folgende festhalten.
4. Meilenstein 1.1 umsetzen, danach Zwischenbericht.
