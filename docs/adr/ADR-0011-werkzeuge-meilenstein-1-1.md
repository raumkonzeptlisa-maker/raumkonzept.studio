# ADR-0011: Neue Bibliotheken und Werkzeuge in Meilenstein 1.1

Status: akzeptiert (Umsetzung der freigegebenen Roadmap, Meilenstein 1.1)
Datum: 2027-01-01

## Entscheidung

Neu im Projekt, mit fester Version:

| Bibliothek                     | Version        | Lizenz     | Zweck         |
| ------------------------------ | -------------- | ---------- | ------------- |
| react, react-dom               | 19.3.1         | MIT        | Oberfläche    |
| @vitejs/plugin-react           | 6.4.0          | MIT        | React in Vite |
| @types/react, @types/react-dom | 19.3.4, 19.3.0 | MIT        | Typen         |
| @playwright/test               | 1.66.1         | Apache-2.0 | Browsertests  |

## Begründung

Schichtenregeln und Lizenzprüfung kommen ohne weitere Bibliothek aus. Die Schichtenregel ist eine eigene ESLint-Regel, weil sie auch relative Pfade zwischen Paketen erkennen muss.

## Folgen

- `pnpm run lizenzen` prüft alle installierten Pakete gegen eine Liste erlaubter Lizenzen. Jede neue Lizenz braucht eine bewusste Entscheidung.
- Eine neue Bibliothek in `core` muss zusätzlich in `tools/schichten.js` eingetragen werden.
