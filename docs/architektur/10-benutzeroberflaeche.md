# 10. Benutzeroberfläche

## 10.1 Leitidee

INTERIOR STUDIO ist ein Arbeitsplatz, kein Verwaltungsprogramm. Im geöffneten Projekt gehört der Platz der Zeichnung. Kaufmännische Angaben erscheinen dort, wo gestaltet wird: Wer ein Sofa auswählt, sieht Maße, Stoff und Preis im selben Panel.

## 10.2 Zwei Ebenen

| Ebene       | Inhalt                                  | Aufbau                                      |
| ----------- | --------------------------------------- | ------------------------------------------- |
| **Studio**  | Dashboard, Kunden, Projekte, Bibliothek | schmale Navigation links, Listen und Karten |
| **Projekt** | alles zu einem geöffneten Projekt       | Arbeitsfläche mit Werkzeugen und Panels     |

Im Projekt wechselt man zwischen Arbeitsbereichen. Projekt und Auswahl bleiben dabei erhalten: Ein im Plan gewählter Schrank ist auch in 3D und in der Kalkulation ausgewählt.

| Arbeitsbereich | Hauptfläche                        | Module | Ab Phase |
| -------------- | ---------------------------------- | ------ | -------- |
| Plan           | 2D-Zeichnung                       | B      | 3        |
| Modell         | 3D-Ansicht, auf Wunsch mit Plan    | C      | 4        |
| Konstruktion   | einzelnes Möbel mit Teileliste     | C      | 5        |
| Visualisierung | Kamera, Licht, Bilder              | C      | 5        |
| Konzept        | Moodboards, Paletten, Präsentation | E      | 6        |
| Kalkulation    | Mengen, Preise, Angebot, Einkauf   | G      | 6, 8     |
| Projekt        | Aufgaben, Termine, Dateien, Stände | F      | 2        |

Der KI-Assistent ist kein eigener Arbeitsbereich, sondern ein Panel, das in jedem Arbeitsbereich geöffnet werden kann.

## 10.3 Aufbau der Arbeitsfläche

```text
┌──────────────────────────────────────────────────────────────────────┐
│ Projektname   Plan  Modell  Konstruktion  …        Suche  Speicherstand │
├──┬────────────┬───────────────────────────────────────┬──────────────┤
│W │ Bibliothek │                                       │ Eigenschaften │
│e │ Ebenen     │                                       │ Maße          │
│r │ Räume      │             Arbeitsfläche             │ Material      │
│k │            │                                       │ Produkt       │
│z │            │                                       │ Preis         │
│. │            │                                       │               │
├──┴────────────┴───────────────────────────────────────┴──────────────┤
│ Hinweis zum Werkzeug     Maßeingabe     Fang     Maßstab     Einheit  │
└──────────────────────────────────────────────────────────────────────┘
```

- **Flächenbudget:** Bei 1440 × 900 Pixeln bleiben im Standardlayout mindestens 60 % für die Arbeitsfläche. Eine Taste blendet alle Panels aus.
- **Panels** lassen sich verschieben, stapeln, abtrennen und je Arbeitsbereich speichern. „Layout zurücksetzen“ ist immer erreichbar.
- **Bildschirme:** ausgelegt ab 1280 Pixel Breite. Auf Tablets sind Ansicht, Präsentation und Freigabe vorgesehen, nicht das Zeichnen.

## 10.4 Bedienung

| Prinzip                   | Umsetzung                                                           |
| ------------------------- | ------------------------------------------------------------------- |
| Frei und exakt zugleich   | Richtung mit der Maus zeigen, Maß tippen, Eingabetaste              |
| Sichtbarer Fang           | Endpunkt, Mitte, Lot und Achse werden benannt und farbig markiert   |
| Ziehen aus der Bibliothek | Produkte und Materialien direkt in Plan, 3D oder Moodboard          |
| Kontextmenü               | nur Befehle, die für die Auswahl gerade möglich sind                |
| Befehlssuche              | Strg+K oder Cmd+K findet jeden Befehl und zeigt sein Kürzel         |
| Kürzel                    | änderbar, mit Vorlagen nach SketchUp und AutoCAD                    |
| Rückgängig                | überall gleich, auch für Material- und Preisänderungen im Projekt   |
| Lange Vorgänge            | laufen im Hintergrund, zeigen Fortschritt und lassen sich abbrechen |

Jeder Befehl wird einmal zentral mit Name, Symbol, Kürzel und Bedingung angelegt. Menü, Werkzeugleiste, Kontextmenü und Befehlssuche lesen dieselbe Liste. Dadurch kann keine Schaltfläche ohne Funktion entstehen.

## 10.5 Gestaltung

- Neutrale Grautöne, damit Materialfarben nicht verfälscht wirken. Ein Akzentton für Auswahl und Hauptaktion.
- Hell und dunkel gleichwertig. Die Hintergrundfarbe der 3D-Ansicht ist unabhängig davon einstellbar.
- Kompakte Dichte mit Stufen für größere Schrift und Bedienelemente.
- Status nie nur über Farbe, vollständige Tastaturbedienung der Panels, Ziel WCAG 2.2 AA. Zeichnen und 3D-Gestaltung selbst bleiben auf visuelle Bedienung angewiesen; Maße und Listen sind auch als Text zugänglich.

## 10.6 Bausteine

| Aufgabe                             | Baustein                  | Version | Lizenz | Kennzeichen |
| ----------------------------------- | ------------------------- | ------- | ------ | ----------- |
| Andockbare Panels                   | `dockview-react`          | 8.11    | MIT    | R           |
| Grundbauteile                       | shadcn/ui                 | 4.24    | MIT    | R           |
| Befehlssuche                        | `cmdk`                    | 1.1     | MIT    | R           |
| Lange Listen                        | `@tanstack/react-virtual` | 3.15    | MIT    | R           |
| Werkzeuge, Fang, Griffe, Maßeingabe | eigener Code              | –       | –      | E           |

Shadcn/ui liefert Dialoge, Menüs und Formulare, aber keine CAD-Oberfläche. Der professionelle Eindruck entsteht durch die Eigenentwicklung in der letzten Zeile.

## 10.7 Prüfung

Meilenstein 1.4 zeigt den Rahmen mit Panels und Designsystem zur Sichtprüfung. In Phase 3 und 4 wird mit festen Aufgaben getestet, zum Beispiel „Raum 4200 × 3600 mm mit Tür und Fenster zeichnen“. Gemessen werden Zeit, Fehlversuche und Stellen, an denen Hilfe nötig war.
