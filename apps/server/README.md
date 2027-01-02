# Server

Anmeldung, Studios, Rollen sowie Projekte, Kunden, Aufgaben, Termine, Bibliothek und Angebote der Studios. Läuft bisher nur auf dem Entwicklungsrechner und in der CI. Was für den Betrieb nötig ist, steht unter [Veröffentlichung](../../docs/veroeffentlichung.md). **Keine echten Kundendaten eintragen**, bis ein Server mit täglicher Sicherung an einem zweiten Ort eingerichtet ist.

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
| `pnpm studio sichern`                           | Datenbank und Dateien verschlüsselt sichern, auch im laufenden Betrieb  |
| `pnpm studio sicherung-pruefen <Datei>`         | Sicherung samt allen Inhalten lesen, ohne etwas zu ändern               |
| `pnpm studio wiederherstellen <Datei>`          | in eine leere Datenbank und einen leeren Ordner einspielen              |

## Daten

Alles liegt in `apps/server/.daten`, auch die Zugangsdaten der Entwicklungsdatenbank. Zeichnungen und Dateien der Projekte stehen im Unterordner `dateien`, je Studio nach Fingerabdruck. Datenbank und `dateien` gehören zusammen. Der Ordner gehört nicht ins Repository und ist dort ausgeschlossen. Wird er gelöscht, beginnt der nächste Start mit einer leeren Datenbank.

## KI-Anbieter anschließen

Eingebaut ist keiner. Was ein Adapter braucht und was vorher zu klären ist, steht in [ADR-0029](../../docs/adr/ADR-0029-ki-assistent.md).

## Sichern und wiederherstellen

Die Sicherungen liegen in `BACKUP_FOLDER`, beim Entwickeln in `.daten/sicherungen`. Der Ordner ist verschlüsselt und lässt sich so, wie er ist, an einen zweiten Ort kopieren. Immer den ganzen Ordner kopieren: Die Dateien der Projekte liegen im Unterordner `inhalte`.

**Ausprobieren**, ohne den vorhandenen Bestand anzufassen:

1. `pnpm studio sichern` zeigt den Namen der Sicherung.
2. `pnpm wiederherstellen <Sicherung> <neuer Ordner>` legt daneben eine zweite Datenbank an.
3. Der Befehl zeigt, wie der Server mit dem neuen Ordner startet.

**Getrennt von den Sicherungen verwahren**, am besten an zwei Orten: `BACKUP_KEY` und `AUTH_SECRET`. Ohne den ersten ist keine Sicherung lesbar, ohne den zweiten funktionieren die zweiten Faktoren nicht.

**Im Ernstfall** auf einem neuen Server:

1. Leere Datenbank mit den vier Konten anlegen, `BACKUP_KEY` und `AUTH_SECRET` von vorher einsetzen, `FILES_FOLDER` leer lassen.
2. `sicherung-pruefen`, dann `wiederherstellen`. Erst danach den Server starten.
3. Seit der Sicherung Gelöschtes ist wieder da. Ausgetretene Mitglieder erneut entfernen, offene Einladungen durchsehen, Löschungen von Kundendaten wiederholen.
4. Alle melden sich neu an. Liegt auf einem Gerät ein neuerer Stand, fragt die App, was gelten soll.

**Im Betrieb** gehört `sichern` täglich in den Zeitplan des Servers, zum Beispiel als systemd-Timer oder Cron-Eintrag. Der Befehl endet bei jedem Problem mit einem Fehlercode, den der Zeitplan melden muss. Einmal im Monat und vor jeder Hauptversion eine Wiederherstellung üben.

## Eine Tabelle ergänzen

1. Tabelle mit `org_id` in `src/db/schema.ts` anlegen.
2. `pnpm --filter @interior-studio/server migration` erzeugt die Migration.
3. Darin Zeilensperre, Regel und Rechte ergänzen, wie in `migrations/0004_projekte.sql`, dazu Leserecht und Leseregel für die Sicherung wie in `migrations/0005_sicherung.sql`. Fehlt etwas, schlägt `tests/isolation.test.ts` fehl.
4. Zugriff nur über `OrgAccess.within()`.
5. Im Protokoll nur festhalten, welche Felder sich geändert haben. Persönliche Angaben gehören nicht hinein, sie ließen sich dort nicht mehr löschen.
