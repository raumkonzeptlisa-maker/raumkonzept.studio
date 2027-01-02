# Plan für Phase 8: Kunden, Kalkulation, Einkauf

Status: **umgesetzt** ([ADR-0028](../adr/ADR-0028-einkauf-zuschnitt-und-freigaben.md)). Nicht erprobt mit einem echten Auftraggeber über das Internet.
Grundlage: Architektur v0.5 (Dokumente 2 und 8).

**Ziel:** Ein Projekt läuft von der Anfrage bis zur Bestellung durch. Über den Kundenlink sind nachweislich keine Einkaufspreise zu sehen.

**Nicht in Phase 8:** Rechnungen, DATEV, E-Mail-Versand aus der App, Anbindung an Händler, Meldung bei neuen Antworten.

## 1. Entscheidungen

| Nr. | Frage                               | Gewählt                                   | Alternative                                           |
| --- | ----------------------------------- | ----------------------------------------- | ----------------------------------------------------- |
| M1  | Wo liegen Bestellungen?             | Als Einträge neben den Angeboten          | Im Projekt: jedes Mitglied sähe Einkaufspreise        |
| M2  | Wie entsteht die Einkaufsliste?     | Gerechnet aus dem Projekt                 | Gespeichert: veraltet mit der ersten Änderung         |
| M3  | Was vergleicht die Nachkalkulation? | Einzelkosten                              | Vollkosten: Gemeinkosten wären geraten                |
| M4  | Wie wird zugeschnitten?             | Eigener Code, Schnitte von Kante zu Kante | Freie Anordnung: auf der Plattensäge nicht ausführbar |
| M5  | Wo liegen Präsentationen?           | Im Projekt                                | Auf dem Server: ohne Verbindung keine Präsentation    |
| M6  | Zugang für Auftraggeber?            | Link mit Ablauf                           | Konto: Aufwand für einmalige Nutzung                  |
| M7  | Was zeigt der Link?                 | Feste Fassung                             | Immer den neuesten Stand: Freigabe ohne festen Inhalt |
| M8  | Nimmt eine Freigabe das Angebot an? | Nein, das bestätigt das Studio            | Ja: wer den Link hat, könnte beauftragen              |
| M9  | Was bekommt die Buchhaltung?        | CSV für Angebote und Bestellungen         | DATEV: ohne Rechnungen und Prüfung nicht sinnvoll     |

## 2. Nachweise

| Schritt                         | Nachweis                                                                                                                                         |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 8.1 Budget und Nachkalkulation  | Modultests; im Browser Zeiten, Belege und Budget eingetragen, eine Bestellung verändert die Summe sofort                                         |
| 8.2 Einkauf und Bestellungen    | Modultests, Server- und Datenbanktests; im Browser angelegt, geändert, bestellt, geliefert, storniert, PDF angesehen                             |
| 8.3 Präsentation und Kundenlink | Antworten des Servers enthalten weder Einkaufspreise noch Kosten, Bestellungen oder Empfänger; die Datenbank gibt mit dem Link nur diesen heraus |
|                                 | Im Browser erstellt, als Auftraggeber in Handygröße geöffnet, freigegeben, Änderung gewünscht, erneuert, zurückgezogen                           |
| 8.4 Zuschnitt                   | Modultests: nichts überlappt, nichts ragt über den Rand, jede Anordnung ist sägbar; Plan und Tabelle angesehen                                   |
| 8.5 Buchhaltung                 | Modultests; Tabellen im Browser erzeugt und gelesen                                                                                              |
| Browsertest                     | `purchasing.spec.ts` ist geschrieben und läuft **erst auf GitHub**                                                                               |
