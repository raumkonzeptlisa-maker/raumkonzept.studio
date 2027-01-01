# Server

Anmeldung, Studios, Rollen und das Kundenverzeichnis der Studios. Läuft bis Meilenstein 2.5 nur auf dem Entwicklungsrechner und in der CI. **Keine echten Kundendaten eintragen.**

## Ausprobieren

Zwei Terminals im Hauptordner des Projekts:

1. `pnpm dev:server` startet Server und Datenbank. Beim ersten Mal wird die Datenbank angelegt.
2. `pnpm dev` startet die App unter `http://localhost:5173`.

Dann in einem dritten Terminal das erste Studio anlegen:

```bash
pnpm studio studio-anlegen "Mein Studio" ich@example.com
```

Der Befehl zeigt einen Link. Im Browser geöffnet, legt er das erste Konto an.

E-Mails werden nicht verschickt. Sie liegen als Textdateien in `apps/server/.daten/post`, die neueste zuletzt.

## Befehle auf dem Server

| Befehl                                          | Wirkung                                                                 |
| ----------------------------------------------- | ----------------------------------------------------------------------- |
| `pnpm studio studio-anlegen <Name> <E-Mail>`    | Studio anlegen, liefert den Link für den ersten Inhaber                 |
| `pnpm studio zweiten-faktor-entfernen <E-Mail>` | Rettung, wenn Gerät und Ersatzcodes verloren sind                       |
| `pnpm studio migrieren`                         | Datenbank auf den neuesten Stand bringen, `dev:server` macht das selbst |

## Daten

Alles liegt in `apps/server/.daten`, auch die Zugangsdaten der Entwicklungsdatenbank. Der Ordner gehört nicht ins Repository und ist dort ausgeschlossen. Wird er gelöscht, beginnt der nächste Start mit einer leeren Datenbank.

## Eine Tabelle ergänzen

1. Tabelle mit `org_id` in `src/db/schema.ts` anlegen.
2. `pnpm --filter @interior-studio/server migration` erzeugt die Migration.
3. Darin Zeilensperre, Regel und Rechte ergänzen, wie in `migrations/0001_sperre.sql`. Fehlt etwas, schlägt `tests/isolation.test.ts` fehl.
4. Zugriff nur über `OrgAccess.within()`.
5. Im Protokoll nur festhalten, welche Felder sich geändert haben. Persönliche Angaben gehören nicht hinein, sie ließen sich dort nicht mehr löschen.
