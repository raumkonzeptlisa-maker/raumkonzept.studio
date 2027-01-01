# ADR-0019: Kunden, Räume und Archiv

Status: akzeptiert (Meilenstein 2.2, Entscheidungen G1 bis G4)
Datum: 2027-01-02

## Entscheidung

- **Zwei getrennte Kundenverzeichnisse, eine Oberfläche.** Eines liegt auf dem Gerät und braucht kein Konto, je eines in jedem Studio auf dem Server. Beide erfüllen dieselbe Schnittstelle `ClientRegister`. Der Ort steht in der App immer dabei.
- **Das Projekt enthält eine Kopie des Kunden.** So bleibt es offline und als Datei vollständig. Maßgeblich ist das Verzeichnis. Weicht die Kopie ab, nennt das Projekt die Felder und bietet die Übernahme an. Von selbst ändert sich nichts.
- **Vom Projekt kommt weiter nichts auf den Server.** Projekteintrag und Zeichnung folgen zusammen in 2.4.
- **Räume sind eine eigene Tabelle im Projektdokument** mit Name, Geschoss, Nummer und Notiz, noch ohne Fläche und Wände. Die Schemaversion bleibt 1, ältere Dateien bekommen beim Öffnen eine leere Liste.
- **Der Status vor dem Archivieren** steht im Projekt (`statusBeforeArchive`) und gilt beim Wiederherstellen.

## Einzelheiten

| Thema                 | Festlegung                                                                                                                                                         |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Herkunft der Kopie    | `deviceClientId` für das Gerät, `orgId` und `orgClientId` für ein Studio                                                                                           |
| Fremder Kunde         | bleibt im Projekt; bei der Übernahme behält er seine Kennung, damit weitere Projekte desselben Kunden ihn wiedererkennen                                           |
| Gleichzeitiges Ändern | jeder Eintrag trägt eine Fassungsnummer; passt sie nicht, wird nichts geschrieben, und die App zeigt den neuen Stand samt der eigenen, nicht gespeicherten Eingabe |
| Löschen               | erst archivieren, dann endgültig; die App nennt Projekte auf diesem Gerät mit einer Kopie und entfernt sie auf Wunsch, auch aus den Zwischenschritten im Speicher  |
| Protokoll             | wer wann welche Felder geändert hat, nie deren Inhalt                                                                                                              |
| Kennung im Studio     | gilt nur zusammen mit dem Studio; eine fremde Kennung verrät deshalb nichts                                                                                        |
| Lokaler Speicher      | Version 2 ergänzt nur den Bereich `clients`; hält ein Fenster mit der alten Version den Umbau auf, sagt die App das und macht danach von selbst weiter             |
| Export                | enthält den Kunden, denn die Datei ist die Sicherung; „Ohne Kundendaten exportieren“ entfernt ihn ganz; Titel, Räume und Notizen prüft die App nicht und sagt das  |
| Auskunft              | „Daten als Datei ausgeben“ schreibt alle Angaben zu einem Kunden als JSON mit deutschen Bezeichnungen                                                              |
| Panels                | neue Panels erscheinen in einer schon gespeicherten Anordnung einmal von selbst                                                                                    |

## Folgen

- Das Verzeichnis auf dem Gerät hat noch keine eigene Sicherung. Die Kundenseite sagt das. Abgedeckt sind nur Kunden, die in einem exportierten Projekt stecken.
- Kopien in Dateien und auf anderen Geräten kann ein Löschen nicht erreichen. Die App sagt das vor dem Löschen.
- Im Studio lädt die App das ganze Verzeichnis und sucht auf dem Gerät. Bei vielen tausend Kunden wird eine Suche auf dem Server nötig.
- Eine ältere Programmversion kennt Räume nicht und könnte ein Geschoss mit Räumen löschen. Ausgeliefert ist noch keine, vor der ersten Auslieferung sind neue Objektarten über `requiredFeatures` zu schützen.
