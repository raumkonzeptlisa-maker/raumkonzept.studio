# ADR-0015: Desktop-App mit Tauri

Status: akzeptiert (Meilenstein 1.6, Prototyp P10)
Datum: 2027-01-01

## Entscheidung

- `apps/desktop` ist eine dünne Hülle aus Tauri um dieselbe Web-App. Projekte liegen auch dort in IndexedDB. Ein eigener Speicherweg ist nicht nötig.
- Die Oberfläche bekommt nur die Rechte, die sie braucht. Dateien schreibt allein der Befehl `save_file`, und zwar nur dorthin, wo die Person im Dialog des Systems gewählt hat.
- Eine Datei wird zuerst daneben geschrieben und dann ausgetauscht. Ein Abbruch lässt eine vorhandene Datei heil.
- Beim Schließen wird eine begonnene Eingabe gespeichert. Eine Rückfrage kommt nur, wenn das Speichern scheitert, denn sonst gibt es nichts Ungespeichertes.
- Der Mac hat ein Menü mit Rückgängig und Wiederholen. Es löst dieselben Befehle aus wie die Werkzeugleiste. Unter Windows gibt es kein Menü, dort genügen Werkzeugleiste und Tasten.
- Ein Selbsttest bedient das gebaute Programm im echten Fenster. Er steckt hinter dem Schalter `selbsttest` und ist nicht im ausgelieferten Programm.

| Bibliothek                       | Version          | Lizenz              | Zweck                                   |
| -------------------------------- | ---------------- | ------------------- | --------------------------------------- |
| tauri, tauri-build               | 2.13.1, 2.8.1    | Apache-2.0 oder MIT | Programmfenster                         |
| tauri-plugin-dialog              | 2.9.0            | Apache-2.0 oder MIT | Sichern-Dialog                          |
| percent-encoding                 | siehe Cargo.lock | Apache-2.0 oder MIT | Umlaute im Dateinamen                   |
| @tauri-apps/api, @tauri-apps/cli | 2.13.0, 2.13.1   | Apache-2.0 oder MIT | Anbindung und Bau                       |
| objc2, objc2-foundation          | 0.6.5, 0.3.2     | MIT                 | Nur Selbsttest: Menü und Tasten des Mac |

Die Lizenzprüfung umfasst jetzt auch die rund 230 Rust-Pakete für Windows und macOS (`node tools/lizenzen.js --rust`). Neu erlaubt sind Zlib und Unicode-3.0, beide ohne Pflicht zur Offenlegung des eigenen Codes.

## Ergebnis auf macOS 13.7.8 (MacBook, i5-7267U, 8 GB)

- 20 von 20 Starts erfolgreich, bedienbar nach 1,5 bis 2,7 Sekunden.
- Zehnmal beim Schreiben hart beendet: keine bestätigte Änderung verloren.
- Von Hand geprüft und in Ordnung: Sichern über den Dialog, Importieren über die Dateiauswahl, Aussehen.
- WebGL2 ist vorhanden, WebGPU nicht. Das bestätigt ADR-0010.

Der Selbsttest fand einen Fehler aus Meilenstein 1.5: Ein Klick auf „Projekt anlegen“, bevor die Liste geladen war, schlug eine schon vergebene Nummer vor. Er ist behoben und hat einen eigenen Browsertest.

## Ergebnis auf Windows (GitHub-Rechner `windows-latest`, 2027-01-01)

- Selbsttest im echten Programmfenster bestanden: zehn Starts, Bearbeiten, Export, Import, Rückfrage beim Schließen und fünf harte Abbrüche ohne Verlust.
- Das auslieferbare Programm samt Installer ließ sich bauen.
- Nicht geprüft sind dort der Sichern-Dialog, ein gesperrter Ordner, das Aussehen und die Installation auf einem echten Windows-PC.

## Folgen

- Electron wird als Ausweg nicht gebraucht.
- Der Ablauf `.github/workflows/desktop.yml` prüft beide Systeme bei jeder Änderung an `apps/desktop` auf `main`. Der erste Lauf für macOS brach ab, weil GitHub keinen Rechner frei hatte.
- macOS lässt Programme im Sichern-Dialog nicht auf „Sichern“ klicken. Dieser Klick und die Auswahl einer Datei zum Import bleiben Prüfungen von Hand.
- Nicht geprüft ist das Beenden über das Dock oder beim Abschalten des Mac. Verloren gehen könnte höchstens eine Eingabe der letzten 0,8 Sekunden.
- In der Projektübersicht ist Rückgängig im Menü grau. Auch Text in Suchfeld und Dialogen lässt sich in der Desktop-App deshalb nicht mit ⌘Z zurücknehmen.
- Browser und Desktop-App haben getrennte Projektlisten. Der Austausch läuft über `.istudio`.
- Die Kennung `app.interior-studio` bestimmt den Speicherort. Nach der ersten Auslieferung darf sie sich nicht mehr ändern.
- Installer und Lizenztexte kamen in Phase 10 dazu, Signatur und Updates sind offen ([ADR-0030](ADR-0030-veroeffentlichung.md)). Ohne Signatur warnen beide Systeme beim ersten Öffnen einer heruntergeladenen App.
