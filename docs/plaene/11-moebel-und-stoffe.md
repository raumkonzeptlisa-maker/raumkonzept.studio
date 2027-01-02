# Plan für Phase 11: Möbel und Stoffe

Status: **umgesetzt** am 2. Januar 2027, S1 bis S8 wie empfohlen. Entscheidungen in [ADR-0031](../adr/ADR-0031-moebel-und-stoffe.md).
Grundlage: [Fahrplan ab Phase 11](fahrplan-ab-phase-11.md), ADR-0025 (Möbel aus Teilen), ADR-0026 bis 0030, Stand des Codes am 2. Januar 2027.

## 1. Ziel

Wohnzimmer, Schlafzimmer, Küche und Bad lassen sich ohne fremde Dateien einrichten. Bezüge, Fronten und Füße bekommen ihr Material mit wenigen Klicks. Leuchten aus der Bibliothek leuchten und stehen im Angebot.

**Nicht in Phase 11:** Möbelsuche im Netz (Phase 12), Relief-Texturen (Phase 13), Wandansichten (Phase 14), mehrere Bilder je Artikel und Ziehen aus der Bibliothek (Phase 16).

## 2. Was der Code heute vorgibt

| Befund                                                                                  | Folge für den Plan                                                         |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Möbelteile sind immer Quader                                                            | Für Polster, WC und Waschtisch braucht es zwei weitere Grundformen         |
| Jedes Möbelteil zählt als Platte in Zuschnitt, Mengen und Kalkulation                   | Ein Polster darf dort nie auftauchen. Teile müssen sagen, woraus sie sind  |
| Möbel werden nach den Regeln für Schreinerarbeit berechnet und können kein Artikel sein | Ein Sofa bekommt einen Artikel und damit einen Einkaufs- und Verkaufspreis |
| Ein 3D-Modell kennt kein Material, auch die Farbe einer Ausführung wird übergangen      | Zuweisung je Teil des Modells                                              |
| Der Plan zeichnet jedes Möbel als Rechteck mit Namen                                    | Bett, WC und Spüle brauchen erkennbare Zeichen                             |
| Eine Leuchte kennt keinen Artikel                                                       | Verknüpfung zwischen Lichtquelle, Körper und Artikel                       |

## 3. Entscheidungen

| Nr. | Frage                                           | Empfehlung                                                                                           | Alternative                                                          |
| --- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| S1  | Woran erkennt die App Teile eines Modells?      | An den Materialien in der Datei, zum Beispiel „Stoff“ und „Holz“                                     | An jedem einzelnen Netz: oft hunderte Teile ohne Namen               |
| S2  | Was passiert mit der Originaldatei?             | Sie bleibt unverändert, die Zuweisung steht im Projekt und lässt sich zurücknehmen                   | Umgefärbte Kopie speichern: große Dateien, kein Weg zurück           |
| S3  | Was, wenn ein Modell kein Muster abbilden kann? | Die App legt das Bild in wirklicher Größe von den Seiten auf                                         | Nur Farben erlauben: Stoffe mit Muster fielen weg                    |
| S4  | Welche neuen Grundformen?                       | Abgerundeter Quader und Zylinder, auch oval                                                          | Beliebige Formen: Stückliste und Maße wären nicht mehr verlässlich   |
| S5  | Wie wird ein Sofa oder Waschtisch berechnet?    | Als Artikel mit Preis. Ohne Artikel meldet das Angebot „Preis fehlt“                                 | Nach Schreinerregeln: ergäbe falsche Preise                          |
| S6  | Wie entsteht eine Küche?                        | Aus einzelnen Schränken, die nebeneinander einrasten, und einer eigenen Arbeitsplatte                | Automatischer Küchenplaner: eigenes großes Modul                     |
| S7  | Wie zeigt der Plan die Möbel?                   | Mit vereinfachten Umrissen ihrer Teile von oben                                                      | Weiter nur Rechtecke: Bett und Schrank sehen im Plan gleich aus      |
| S8  | Was ist eine Leuchte aus der Bibliothek?        | Ein Artikel mit Lichtangaben. Beim Aufstellen entstehen Körper und Licht, die sich gemeinsam bewegen | Zwei getrennte Dinge wie heute: Licht bleibt beim Verschieben zurück |

## 4. Schritte

### 11.1 Stoffwechsel am 3D-Modell

- Beim Anklicken eines Modells zeigt das Panel „Eigenschaften“ seine Teile mit Namen. Fehlt ein Name, steht dort „Teil 1“, „Teil 2“.
- Jedem Teil lässt sich ein Material des Projekts zuweisen. „Wie in der Datei“ stellt den Ursprung wieder her.
- Die Wahl gilt für alle Exemplare. Ein Knopf „Nur dieses ändern“ trennt eines davon ab.
- Sie erscheint im Modell, im gerechneten Bild und in den Dateien GLB, OBJ und USDZ.
- Dieselbe Auswahl bekommen die Plätze der eigenen Möbel, etwa Korpus und Front.

### 11.2 Ausführungen

- Im Artikel legst du einmal fest, welches Teil des Modells die Ausführung färbt.
- Die Farbe einer Ausführung erscheint dann beim Aufstellen von selbst.
- Die Ausführung lässt sich am aufgestellten Möbel wechseln. Farbe, Artikelnummer und Preis wechseln zusammen.
- Artikel ohne diese Festlegung verhalten sich wie bisher.

