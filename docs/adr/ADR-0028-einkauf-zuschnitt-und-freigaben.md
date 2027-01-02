# ADR-0028: Einkauf, Nachkalkulation, Zuschnitt, Präsentationen und Kundenlinks

Status: akzeptiert (Phase 8, Entscheidungen M1 bis M9)
Datum: 2027-01-02

## Entscheidung

- **Bestellungen und entstandene Kosten sind Einträge wie Angebote** (ADR-0026). Beide zeigen Einkaufspreise und brauchen deshalb das Recht darauf.
- **Der Bedarf wird gerechnet, nicht gespeichert.** Er kommt jedes Mal aus dem Projekt. Bestellungen verweisen auf ihre Zeile im Bedarf. So fällt auf, wenn nach einer Änderung etwas fehlt oder zu viel bestellt ist.
- **Eine festgehaltene Bestellung ändert sich nicht mehr**, nur Lieferung, Termin und Notiz. Das sichern die App, der Server und ein Auslöser in der Datenbank.
- **Die Nachkalkulation vergleicht Einzelkosten.** Gemeinkosten und Gewinn werden aus dem Deckungsbeitrag bezahlt und nicht erneut verteilt. Fehlt ein Einkaufspreis, nennt die App den Artikel, statt mit null zu rechnen.
- **Der Zuschnitt läuft immer von Kante zu Kante**, denn anders kann eine Plattensäge nicht arbeiten. Das Programm vergleicht 24 Reihenfolgen und nimmt die beste. Beweisbar die sparsamste ist sie nicht, und das steht dabei.
- **Präsentationen liegen im Projekt**, mit Rückgängig und Abgleich wie ein Moodboard.
- **Auftraggeber bekommen einen Link, kein Konto.** Er zeigt eine feste Fassung und lässt sich zurückziehen. Spätere Änderungen am Projekt erscheinen dort nicht.
- **Eine Freigabe über den Link nimmt kein Angebot an.** Das bestätigt jemand im Studio. Ein Link kann weitergegeben werden und beweist nicht, wer davor sitzt.
- **Für die Buchhaltung gibt es Tabellen**, kein DATEV-Format und keine Rechnungen.

## Warum über den Link keine Einkaufspreise hinausgehen

| Schicht   | Was sie verhindert                                                                                           |
| --------- | ------------------------------------------------------------------------------------------------------------ |
| Form      | Der Inhalt hat kein Feld für Einkaufspreis, Kosten oder Marge. Unbekannte Felder weist der Server ab         |
| Angebot   | Jedes Feld wird einzeln übernommen. Ein neues Feld geht nicht von selbst mit. Interne Notizen fehlen         |
| Datenbank | Eine Anfrage über den Link kennt nur diesen Link. Aus keiner anderen Tabelle liefert die Datenbank Zeilen    |
| Bilder    | Nur Bilder dieser Präsentation. Sie werden neu geschrieben, ein Aufnahmeort im Foto geht dabei verloren      |
| Schlüssel | Gespeichert ist nur der Fingerabdruck des Links. Er steht hinter `#` und erscheint in keinem Serverprotokoll |

Freie Texte und Bilder prüft die App nicht. Wer einen Einkaufspreis in einen Seitentext schreibt, zeigt ihn.

## Einzelheiten

| Thema                 | Festlegung                                                                                                      |
| --------------------- | --------------------------------------------------------------------------------------------------------------- |
| Gültigkeit            | 7, 14, 30 oder 90 Tage, voreingestellt 30. Der Server erlaubt höchstens 365                                     |
| Neuer Link            | macht den bisherigen ungültig und behält die Antworten                                                          |
| Antworten             | kommen nur dazu und ändern sich nie. Es gilt die letzte                                                         |
| Angebot im Link       | nur ein verschicktes. Nach Ablauf seiner Gültigkeit ist nur noch ein Änderungswunsch möglich                    |
| Zu viel bestellt      | Stücke immer, Artikel nach Maß ab einem Viertel, Plattenmaterial erst, wenn das Projekt es gar nicht mehr nutzt |
| Nummern               | `BE-2027-001`, je Studio einmalig                                                                               |
| Kopie eines Projekts  | nimmt die Kalkulation mit, aber keine Angebote, Bestellungen und entstandenen Kosten                            |
| „Ohne Kundendaten“    | enthält keine Präsentationen, denn sie sprechen den Auftraggeber an                                             |
| Fehler in der Ansicht | Stürzt ein Panel ab, arbeiten die anderen weiter                                                                |

## Folgen

- Links funktionieren für Auftraggeber erst, wenn der Server im Internet läuft.
- Eine neue Antwort meldet die App nicht per E-Mail. Sie steht beim Link in der Präsentation.
- Ob eine Freigabe über den Link rechtlich genügt, ist **nicht geprüft**. Für Aufträge bleibt die Unterschrift der sichere Weg.
- Aufbewahrungsfristen und Anforderungen der Buchhaltung sind **fachlich noch zu prüfen**, bevor echte Geschäftsunterlagen nur hier liegen.
