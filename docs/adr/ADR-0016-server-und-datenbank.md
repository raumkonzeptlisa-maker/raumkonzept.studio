# ADR-0016: Aufbau von Server und Datenbank

Status: akzeptiert (Meilenstein 2.1, Plan freigegeben am 2027-01-01)
Datum: 2027-01-01

## Entscheidung

- `apps/server` ist das NestJS-Programm aus ADR-0004. `packages/contracts` enthält Datenformen, Rollen und Rechte, die Server und App gemeinsam nutzen.
- Drei Datenbankkonten mit getrennten Aufgaben, keines davon mit Sonderrechten:

| Konto           | Darf                                                      | Darf nicht                                              |
| --------------- | --------------------------------------------------------- | ------------------------------------------------------- |
| `istudio_owner` | Tabellen anlegen und ändern, nur für Migrationen          | die Zeilensperre umgehen                                |
| `istudio_app`   | Fachdaten lesen und schreiben, das Protokoll nur ergänzen | Passwörter und Sitzungen lesen, das Protokoll verändern |
| `istudio_auth`  | Konten und Sitzungen verwalten                            | Fachdaten lesen                                         |

- Jede Fachtabelle trägt `org_id` und eine Zeilensperre mit `FORCE`. Wer fragt und für welches Studio, gilt nur für die laufende Transaktion. Fehlt die Angabe, kommt keine Zeile zurück.
- `Database.within()` ist der einzige Weg der Fachmodule zur Datenbank, `OrgAccess.within()` der einzige in ein Studio. Dort werden Mitgliedschaft, zweiter Faktor und Recht bei jeder Anfrage neu geprüft.
- Jede Adresse verlangt eine Anmeldung, außer sie ist mit `@Public()` freigegeben.
- Änderungen brauchen zusätzlich die richtige Herkunft (`Origin`). Eine fremde Seite kann so nichts im Namen der angemeldeten Person auslösen.

| Bibliothek                             | Version         | Lizenz                                    | Zweck                                                   |
| -------------------------------------- | --------------- | ----------------------------------------- | ------------------------------------------------------- |
| @nestjs/common, core, platform-fastify | 12.8.0          | MIT                                       | Server                                                  |
| fastify                                | 5.12.10         | MIT                                       | HTTP, von NestJS vorgegeben                             |
| rxjs, reflect-metadata                 | 7.8.2, 0.2.2    | Apache-2.0                                | von NestJS vorausgesetzt                                |
| drizzle-orm, drizzle-kit               | 0.45.4, 0.31.11 | Apache-2.0, MIT                           | Abfragen, Migrationen                                   |
| pg, @types/pg                          | 8.23.1          | MIT                                       | Verbindung zu PostgreSQL                                |
| zod                                    | 4.6.7           | MIT                                       | Prüfung aller Eingaben                                  |
| tsx                                    | 4.23.18         | MIT                                       | führt TypeScript direkt aus                             |
| embedded-postgres                      | 18.7.0-beta.19  | MIT, PostgreSQL selbst PostgreSQL License | Datenbank für Entwicklung und Tests, nicht ausgeliefert |

## Begründung

- Die Zeilensperre ist das zweite Netz. Vergisst künftiger Code einen Filter, bleiben fremde Daten trotzdem unsichtbar.
- Die Tests laufen gegen ein echtes PostgreSQL, weil sich die Zeilensperre nicht nachbilden lässt.
- `nodemailer` stand im Plan, wird aber noch nicht gebraucht: Ohne Versandanbieter gibt es nichts zu verschicken. E-Mails landen als Textdateien in einem Ordner.

## Folgen

- Ein Test geht alle Tabellen durch, ein anderer alle Adressen des Servers. Beide schlagen fehl, wenn bei etwas Neuem der Schutz fehlt. Das wurde mit absichtlich eingebauten Lücken überprüft.
- Alle Änderungen an einem Studio laufen nacheinander. Sonst könnten zwei Inhaber sich gleichzeitig herabstufen, und das Studio hätte keinen mehr.
- Das Löschen eines Studios löscht auch sein Protokoll.
- Vor dem echten Betrieb (2.5) fehlen: Hosting, Webserver mit Verschlüsselung davor, E-Mail-Versand, Backup, ein fertiges Programmpaket statt `tsx`. Hinter einem Webserver sieht der Server nur dessen Netzwerkadresse. Damit die Anmeldebremse dann je Person wirkt, muss die echte Adresse vertrauenswürdig durchgereicht werden.
