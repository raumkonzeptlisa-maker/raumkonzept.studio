# ADR-0007: React Three Fiber nur für den Rahmen

Status: akzeptiert (Architektur v0.5, E4, freigegeben am 2027-01-01)
Datum: 2027-01-01

## Entscheidung

React Three Fiber steuert Kamera, Licht und Werkzeuge. Die Objekte der Szene verwaltet das Paket `render` direkt mit Three.js. `render` importiert kein React.

## Begründung

Tausende Szenenobjekte als React-Komponenten würden bei jeder Änderung unnötige Arbeit verursachen.

## Folgen

- React muss unter 19.4 bleiben, solange React Three Fiber das verlangt.
- Prototyp P1 prüft die Leistung vor Phase 4.
