# ADR-0032: Möbelsuche bei Poly Haven

Status: akzeptiert (Phase 12, Entscheidungen Q1 bis Q7)
Datum: 2027-01-02

## Entscheidung

- **Die App fragt Poly Haven selbst**, ohne unseren Server und ohne Konto. Die Suche geht deshalb auch ohne Studio.
- **Ohne Zustimmung keine Verbindung.** Die App fragt einmal je Gerät und nennt dabei, was Poly Haven erfährt. Die Zustimmung lässt sich auf derselben Seite zurücknehmen.
- **Gesucht wird in der App.** Die Liste aller Modelle kommt einmal, der Suchtext geht nicht hinaus.
- **Ein Fund wird ein eigener Artikel** mit eigener Kopie von Modell und Bild, mit Herkunft und Lizenz. Fällt die Quelle aus, bleibt er.
- **Jedes Modell nur einmal:** „Poly Haven“ und die Kennung des Modells gelten als Hersteller und Artikelnummer. Liegt der Artikel im Archiv, kommt er von dort zurück.
- **Die Inhaltssperre öffnet sich für genau drei Adressen.** Skripte, Stile und Rahmen von dort bleiben verboten.
- **Deutsche Wörter liefert die App mit.** Ein Übersetzungsdienst wäre ein weiterer Empfänger.

## Einzelheiten

| Thema                | Festlegung                                                                                                                                                                   |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Adressen             | Liste `api.polyhaven.com`, Vorschaubilder `cdn.polyhaven.com`, Dateien `dl.polyhaven.org`                                                                                    |
| Name der App         | Poly Haven verlangt ihn bei jeder Anfrage. Im Browser und unter Windows steht er in der mitgeschickten Herkunft, auf dem Mac in der Kennung des Programmfensters             |
| Adresse der Seite    | geht nie hinaus, sie kann Kennungen von Projekten enthalten                                                                                                                  |
| Fremde Antworten     | Form, Adresse, Dateiname, Anzahl und Größe werden geprüft. Passt etwas nicht, wird nichts übernommen. Höchstens 40 MB je Modell, keine Umleitungen, keine Cookies            |
| Neue Kategorien      | In bekannten Bereichen erscheinen sie unter „Weitere …“ mit englischem Namen, in fremden gar nicht                                                                           |
| Größe und Drehung    | Passt das Modell erst gedreht oder in anderer Einheit zur Angabe der Sammlung, gleicht die App es an. Passt es gar nicht, gilt das Maß des Modells, und der Artikel sagt das |
| Glas                 | Die Durchsicht fehlt in den Dateien der Sammlung. Teile mit „glass“ im Namen macht die App durchsichtig                                                                      |
| Leuchten             | bekommen übliche Startwerte für Licht. Der Artikel nennt sie einen Vorschlag                                                                                                 |
| Oberflächen          | Bilder für Glanz, Metall und feine Struktur bleiben erhalten, auch bei Modellen aus eigenen Dateien                                                                          |
| Preis                | keiner. Die Modelle sind keine Produkte und lassen sich nicht bestellen                                                                                                      |
| Recht zum Übernehmen | wer Artikel bearbeiten darf                                                                                                                                                  |

## Geprüft

- Am 2. Januar 2027 zeigte die Sammlung 522 Modelle, davon 143 aus den gewählten Bereichen. Das größte hat 7,6 MB und 176.000 Dreiecke.
- Von den 143 Modellen passen 134 ohne Änderung zu den genannten Maßen, vier erst gedreht, eines erst in anderer Einheit. Vier weichen ab und behalten das Maß des Modells.
- Die automatischen Tests rufen Poly Haven nicht auf. Sie arbeiten mit gespeicherten Antworten.

## Grenzen

- Die Schnittstelle kommt ohne Zusage. Ändert Poly Haven sie, meldet die App das, und die Suche ruht bis zu einem Update.
- Die Auswahl ist eher klassisch und ersetzt keinen Katalog von Herstellern.
- Namen übersetzt die App nur für Modelle, die es beim Bau gab. Neue heißen zum Beispiel: Tisch „Folding 01“.
- CC0 gilt für das 3D-Modell. Erinnert ein Stück an ein geschütztes Möbel, bleibt ein Restrisiko.
