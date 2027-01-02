# ADR-0029: KI-Assistent mit austauschbarem Anbieter

Status: akzeptiert (Phase 9, Entscheidungen N1 bis N8)
Datum: 2027-01-02

## Entscheidung

- **Kein Anbieter ist eingebaut.** Der Server kennt nur die Schnittstelle `AiProvider`. Ohne angeschlossenen Anbieter erscheint der Assistent nirgends (ADR-0008).
- **Zuerst stimmt das Studio zu**, und zwar dem genannten Anbieter. Ein anderer Anbieter braucht eine neue Zustimmung. Einschalten, ausschalten und begrenzen können Inhaber und Verwaltung, fragen auch die Gestaltung.
- **Die Obergrenze gilt vor dem Senden.** Der Server merkt den höchstmöglichen Preis einer Frage vor und ersetzt ihn danach durch den wirklichen. Bleiben die Kosten unklar, zählt der höchste Betrag.
- **Die App nennt vor jeder Frage, was hinausgeht.** Fragen und Antworten speichert der Server nicht, nur Art, Kosten und Umfang.
- **Vorschläge zeigen nur vorhandene Artikel.** Der Server streicht jede Kennung, die nicht zur gesendeten Auswahl gehört, und die App sagt, wie viele fehlen.
- **Den Platz im Raum sucht die App, nicht die KI.** So steht nichts ineinander, und Türen bleiben frei. Was nicht passt, wird genannt und weggelassen.
- **Nichts ändert sich ohne einen Klick.** Übernommenes ist ein Schritt für „Rückgängig“.

## Was hinausgeht

| Aufgabe         | Gesendet                                                                       | Nie dabei                                               |
| --------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------- |
| Raum einrichten | eigener Text, Budget, Raummaße, Zahl der Türen und Fenster, bis zu 150 Artikel | Kunde, Anschrift, Projekt, Name und Notizen des Raums   |
| Artikel finden  | eigener Text, Budget, bis zu 150 Artikel                                       | Einkaufspreise, Lieferanten, Artikelnummern, Hersteller |
| Bild auswerten  | das gewählte Bild, neu geschrieben und höchstens 1200 Punkte breit oder hoch   | Aufnahmeort, Dateiname                                  |

Ein Artikel besteht dabei aus Kennung, Name, Kategorie, Beschreibung, Maßen und Verkaufspreis. Freie Texte und Bildinhalte prüft die App nicht.

## Einzelheiten

| Thema                 | Festlegung                                                                                                        |
| --------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Währung               | US-Dollar, denn darin rechnen die Anbieter ab. Die App erfindet keinen Kurs                                       |
| Monat                 | Kalendermonat nach Weltzeit                                                                                       |
| Auswahl der Artikel   | nach gemeinsamen Wörtern, danach reihum aus allen Kategorien. Die App nennt, wie viele von wie vielen dabei waren |
| Anweisungen in Texten | gelten als Inhalt. Die Antwort hat eine feste Form, und der Assistent kann selbst nichts ausführen                |
| Datenbank             | Ausgaben kann der Server nicht löschen, sonst wäre das Limit umgehbar                                             |
| Projekt nur am Gerät  | kein Assistent, denn Schlüssel und Limit gehören auf den Server                                                   |
| Antwort bleibt liegen | bis das Fenster schließt, denn sie hat Geld gekostet                                                              |

## Einen Anbieter anschließen

1. Vertrag über Auftragsverarbeitung schließen und die Aufbewahrung der Daten klären.
2. Einen Adapter für `AiProvider` schreiben (`apps/server/src/modules/assistant/provider.ts`): Name, Modell, Preise und eine Funktion `ask`.
3. Im Adapter Ablehnung, abgeschnittene und unbrauchbare Antworten als `AiError` melden, mit den Kosten, falls sie feststehen.
4. Den Schlüssel nur als Umgebungsvariable des Servers setzen und den Adapter an `createApp(config, { ai })` übergeben.

## Folgen

- Mit einem **echten Anbieter ist nichts erprobt**. Wie gut die Vorschläge sind, ist offen.
- Bilder erzeugt die App nicht (Schritt 9.5). Dafür braucht es einen zweiten Anbieter und die Klärung der Bildrechte.
- Ob ein Anbieter zu den eigenen Datenschutzpflichten passt, ist **rechtlich zu prüfen**.
