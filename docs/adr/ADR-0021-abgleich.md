# ADR-0021: Projekte im Studio und Abgleich

Status: akzeptiert (Meilenstein 2.4, Entscheidungen I1 bis I7)
Datum: 2027-01-02

## Entscheidung

- **Gearbeitet wird immer auf dem Gerät.** Ein Projekt kommt nur ins Studio, wenn jemand es dort hineinlegt. Danach gleicht die App ab: beim Öffnen, kurz nach dem Speichern, bei der Rückkehr ins Fenster und sobald die Verbindung wieder da ist.
- **Abgeglichen werden ganze Stände**, also Zeichnung und Dateiliste zusammen. Ein Stand ist unveränderlich, trägt eine Nummer und nennt seinen Vorgänger. Beruht er nicht auf dem aktuellen, lehnt der Server ihn ab.
- **Die App führt nie von selbst zusammen.** Haben beide Seiten geändert, fragt sie: beide behalten (der hiesige Stand wird ein eigenes Projekt), den hiesigen übernehmen oder den des Studios. Ein überschriebener Stand bleibt im Studio dauerhaft abrufbar.
- **Aufgaben und Termine eines Studioprojekts liegen nur im Studio** und brauchen eine Verbindung. Jede einzelne Änderung prüft dort schon ihre Fassung (ADR-0020), ein zweites Verfahren wäre doppelt.
- **Inhalte liegen in einem Dateispeicher hinter `ContentStorage`**, nicht in der Datenbank. Bisher ist das ein Ordner auf dem Server. Ein S3-Speicher ersetzt ihn, sobald ein Anbieter feststeht.

## Einzelheiten

| Thema                   | Festlegung                                                                                                                                                         |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Reihenfolge             | erst fehlende Inhalte, dann der Stand. Ein Stand ohne seine Inhalte entsteht nie                                                                                   |
| Verlorene Antwort       | gleichen sich Dokument und Dateiliste auf beiden Seiten, gilt das Projekt als abgeglichen, nicht als Konflikt                                                      |
| Ersetzen auf dem Gerät  | nur, wenn hier noch genau der geprüfte Stand liegt, in derselben Transaktion. Wer währenddessen weiterarbeitet, bekommt eine Rückfrage                             |
| Mehrere Fenster         | eine Sperre je Projekt; ein Fenster mit veraltetem Stand öffnet das Projekt neu                                                                                    |
| Zurückgespieltes Backup | eine kleinere Nummer oder ein anderer Inhalt bei gleicher Nummer gilt als Konflikt                                                                                 |
| Prüfung                 | der Server rechnet jeden Fingerabdruck nach und öffnet jedes Dokument mit demselben Kern wie die App; das Gerät prüft alles, was es lädt                           |
| Frühere Stände          | abrufbar als Kopie; je Person und zehn Minuten bleibt nur der letzte                                                                                               |
| Rechte                  | Mitarbeit liest. Das Recht merkt sich auch das Gerät, damit es ohne Verbindung gilt. Löschen im Studio dürfen Inhaber und Verwaltung, und nur archivierte Projekte |
| Gelöschte Kunden        | der Server löscht frühere Stände mit ihrer Kopie. Im aktuellen Stand entfernt sie, wer das Projekt bearbeitet; die App nennt die betroffenen Projekte              |
| Aufräumen               | Inhalte ohne Stand verschwinden nach einem Tag, nach dem Löschen eines Projekts sofort                                                                             |
| Fremde Studios          | Zeilensperre wie bisher; gleiche Inhalte zweier Studios liegen getrennt, sonst verriete der Fingerabdruck, was andere besitzen                                     |
| Lokaler Speicher        | Version 4 ergänzt nur `links`                                                                                                                                      |
| Desktop                 | Inhalte laufen als rohe Bytes über den Rust-Teil. Die Oberfläche sieht den Sitzungsschlüssel auch hier nicht                                                       |

## Folgen

- Zwei Personen können ein Projekt nicht gleichzeitig zeichnen. Wer länger daran arbeitet, sollte sich absprechen.
- Was auf einem Gerät liegt, kann das Studio nicht zurückholen, auch nicht nach dem Austritt einer Person.
- Der Server hält beim Annehmen einen Inhalt von höchstens 25 MB im Arbeitsspeicher. Viele gleichzeitige Uploads brauchen entsprechend Platz.
- Änderungen an einem Studio laufen auf dem Server nacheinander. Bei einem Team ist das unmerklich, bei sehr vielen gleichzeitigen Uploads nicht.
- Backup von Datenbank und Dateispeicher folgt mit 2.5. Bis dahin gehören keine echten Daten auf den Server.
