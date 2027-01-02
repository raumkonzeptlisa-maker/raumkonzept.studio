# ADR-0026: Bibliothek, Moodboards, Kalkulation und Angebote

Status: akzeptiert (Phase 6, Entscheidungen K1 bis K8)
Datum: 2027-01-02

## Entscheidung

- **Ein Verzeichnis für alle Einträge.** Artikel, Einkaufspreise, Absender, Kostenregeln, Kalkulationen und Angebote liegen als Einträge mit Versionsnummer in einer Tabelle. Form und Prüfung stehen in `core`, Rechte in `contracts`. Gerät und Studio prüfen damit dasselbe. Wer auf einer alten Version speichert, bekommt einen Konflikt statt eines stillen Verlusts.
- **Einkaufspreise liegen getrennt.** Ein eigener Eintrag trägt dieselbe Kennung wie der Artikel. Ihn, die Kostenregeln und die Kalkulation liefert der Server nur mit dem Recht auf Einkaufspreise aus. Im Projektdokument und in Angeboten stehen sie nie.
- **Projekte behalten ihre Fassung.** Beim Aufstellen kopiert das Projekt Maße, Preis und Bild. Ändert sich die Bibliothek, zeigt das Panel „Artikel“ den Unterschied. Übernommen wird erst auf Knopfdruck, und das lässt sich rückgängig machen.
- **Eine Kalkulation ist eine Rechnung, kein Ergebnis.** Gespeichert sind nur Abweichungen: Preise von Hand, Verschnitt, zusätzliche Zeilen. Mengen kommen jedes Mal neu aus dem Projekt.
- **Kein Angebot mit offenen Werten.** Fehlt ein Preis oder sind die Kosten noch Beispielwerte, nennt die App die Zeile und legt kein Angebot an.
- **Ein verschicktes Angebot ändert sich nicht mehr.** Änderungen ergeben eine neue Fassung mit eigener Nummer. Gilt sie als verschickt, heißt die ältere „Ersetzt“. Nummern kommen je Studio nur einmal vor.
- **Geld rechnet in ganzen Cent.** Gerundet wird kaufmännisch, der Lohn je Gruppe.

## Was in einer Projektdatei steht

| Inhalt                     | Im Studio                        | In `.istudio`                                | „Ohne Kundendaten“ |
| -------------------------- | -------------------------------- | -------------------------------------------- | ------------------ |
| Kopie der Artikel          | im Projekt                       | ja                                           | ja                 |
| Kalkulation                | nur mit Recht auf Einkaufspreise | ja, wenn vorhanden. Die App weist darauf hin | nein               |
| Angebote                   | wer Projekte sieht               | ja, wenn vorhanden                           | nein               |
| Einkaufspreise der Artikel | nur mit Recht auf Einkaufspreise | nein                                         | nein               |

Zieht ein Projekt ins Studio um, ziehen Kalkulation und Angebote mit. Was dort nicht hindarf, bleibt auf dem Gerät. Ist eine Angebotsnummer im Studio schon vergeben, bekommt ein Entwurf die nächste freie. Ein verschicktes Angebot behält seine Nummer, bleibt auf dem Gerät und ist in der Liste so gekennzeichnet.

## Einzelheiten

| Thema              | Festlegung                                                                                                                             |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Preise lesen       | `1.899` sind 1899, `1.899,50` sind 1899,50, `499,-` sind 499. In Maßen gilt ein Punkt mit drei Ziffern nur bei mm und cm als Tausender |
| Import             | CSV mit erkannter Zuordnung. Gleiche Nummer und gleicher Hersteller ergänzen, sonst neu. Unlesbare Zeilen werden einzeln genannt       |
| Suche              | Auf gefaltetem Text, also ohne Unterschied bei Groß- und Kleinschreibung und Umlauten                                                  |
| Bilder und Modelle | brauchen eine Angabe zu Herkunft und Nutzungsrecht                                                                                     |
| Links              | nur `http` und `https`                                                                                                                 |
| Flächenware        | wird zum Material im Projekt und zählt auf Böden und Wänden in Quadratmetern mit Verschnitt                                            |
| Moodboards         | im Projekt, Format 16:9, Ausgabe als PNG mit 2560 Punkten Breite                                                                       |
| Gelöschte Projekte | nehmen Kalkulation und Angebote mit. Die App sagt das vorher                                                                           |

## Folgen

- Die Bibliothek auf dem Gerät hat keine eigene Sicherung. Die im Studio liegt in der Sicherung des Servers.
- Die mitgelieferten Kostenregeln sind Beispielwerte. Stundensätze und Zuschläge muss das Büro selbst eintragen.
- Das Angebot ist kein Rechnungsprogramm: Die App verschickt nichts und stellt keine Rechnungen aus.
- Zuschnitt zählt Flächen mit Verschnitt in Prozent. Ganze Platten folgen in Phase 8.
