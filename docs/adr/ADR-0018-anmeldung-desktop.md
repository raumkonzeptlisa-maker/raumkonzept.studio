# ADR-0018: Anmeldung in der Desktop-App

Status: akzeptiert (Meilenstein 2.1)
Datum: 2027-01-01

## Entscheidung

- Alle Anfragen an den Server stellt der Rust-Teil. Der Sitzungsschlüssel liegt im Schlüsselspeicher von macOS oder Windows. Die Oberfläche bekommt ihn nie zu sehen.
- Die Serveradresse steht beim Bauen fest (`ISTUDIO_SERVER_URL`). Die Oberfläche kann keine andere vorgeben, und Umleitungen werden nicht befolgt.
- **Ohne diese Angabe zeigt die Desktop-App keine Anmeldung.** Das gilt für alle ausgelieferten Programme, bis es einen Server gibt (2.5).

| Bibliothek | Version | Lizenz              | Zweck                                                               |
| ---------- | ------- | ------------------- | ------------------------------------------------------------------- |
| keyring    | 4.2.0   | Apache-2.0 oder MIT | Schlüsselspeicher des Systems                                       |
| ureq       | 3.6.1   | Apache-2.0 oder MIT | HTTPS mit Verschlüsselung und Zertifikaten des Systems (native-tls) |
| serde      | 1       | Apache-2.0 oder MIT | Antworten an die Oberfläche                                         |

## Begründung

Das Programmfenster hat eine eigene Adresse, ein Cookie des Servers wäre dort eines von fremder Seite. Der Umweg über Rust vermeidet das und hält den Schlüssel von der Oberfläche fern.

## Folgen

- Verweigert das System den Schlüsselspeicher, gilt die Anmeldung bis zum Beenden der App.
- Solange die App nicht signiert ist, kann macOS nach einem Update nachfragen, ob sie auf den Schlüssel zugreifen darf.
- Einladungen und Passwort-Links aus E-Mails öffnen sich im Browser, nicht in der Desktop-App.
- Der Selbsttest prüft Anmeldung, zweiten Faktor, Neustart und Abmeldung mit einem echten Server. Unter Windows lässt er diesen Teil aus, weil PostgreSQL mit Administratorrechten nicht startet und die Rechner von GitHub so laufen.
- Die Lizenzprüfung versteht jetzt „WITH LLVM-exception“. Die Ausnahme gewährt nur zusätzliche Rechte.
