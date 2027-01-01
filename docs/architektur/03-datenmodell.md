# 3. Datenmodell

Der vollständige Entwurf der Tabellen steht in [03-schema-entwurf.sql](03-schema-entwurf.sql).

## 3.1 Zwei Bereiche

| Bereich         | Inhalt                                                         | Ort                                     | Warum                                                                   |
| --------------- | -------------------------------------------------------------- | --------------------------------------- | ----------------------------------------------------------------------- |
| Projektdokument | Wände, Räume, Möbel, Platzierungen, Materialzuweisungen, Licht | JSON-Dokument, lokal und auf dem Server | Wird als Ganzes geladen, bearbeitet, rückgängig gemacht und versioniert |
| Datenbank       | Kunden, Produkte, Preise, Aufgaben, Angebote, Bestellungen     | PostgreSQL                              | Wird projektübergreifend gesucht, gefiltert und mit Rechten versehen    |

Einzelne Wände als Datenbankzeilen zu speichern wäre langsam und würde Rückgängig und Offline-Arbeit erschweren. Das Dokumentschema v1 aus v0.4.1 (Abschnitt 3) bleibt gültig.

## 3.2 Die Brücke zwischen beiden

Beim Hochladen eines Speicherstands liest der Server alle Produktverweise aus und schreibt sie in `project_item`. So lässt sich beantworten, in welchen Projekten eine Leuchte vorkommt. Die Tabelle ist ein Suchindex: Sie wird nie von Hand geändert und kann jederzeit neu aufgebaut werden.

Kaufmännische Zustände wie „bestellt“ oder „geliefert“ gehören nicht in die Zeichnung. Sie stehen in `procurement_item` und verweisen auf die Objekt-ID im Dokument.

```text
 Projektdokument                      Datenbank
 placement.id ───────────────► project_item (abgeleitet)
 placement.product {id, rev} ─► product_revision ─► product ─► manufacturer
                                      │
                                 price_entry ◄─ price_list ◄─ supplier
                                      │
      Mengenermittlung + Preise ─► quote (eingefroren)
                                 procurement_item ─► purchase_order
                                 board_item (Moodboard, Präsentation)
```

## 3.3 Regeln

| Regel          | Festlegung                                                                                                                   |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| IDs            | UUID v7, vom Client erzeugt, nie wiederverwendet. Gilt für jedes Produkt und jedes Szenenobjekt                              |
| Längen         | Millimeter als 64-Bit-Zahl. Umrechnung in Meter nur an zwei Stellen: 3D-Darstellung und Formatadapter                        |
| Geld           | Dezimalzahl (`numeric`), immer mit Währung, nie Gleitkomma                                                                   |
| Produkte       | Veröffentlichte Revisionen sind unveränderlich. Projekte verweisen auf eine feste Revision und werden nie still aktualisiert |
| Preise         | Getrennt vom Produkt in Preislisten mit Gültigkeit, weil sie sich häufiger ändern                                            |
| Angebote       | Beim Versand vollständig eingefroren. Korrektur nur als neue Version                                                         |
| Nachvollziehen | `document_revision` für Zeichnungen, `audit_log` für alles Übrige                                                            |
| Löschen        | Zuerst Archiv. Endgültiges Löschen ist eine eigene, protokollierte Aktion                                                    |
| Inhalte        | Jede Datei trägt Herkunft und Lizenz. Ohne Lizenzangabe ist keine Freigabe in der Bibliothek möglich                         |

## 3.4 Produktfelder aus dem Brief

| Gefordert                       | Ablage                                                            |
| ------------------------------- | ----------------------------------------------------------------- |
| Hersteller, Name, Artikelnummer | `manufacturer`, `product_revision.name`, `product.article_number` |
| Kategorie                       | `category` (Baumstruktur)                                         |
| Bilder, 2D- und 3D-Dateien      | `product_asset` mit Rolle, verweist auf `blob`                    |
| Abmessungen                     | `width_mm`, `depth_mm`, `height_mm`                               |
| Material, Farbvarianten         | `product_variant`, Verweise auf `material_revision`               |
| Technische Daten                | `attributes` (strukturiertes JSON, je Kategorie geprüft)          |
| Einkaufspreis, Verkaufspreis    | `price_entry` mit getrennten Feldern und getrennten Rechten       |
| Produktlink                     | `source_url`                                                      |

## 3.5 Lokale Speicherung

IndexedDB und SQLite enthalten dieselben logischen Speicher: Projekte, Dokumente, Journal, Blobs, Katalogausschnitt und Warteschlange für den Abgleich. Zum Austausch und zur Sicherung dient weiterhin die `.istudio`-Datei (ZIP mit lesbarem JSON).
