# ADR-0014: Aufbau der Oberfläche

Status: akzeptiert (Umsetzung der freigegebenen Roadmap, Meilensteine 1.4 und 1.5)
Datum: 2027-01-01

## Entscheidung

- Farben, Schriftgrößen und Rundungen stehen als Tokens in `apps/web/src/ui/theme.css`. Die Grautöne haben keinen Farbstich, der einzige Akzent ist Petrol.
- shadcn-Bauteile liegen als eigener Code in `apps/web/src/ui`.
- Panels verwaltet Dockview in der freien Ausgabe. Die Anordnung wird je Arbeitsbereich im Browser gespeichert.
- Jeder Panel-Zug mit der Maus hat eine Entsprechung im Menü „Ansicht“. Das Andocken per Tastatur der Bibliothek gehört zu deren Bezahlversion und wird nicht genutzt.
- Alle Befehle stehen in `commands.ts`. Werkzeugleiste, Menü und Tastenkürzel lesen dieselbe Liste.
- Eingaben werden nach 0,8 Sekunden Pause, mit der Eingabetaste oder beim Verlassen des Felds übernommen. So entsteht ein Schritt je Eingabe, nicht je Buchstabe.
- Es gibt zwei Adressen, Übersicht und Projekt. Dafür genügt eigener Code mit `#`-Adressen, die auch in Tauri funktionieren. React Router und Zustand werden erst eingebaut, wenn sie gebraucht werden.

| Bibliothek                     | Version | Lizenz     | Zweck                                            |
| ------------------------------ | ------- | ---------- | ------------------------------------------------ |
| tailwindcss, @tailwindcss/vite | 4.3.5   | MIT        | Gestaltung                                       |
| radix-ui                       | 1.10.1  | MIT        | Zugängliche Dialoge und Menüs                    |
| class-variance-authority       | 0.7.1   | Apache-2.0 | Varianten der Bauteile                           |
| cn                             | 0.5.2   | MIT        | Klassen zusammenführen, vom shadcn-Team          |
| lucide-react                   | 1.98.0  | ISC        | Symbole                                          |
| dockview-react                 | 8.11.1  | MIT        | Panels                                           |
| @axe-core/playwright           | 4.14.1  | MPL-2.0    | Prüfung der Barrierefreiheit, nicht ausgeliefert |

## Begründung

Der erste Arbeitsbereich „Projekt“ zeigt nur, was schon funktioniert: Projektdaten, Geschosse und Verlauf (ADR-0008). Solange es einen einzigen Arbeitsbereich gibt, erscheint keine Umschaltung.

## Folgen

- Ein neues Panel wird in `layout.ts` eingetragen, ein neuer Befehl in `commands.ts`.
- Kunden erscheinen erst mit Meilenstein 2.2.
- Die Browsertests laufen in der CI mit Chromium. Mit `E2E_FIREFOX=1 pnpm e2e` nutzen sie ein installiertes Firefox.
- Ob das Erscheinungsbild gefällt, entscheidet die Sichtprüfung.
