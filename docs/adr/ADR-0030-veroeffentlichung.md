# ADR-0030: Veröffentlichung, Sicherheit und Handbuch

Status: akzeptiert, Signatur und automatische Updates offen (Phase 10)
Datum: 2027-01-02

## Entscheidung

- **Große Projekte:** Der Zuschnitt merkt sich je Plattengröße, wo der nächste Zuschnitt frühestens passt, und behält die letzten Ergebnisse. Die Reihenfolge und damit das Ergebnis bleiben gleich. Lange Listen zeichnet die App erst auf Wunsch ganz. Messwerte stehen im [Protokoll](../messprotokolle/grosses-gebaeude.md).
- **Inhaltssperre:** Browser und Desktop-App lesen dieselben Regeln aus `tauri.conf.json`. Im Browser stehen sie beim Bauen in der Seite. Was nur als Kopfzeile wirkt, setzt der Webserver.
- **Adresse der Person:** Der Server glaubt `X-Forwarded-For` nur, wenn die Anfrage vom eigenen Rechner kommt. Dort steht der Webserver.
- **Handbuch:** eine Seite der App, ohne Internet lesbar und durchsuchbar. Das Fragezeichen oben führt zum passenden Kapitel. Ein Test prüft, dass jede genannte Beschriftung im Code vorkommt.
- **Lizenztexte der Rust-Pakete** kommen beim Bauen der Desktop-App dazu. Jeder Text steht nur einmal, mit allen Paketen, für die er gilt.
- **Installer:** `.dmg` für macOS, NSIS auf Deutsch für Windows. Ohne Signatur sind sie nur für den Testbetrieb.

## Gründe

- Ein getrenntes Handbuch im Netz würde veralten und fehlte ohne Verbindung.
- Eine zweite Liste von Sperrregeln für den Browser liefe auseinander.
- Ein eingebauter, aber nicht eingerichteter Update-Weg wäre eine Attrappe (ADR-0008). Er braucht Schlüssel und eine Adresse.

## Folgen

- Der Test erkennt eine umbenannte Schaltfläche, aber nicht, ob ein Satz im Handbuch noch stimmt.
- Ein Webserver auf einem anderen Rechner als der Server würde die Anmeldebremse aushebeln. Beide gehören auf denselben.
- Signatur, Beglaubigung, Updates, Hosting und E-Mail-Versand brauchen Konten und Verträge, siehe [Veröffentlichung](../veroeffentlichung.md).
