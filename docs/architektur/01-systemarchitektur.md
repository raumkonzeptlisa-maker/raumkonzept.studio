# 1. Systemarchitektur

## 1.1 Überblick

```text
 Browser (Web-App)                     Desktop (Tauri 2, Windows und macOS)
 ┌──────────────────────────────┐      ┌──────────────────────────────┐
 │ apps/web: React-Oberfläche   │      │ dieselbe Oberfläche          │
 ├──────────────────────────────┤      ├──────────────────────────────┤
 │ render: Three.js, 2D-Plan    │      │ render                       │
 │ core:   Dokument, Geometrie, │      │ core                         │
 │         Mengen, Preise       │      │                              │
 │ io:     Import, Export       │      │ io                           │
 ├──────────────────────────────┤      ├──────────────────────────────┤
 │ Plattform: IndexedDB         │      │ Plattform: SQLite, Dateien   │
 └──────────────┬───────────────┘      └──────────────┬───────────────┘
                └──────────── HTTPS ──────────────────┘
                                │
                 ┌──────────────┴───────────────┐
                 │ apps/server: NestJS          │
                 │ ein Prozess, mehrere Module  │
                 └──┬───────────┬────────────┬──┘
              PostgreSQL   S3-Speicher   Redis + BullMQ
                                          (ab Phase 7)
                                              │
                                   apps/worker: Konvertierung,
                                   Render-Aufträge, KI-Aufträge
```

## 1.2 Grundsätze

1. **Der Kern kennt keine Oberfläche.** `core` importiert weder React, Three.js, DOM noch Datenbank. Er läuft im Browser-Worker, auf dem Desktop und auf dem Server. Das ist seit ADR-0002 erprobt.
2. **Eine Wahrheit je Information.** Geometrie und Platzierungen stehen im Projektdokument. Produkte, Preise und Kunden stehen in der Datenbank. Mengen und Preissummen werden berechnet, nicht doppelt gepflegt.
3. **Jede Änderung ist ein Command.** Das liefert Rückgängig, Wiederholen und Änderungsverlauf aus einem Mechanismus.
4. **Schweres läuft im Hintergrund.** Geometrie, Import und Export rechnen in Web Workern.
5. **Plattformunterschiede liegen hinter Schnittstellen** wie `ProjectStore`, `BlobStore` und `FileAccess`.

## 1.3 Technik

Versionen laut npm-Verzeichnis am 1. Januar 2027. Festgeschrieben werden sie erst beim Einbau.

| Bereich     | Baustein                | Version        | Lizenz               | Ab Phase | Bemerkung                                                                      |
| ----------- | ----------------------- | -------------- | -------------------- | -------- | ------------------------------------------------------------------------------ |
| Sprache     | TypeScript              | 6.0.3          | Apache-2.0           | 1        | Version 7 ist da, `typescript-eslint` unterstützt aber nur Versionen unter 6.1 |
| Oberfläche  | React                   | 19.3           | MIT                  | 1        | React Three Fiber verlangt derzeit unter 19.4                                  |
| Oberfläche  | Vite                    | 8.4            | MIT                  | 1        | bereits im Einsatz                                                             |
| Gestaltung  | Tailwind CSS, shadcn/ui | 4.3 / 4.24     | MIT                  | 1        | shadcn-Bauteile liegen als eigener Code im Repository                          |
| Zustand     | Zustand, Immer          | beim Einbau    | MIT                  | 1        | Immer liefert Patches für Rückgängig                                           |
| Validierung | Zod                     | 4.6            | MIT                  | 1        | ein Schema für Client, Server und Dateiformat                                  |
| 3D          | Three.js                | 0.188          | MIT                  | 4        | Prototyp P2 nutzt 0.187                                                        |
| 3D          | React Three Fiber       | 9.8            | MIT                  | 4        | nur in der App, nicht im Kern                                                  |
| Geometrie   | Manifold                | 4.0.0          | Apache-2.0           | 3        | in PA-1 geprüft                                                                |
| Geometrie   | Open CASCADE (WASM)     | siehe 1.4      | LGPL-2.1             | 5        | wird nur bei Bedarf geladen                                                    |
| BIM         | web-ifc                 | 0.0.81         | MPL-2.0              | 7        | Versionsnummer unter 1.0, Schnittstelle kann sich ändern                       |
| Server      | NestJS                  | 12.8           | MIT                  | 2        |                                                                                |
| Datenbank   | PostgreSQL mit Drizzle  | Drizzle 0.45   | Apache-2.0 (Drizzle) | 2        | Drizzle bleibt nah am SQL; Alternative Prisma 8                                |
| Aufträge    | Redis mit BullMQ        | BullMQ 6.9     | MIT (BullMQ)         | 7        | Redis-Lizenz vor Einsatz prüfen; Valkey als mögliche Alternative               |
| Desktop     | Tauri                   | 2.13           | Apache-2.0 oder MIT  | 1 / 10   | Machbarkeitstest früh, Auslieferung spät                                       |
| Dateien     | S3-kompatibler Speicher | Anbieter offen | –                    | 2        | Anbieter mit Standort in der EU                                                |

