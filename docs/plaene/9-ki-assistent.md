# Plan für Phase 9: KI-Module

Status: **umgesetzt bis auf den Anbieter und 9.5** ([ADR-0029](../adr/ADR-0029-ki-assistent.md)). Erprobt nur mit einem Testanbieter, der feste Antworten gibt.
Grundlage: Architektur v0.5 (Dokumente 2 und 8).

**Ziel:** Jeder Produktvorschlag verweist auf ein vorhandenes Produkt. Keine Änderung ohne Bestätigung.

**Nicht in Phase 9:** Anbieter, Konto und Schlüssel, Bilderzeugung, freies Gespräch mit der KI, Produktsuche im Internet.

## 1. Entscheidungen

| Nr. | Frage                       | Gewählt                                | Alternative                                                 |
| --- | --------------------------- | -------------------------------------- | ----------------------------------------------------------- |
| N1  | Welcher Anbieter?           | Austauschbar, keiner eingebaut         | Fest eingebaut: Vertrag und Kosten wären vorweggenommen     |
| N2  | Wo liegt der Schlüssel?     | Auf dem Server                         | In der App: jede Person könnte ihn auslesen                 |
| N3  | Wer stimmt zu?              | Inhaber oder Verwaltung fürs Studio    | Jede Person für sich: das Studio verlöre die Übersicht      |
| N4  | Wie werden Kosten begrenzt? | Höchstbetrag vor jeder Frage vormerken | Nachher zählen: gleichzeitige Fragen überschritten es       |
| N5  | Was geht hinaus?            | Feste, kurze Liste                     | Das ganze Projekt: enthält Kundendaten                      |
| N6  | Woher kommen Artikel?       | Nur aus der eigenen Bibliothek         | Aus dem Internet: Preise und Artikel wären nicht gesichert  |
| N7  | Wer stellt Möbel auf?       | Die App sucht freie Plätze             | Die KI nennt Koordinaten: Möbel stünden in Wänden und Türen |
| N8  | Was wird gespeichert?       | Art, Kosten, Umfang                    | Alle Gespräche: weitere Kopie persönlicher Angaben          |

## 2. Nachweise

| Schritt                          | Nachweis                                                                                                                   |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 9.1 Zustimmung, Limit, Protokoll | Servertests: ohne Zustimmung geht nichts hinaus, sechs gleichzeitige Fragen halten das Limit, unklare Kosten zählen voll   |
| 9.2 Bild auswerten               | Servertests; im Browser mit Testanbieter, Ergebnis als Moodboard übernommen                                                |
| 9.3 Artikel finden               | Servertests: erfundene Kennungen fallen weg, Einkaufspreis und Lieferant fehlen in der Frage                               |
| 9.4 Raum einrichten              | Modultests: keine Überschneidung, Türen frei, Fenster nur über der Brüstung; im Browser aufgestellt und rückgängig gemacht |
| 9.5 Bilder erzeugen              | **nicht gebaut**, Anbieter fehlt                                                                                           |
| Ohne Anbieter                    | Servertest: Einschalten und Fragen nicht möglich; die App zeigt weder Abschnitt noch Panel                                 |
| Browsertest (Playwright)         | nicht vorhanden, denn ohne Anbieter erscheint das Panel nicht                                                              |
