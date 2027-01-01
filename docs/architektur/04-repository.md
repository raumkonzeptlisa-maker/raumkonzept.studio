# 4. Repository-Struktur

Das bestehende pnpm-Monorepo wird erweitert. Ordner mit Phasenangabe entstehen erst in dieser Phase, damit es keine leeren Hüllen gibt.

```text
interior-studio/
├─ apps/
│  ├─ web/                    React-App, auch Oberfläche der Desktop-App   Phase 1
│  │  └─ src/
│  │     ├─ app/              Start, Routen, Rahmen
│  │     ├─ modules/          dashboard, projects, cad, studio, library,
│  │     │                    design, business, assistant
│  │     ├─ ui/               shadcn-Bauteile und Design-Tokens
│  │     └─ platform/         Browser- und Desktop-Anbindung
│  ├─ desktop/                Tauri-Hülle (Rust), lädt apps/web            Phase 1 (Test), 10
│  ├─ server/                 NestJS                                       Phase 2
│  │  └─ src/modules/         identity, clients, projects, catalog,
│  │                          files, business, approvals, ai
│  └─ worker/                 Hintergrundaufträge                          Phase 7
├─ packages/
│  ├─ core/                   Rechenkern ohne Oberfläche                   Phase 1
│  │  └─ src/
│  │     ├─ document/         Schema, Commands, Rückgängig, Migration
│  │     ├─ units/            Millimeter, Winkel, Geld
│  │     ├─ geometry/         2D- und 3D-Geometrie, Manifold-Anbindung
│  │     ├─ space/            Wände, Öffnungen, Räume, Flächen
│  │     ├─ parametric/       Formeln, Möbel, Teile
│  │     ├─ drawing/          Plan, Bemaßung, Schnitt als Zeichenmodell
│  │     └─ quantities/       Mengen, Preise, Zuschläge
│  ├─ io/                     Speicher, .istudio, Import und Export        Phase 1
│  ├─ render/                 Three.js-Szene und 2D-Ausgabe                Phase 3
│  └─ contracts/              Zod-Schemas der Server-Schnittstelle         Phase 2
├─ prototypes/                Wegwerf-Experimente P1 bis P11
├─ tests/
│  ├─ e2e/                    Playwright-Abläufe                           Phase 1
│  └─ fixtures/               Golden Files, Referenzmöbel, Importdateien   Phase 1
├─ tools/                     Schichtenregeln, Lizenzprüfung               Phase 1
└─ docs/                      adr, architektur, messprotokolle, handbuch
```

## 4.1 Erlaubte Importe

| Paket       | Darf importieren                    | Darf nicht importieren                       |
| ----------- | ----------------------------------- | -------------------------------------------- |
| `core`      | nichts aus dem Repository           | React, Three.js, DOM, Datenbank, Node-Module |
| `contracts` | `core` (nur Typen und Schemas)      | alles andere                                 |
| `io`        | `core`                              | React                                        |
| `render`    | `core`                              | React, Server                                |
| `web`       | `core`, `contracts`, `io`, `render` | `server`                                     |
| `server`    | `core`, `contracts`, `io`           | `web`, `render`                              |
| `worker`    | `core`, `contracts`, `io`           | `web`                                        |

Eine eigene ESLint-Regel in `tools/schichten.js` erzwingt diese Tabelle. Ein absichtlicher Verstoß ist selbst ein Test und muss scheitern.

## 4.2 Qualitätssicherung

| Ebene          | Werkzeug                       | Prüft                                                   |
| -------------- | ------------------------------ | ------------------------------------------------------- |
| Rechenkern     | Vitest, Zufallstests           | Geometrie, Formeln, Preise, Rückgängig                  |
| Dateiformate   | Golden Files                   | Import und Export bleiben über Versionen gleich         |
| Server         | Vitest mit echter PostgreSQL   | Abfragen, Rechte, Mandantentrennung                     |
| Oberfläche     | Playwright, axe                | vollständige Abläufe, Tastatur, Barrierefreiheit        |
| Darstellung    | Bildvergleich                  | Pläne und Referenzszenen                                |
| Leistung       | Messskripte auf Messrechner    | Budgets aus Dokument 5, nie in der CI                   |
| Abhängigkeiten | Lizenz- und Sicherheitsprüfung | keine unerlaubte Lizenz, keine bekannte kritische Lücke |

Jede Änderung läuft über einen Pull Request mit grüner CI.
