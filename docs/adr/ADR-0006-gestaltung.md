# ADR-0006: Tailwind CSS und shadcn/ui

Status: akzeptiert (Architektur v0.5, E3, freigegeben am 2027-01-01)
Datum: 2027-01-01

## Entscheidung

Die Oberfläche nutzt Tailwind CSS und shadcn/ui. Farben, Abstände und Schriftgrößen stammen aus zentralen Design-Tokens.

## Begründung

Der Brief gibt beides vor. Die Bauteile liegen als eigener Code im Repository und lassen sich frei anpassen.

## Folgen

- Der Vorschlag D1 aus PA-2 (CSS-Module) entfällt.
- Der Einbau erfolgt mit dem Designsystem in Meilenstein 1.4.
- CAD-Werkzeuge, Fang und Griffe bleiben Eigenentwicklung.
