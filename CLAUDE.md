# INTERIOR STUDIO: Regeln für die Entwicklung

Modulare Planungssoftware für Innenarchitektur, im Browser und als Desktop-App. Überblick im [README](README.md), freigegebene Architektur unter `docs/architektur/`, Entscheidungen unter `docs/adr/`.

## Ablauf

- Jede Phase beginnt mit einem kurzen Plan in `docs/plaene/`. Gebaut wird erst nach der Freigabe. Reihenfolge: `docs/plaene/fahrplan-ab-phase-11.md`.
- Committen, Hochladen und Zusammenführen nur nach ausdrücklicher Zustimmung, zuerst auf einem eigenen Branch.
- Neue fremde Bibliotheken, Konten, Kosten und Downloads vorher absprechen.
- Bestehende Funktionen weder überschreiben noch vereinfachen. Kein Aufräumen und kein Löschen, das nicht zur Aufgabe gehört.
- Berichte trennen: erfolgreich getestet, nur theoretisch geprüft, noch offen.
- Zu jeder Phase gehören ein ADR, das Handbuch (`apps/web/src/modules/handbook/chapters.ts`) und ein Eintrag in `CHANGELOG.md`.

## Grundsätze

- Keine Platzhalter und keine Knöpfe ohne Funktion. Unfertiges erscheint nicht (ADR-0008).
- Keine erfundenen Schnittstellen, Herstellerdaten oder Preise.
- Das Repository ist öffentlich: keine Zugangsdaten, keine persönlichen Daten, keine Pfade eigener Rechner.
- Oberfläche, Kommentare und Dokumentation sind deutsch, Bezeichner im Code englisch.

## Aufbau

- `packages/core` rechnet und kennt weder Oberfläche noch Dateien. Erlaubte Abhängigkeiten stehen in `tools/schichten.js`, ESLint prüft sie.
- Änderungen am Projekt laufen nur über Befehle in `packages/core/src/document/commands.ts`. So funktionieren Rückgängig und Abgleich.
- Flächen, Mengen, Körper und Preise werden gerechnet und nicht gespeichert.
- Alle Längen sind Millimeter, Winkel in Grad. Bei Möbeln ist vorn y = 0.
- Das Dateiformat wächst nur durch zusätzliche Angaben. Kann eine ältere App damit etwas verlieren, kommt ein Eintrag in `KNOWN_FEATURES` dazu, und sie öffnet das Projekt nur zum Lesen.

## Prüfen

```
pnpm test          # alle Pakete; einzeln mit --filter @interior-studio/core
pnpm typecheck
pnpm lint
pnpm format:check
pnpm lizenzen
pnpm build
```

- Die Abläufe in `tests/e2e` laufen bei jedem Push auf GitHub.
- Die Tests von `packages/io` und `packages/render` rechnen viel. Auf kleinen Rechnern einzeln starten, sonst laufen Zeitgrenzen ab.
- Anführungszeichen im Handbuch nennen echte Beschriftungen. Ein Test prüft, dass es sie gibt.