### 11.3 Wohnen und Schlafen

- Neue Grundformen aus S4 in Modell, Kollision, gerechnetem Bild und Ausgaben.
- Jedes Teil ist entweder Platte oder anderes. Nur Platten gehen in Zuschnitt und Schreinerkalkulation.
- Möbel: Sofa mit wählbarer Anzahl der Sitze, Sessel, Stuhl, Bett mit Matratze, Nachttisch, Teppich, Sideboard.
- Zeichen im Plan nach S7.

### 11.4 Küche und Bad

- **Küche:** Unterschrank, Spülenschrank, Hochschrank, Hängeschrank, Arbeitsplatte mit Ausschnitt, Platzhalter für Geräte mit Standardmaßen.
- **Bad:** Waschtisch, WC, Dusche mit Glaswand, Wanne, Spiegelschrank.
- Hängende Möbel kommen gleich in passender Höhe.
- Schränke rasten an der Seite und vorn bündig aneinander ein.
- Das Menü „Möbel“ wird nach Räumen gegliedert und bekommt eine Suche.

### 11.5 Leuchten als Artikel

- Ein Artikel kann Lichtangaben haben: Art, Lumen, Kelvin, Winkel und Höhe der Lichtquelle.
- Beim Aufstellen entstehen Leuchte und Licht zusammen, auch Verschieben, Kopieren und Löschen wirken auf beides.
- Im Angebot und im Einkauf zählt die Leuchte genau einmal.
- Leuchten ohne Artikel gibt es weiterhin. Ein Lichtpunkt lässt sich nachträglich einem Artikel zuordnen.

### 11.6 Abschluss

- Handbuch, ADR-0031, `CLAUDE.md` und ein Änderungsprotokoll nach R6.
- Ein Beispielprojekt „Musterwohnung“ zum Ansehen, nur mit eigenen Möbeln. Es entsteht auf Knopfdruck und landet nie ungefragt in deiner Projektliste.

## 5. Datenformat

- Neu sind nur zusätzliche Angaben: Material je Modellteil, Form und Art eines Möbelteils, Artikel am Möbel, Verknüpfung der Leuchte.
- Alte Projekte und Artikel bleiben ohne Umwandlung gültig und sehen gleich aus.
- Projekte, die etwas davon nutzen, öffnet eine ältere App nur zum Lesen. So kann sie nichts verlieren.
- Bereits aufgestellte Schränke, Regale und Tische behalten ihre eigenen Regeln.
- Der Server prüft die neuen Angaben mit denselben Regeln wie die App.

## 6. Nachweise

| Schritt | Nachweis                                                                                                                                                                        |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 11.1    | Modell mit zwei Materialien: Nur das gewählte Teil ändert sich in Ansicht, Bild und GLB-Datei; Rückgängig stellt den Ursprung her; die Originaldatei behält ihren Fingerabdruck |
| 11.2    | Drei Ausführungen ergeben drei Farben, Artikelnummern und Preise; alter Artikel unverändert                                                                                     |
| 11.3    | Jede Vorlage mit 40 zufälligen Maßen ohne Fehler und innerhalb ihrer Größe; kein Polster in Zuschnitt oder Schreinerkalkulation; Referenzschrank ergibt weiter genau 44 Teile   |
| 11.4    | Küchenzeile aus fünf Schränken ohne Lücke und ohne Kollision; Arbeitsplatte hat die richtige Länge                                                                              |
| 11.5    | Verschobene Leuchte nimmt ihr Licht mit; drei Leuchten ergeben drei Stück im Angebot, nicht sechs                                                                               |
| 11.6    | Musterwohnung mit vier Räumen: öffnen, ändern, speichern, neu laden, Angebot und PDF erzeugen                                                                                   |

Dazu laufen nach jedem Schritt alle bisherigen Tests. Alte Beispielprojekte werden vor und nach der Änderung verglichen.

## 7. Risiken

- **Modelle mit nur einem Material** lassen sich nur als Ganzes umfärben. Die App sagt das im Panel.
- **Verzerrte Muster** sind an stark gerundeten Modellen möglich, wenn die Datei keine eigene Lage für Bilder enthält.
- **Schlichte Formen:** Die eigenen Möbel zeigen Maß, Farbe und Wirkung im Raum. Ein bestimmtes Markensofa bilden sie nicht nach.
- **Rechenzeit:** Runde Formen haben mehr Dreiecke. Geprüft wird mit 200 Möbeln in einem Raum.
- **Maße für Küche und Bad** sind übliche Startwerte und kein Ersatz für die Vorgaben des Herstellers oder die Prüfung vor Ort.

## 8. Was du liefern kannst

Nichts davon ist nötig, um anzufangen. Hilfreich sind zwei bis drei typische Räume aus deiner Arbeit mit Maßen und die Möbel, die du am häufigsten planst. Bitte ohne Namen und Adressen von Kunden.

## 9. Freigabe

Mit der Freigabe gelten S1 bis S8 wie empfohlen. Gebaut werden 11.1 bis 11.6 der Reihe nach, lokal und ohne Commit. Neue Programmteile von außen sind nicht vorgesehen. Falls doch eines nötig wird, frage ich vorher.
