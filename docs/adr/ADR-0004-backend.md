# ADR-0004: Backend mit NestJS und PostgreSQL

Status: akzeptiert (Architektur v0.5, E1, freigegeben am 2027-01-01)
Datum: 2027-01-01

## Entscheidung

Der Server ist ein modularer Monolith mit NestJS und PostgreSQL ab Phase 2. Redis und BullMQ kommen erst mit dem ersten Hintergrundauftrag in Phase 7 dazu. Dateien liegen in einem S3-kompatiblen Speicher in der EU.

## Begründung

Der Master Project Brief gibt diesen Aufbau vor. Ein eigener Server erlaubt Hintergrundaufträge, eigene Rechteprüfung und die Wiederverwendung des Rechenkerns.

## Folgen

- Der Beschluss für Supabase aus v0.4.1 ist damit aufgehoben.
- Anmeldung, Backup und Betrieb müssen selbst aufgebaut werden.
- Bis Phase 2 braucht die App keinen Server.
