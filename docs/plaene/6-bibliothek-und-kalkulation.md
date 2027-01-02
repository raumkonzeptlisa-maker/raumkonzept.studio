# Plan für Phase 6: Bibliothek, Kalkulation und Angebot

Status: **umgesetzt** ([ADR-0026](../adr/ADR-0026-bibliothek-und-kalkulation.md)) mit den empfohlenen Entscheidungen, wie am 2. Januar 2027 festgelegt.
Grundlage: Architektur v0.5 (Dokumente 2, 4 und 8), ADR-0009, ADR-0021, ADR-0025.

## 1. Ziel

Ein Artikel wird einmal angelegt und steht danach in jedem Projekt bereit: im Modell, auf dem Moodboard, in der Kalkulation und im Angebot.

**Nicht in Phase 6:** Bestellungen, Freigaben durch Kunden, Budget, Nachkalkulation und Zuschnittplan (Phase 8), Rechnungen, Anbindung an Händler.

## 2. Entscheidungen

| Nr. | Frage                                   | Gewählt                                                 | Alternative                                                                     |
| --- | --------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------- |
| K1  | Eine Tabelle je Art oder eine für alle? | Eine Tabelle mit geprüfter Form je Art                  | Je Art eigene Tabellen, Wege und Rechte: sechsmal derselbe Code                 |
| K2  | Wo stehen Einkaufspreise?               | In einem eigenen Eintrag mit eigenem Recht              | Im Artikel, in der Anzeige ausgeblendet: die Daten kämen trotzdem auf das Gerät |
| K3  | Was passiert bei einer Preisänderung?   | Das Projekt behält seine Fassung und bietet die neue an | Verweis auf den Artikel: alte Projekte änderten sich unbemerkt                  |
| K4  | Was speichert eine Kalkulation?         | Nur Abweichungen, gerechnet wird immer neu              | Gespeicherte Summen: veralten unbemerkt                                         |
| K5  | Wie ändert man ein Angebot?             | Neue Fassung, die alte bleibt lesbar                    | Überschreiben: niemand weiß mehr, was verschickt wurde                          |
| K6  | Womit sind die Kosten vorbelegt?        | Beispielwerte, die kein Angebot erlauben                | Leer: niemand sieht, wie gerechnet wird                                         |
| K7  | Wo liegen Moodboards?                   | Im Projekt, mit Rückgängig                              | Als eigene Dateien: kein Bezug zu den Artikeln                                  |
| K8  | Woher kommen Produktdaten?              | Eigene Eingabe und CSV                                  | Abgreifen von Händlerseiten: dafür fehlt die Erlaubnis                          |

## 3. Nachweise

| Schritt                             | Nachweis                                                                                                           |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| 6.1 Produkte, Varianten, Revisionen | Zweimal dieselbe Version speichern ergibt einen Konflikt; Projekte behalten ihre Fassung                           |
| 6.2 Materialien und Farben          | Parkett aus der Bibliothek liegt auf dem Boden und zählt mit Verschnitt                                            |
| 6.3 CSV-Import                      | Windows-Zeichensatz, Preise wie `1.899,00` und `499,-`; falsche Zeilen werden genannt                              |
| 6.4 Suche                           | 100.000 Artikel auf dem Server, jede Suche unter einer Sekunde; 20.000 auf dem Gerät                               |
| 6.5 Moodboards                      | Ziehen mit Maus und Tastatur, Ausgabe mit 2560 x 1440 Punkten                                                      |
| 6.6 Kalkulation und Angebot         | Referenzkalkulation ergibt 2.860,65 € brutto (Testwert); Sofa-Ablauf vom Artikel bis zum PDF im Desktop-Selbsttest |
| Rechte                              | Ohne das Recht auf Einkaufspreise liefert der Server weder Einkaufspreise noch Kostenregeln noch Kalkulation       |