## 1.4 Auffälligkeit bei Open CASCADE

Das im Brief genannte Paket `opencascade.js` hat als letzte reguläre Veröffentlichung Version 1.1.1 **vom September 2020**. Version 2 ist nur als Beta vorhanden. Darauf sollte ein langfristiges Produkt nicht aufbauen.

Gepflegte Alternativen mit demselben Kern sind `replicad-opencascadejs` (1.2.1, November 2026, 49 MB entpackt) und `occt-wasm` (5.32.1, Januar 2027, 23 MB entpackt). Prototyp P11 vergleicht beide vor Phase 5. Der Kern spricht Open CASCADE nur über eine eigene Schnittstelle an, damit das Paket austauschbar bleibt. Die LGPL verlangt unter anderem Lizenzhinweise und die Austauschbarkeit der Bibliothek; eine getrennte WASM-Datei erleichtert das.

## 1.5 Speichern und Abgleichen

1. Jede Änderung landet sofort im lokalen Journal. Ein Absturz kostet keine bestätigte Änderung.
2. Ist ein Server verbunden, lädt die App neue Speicherstände hoch: das Projektdokument plus fehlende große Dateien.
3. Jeder Stand nennt seinen Vorgänger. Hat inzwischen jemand anderes gespeichert, meldet der Server einen Konflikt. Die App bietet dann an: als Kopie sichern, eigenen Stand übernehmen oder fremden Stand laden.
4. Gleichzeitiges Bearbeiten derselben Zeichnung ist nicht vorgesehen. Dieser Beschluss aus v0.4.1 bleibt.

Große Dateien (Modelle, Texturen, Bilder) heißen nach ihrem SHA-256-Fingerabdruck. Gleiche Dateien werden dadurch nur einmal gespeichert.

## 1.6 Sicherheit und Datenschutz

| Thema             | Festlegung                                                                                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Anmeldung         | Kurzlebige Sitzungen in geschützten Cookies, auf dem Desktop im Schlüsselspeicher des Systems. Zwei-Faktor-Anmeldung möglich. Die Bibliothek entscheidet ein ADR   |
| Rollen            | Inhaber, Verwaltung, Gestaltung, Mitarbeit, Kunde (nur freigegebene Inhalte)                                                                                       |
| Mandantentrennung | Jede Tabelle trägt `org_id`; zusätzlich erzwingt PostgreSQL die Trennung mit Row Level Security                                                                    |
| Einkaufspreise    | Eigenes Recht. Der Server entfernt Einkaufspreise und Margen, bevor Daten an Unberechtigte oder in Kundenfreigaben gehen                                           |
| Fremde Dateien    | Import nur im Worker, mit Grenzen für Größe, Entpackung und Laufzeit                                                                                               |
| Desktop           | Tauri-Rechte nur für benötigte Ordner und Befehle; signierte Updates                                                                                               |
| Datenschutz       | Hosting in der EU, Auftragsverarbeitungsverträge, Export und Löschung je Kunde. Aufbewahrungspflichten für Geschäftsunterlagen werden vor Phase 8 fachlich geprüft |
| Backup            | Tägliche Datenbanksicherung mit Wiederherstellung auf einen Zeitpunkt, versionierter Dateispeicher, Wiederherstellungstest vor jeder Hauptversion                  |
| KI                | Kundendaten gehen nur nach ausdrücklicher Auswahl an externe Dienste; je Organisation abschaltbar                                                                  |

## 1.7 Modularer Monolith

Der Server ist ein einzelnes Programm. Seine Module sprechen nur über öffentliche Dienste und Ereignisse miteinander, nie direkt auf fremde Tabellen. Lange Aufträge laufen in `apps/worker` mit demselben Code. Eine Aufteilung in mehrere Dienste ist erst sinnvoll, wenn Messungen sie begründen.
