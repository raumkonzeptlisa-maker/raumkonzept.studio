export interface Chapter {
  id: string;
  title: string;
  intro: string;
  /** Reihenfolge, in der jemand vorgeht. */
  steps?: string[];
  entries: [term: string, text: string][];
}

/**
 * Das Handbuch. Was in „…“ steht, ist die Beschriftung einer Schaltfläche, eines Panels oder eines
 * Menüs. `tests/handbook.test.ts` prüft, dass es jede davon gibt.
 */
export const CHAPTERS: readonly Chapter[] = [
  {
    id: 'start',
    title: 'Erste Schritte',
    intro:
      'INTERIOR STUDIO begleitet ein Projekt vom Aufmaß bis zur Bestellung. Ein Konto ist nicht nötig: Ohne Studio liegt alles auf diesem Gerät.',
    steps: [
      'In der Übersicht „Projekt anlegen“ wählen und Titel und Nummer eintragen.',
      'Im Panel „Geschosse“ ein Geschoss anlegen.',
      'Oben in der Mitte zu „Grundriss“ wechseln und den ersten Raum zeichnen.',
      'Unter „Modell“ denselben Raum in 3D ansehen und Möbel aufstellen.',
      'Unter „Kalkulation“ die Mengen prüfen und ein Angebot anlegen.',
    ],
    entries: [
      [
        'Arbeitsbereiche',
        'Oben in der Mitte: „Projekt“, „Grundriss“, „Modell“, „Moodboard“ und „Kalkulation“. Alle zeigen dasselbe Projekt.',
      ],
      [
        'Panels',
        'Die Fenster im Projekt lassen sich am Titel ziehen. Das Menü „Ansicht“ blendet sie ein und aus, „Anordnung zurücksetzen“ stellt den Anfang wieder her.',
      ],
      [
        'Speichern',
        'geschieht von selbst. „Rückgängig“ und „Wiederholen“ stehen oben neben dem Speicherstand.',
      ],
    ],
  },
  {
    id: 'sichern',
    title: 'Sichern und weitergeben',
    intro:
      'Ohne Studio gibt es ein Projekt nur auf diesem Gerät, im Browser sogar nur in diesem Browser. Eine Sicherung entsteht erst durch den Export.',
    steps: [
      'Im Projekt „Exportieren“ wählen.',
      'Die Datei mit der Endung .istudio auf einem zweiten Datenträger ablegen.',
      'Zum Zurückholen in der Übersicht „Importieren“ wählen.',
    ],
    entries: [
      [
        'Inhalt',
        'Die Datei enthält das ganze Projekt: Plan, Modell, Kunde, Aufgaben, Termine, Dateien, Kalkulation und Angebote.',
      ],
      [
        'Ohne Kundendaten',
        '„Ohne Kundendaten exportieren“ lässt Kunde, Aufgaben, Termine, Dateien, Kalkulation und Angebote weg. Was in Titeln, Räumen oder Notizen steht, bleibt darin.',
      ],
      [
        'Browser',
        'Er darf Daten bei Platzmangel löschen. „Vor automatischem Löschen schützen“ unten in der Übersicht bittet ihn, das nicht zu tun.',
      ],
      [
        'Nicht enthalten',
        'Kundenverzeichnis und Bibliothek auf diesem Gerät gehören zu keinem Projekt und haben keine eigene Sicherung. Im Studio sichert sie der Server.',
      ],
    ],
  },
  {
    id: 'grundriss',
    title: 'Grundriss',
    intro: 'Der Plan entsteht aus Wänden. Räume, Flächen und Maße rechnen sich daraus.',
    entries: [
      [
        'Raum',
        'Zwei gegenüberliegende Ecken anklicken oder das lichte Maß eintippen, zum Beispiel 4200 x 3600. Liegt schon eine Wand am Rand, wird sie mitbenutzt.',
      ],
      [
        'Wand',
        'Ecke für Ecke anklicken oder die Länge eintippen. Ein zweiter Klick auf den letzten Punkt beendet den Zug.',
      ],
      [
        'Tür, Fenster, Durchgang',
        'Auf eine Wand klicken. Türen öffnen zu der Seite, auf der der Zeiger steht.',
      ],
      [
        'Maß',
        'Ecken anklicken, dann daneben klicken. Das Maß geht mit, wenn sich die Wand bewegt.',
      ],
      [
        'Ändern',
        'Bauteile ziehen oder im Panel „Eigenschaften“ Zahlen eintragen. Dort stehen auch Hinweise und Ebenen.',
      ],
      [
        'Vorlage abzeichnen',
        'Im Panel „Vorlagen“ über „Vorlage aus Datei“ ein PDF, ein Bild oder eine DXF-Zeichnung unter den Plan legen. „Maßstab nach Strecke“ passt sie an ein bekanntes Maß an.',
      ],
      [
        'Drucken',
        '„Als PDF“ gibt 1:20, 1:50 oder 1:100 aus. Beim Drucken 100 % wählen. Der Maßstabsbalken zeigt, ob der Drucker verkleinert hat.',
      ],
      ['Fläche', 'ist die lichte Fläche zwischen den Wänden, keine Wohnfläche nach WoFlV.'],
    ],
  },
  {
    id: 'modell',
    title: 'Modell, Möbel und Bilder',
    intro: 'Das Modell zeigt dasselbe Geschoss wie der Grundriss. Änderungen gelten überall.',
    entries: [
      [
        'Bewegen',
        'Ziehen dreht, mit Umschalttaste oder rechter Maustaste verschiebt es, das Mausrad holt näher heran. „Gehen“ stellt den Blick auf Augenhöhe in den gewählten Raum.',
      ],
      [
        'Möbel',
        '„Möbel“ öffnet eine Auswahl nach Räumen mit Suche, vom Sofa bis zum Waschtisch. Jedes Maß nimmt eine Zahl oder eine Formel, zum Beispiel aufrunden(breite / 600).',
      ],
      [
        'Küchenzeile',
        'Schränke nebeneinander aufstellen und aneinander ziehen, sie rasten bündig ein. Die Arbeitsplatte ist ein eigenes Möbel und bekommt die Länge der Zeile. Hängeschränke kommen gleich in passender Höhe.',
      ],
      [
        'Eigene Formen',
        '„Quader“ oder „Zylinder“ aufstellen, dann in „Eigenschaften“ „Form bearbeiten“: Flächen ziehen, Aussparungen setzen, Körper voneinander abziehen.',
      ],
      [
        'Materialien',
        'Im Panel „Materialien“ Farbe oder Bild mit seiner wirklichen Größe anlegen und Wänden, Böden und Körpern zuweisen.',
      ],
      [
        'Stoff wechseln',
        'Ein Modell aus einer Datei anklicken. Unter „Materialien am Modell“ bekommt jedes Teil, zum Beispiel Bezug oder Füße, ein eigenes Material. „Alles wie in der Datei“ stellt den Ursprung her. Das gilt für alle gleichen Stücke, „Nur dieses ändern“ löst eines davon heraus.',
      ],
      ['Ansichten', '„Ansicht speichern“ merkt sich Blick und Schnitt.'],
      ['Licht', 'Das Panel „Licht“ stellt Ort, Zeit und Leuchten ein.'],
      [
        'Leuchten',
        'Hänge-, Steh- und Tischleuchten stehen unter „Möbel“. Körper und Licht gehören zusammen und bewegen sich gemeinsam. „Leuchte“ im Panel „Licht“ setzt nur einen Lichtpunkt.',
      ],
      [
        'Gerechnetes Bild',
        '„Bild rechnen“ im Panel „Bild“ nimmt den jetzigen Blick. Das dauert je nach Rechner einige Minuten, die Arbeit geht währenddessen weiter.',
      ],
      [
        'Mengen',
        'Böden, Wände, Platten und Stückliste entstehen von selbst. „Mengen als Tabelle“ und „Stückliste als Tabelle“ öffnen sich in Excel.',
      ],
    ],
  },
  {
    id: 'bibliothek',
    title: 'Bibliothek',
    intro: 'Hier stehen die eigenen Artikel mit Ausführungen, Preisen, Bild und 3D-Modell.',
    entries: [
      [
        'Anlegen',
        '„Artikel anlegen“ in der „Bibliothek“ oder mit „Importieren“ viele auf einmal aus einer CSV-Tabelle übernehmen.',
      ],
      [
        'Möbel suchen',
        '„Möbel suchen“ in der „Bibliothek“ oder im gleichnamigen Panel im Modell zeigt freie 3D-Modelle der Sammlung Poly Haven, zum Beispiel zu Couchtisch oder Holz. „In die Bibliothek übernehmen“ legt einen eigenen Artikel an, im Modell stellt „Übernehmen und aufstellen“ ihn gleich in den Raum. Preise nennt die Sammlung nicht.',
      ],
      [
        'Verbindung zu Poly Haven',
        'Sie entsteht erst nach „Zustimmen und suchen“ und endet mit „Zustimmung zurücknehmen“. Poly Haven erfährt die Internetadresse des Geräts, den Namen der App und welche Bilder und Modelle geladen werden. Suchtext, Projekte und Kundendaten bleiben hier. Übernommene Möbel gehen auch ohne Internet.',
      ],
      [
        '3D-Modell',
        'Beim Artikel unter „Bild, Modell und Oberfläche“ eine Datei aussuchen, zum Beispiel OBJ, 3DS, FBX oder GLB. Zugehörige Bilder gleich mit auswählen. Herkunft und Nutzungsrecht gehören dazu.',
      ],
      [
        'Aufstellen',
        'Im „Modell“ das Panel „Bibliothek“ öffnen und „Aufstellen“ wählen. „Dem gewählten Möbel zuordnen“ gibt einem vorhandenen Möbel Name und Preis des Artikels. Flächenware wie Parkett wird mit „Als Material“ übernommen und dann einem Boden oder einer Wand zugewiesen.',
      ],
      [
        'Ausführungen',
        'Beim Artikel festlegen, welches „Teil des Modells mit der Farbe der Ausführung“ erscheint. Am aufgestellten Möbel lässt sich die „Ausführung“ danach wechseln, Farbe, Artikelnummer und Preis ändern sich mit.',
      ],
      [
        'Leuchten',
        'Mit „Ist eine Leuchte“ bekommt ein Artikel Helligkeit und Lichtfarbe. Aufgestellt leuchtet er im Modell und zählt im Angebot einmal.',
      ],
      [
        'Preis geändert',
        'Das Projekt behält seine Fassung. Im Panel „Artikel“ holt „Neuere Fassung übernehmen“ den neuen Stand.',
      ],
      [
        'Eigene Werte',
        'Unter „Kosten“ stehen Stundensätze und Zuschläge. Anfangs sind es Beispielwerte. Erst wenn sie als geprüft gespeichert sind, entsteht daraus ein Angebot.',
      ],
      ['Briefkopf', 'Unter „Absender“ stehen die Angaben für Angebote und Bestellungen.'],
    ],
  },
  {
    id: 'kalkulation',
    title: 'Kalkulation und Angebot',
    intro: 'Mengen und Artikelpreise kommen aus dem Projekt. Dazu kommen eigene Zeilen.',
    steps: [
      'In „Kalkulation“ Preise prüfen, mit „Zeile hinzufügen“ ergänzen.',
      'Im Panel „Angebote“ mit „Angebot aus der Kalkulation“ einen Entwurf anlegen.',
      'Empfänger und Texte eintragen, als PDF sichern und selbst verschicken.',
      'Als verschickt festhalten. Danach ändert sich das Angebot nicht mehr, Änderungen kommen in eine neue Fassung.',
    ],
    entries: [
      ['Einkaufspreise', 'sehen in einem Studio nur Mitglieder mit dem Recht dazu.'],
      [
        'Steuern',
        'Die App rechnet mit den eingetragenen Sätzen. Ob sie im Einzelfall stimmen, prüft sie nicht.',
      ],
      [
        'Rechnungen',
        'schreibt die App nicht. Unter „Bibliothek“, „Buchhaltung“ gibt es Tabellen für die Buchhaltung.',
      ],
    ],
  },
  {
    id: 'einkauf',
    title: 'Einkauf, Zuschnitt und Nachkalkulation',
    intro: 'Aus dem Projekt wird eine Bestellliste. Alle drei Panels stehen bei „Kalkulation“.',
    entries: [
      [
        'Bestellen',
        'Im Panel „Einkauf“ macht „Bestellung anlegen“ je Lieferant einen Entwurf. Das PDF selbst verschicken, dann „Als bestellt festhalten“.',
      ],
      [
        'Zuschnitt',
        'Plattengröße, Sägeblatt und Maserung einstellen. Heraus kommen „Zuschnittliste als Tabelle“ und „Zuschnittplan als PDF“.',
      ],
      [
        'Nachkalkulation',
        'Budget, Arbeitszeit und Belege eintragen. Bestellungen zählen von selbst.',
      ],
    ],
  },
  {
    id: 'praesentation',
    title: 'Moodboard und Präsentation',
    intro: 'Für Abstimmung und Freigabe mit dem Auftraggeber.',
    entries: [
      ['Moodboard', 'Bilder, Texte und Farben auf die Fläche ziehen. „Als Bild“ gibt ein PNG aus.'],
      [
        'Präsentation',
        '„Präsentation anlegen“ und Seiten aus Bildern, Moodboards, Texten und Artikeln zusammenstellen. „Vorführen“ zeigt sie groß, die Pfeiltasten blättern.',
      ],
      [
        'Link',
        '„Link erstellen“ zeigt Präsentation und Angebot ohne Konto. Das Projekt muss im Studio liegen. Was der Link zeigt, steht beim Erstellen fest. Er läuft ab und lässt sich vorher zurückziehen.',
      ],
      [
        'Freigabe',
        'Die Antwort steht danach in der App. Ob sie im Streitfall reicht, klärt am besten eine Rechtsberatung.',
      ],
    ],
  },
  {
    id: 'planung',
    title: 'Aufgaben, Termine und Dateien',
    intro: '„Planung“ in der Übersicht sammelt alles nach Dringlichkeit.',
    entries: [
      [
        'Aufgaben',
        '„Aufgabe anlegen“, mit oder ohne Projekt. In einem Studio lassen sie sich Mitgliedern geben.',
      ],
      [
        'Termine',
        '„Termin anlegen“. Ein Termin lässt sich als Kalenderdatei ausgeben, spätere Änderungen wandern nicht von allein mit.',
      ],
      ['Erinnerungen', 'gibt es nicht. Die App meldet sich nicht von selbst.'],
      [
        'Dateien',
        'Im Panel „Dateien“ auswählen oder hineinziehen, höchstens 25 MB je Datei und 200 MB je Projekt. Derselbe Name ergibt eine neue Fassung. Löschen ist endgültig, auch „Rückgängig“ holt nichts zurück.',
      ],
    ],
  },
  {
    id: 'kunden',
    title: 'Kunden',
    intro: 'Das Verzeichnis steht in der Übersicht unter „Kunden“.',
    entries: [
      [
        'Zuordnen',
        'Im Projekt im Panel „Kunde“ auswählen oder dort „Kunde anlegen“. Ändert sich der Kunde später, weist das Projekt darauf hin.',
      ],
      [
        'Löschen',
        'Erst archivieren, dann endgültig löschen. Die App fragt, ob die Kopien in Projekten auf diesem Gerät mit entfernt werden sollen.',
      ],
    ],
  },
  {
    id: 'austausch',
    title: 'Dateien aus anderen Programmen',
    intro:
      'Ein Austausch verliert fast immer etwas. Die App nennt nach dem Einlesen, was sie nicht übernehmen konnte. Maße danach an einer bekannten Strecke prüfen.',
    entries: [
      [
        'DXF, PDF, PNG, JPG',
        'kommen über das Panel „Vorlagen“ unter den Plan. Hinaus gehen DXF und PDF mit „Als DXF“ und „Als PDF“.',
      ],
      [
        'IFC',
        '„Gebäude aus IFC“ im Grundriss übernimmt Wände, Öffnungen und Räume. Hinaus geht es im Modell unter „Andere Formate“.',
      ],
      [
        'STEP, OBJ, STL, GLB',
        '„Modell aus Datei“ im Modell oder beim Artikel unter „Bild, Modell und Oberfläche“. Hinaus gehen sie mit „Als GLB“ und unter „Andere Formate“.',
      ],
      [
        'GLTF, FBX, DAE, 3DS',
        'auf denselben zwei Wegen, zugehörige Bilder bitte mit auswählen. Hinaus geht keines davon.',
      ],
      ['USDZ', 'nur hinaus, für die Ansicht im Raum auf iPhone und iPad.'],
      [
        'DWG und SKP',
        'kann die App nicht lesen. Im anderen Programm als DXF oder als OBJ, STL oder GLB sichern.',
      ],
    ],
  },
  {
    id: 'studio',
    title: 'Im Studio zusammenarbeiten',
    intro:
      'Ein Studio braucht einen Server und ein Konto. Der Zugang kommt als Einladung per E-Mail.',
    entries: [
      [
        'Projekt teilen',
        '„Ins Studio legen“ macht ein Projekt für alle Mitglieder sichtbar, mit Kunde, Dateien und Angeboten.',
      ],
      [
        'Abgleich',
        'geschieht von selbst, der Stand steht neben „Gespeichert“. Ohne Verbindung geht die Arbeit am Plan weiter. Aufgaben, Termine, Kalkulation und Angebote sind dann nicht zu sehen.',
      ],
      [
        'Gleichzeitig geändert',
        'Die App fragt, welcher Stand gelten soll. „Beide behalten“ ist immer sicher.',
      ],
      [
        'Rollen',
        'Inhaber und Verwaltung laden ein und vergeben Rechte. Beide brauchen die Anmeldung in zwei Schritten.',
      ],
      [
        'Ersatzcodes',
        'sicher aufbewahren, am besten auf Papier. Sie helfen, wenn das Telefon fehlt.',
      ],
      ['Entfernen', '„Von diesem Gerät entfernen“ lässt das Projekt im Studio.'],
    ],
  },
  {
    id: 'tastatur',
    title: 'Tastatur',
    intro: 'Auf dem Mac gilt Cmd, sonst Strg.',
    entries: [
      ['Strg Z', '„Rückgängig“.'],
      ['Strg Umschalt Z oder Strg Y', '„Wiederholen“.'],
      ['Pfeiltasten im Grundriss', 'bewegen den Zeiger um 10 cm, mit Umschalttaste um 1 cm.'],
      ['Eingabetaste, Esc, Entf', 'klicken, abbrechen, Auswahl löschen.'],
      ['Plus und Minus', 'vergrößern und verkleinern den Plan.'],
    ],
  },
  {
    id: 'hilfe',
    title: 'Wenn etwas nicht geht',
    intro: 'Vor größeren Versuchen das Projekt exportieren.',
    entries: [
      [
        'Nur zum Lesen',
        'Das Projekt ist noch in einem anderen Fenster offen, stammt aus einer neueren Version, oder das Recht zum Ändern fehlt. Der Hinweis im Projekt nennt den Grund.',
      ],
      [
        '3D bleibt leer',
        'Der Browser braucht WebGL 2. Meist hilft es, den Browser zu aktualisieren oder die Grafikbeschleunigung in seinen Einstellungen einzuschalten.',
      ],
      ['Große Projekte', 'Mit weit über 1.000 verschiedenen Möbeln wird die Kalkulation träge.'],
      [
        'Projekte fehlen',
        'Im Browser gehören sie zu genau diesem Browser und dieser Adresse. Ein anderer Browser oder ein privates Fenster zeigt sie nicht.',
      ],
    ],
  },
];

/** Kapitel, in denen alle Wörter der Suche vorkommen, und darin nur die passenden Einträge. */
export function searchChapters(query: string): Chapter[] {
  const words = query.toLocaleLowerCase('de').split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...CHAPTERS];
  const has = (...texts: string[]) => {
    const text = texts.join(' ').toLocaleLowerCase('de');
    return words.every((word) => text.includes(word));
  };
  return CHAPTERS.flatMap((chapter) => {
    if (has(chapter.title)) return [chapter];
    const entries = chapter.entries.filter((entry) => has(...entry));
    const head = has(chapter.intro, ...(chapter.steps ?? []));
    if (!head && entries.length === 0) return [];
    return [{ ...chapter, steps: head ? chapter.steps : undefined, entries }];
  });
}
