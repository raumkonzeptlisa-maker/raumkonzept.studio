# ADR-0017: Anmeldung, Rollen und Einladungen

Status: akzeptiert (Meilenstein 2.1, Entscheidungen F1 bis F3)
Datum: 2027-01-01

## Entscheidung

- **Konten nur auf Einladung.** Das erste Studio legt ein Befehl auf dem Server an. Er liefert einen Link, über den die erste Person ihr Konto erstellt.
- **E-Mail und Passwort** mit mindestens 12 Zeichen, ohne Vorschriften zu Sonderzeichen. Der zweite Faktor per Authenticator-App ist für Inhaber und Verwaltung Pflicht: Ohne ihn lehnt der Server jeden Zugriff auf das Studio ab.
- **Better Auth** 1.7.32 (MIT) übernimmt Passwörter, Sitzungen und zweiten Faktor, mit nur einem Zusatz. Der Server öffnet davon nur elf eigene Adressen, prüft jede Eingabe selbst und gibt nie einen Sitzungsschlüssel im Inhalt zurück.
- **Studios, Rollen und Einladungen** sind eigener Code. Die Rechtetabelle steht an einer Stelle: `packages/contracts/src/permissions.ts`.
- **Der QR-Code** für die Authenticator-App entsteht im Programm mit uqr 0.1.3 (MIT). Der Schlüssel verlässt das Gerät dabei nicht.

## Einzelheiten

| Thema          | Festlegung                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------ |
| Sitzung        | 7 Tage ab der letzten Nutzung, in einem Cookie, das JavaScript nicht lesen kann                              |
| Bremse         | je Netzwerkadresse und Minute 20 Anmeldungen und 10 Codes, außerdem 10 Passwort-Links in 5 Minuten           |
| Codes          | nach fünf falschen Codes beginnt die Anmeldung von vorn, nach zehn ist der zweite Faktor 15 Minuten gesperrt |
| Einladung      | gilt 7 Tage und einmal; gespeichert ist nur ihr Fingerabdruck; eine neue Einladung ersetzt die alte          |
| Passwort-Link  | gilt eine Stunde und einmal, beendet alle Sitzungen und umgeht den zweiten Faktor nicht                      |
| Einkaufspreise | eigenes Recht, das nur Inhaber vergeben; wer Inhaber wird, bekommt es automatisch                            |
| Fremdes Studio | dieselbe Antwort wie bei einem Studio, das es nicht gibt                                                     |
| Protokoll      | jede Änderung an Studio, Mitgliedern, Rechten und Einladungen                                                |

## Folgen

- Sicherheitsmeldungen zu Better Auth müssen verfolgt und Updates zügig eingespielt werden.
- Verliert eine Person Gerät und Ersatzcodes, hilft nur der Befehl `zweiten-faktor-entfernen` auf dem Server. Er beendet ihre Sitzungen und steht im Protokoll.
- Den zweiten Faktor kann man mit dem Passwort abschalten, etwa für ein neues Gerät. Bis zur neuen Einrichtung bleibt das Studio gesperrt.
- Ein Konto lässt sich noch nicht selbst löschen. Das muss vor den ersten echten Kundendaten geklärt sein (2.5).
- Die Bremse wirkt je Netzwerkadresse. Verteilte Angriffe auf ein einzelnes Konto bremst sie nicht, dagegen stehen Passwortlänge und zweiter Faktor.
