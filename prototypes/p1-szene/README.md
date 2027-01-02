# Prototyp P1: Leistung der 3D-Szene

**Frage:** Läuft ein eingerichteter Raum mit 50.000 Dreiecken mit 60 und eine Szene mit 1 Million mit 30 Bildern je Sekunde?

Wegwerf-Experiment, **kein Produktcode**. Gemessen wird die Szene aus `packages/render`. Ergebnisse stehen in `docs/adr/ADR-0024-3d-ansicht.md`.

## Messen

1. Rechner in Netzbetrieb, andere Programme schließen.
2. `pnpm --filter p1-szene web` starten und http://localhost:5174 öffnen.
3. „Messung starten“ klicken. Nach rund 10 Sekunden stehen die Werte auf der Seite.
