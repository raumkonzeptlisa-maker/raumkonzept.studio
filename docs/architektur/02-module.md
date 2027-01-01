# 2. Module und Abhängigkeiten

## 2.1 Schichten

```text
Oberfläche   A Dashboard · B CAD · C 3D Studio · D Bibliothek · E Design Studio
             F Projekte · G Business · H KI-Assistent
                                   │
Fachlogik    Raum · Möbel · Mengen · Preise · Präsentation · Katalog
                                   │
Fundament    Dokument und Commands · Geometrie · Einheiten · Rechte · Speicher
```

Abhängigkeiten zeigen immer nach unten. Module derselben Ebene tauschen sich nur über das Projektdokument, den Katalog oder Ereignisse aus.

## 2.2 Abhängigkeiten der Hauptmodule

| Modul                | Braucht zwingend                     | Liefert an             | Phase   |
| -------------------- | ------------------------------------ | ---------------------- | ------- |
| Fundament            | –                                    | alle                   | 1 bis 2 |
| F Project Management | Fundament                            | A, E, G                | 2, 8    |
| A Dashboard          | Fundament; zeigt Daten aus F, G      | –                      | 1 bis 8 |
| B CAD                | Fundament, Geometrie                 | C, G (Flächen)         | 3       |
| C 3D Studio          | B (Räume), Geometrie, Materialmodell | E (Bilder), G (Mengen) | 4, 5    |
| D Bibliothek         | Fundament, Materialmodell            | C, E, G, H             | 5, 6    |
| E Design Studio      | D, F; Bilder aus C                   | F (Freigaben)          | 6, 8    |
| G Business           | D (Preise), Mengen aus B und C, F    | A                      | 6, 8    |
| H KI-Assistent       | D, E, F; Mengen aus B und C          | Vorschläge an alle     | 9       |

Kein Modul hängt von H ab. Die Anwendung funktioniert ohne KI vollständig.

## 2.3 Umfang und Machbarkeit

| Modul                | R: realisierbar                                                          | E: eigene Entwicklung                                         | L: Lizenz oder Zugang                         |
| -------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------- | --------------------------------------------- |
| A Dashboard          | Projekte, Kunden, Aufgaben, Verlauf, Favoriten, Benachrichtigungen       | –                                                             | –                                             |
| B CAD                | Flächenberechnung, Plan-PDF                                              | Wände, Öffnungen, Objektfang, Bemaßung, Raumstempel, Schnitte | DWG                                           |
| C 3D Studio          | Ansicht, Transformation, PBR, Licht, Schatten, Kameras, GLB und OBJ      | Parametrische Möbel, freies Modellieren, Materialeditor       | SKP, MAX, SBSAR                               |
| D Bibliothek         | Produkte, Materialien, Suche, CSV-Import, Varianten                      | BMEcat-Zuordnung je Lieferant                                 | Herstellerdaten, OFML, geschützte Farbsysteme |
| E Design Studio      | Moodboards, Paletten, Sammlungen, Präsentation als PDF und Link          | Verknüpfung der Karten mit echten Produkten                   | fremde Bilder nur mit Nutzungsrecht           |
| F Project Management | Kunden, Projekte, Räume, Aufgaben, Termine, Dokumente, Freigaben         | Versionsvergleich von Zeichnungen                             | Kalenderabgleich (Zugang je Anbieter)         |
| G Business           | Kalkulation, Budget, Angebote, Einkaufslisten, Bestellungen, Margen, CSV | Plattenoptimierung                                            | DATEV-Anbindung (Zugang zu klären)            |
| H KI-Assistent       | –                                                                        | Anbindung an Produkte und Räume, Kostenkontrolle              | alle KI-Modelle                               |

**Rechnungen:** Das Modul G stellt Daten für die Rechnung bereit, erzeugt aber keine Rechnungen. Diese Grenze stammt aus v0.4.1 und passt zum Brief („Rechnungsdaten“). Grund ist die E-Rechnungspflicht im deutschen Geschäftskundenverkehr, die seit dem 1. Januar 2027 für Unternehmen über 800.000 € Vorjahresumsatz und ab 2028 für alle übrigen gilt ([IHK Stuttgart](https://www.ihk.de/stuttgart/fuer-unternehmen/recht-und-steuern/steuerrecht/steuermeldungen/e-rechnungen-5864496)). Die Rechnung selbst entsteht in einer Buchhaltungssoftware.

## 2.4 Der verbindende Ablauf

Beispiel: Ein Sofa wird in den Raum gezogen.

1. Der Command `PlaceProduct` legt im Dokument ein Objekt mit eigener ID an. Es verweist auf Produkt **und** Revision.
2. Plan und 3D-Ansicht zeigen es sofort, weil beide dasselbe Dokument lesen.
3. Die Mengenermittlung im Kern erzeugt eine Zeile „1 × Sofa, Stoff B, Raum Wohnzimmer“.
4. Die Kalkulation ergänzt den Preis aus der Preisliste zum Preisstand des Projekts.
5. Einkaufsliste und Präsentation übernehmen dieselbe Zeile über dieselbe Produkt-ID.
6. Wird das Sofa gelöscht, verschwindet die Zeile. Ist es schon bestellt, erscheint stattdessen eine Warnung, und die Bestellung bleibt unverändert.

Dieser Ablauf ist der wichtigste Ende-zu-Ende-Test des Gesamtsystems.
