# INTERIOR STUDIO

Professionelle Interior-Design- und 3D-Planungssoftware (Web zuerst, Desktop später).
Stand: **Phase 2, Meilenstein 2.1** (Server mit Anmeldung, Studios und Rollen, nur zum Entwickeln). Projekte lassen sich anlegen, bearbeiten, lokal speichern sowie als `.istudio`-Datei exportieren und importieren. Ein Konto ist dafür nicht nötig, Projekte liegen weiter nur auf dem Gerät. Zeichnen, 3D, Kunden und Kalkulation gibt es noch nicht.

Grundlage ist die freigegebene [Architektur v0.5](docs/architektur/README.md). Entscheidungen stehen unter `docs/adr/`.

## Aufbau

```
apps/web/                   Web-App, später auch Oberfläche der Desktop-App
apps/desktop/               Desktop-App mit Tauri, zeigt apps/web
apps/server/                Server: Anmeldung, Studios, Rollen
packages/contracts/         gemeinsame Datenformen und Rechtetabelle von Server und App
packages/core/              Rechenkern ohne Oberfläche
packages/io/                Speichern, Import und Export
tests/e2e/                  Abläufe im echten Browser
tools/                      Schichtenregeln und Lizenzprüfung
prototypes/p2-manifold/     Prototyp P2: Boolesche Operationen mit Manifold (Wegwerf-Experiment)
docs/                       Architektur, Entscheidungsnotizen (ADR), Messprotokolle
```

## Voraussetzungen (Windows oder macOS)

- Node.js 22 oder neuer (LTS), danach `npm install -g pnpm`
- Nur für die Desktop-App: Rust 1.101 und auf dem Mac die Befehlszeilenwerkzeuge von Apple, unter Windows die C++-Buildtools von Visual Studio
- Git, ein Editor wie VS Code, ein aktueller Browser

## Befehle (im Hauptordner ausführen)

| Befehl                                        | Wirkung                                                                                                              |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `pnpm install`                                | Abhängigkeiten installieren                                                                                          |
| `pnpm dev`                                    | App zum Entwickeln starten                                                                                           |
| `pnpm dev:server`                             | Server mit Datenbank zum Entwickeln starten, siehe [Anleitung](apps/server/README.md)                                |
| `pnpm build`                                  | App für die Auslieferung bauen                                                                                       |
| `pnpm e2e`                                    | Browsertests, vorher `pnpm build` und einmalig `pnpm --filter @interior-studio/e2e exec playwright install chromium` |
| `pnpm --filter @interior-studio/core messung` | Leistung des Dokumentkerns messen, nur lokal                                                                         |
| `pnpm lizenzen`                               | Lizenzen aller Bibliotheken prüfen                                                                                   |
| `pnpm test`                                   | alle automatischen Tests                                                                                             |
| `pnpm lint`                                   | Codeprüfung                                                                                                          |
| `pnpm typecheck`                              | Typprüfung                                                                                                           |
| `pnpm format`                                 | Code einheitlich formatieren                                                                                         |
| `pnpm p2:geraet`                              | Rechnerdaten für das Messprotokoll ausgeben                                                                          |
| `pnpm p2:messung`                             | alle P2-Messungen (siehe `prototypes/p2-manifold/README.md`)                                                         |
| `pnpm p2:tabellen`                            | Messwerte als Tabellen für den Bericht ausgeben                                                                      |
| `pnpm p2:web`                                 | Browser-Testseite starten                                                                                            |

Desktop-App, jeweils mit installiertem Rust:

| Befehl                                             | Wirkung                             |
| -------------------------------------------------- | ----------------------------------- |
| `pnpm --filter @interior-studio/desktop dev`       | Desktop-App zum Entwickeln starten  |
| `pnpm --filter @interior-studio/desktop run build` | Desktop-App für dieses System bauen |
| `node tools/lizenzen.js --rust`                    | Lizenzen der Rust-Pakete prüfen     |

Wie der Selbsttest gebaut und gestartet wird, zeigt `.github/workflows/desktop.yml`.

## Regeln

1. Nur im Umfang des jeweils freigegebenen Auftrags arbeiten.
2. Tests zuerst; keine Funktion ohne Test.
3. Keine erfundenen Messwerte: Jede Zahl stammt aus einer ausgeführten Messung mit Angabe des Geräts.
4. Leistungsmessungen laufen nur lokal auf Gerät A, nicht in der CI.
