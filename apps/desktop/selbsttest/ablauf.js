// Läuft im Programmfenster neben der App und bedient sie über ihre Oberfläche.
(() => {
  const schritt = window.SELBSTTEST_SCHRITT;
  const zugang = window.SELBSTTEST_ZUGANG;
  const rufe = (befehl, werte) => window.__TAURI_INTERNALS__.invoke(befehl, werte);
  const melden = (text) => rufe('melden', { text });
  const MAC = /Mac/.test(navigator.userAgent);
  const warte = (ms) => new Promise((fertig) => setTimeout(fertig, ms));

  async function bis(beschreibung, suche) {
    for (let i = 0; i < 200; i++) {
      const treffer = suche();
      if (treffer) return treffer;
      await warte(50);
    }
    throw new Error(`Zeit abgelaufen: ${beschreibung}`);
  }
  const text = (element) => (element.getAttribute('aria-label') ?? element.textContent).trim();
  const element = (auswahl, name) =>
    bis(`${auswahl} „${name}“`, () =>
      [...document.querySelectorAll(auswahl)].find(
        (kandidat) => text(kandidat) === name && !kandidat.disabled,
      ),
    );
  const klick = async (auswahl, name) => (await element(auswahl, name)).click();
  async function tippe(name, wert) {
    const beschriftung = await element('label', name);
    const ziel = document.getElementById(beschriftung.htmlFor);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(ziel, wert);
    ziel.dispatchEvent(new Event('input', { bubbles: true }));
    return ziel;
  }
  const taste = (ziel, key, weitere) =>
    ziel.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...weitere }));
  const ueberschrift = (titel) =>
    bis(`Überschrift ${titel}`, () => document.querySelector('h1')?.textContent.endsWith(titel));
  const gespeichert = () =>
    bis(
      'Gespeichert',
      () => document.querySelector('[data-testid="save-state"]')?.textContent === 'Gespeichert',
    );
  const menue = (eintrag, nurPruefen = false, name = 'Bearbeiten') =>
    rufe('menue', { menue: name, eintrag, nurPruefen });
  const systemtaste = (umschalt) =>
    rufe('taste', { zeichen: umschalt ? 'Z' : 'z', code: 6, umschalt });
  const meldung = (inhalt) =>
    bis(`Meldung „${inhalt}“`, () =>
      [...document.querySelectorAll('[role="alert"], [role="status"]')].find((kandidat) =>
        kandidat.textContent.includes(inhalt),
      ),
    );
  /** Der Titel muss erscheinen und bleiben. Ein doppelt ausgeführter Befehl fiele so auf. */
  async function bleibt(titel) {
    await ueberschrift(titel);
    await warte(300);
    if (!document.querySelector('h1').textContent.endsWith(titel)) {
      throw new Error(`Titel bleibt nicht „${titel}“`);
    }
  }
  async function importiere(inhalt, name) {
    const eingabe = await bis('Dateifeld', () =>
      document.querySelector('[data-testid="import-file"]'),
    );
    const auswahl = new DataTransfer();
    auswahl.items.add(new File([inhalt], name));
    eingabe.files = auswahl.files;
    eingabe.dispatchEvent(new Event('change', { bubbles: true }));
  }
  /** Lässt jeden Schreibvorgang scheitern, bis die gelieferte Funktion aufgerufen wird. */
  function speicherVoll() {
    const original = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = () => {
      throw new DOMException('voll', 'QuotaExceededError');
    };
    return () => (IDBObjectStore.prototype.add = original);
  }
  async function pruefe(name, aktion) {
    const ergebnis = await aktion();
    await melden(`ok ${name}${typeof ergebnis === 'string' ? `: ${ergebnis}` : ''}`);
  }

  const fehler = [];
  window.addEventListener('error', (ereignis) => fehler.push(ereignis.message));
  window.addEventListener('unhandledrejection', (ereignis) => fehler.push(String(ereignis.reason)));
  window.addEventListener('securitypolicyviolation', (ereignis) => {
    // Zod probiert einmal, ob es Code erzeugen darf, und arbeitet sonst ohne.
    if (ereignis.blockedURI !== 'eval') fehler.push(`CSP: ${ereignis.violatedDirective}`);
  });

  /** Was eine Authenticator-App zu diesem Schlüssel anzeigt (RFC 6238). */
  async function einmalcode(schluessel) {
    const bits = [...schluessel]
      .map((z) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(z).toString(2).padStart(5, '0'))
      .join('');
    const roh = new Uint8Array(bits.match(/.{8}/g).map((byte) => parseInt(byte, 2)));
    const art = { name: 'HMAC', hash: 'SHA-1' };
    const key = await crypto.subtle.importKey('raw', roh, art, false, ['sign']);
    const zaehler = new DataView(new ArrayBuffer(8));
    zaehler.setBigUint64(0, BigInt(Math.floor(Date.now() / 30000)));
    const hash = new DataView(await crypto.subtle.sign('HMAC', key, zaehler.buffer));
    const zahl = hash.getUint32(hash.getUint8(19) & 15) & 0x7fffffff;
    return String(zahl % 1000000).padStart(6, '0');
  }
  async function melde_an() {
    await klick('a', 'Anmelden');
    await tippe('E-Mail-Adresse', zugang.email);
    await tippe('Passwort', zugang.passwort);
    await klick('button', 'Anmelden');
  }
  const code = 'Code aus der Authenticator-App';
  async function melde_ab() {
    taste(await element('button', 'Konto von Kim Desktop'), 'Enter');
    await klick('[role="menuitem"]', 'Abmelden');
    await element('a', 'Anmelden');
  }

  const KUNDE = 'Kim Selbsttest';

  const schritte = {
    async start() {
      await element('button', 'Projekt anlegen');
      await melden('bereit');
      await rufe('beenden', { code: 0 });
    },

    async ablauf() {
      await pruefe('Unterbau', () => navigator.userAgent);
      await pruefe('Adresse und sicherer Kontext', () => {
        if (!window.isSecureContext || !crypto.subtle) throw new Error('kein sicherer Kontext');
        return location.origin;
      });
      await pruefe('WebGL2', () => {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) throw new Error('fehlt');
        const info = gl.getExtension('WEBGL_debug_renderer_info');
        return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'vorhanden';
      });
      await pruefe('WebGPU', () => ('gpu' in navigator ? 'vorhanden' : 'nicht vorhanden'));
      await pruefe('Projekt anlegen', async () => {
        await klick('button', 'Projekt anlegen');
        await tippe('Titel', 'Desktop Küche');
        await klick('button', 'Anlegen');
        await ueberschrift('Desktop Küche');
      });
      await pruefe('Ändern und Rückgängig', async () => {
        taste(await tippe('Titel', 'Geändert'), 'Enter');
        await ueberschrift('Geändert');
        taste(window, 'z', { ctrlKey: true });
        await ueberschrift('Desktop Küche');
        await klick('button', 'Geschoss hinzufügen');
        await gespeichert();
      });
      await pruefe('Fünf Panels', () =>
        bis('fünf Panels', () => document.querySelectorAll('[role="tab"]').length === 5),
      );
      await pruefe('Kunde und Raum im Projekt', async () => {
        await klick('button', 'Neuen Kunden anlegen');
        await tippe('Name', KUNDE);
        await tippe('Ort', 'Musterstadt');
        await klick('[role="dialog"] button', 'Kunde anlegen');
        await element('a', 'Im Kundenverzeichnis öffnen');
        await klick('button', 'Raum hinzufügen');
        await element('input', 'Name von Raum 1');
        await klick('button', 'Erdgeschoss löschen');
        await meldung('Dazu gehören noch Räume');
        await gespeichert();
      });
      // Ob die Datei stimmt, prüft run.js.
      await rufe('ordner_setzen', { name: 'direkt', mitDialog: false });
      await pruefe('Export ausgelöst', () => klick('button', 'Exportieren'));
      await warte(1500);
      await rufe('ordner_setzen', { name: 'ohne-kunden', mitDialog: false });
      await pruefe('Export ohne Kundendaten ausgelöst', async () => {
        await klick('button', 'Ohne Kundendaten exportieren');
        await meldung('Ohne Kundendaten exportiert');
      });
      await rufe('ordner_setzen', { name: 'direkt', mitDialog: false });
      await pruefe('Import im Worker', async () => {
        await klick('a', 'Projekte');
        await importiere('kein Projekt', 'fremd.istudio');
        await meldung('keine gültige .istudio-Datei');
        const inhalt = new Uint8Array(await rufe('datei_lesen'));
        await importiere(inhalt.slice(0, inhalt.length / 2), 'halb.istudio');
        await meldung('halb.istudio: ');
        await importiere(inhalt, 'export.istudio');
        await klick('button', 'Als Kopie importieren');
        await meldung('als Kopie');
      });
      await pruefe('Exportfehler werden erklärt', async () => {
        await klick('a', 'Desktop Küche');
        await rufe('ordner_setzen', { name: 'fehlt', mitDialog: false });
        await klick('button', 'Exportieren');
        const erste = (await meldung('nicht mehr erreichbar')).textContent;
        if (!MAC) return erste;
        await rufe('ordner_setzen', { name: 'gesperrt', mitDialog: false });
        await klick('button', 'Exportieren');
        return `${erste} | ${(await meldung('darf nicht geschrieben werden')).textContent}`;
      });
      if (MAC) {
        await pruefe('Sichern-Dialog von macOS erscheint, Abbrechen schreibt nichts', async () => {
          await rufe('ordner_setzen', { name: 'dialog', mitDialog: true });
          await klick('button', 'Exportieren');
          await rufe('dialog_abbrechen');
          await warte(1000);
          if (document.body.textContent.includes('Export ist fehlgeschlagen')) {
            throw new Error('Fehlermeldung ohne Fehler');
          }
        });
        await pruefe('Rückgängig und Wiederholen über Menü und Tastatur', async () => {
          taste(await tippe('Titel', 'Eins'), 'Enter');
          taste(await tippe('Titel', 'Zwei'), 'Enter');
          await bleibt('Zwei');
          if (await menue('Wiederholen', true)) throw new Error('Wiederholen müsste grau sein');
          await menue('Rückgängig');
          await bleibt('Eins');
          await menue('Wiederholen');
          await bleibt('Zwei');
          const feld = document.getElementById((await element('label', 'Titel')).htmlFor);
          for (const imFeld of [false, true]) {
            if (imFeld) feld.focus();
            else document.activeElement?.blur();
            await systemtaste(false);
            await bleibt('Eins');
            await systemtaste(true);
            await bleibt('Zwei');
          }
          await klick('button', 'Rückgängig');
          await bleibt('Eins');
          await klick('button', 'Rückgängig');
          await bleibt('Desktop Küche');
          await gespeichert();
        });
      }
      await klick('a', 'Projekte');
      if (MAC) {
        await pruefe('Menü ist in der Übersicht ausgegraut', async () => {
          await element('button', 'Projekt anlegen');
          await warte(200);
          if ((await menue('Rückgängig', true)) || (await menue('Wiederholen', true))) {
            throw new Error('wählbar');
          }
        });
      }
      await pruefe('Menü und Duplizieren', async () => {
        taste(await element('button', 'Aktionen für Desktop Küche'), 'Enter');
        await klick('[role="menuitem"]', 'Duplizieren');
        await element('a', 'Desktop Küche (Kopie)');
      });
      await pruefe('Eingabe begonnen, Fenster wird geschlossen', async () => {
        await klick('a', 'Desktop Küche');
        await tippe('Titel', 'Kurz vor Schluss');
        if (fehler.length > 0) throw new Error('Fehler in der Seite');
      });
      await rufe('fenster_schliessen');
    },

    async 'nach-dem-schliessen'() {
      await pruefe('begonnene Eingabe ist gespeichert', () => element('a', 'Kurz vor Schluss'));
      await pruefe('jede Projektnummer kommt nur einmal vor', () => {
        const nummern = [...document.querySelectorAll('tbody tr')].map(
          (zeile) => zeile.cells[0].textContent,
        );
        if (new Set(nummern).size !== nummern.length) throw new Error(nummern.join(', '));
        return `${nummern.length} Projekte`;
      });
      await pruefe('Kunde ist nach dem Neustart noch da und zeigt seine Projekte', async () => {
        await klick('a', 'Kunden');
        await klick('a', KUNDE);
        await bis('Projekte des Kunden', () =>
          document.querySelector('main ul')?.textContent.includes('Kurz vor Schluss'),
        );
      });
      await rufe('beenden', { code: 0 });
    },

    async speicherfehler() {
      await klick('a', 'Kurz vor Schluss');
      await element('button', 'Geschoss hinzufügen');
      const frage = 'Ohne Speichern schließen';
      await pruefe('Rückfrage beim Schließen, zurück und erneut speichern', async () => {
        const reparieren = speicherVoll();
        taste(await tippe('Titel', 'Gerettet'), 'Enter');
        await meldung('ließen sich nicht speichern');
        await rufe('fenster_schliessen');
        await element('[role="alertdialog"] h2', `${frage}?`);
        await klick('button', 'Zurück zum Projekt');
        await bis('Dialog zu', () => !document.querySelector('[role="alertdialog"]'));
        reparieren();
        await klick('button', 'Erneut versuchen');
        await gespeichert();
      });
      await pruefe('Rückfrage beim Beenden, dann verwerfen', async () => {
        speicherVoll();
        taste(await tippe('Titel', 'Verworfen'), 'Enter');
        await meldung('ließen sich nicht speichern');
        if (MAC) {
          await menue('INTERIOR STUDIO beenden', false, 'INTERIOR STUDIO').catch(() =>
            menue('INTERIOR STUDIO beenden', false, 'INTERIOR STUDIO Selbsttest'),
          );
        } else await rufe('fenster_schliessen');
        await element('[role="alertdialog"] h2', `${frage}?`);
      });
      await klick('button', frage);
    },

    async 'nach-dem-speicherfehler'() {
      await pruefe('Gerettetes ist da, Verworfenes nicht', async () => {
        await klick('a', 'Gerettet');
        taste(await tippe('Titel', 'Kurz vor Schluss'), 'Enter');
        await ueberschrift('Kurz vor Schluss');
        await gespeichert();
      });
      await rufe('beenden', { code: 0 });
    },

    async anmeldung() {
      await pruefe('Anmelden und zweiten Faktor einrichten', async () => {
        await melde_an();
        await ueberschrift('Konto und Sicherheit');
        await tippe('Passwort', zugang.passwort);
        await klick('button', 'Zweiten Faktor einrichten');
        const feld = await bis('Schlüssel', () =>
          document.querySelector('[data-testid="totp-secret"]'),
        );
        const schluessel = feld.textContent.trim();
        await tippe(code, await einmalcode(schluessel));
        await klick('button', 'Einrichtung abschließen');
        await bis('Ersatzcodes', () => document.querySelector('[data-testid="backup-codes"]'));
        zugang.schluessel = schluessel;
      });
      await pruefe('Abmelden, dann mit zweitem Faktor anmelden', async () => {
        await melde_ab();
        await melde_an();
        await tippe(code, await einmalcode(zugang.schluessel));
        await klick('button', 'Bestätigen');
        await ueberschrift('Konto und Sicherheit');
      });
      await pruefe('Mitglieder des Studios', async () => {
        await klick('main a', 'Desktop Studio');
        await bis('Mitglied', () => document.querySelector('tbody')?.textContent.includes('Kim'));
      });
      await pruefe('Kundenverzeichnis des Studios', async () => {
        await klick('a', 'Projekte');
        await klick('a', 'Kunden');
        const ort = await element('select', 'Kundenverzeichnis');
        ort.value = [...ort.options].find(({ text }) => text === 'Desktop Studio').value;
        ort.dispatchEvent(new Event('change', { bubbles: true }));
        await bis('leeres Verzeichnis', () =>
          document.querySelector('main').textContent.includes('Noch keine Kunden'),
        );
        await klick('a', 'Kunde anlegen');
        await tippe('Name', 'Robin Studio');
        await klick('button', 'Kunde anlegen');
        await klick('a', 'Alle Kunden');
        await element('a', 'Robin Studio');
      });
      await pruefe('Die Oberfläche kommt nicht an den Sitzungsschlüssel', async () => {
        const antwort = await rufe('server_request', { method: 'GET', path: 'me', body: null });
        const alles = JSON.stringify([antwort, document.cookie, { ...localStorage }]);
        if (antwort.status !== 200 || /token/i.test(alles)) throw new Error('Schlüssel sichtbar');
      });
      await pruefe('Fremde Adressen sind gesperrt', async () => {
        for (const path of ['../x', '@fremd.example', 'me?x=1']) {
          const grund = await rufe('server_request', { method: 'GET', path, body: null }).then(
            () => 'erlaubt',
            (error) => error,
          );
          if (grund !== 'invalid-path') throw new Error(`${path}: ${grund}`);
        }
      });
      await rufe('beenden', { code: 0 });
    },

    async 'nach-der-anmeldung'() {
      await pruefe('Nach dem Neustart noch angemeldet, dann abmelden', melde_ab);
      await rufe('beenden', { code: 0 });
    },

    async 'nach-dem-abmelden'() {
      await pruefe('Nach dem Abmelden und Neustart nicht mehr angemeldet', () =>
        element('a', 'Anmelden'),
      );
      await rufe('beenden', { code: 0 });
    },

    async schreiben() {
      await klick('a', 'Kurz vor Schluss');
      for (let i = 1; ; i++) {
        taste(await tippe('Titel', `Stand ${i}`), 'Enter');
        await ueberschrift(`Stand ${i}`);
        await gespeichert();
        await melden(`bestätigt ${i}`);
      }
    },

    async 'nach-dem-absturz'() {
      const link = await bis('Projekt', () =>
        [...document.querySelectorAll('a')].find((a) => /^Stand \d+$/.test(a.textContent)),
      );
      const stand = link.textContent.replace('Stand ', '');
      link.click();
      taste(await tippe('Titel', 'Kurz vor Schluss'), 'Enter');
      await ueberschrift('Kurz vor Schluss');
      await gespeichert();
      await melden(`wiederhergestellt ${stand}`);
      await rufe('beenden', { code: 0 });
    },
  };

  window.addEventListener('DOMContentLoaded', () => {
    schritte[schritt]?.().catch(async (error) => {
      await melden(`FEHLER ${error.message ?? error} ${fehler.join(' | ')}`);
      await rufe('beenden', { code: 1 });
    });
  });
})();
