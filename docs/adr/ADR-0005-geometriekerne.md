# ADR-0005: Manifold als Hauptkern, Open CASCADE bei Bedarf

Status: akzeptiert (Architektur v0.5, E2, freigegeben am 2027-01-01)
Datum: 2027-01-01

## Entscheidung

Manifold rechnet Ausschnitte, Vereinigungen, Schnitte und Extrusionen. Open CASCADE wird nur für STEP sowie exakte Rundungen und Fasen nachgeladen. Der Kern spricht beide über eigene Schnittstellen an.

## Begründung

Manifold hat Prototyp P2 vorläufig bestanden und ist klein. Open CASCADE ist um ein Vielfaches größer. Das Paket `opencascade.js` hat seit 2020 keine reguläre Version mehr erhalten.

## Folgen

- Prototyp P11 vergleicht vor Phase 5 `replicad-opencascadejs` und `occt-wasm`.
- Die Pflichten der LGPL sind vor einer Auslieferung zu prüfen.
- Das endgültige Urteil zu P2 braucht noch die Messung auf dem Messrechner.
