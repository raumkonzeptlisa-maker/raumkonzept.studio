# Plan für Phase 12: Möbelsuche in der App

Status: **umgesetzt** am 2. Januar 2027, Q1 bis Q7 wie empfohlen. Entscheidungen in [ADR-0032](../adr/ADR-0032-moebelsuche.md).
Grundlage: ADR-0008 (keine unfertigen Module), ADR-0026 (Bibliothek), ADR-0027 (Import), [Sicherheit](../sicherheit.md).

## 1. Ziel

In der App nach freien 3D-Möbeln suchen, eines auswählen und es im Raum aufstellen, ohne Dateien von Hand herunterzuladen.

**Ablauf:** „Bibliothek“ öffnen, „Möbel suchen“ wählen, „Couchtisch“ eingeben, Bild und Maße ansehen, „In die Bibliothek übernehmen“. Danach steht der Artikel wie jeder eigene bereit: im Modell, auf dem Moodboard und in der Kalkulation.

**Nicht in Phase 12:** andere Portale, Händler, Preise, Kauf, das Hochladen eigener Modelle zu Poly Haven.

## 2. Was die Quelle hergibt

Geprüft am 2. Januar 2027 an der öffentlichen Schnittstelle von [Poly Haven](https://polyhaven.com).

| Punkt         | Befund                                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Auswahl       | 522 Modelle insgesamt, davon rund 140 für Innenräume: 83 Möbel, 36 Dekoration, 14 Leuchten, 7 Geräte, 3 Pflanzen         |
| Stil          | viel Klassisches und Gebrauchtes, weniger Modernes                                                                       |
| **Fehlt**     | modernes Sofa, modernes Doppelbett, Kleiderschrank, Teppich, Küchenzeile, Bad                                            |
| Lizenz        | Modelle: CC0, auch gewerblich und ohne Namensnennung                                                                     |
| Schnittstelle | kostenlos, auch gewerblich, ohne Schlüssel und Konto; Hinweis auf Poly Haven in der App und erkennbare Herkunft verlangt |
| Zusage        | keine: Sie kann sich jederzeit ändern oder ausfallen                                                                     |
| Angaben       | Name, Kategorie, Maße, Bild und Dateigröße, alles auf Englisch; keine Preise                                             |
| Dateien       | glTF mit einzelnen Bildern, in der kleinsten Auflösung in der Stichprobe (43 Modelle) 0,4 bis 6,3 MB je Modell           |
| Zugriff       | Die Server erlauben den Abruf direkt aus dem Browser                                                                     |

Die Suche ersetzt also keinen vollständigen Möbelkatalog. Für die fehlenden Stücke siehe Entscheidung Q7.

## 3. Entscheidungen

| Nr. | Frage                             | Empfehlung                                                                       | Alternative                                                                         |
| --- | --------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Q1  | Wer fragt Poly Haven?             | Die App selbst, direkt                                                           | Über unseren Server: ginge nur mit Server und Konto                                 |
| Q2  | Wann entsteht eine Verbindung?    | Erst nach „Möbel suchen“ und einmaliger Zustimmung je Gerät                      | Sofort beim Öffnen der Bibliothek: Die Internetadresse ginge ungefragt hinaus       |
| Q3  | Was wird aus einem Fund?          | Ein eigener Artikel mit eigener Kopie des Modells                                | Nur ein Verweis: Ohne Internet oder nach einer Änderung fehlte das Möbel im Projekt |
| Q4  | Wie sucht man auf Deutsch?        | Mitgelieferte Wortliste („Couchtisch“ findet „coffee table“), Englisch geht auch | Übersetzungsdienst: kostet, und jede Suche ginge an einen weiteren Anbieter         |
| Q5  | Was wird gezeigt?                 | Nur Möbel, Leuchten, Dekoration, Pflanzen und Haushaltsgeräte                    | Alles: Felsen und Schiffe stören bei der Suche                                      |
| Q6  | Welche Auflösung?                 | 1K, die kleinste                                                                 | Zur Wahl: Mehrere Modelle mit 4K machen Projekte sehr groß                          |
| Q7  | Was ist mit den fehlenden Möbeln? | Eigene Grundausstattung in Phase 11, schlicht und selbst gebaut                  | Weitere Portale anbinden: brauchen Konto und haben je Modell eine andere Lizenz     |

**Zu Q1:** Die Inhaltssperre verbietet heute jede Anfrage an fremde Adressen. Sie wird um genau drei Adressen erweitert: Liste, Vorschaubilder und Dateien von Poly Haven. Skripte von dort bleiben verboten. Das ist eine bewusste Lockerung und kommt in den Sicherheitsbericht.

## 4. Schritte

| Schritt                        | Inhalt                                                                                                                                         |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 12.1 Anbindung                 | Liste und Dateiliste abrufen, streng prüfen und im Speicher halten; verständliche Meldungen ohne Internet, bei Ausfall und bei fremder Antwort |
| 12.2 Suche                     | Wortliste, Kategorien, Größenfilter; Seite „Möbel suchen“ mit Bildern, Maßen und Hinweis „Modelle von Poly Haven“                              |
| 12.3 Übernehmen                | Dateien laden, mit dem vorhandenen Leser in eine GLB-Datei wandeln, Artikel mit deutschem Namen, Maßen, Bild, Quelle und Lizenz anlegen        |
| 12.4 Aus dem Modell heraus     | Knopf im Panel „Bibliothek“, nach dem Übernehmen gleich aufstellen                                                                             |
| 12.5 Zustimmung und Sicherheit | Hinweis vor der ersten Verbindung, drei Adressen freigeben, `docs/sicherheit.md`, ADR-0032, Handbuch                                           |

**Was schon da ist:** der Leser für glTF mit einzelnen Bildern, die Prüfung fremder Modelle, Bibliothek auf dem Gerät und im Studio, das Aufstellen und die Pflichtangabe zu Herkunft und Lizenz. Neu sind Anbindung, Suchseite, Wortliste und Zustimmung. Server und Datenbank ändern sich nicht, neue Pakete sind nicht nötig.

## 5. Nachweise

| Nachweis           | Wie                                                                                                                        |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Suche              | Modultests: „Couchtisch“, „Stuhl“, „Lampe“ finden die passenden Kategorien; jede gezeigte Kategorie hat ein deutsches Wort |
| Fremde Antworten   | Modultests mit gespeicherten Antworten: falsche Form, falsche Adresse, zu große oder fehlende Datei werden abgewiesen      |
| Übernehmen         | Maße weichen höchstens 1 % von der Quelle ab; Herkunft und Lizenz stehen im Artikel                                        |
| Zustimmung         | Browsertest: Vorher geht keine Anfrage an Poly Haven                                                                       |
| Ohne Internet      | Browsertest: verständliche Meldung, übernommene Möbel bleiben im Raum                                                      |
| Doppelt übernehmen | Zweimal dasselbe Modell ergibt keinen zweiten Artikel                                                                      |
| Desktop-App        | Selbsttest: Die Sperre lässt genau die drei Adressen zu                                                                    |
| Echte Verbindung   | Von Hand vor der Freigabe; die automatischen Tests rufen Poly Haven nicht auf                                              |

## 6. Risiken

- **Ausfall oder Änderung:** Die Suche fällt dann weg, übernommene Möbel bleiben.
- **Erkennbare Herkunft:** Die Bedingungen verlangen, dass Anfragen den Namen der App erkennen lassen. Im Browser geht das über die Adresse der Seite, in der Desktop-App über deren Kennung. Das ist noch nicht erprobt und wird in 12.1 zuerst geklärt.
- **Datenschutz:** Poly Haven sieht die Internetadresse der suchenden Person. Der Suchtext bleibt in der App, denn gesucht wird in der geladenen Liste. Für den Betrieb gehört das in die Datenschutzerklärung.
- **Rechte am Entwurf:** CC0 gilt für das 3D-Modell. Erinnert ein Stück an ein geschütztes Möbel, bleibt ein Restrisiko.
- **Maße:** Sie kommen aus der Quelle und können bei Stücken mit Zubehör, zum Beispiel Tisch samt Decke, größer sein als erwartet. Sie bleiben änderbar.

## 7. Freigabe

Mit der Freigabe gelten Q1 bis Q7 wie empfohlen. Gebaut werden 12.1 bis 12.5, die Grundausstattung aus Q7 entsteht schon in Phase 11. Die Einordnung in die übrigen Lücken steht im [Fahrplan](fahrplan-ab-phase-11.md). Ohne ausdrückliche Zustimmung wird nichts committet oder hochgeladen.
