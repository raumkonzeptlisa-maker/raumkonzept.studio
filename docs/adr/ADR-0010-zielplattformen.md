# ADR-0010: Windows und macOS gleichwertig, WebGL2 als Basis

Status: akzeptiert (Architektur v0.5, E7, freigegeben am 2027-01-01)
Datum: 2027-01-01

## Entscheidung

Die App läuft im Browser und mit Tauri 2 unter Windows und macOS. WebGL2 ist die Mindestbasis, WebGPU nur eine Zusatzstufe.

## Begründung

Auf dem Mac nutzt Tauri den Unterbau von Safari. WebGPU steht dort erst ab macOS 26 zur Verfügung.

## Folgen

- Windows ist nicht mehr die alleinige Referenz.
- Prototyp P10 prüft Tauri in Phase 1 auf beiden Systemen. Electron bleibt der Ausweg.
- Der maßgebliche Messrechner ist noch festzulegen.
