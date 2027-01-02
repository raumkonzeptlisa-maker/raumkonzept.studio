# ADR-0022: Backup und Wiederherstellung

Status: akzeptiert (Meilenstein 2.5, Entscheidungen J1 bis J6)
Datum: 2027-01-02

## Entscheidung

- **Der Server sichert sich mit einem eigenen Befehl**, nicht mit `pg_dump`. So gehören Datenbank und Dateien zu demselben Augenblick, und der Ablauf lässt sich auf jedem Rechner prüfen, auch ohne Werkzeuge von PostgreSQL.
- **Ein eigenes Datenbankkonto `istudio_backup`** liest alles und ändert nichts. Es umgeht die Zeilensperre nicht, sondern hat je Tabelle eine Leseregel. Der laufende Server kennt diesen Zugang nicht.
- **Alles ist verschlüsselt** (AES-256-GCM). Der Schlüssel `BACKUP_KEY` liegt nie neben der Sicherung. Auch die Namen der Inhalte verraten nichts.
- **Wiederhergestellt wird nur ins Leere.** Der Befehl weigert sich bei vorhandenen Tabellen oder Dateien.
- **Eine Sicherung gilt erst, wenn ihre Wiederherstellung geprüft ist.** Der Test vergleicht jede Tabelle Zeile für Zeile und arbeitet danach mit dem wiederhergestellten Server weiter.

## Einzelheiten

| Thema                     | Festlegung                                                                                                                              |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Aufbau                    | je Sicherung eine Datei mit allen Datensätzen, dazu ein gemeinsamer Ordner `inhalte`, in dem jeder Inhalt einmal liegt                  |
| Laufender Betrieb         | ein Lesestand für alle Tabellen; verschwindet währenddessen ein Inhalt, beginnt die Sicherung neu                                       |
| Beschädigte Inhalte       | verhindern die Sicherung des Übrigen nicht, der Befehl endet aber mit Fehlercode                                                        |
| Nicht gesichert           | Sitzungen, angeforderte Links, Anmeldebremse. Nach der Wiederherstellung melden sich alle neu an                                        |
| Neue Tabellen             | sind von selbst dabei. Fehlt ihnen die Leseregel, scheitert ein Test                                                                    |
| Ältere Sicherungen        | erst entsteht der Aufbau von damals, dann folgen Daten und neuere Migrationen. Eine Sicherung aus einer neueren Version wird abgewiesen |
| Aufbewahrung              | 30 Tage, mindestens die drei neuesten. So lange stehen gelöschte Kundendaten noch in den Sicherungen                                    |
| Geräte nach dem Ernstfall | sind sie neuer als die Sicherung, fragt die App nach (ADR-0021)                                                                         |

## Folgen

- Ohne `BACKUP_KEY` ist keine Sicherung lesbar, ohne `AUTH_SECRET` funktionieren zweite Faktoren nicht. Beides gehört an einen getrennten Ort.
- Was nach der Sicherung gelöscht wurde, kehrt zurück, auch ausgetretene Mitglieder und gelöschte Kunden. Die Anleitung nennt die Schritte danach.
- Zwischen zwei Sicherungen gehen Änderungen verloren, soweit sie nicht noch auf einem Gerät liegen. Eine Wiederherstellung auf die Minute ist Sache des Datenbankanbieters.
- Offen, weil dafür Konten nötig sind: ein zweiter Ort, der tägliche Zeitplan und eine Meldung bei Ausfall auf dem gemieteten Server.
