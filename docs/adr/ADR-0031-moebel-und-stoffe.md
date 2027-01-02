# ADR-0031: Möbel, Stoffe und Leuchten

Status: akzeptiert (Phase 11, Entscheidungen S1 bis S8)
Datum: 2027-01-02

## Entscheidung

- **Die Teile eines Modells sind seine Materialien.** Fast jedes Programm trennt Bezug und Gestell so. Ein Modell mit nur einem Material ändert sich als Ganzes, und die App sagt das.
- **Die Modelldatei bleibt unverändert.** Im Projekt steht nur, welches Teil welches Material bekommt. Der Ursprung ist deshalb jederzeit wieder da.
- **Ein Material geht der Farbe der Ausführung vor.** Wer am Möbel etwas auswählt, meint genau dieses Stück.
- **Muster haben ihre wirkliche Größe**, auch wenn das Modell vergrößert aufgestellt ist. Fehlt dem Modell die Lage für Bilder, legt die App das Muster von der Seite auf, zu der die Fläche zeigt.
- **Möbel bleiben Regeln, keine fertigen Modelle** (ADR-0025). Neu sind abgerundete Quader und Zylinder. So lassen sich auch Sofa und Waschtisch in den Maßen ändern.
- **Jedes Teil ist Platte oder nicht.** Nur Platten gehen in Zuschnitt und Schreinerkalkulation. Ein Sofa ist ein Kaufteil und braucht einen Artikel mit Preis, sonst fehlt der Preis im Angebot.
- **Eine Küche besteht aus einzelnen Schränken**, die seitlich und vorn bündig einrasten, dazu einer eigenen Arbeitsplatte.
- **Bei Leuchten gehört das Licht zum Körper.** Es gibt keinen zweiten Eintrag, der beim Verschieben zurückbleiben oder doppelt zählen könnte. Reine Lichtpunkte gibt es weiter.
- **Die Musterwohnung entsteht nur auf Knopfdruck** und ist danach ein gewöhnliches Projekt.

## Einzelheiten

| Thema                | Festlegung                                                                                                                                  |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Namen der Teile      | wie in der Datei. Ohne Namen „Teil 1“, bei gleichen Namen mit Zähler, damit eine Zuordnung eindeutig bleibt                                 |
| Gleiche Stücke       | teilen sich ihre Angaben. „Nur dieses ändern“ löst eines heraus                                                                             |
| Zeichen im Plan      | Umrisse der Teile von oben, ab 1 m Höhe gestrichelt. Lägen Namen übereinander, steht nur einer da, zuerst der des kleineren Möbels am Boden |
| Überschneidungen     | gelten je Teil. Ein Stuhl darf unter den Tisch. Teppiche bis 30 mm zählen nicht                                                             |
| Licht im Bild        | geht durch den eigenen Schirm. Andere Körper werfen Schatten                                                                                |
| Ebenen               | Ist die Einrichtung ausgeblendet, fehlen auch ihre Leuchten                                                                                 |
| IFC und STEP         | runde Teile als Flächen aus Dreiecken und Vierecken                                                                                         |
| Ältere Programmteile | öffnen Projekte mit neuen Möbeln nur zum Lesen (`furnishing`)                                                                               |

## Geprüft

- Alte Schränke, Regale und Tische ergeben vor und nach der Änderung dieselben Körper, Zeichnungen, Mengen, Zuschnitte, Angebote und IFC-Dateien.
- 200 Möbel in einem Raum: Aufbau der 3D-Szene 2,4 Sekunden, ein Möbel verschieben 41 Millisekunden, 285.000 Dreiecke. Gemessen ohne Grafikkarte auf dem Entwicklungsrechner, also ohne Aussage über die Bilder je Sekunde.

## Grenzen

- Die eigenen Möbel sind schlicht. Ein bestimmtes Markenmöbel kommt als Modell über die Bibliothek.
- Maße in Küche und Bad sind übliche Startwerte und ersetzen weder die Vorgaben des Herstellers noch die Prüfung vor Ort.
- An stark gerundeten Modellen ohne eigene Lage für Bilder kann ein Muster an den Übergängen springen.
