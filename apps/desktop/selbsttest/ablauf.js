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
    // Bei offenem Dialog zählt nur er. Dahinter kann es ein Feld mit demselben Namen geben.
    const dialog = document.querySelector('[role="dialog"]') ? '[role="dialog"] ' : '';
    const beschriftung = await element(`${dialog}label`, name);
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
  async function waehle(feld, ...dateien) {
    const eingabe = await bis('Dateifeld', () => document.querySelector(`[data-testid="${feld}"]`));
    const auswahl = new DataTransfer();
    for (const datei of dateien) auswahl.items.add(datei);
    eingabe.files = auswahl.files;
    eingabe.dispatchEvent(new Event('change', { bubbles: true }));
  }
  async function reiter(name) {
    const ziel = await element('[role="tab"]', name);
    for (const art of ['pointerdown', 'mousedown', 'click']) {
      ziel.dispatchEvent(new window.MouseEvent(art, { bubbles: true }));
    }
  }
  /** Ein Körper von 400 x 200 x 300 mm, geschrieben von `writeStep`. */
  const QUADER_STEP = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('Klotz'),'2;1');
FILE_NAME('Klotz.step','2027-01-02T09:00:00',(''),(''),'INTERIOR STUDIO','INTERIOR STUDIO','');
FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));
ENDSEC;
DATA;
#1=APPLICATION_CONTEXT('core data for automotive mechanical design processes');
#2=APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,#1);
#3=(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.));
#4=(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.));
#5=(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT());
#6=UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(0.001),#3,'distance_accuracy_value','');
#7=(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#6))GLOBAL_UNIT_ASSIGNED_CONTEXT((#3,#4,#5))REPRESENTATION_CONTEXT('',''));
#8=PRODUCT_CONTEXT('',#1,'mechanical');
#9=PRODUCT_DEFINITION_CONTEXT('part definition',#1,'design');
#10=CARTESIAN_POINT('',(0.,0.,0.));
#11=DIRECTION('',(0.,0.,1.));
#12=DIRECTION('',(1.,0.,0.));
#13=AXIS2_PLACEMENT_3D('',#10,#11,#12);
#14=PRODUCT('0','Klotz','',(#8));
#15=PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(#14));
#16=PRODUCT_DEFINITION_FORMATION('','',#14);
#17=PRODUCT_DEFINITION('design','',#16,#9);
#18=PRODUCT_DEFINITION_SHAPE('','',#17);
#19=AXIS2_PLACEMENT_3D('',#10,#11,#12);
#20=SHAPE_REPRESENTATION('Klotz',(#13,#19),#7);
#21=SHAPE_DEFINITION_REPRESENTATION(#18,#20);
#22=PRODUCT('1','Klotz','',(#8));
#23=PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(#22));
#24=PRODUCT_DEFINITION_FORMATION('','',#22);
#25=PRODUCT_DEFINITION('design','',#24,#9);
#26=PRODUCT_DEFINITION_SHAPE('','',#25);
#27=VERTEX_POINT('',#10);
#28=CARTESIAN_POINT('',(400.,0.,0.));
#29=VERTEX_POINT('',#28);
#30=CARTESIAN_POINT('',(400.,200.,0.));
#31=VERTEX_POINT('',#30);
#32=CARTESIAN_POINT('',(0.,200.,0.));
#33=VERTEX_POINT('',#32);
#34=CARTESIAN_POINT('',(0.,0.,300.));
#35=VERTEX_POINT('',#34);
#36=CARTESIAN_POINT('',(400.,0.,300.));
#37=VERTEX_POINT('',#36);
#38=CARTESIAN_POINT('',(400.,200.,300.));
#39=VERTEX_POINT('',#38);
#40=CARTESIAN_POINT('',(0.,200.,300.));
#41=VERTEX_POINT('',#40);
#42=VECTOR('',#12,1.);
#43=LINE('',#32,#42);
#44=EDGE_CURVE('',#33,#31,#43,.T.);
#45=ORIENTED_EDGE('',*,*,#44,.T.);
#46=DIRECTION('',(0.,-1.,0.));
#47=VECTOR('',#46,1.);
#48=LINE('',#30,#47);
#49=EDGE_CURVE('',#31,#29,#48,.T.);
#50=ORIENTED_EDGE('',*,*,#49,.T.);
#51=DIRECTION('',(-1.,0.,0.));
#52=VECTOR('',#51,1.);
#53=LINE('',#28,#52);
#54=EDGE_CURVE('',#29,#27,#53,.T.);
#55=ORIENTED_EDGE('',*,*,#54,.T.);
#56=DIRECTION('',(0.,1.,0.));
#57=VECTOR('',#56,1.);
#58=LINE('',#10,#57);
#59=EDGE_CURVE('',#27,#33,#58,.T.);
#60=ORIENTED_EDGE('',*,*,#59,.T.);
#61=EDGE_LOOP('',(#45,#50,#55,#60));
#62=FACE_OUTER_BOUND('',#61,.T.);
#63=DIRECTION('',(0.,0.,-1.));
#64=AXIS2_PLACEMENT_3D('',#32,#63,#12);
#65=PLANE('',#64);
#66=ADVANCED_FACE('',(#62),#65,.T.);
#67=VECTOR('',#12,1.);
#68=LINE('',#34,#67);
#69=EDGE_CURVE('',#35,#37,#68,.T.);
#70=ORIENTED_EDGE('',*,*,#69,.T.);
#71=VECTOR('',#56,1.);
#72=LINE('',#36,#71);
#73=EDGE_CURVE('',#37,#39,#72,.T.);
#74=ORIENTED_EDGE('',*,*,#73,.T.);
#75=VECTOR('',#51,1.);
#76=LINE('',#38,#75);
#77=EDGE_CURVE('',#39,#41,#76,.T.);
#78=ORIENTED_EDGE('',*,*,#77,.T.);
#79=VECTOR('',#46,1.);
#80=LINE('',#40,#79);
#81=EDGE_CURVE('',#41,#35,#80,.T.);
#82=ORIENTED_EDGE('',*,*,#81,.T.);
#83=EDGE_LOOP('',(#70,#74,#78,#82));
#84=FACE_OUTER_BOUND('',#83,.T.);
#85=AXIS2_PLACEMENT_3D('',#34,#11,#12);
#86=PLANE('',#85);
#87=ADVANCED_FACE('',(#84),#86,.T.);
#88=ORIENTED_EDGE('',*,*,#54,.F.);
#89=VECTOR('',#11,1.);
#90=LINE('',#28,#89);
#91=EDGE_CURVE('',#29,#37,#90,.T.);
#92=ORIENTED_EDGE('',*,*,#91,.T.);
#93=ORIENTED_EDGE('',*,*,#69,.F.);
#94=VECTOR('',#63,1.);
#95=LINE('',#34,#94);
#96=EDGE_CURVE('',#35,#27,#95,.T.);
#97=ORIENTED_EDGE('',*,*,#96,.T.);
#98=EDGE_LOOP('',(#88,#92,#93,#97));
#99=FACE_OUTER_BOUND('',#98,.T.);
#100=AXIS2_PLACEMENT_3D('',#10,#46,#12);
#101=PLANE('',#100);
#102=ADVANCED_FACE('',(#99),#101,.T.);
#103=ORIENTED_EDGE('',*,*,#49,.F.);
#104=VECTOR('',#11,1.);
#105=LINE('',#30,#104);
#106=EDGE_CURVE('',#31,#39,#105,.T.);
#107=ORIENTED_EDGE('',*,*,#106,.T.);
#108=ORIENTED_EDGE('',*,*,#73,.F.);
#109=ORIENTED_EDGE('',*,*,#91,.F.);
#110=EDGE_LOOP('',(#103,#107,#108,#109));
#111=FACE_OUTER_BOUND('',#110,.T.);
#112=AXIS2_PLACEMENT_3D('',#28,#12,#56);
#113=PLANE('',#112);
#114=ADVANCED_FACE('',(#111),#113,.T.);
#115=ORIENTED_EDGE('',*,*,#44,.F.);
#116=VECTOR('',#11,1.);
#117=LINE('',#32,#116);
#118=EDGE_CURVE('',#33,#41,#117,.T.);
#119=ORIENTED_EDGE('',*,*,#118,.T.);
#120=ORIENTED_EDGE('',*,*,#77,.F.);
#121=ORIENTED_EDGE('',*,*,#106,.F.);
#122=EDGE_LOOP('',(#115,#119,#120,#121));
#123=FACE_OUTER_BOUND('',#122,.T.);
#124=AXIS2_PLACEMENT_3D('',#30,#56,#51);
#125=PLANE('',#124);
#126=ADVANCED_FACE('',(#123),#125,.T.);
#127=ORIENTED_EDGE('',*,*,#59,.F.);
#128=ORIENTED_EDGE('',*,*,#96,.F.);
#129=ORIENTED_EDGE('',*,*,#81,.F.);
#130=ORIENTED_EDGE('',*,*,#118,.F.);
#131=EDGE_LOOP('',(#127,#128,#129,#130));
#132=FACE_OUTER_BOUND('',#131,.T.);
#133=AXIS2_PLACEMENT_3D('',#32,#51,#46);
#134=PLANE('',#133);
#135=ADVANCED_FACE('',(#132),#134,.T.);
#136=CLOSED_SHELL('',(#66,#87,#102,#114,#126,#135));
#137=MANIFOLD_SOLID_BREP('Klotz',#136);
#138=COLOUR_RGB('',0.501960784,0.250980392,0.125490196);
#139=FILL_AREA_STYLE_COLOUR('',#138);
#140=FILL_AREA_STYLE('',(#139));
#141=SURFACE_STYLE_FILL_AREA(#140);
#142=SURFACE_SIDE_STYLE('',(#141));
#143=SURFACE_STYLE_USAGE(.BOTH.,#142);
#144=PRESENTATION_STYLE_ASSIGNMENT((#143));
#145=STYLED_ITEM('color',(#144),#137);
#146=ADVANCED_BREP_SHAPE_REPRESENTATION('Klotz',(#13,#137),#7);
#147=SHAPE_DEFINITION_REPRESENTATION(#26,#146);
#148=NEXT_ASSEMBLY_USAGE_OCCURRENCE('1','Klotz','',#17,#25,$);
#149=ITEM_DEFINED_TRANSFORMATION('','',#13,#19);
#150=(REPRESENTATION_RELATIONSHIP('','',#146,#20)REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#149)SHAPE_REPRESENTATION_RELATIONSHIP());
#151=PRODUCT_DEFINITION_SHAPE('Placement','',#148);
#152=CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(#150,#151);
#153=MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(#145),#7);
ENDSEC;
END-ISO-10303-21;
`;
  async function importiere(inhalt, name) {
    await waehle('import-file', new File([inhalt], name));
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

  const GESPERRTE_ADRESSE = 'https://gesperrt.invalid';
  const fehler = [];
  window.addEventListener('error', (ereignis) => fehler.push(ereignis.message));
  window.addEventListener('unhandledrejection', (ereignis) => fehler.push(String(ereignis.reason)));
  window.addEventListener('securitypolicyviolation', (ereignis) => {
    // Zod probiert einmal, ob es Code erzeugen darf, und arbeitet sonst ohne. Die gesperrte Adresse
    // ruft der Selbsttest mit Absicht auf.
    const erwartet =
      ereignis.blockedURI === 'eval' || ereignis.blockedURI.startsWith(GESPERRTE_ADRESSE);
    if (!erwartet) fehler.push(`CSP: ${ereignis.violatedDirective}`);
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
  const AUFGABE = 'Fliesen bestellen';
  const TERMIN = 'Aufmaß vor Ort';
  /** Ein Bild von einem Pixel Größe. */
  /** Kleinste GLB-Datei mit einem eingebetteten Bild: eine Tafel von 1 x 1 m. */
  function modellMitBild() {
    const punkte = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0]);
    const bildlage = new Float32Array([0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0]);
    const teile = [punkte, bildlage, BILD].map((teil) => new Uint8Array(teil.buffer ?? teil));
    let lage = 0;
    const bufferViews = teile.map(({ length }) => {
      const sicht = { buffer: 0, byteOffset: lage, byteLength: length };
      lage += Math.ceil(length / 4) * 4;
      return sicht;
    });
    const inhalt = {
      asset: { version: '2.0' },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 }] }],
      materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } }, doubleSided: true }],
      textures: [{ source: 0 }],
      images: [{ bufferView: 2, mimeType: 'image/png' }],
      accessors: [
        {
          bufferView: 0,
          componentType: 5126,
          count: 6,
          type: 'VEC3',
          min: [0, 0, 0],
          max: [1, 1, 0],
        },
        { bufferView: 1, componentType: 5126, count: 6, type: 'VEC2' },
      ],
      bufferViews,
      buffers: [{ byteLength: lage }],
    };
    const text = JSON.stringify(inhalt);
    const json = new TextEncoder().encode(text.padEnd(Math.ceil(text.length / 4) * 4));
    const bytes = new Uint8Array(28 + json.length + lage);
    const kopf = new DataView(bytes.buffer);
    const schreibe = (ab, ...werte) =>
      werte.forEach((wert, i) => kopf.setUint32(ab + i * 4, wert, true));
    schreibe(0, 0x46546c67, 2, bytes.length, json.length, 0x4e4f534a);
    bytes.set(json, 20);
    schreibe(20 + json.length, lage, 0x004e4942);
    teile.forEach((teil, i) => bytes.set(teil, 28 + json.length + bufferViews[i].byteOffset));
    return bytes;
  }

  const BILD = Uint8Array.from(
    window.atob(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    ),
    (zeichen) => zeichen.charCodeAt(0),
  );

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
      await pruefe('Acht Panels', () =>
        bis('acht Panels', () => document.querySelectorAll('[role="tab"]').length === 8),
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
      await pruefe('Raum nach Maß im Grundriss, Plan als PDF', async () => {
        await klick('a', 'Grundriss');
        await element('[role="tab"]', 'Grundriss');
        await reiter('Eigenschaften');
        await klick('button', 'Raum');
        const feld = await bis('Maßfeld', () =>
          [...document.querySelectorAll('label')]
            .find((label) => label.textContent.startsWith('Breite x Tiefe'))
            ?.querySelector('input'),
        );
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(
          feld,
          '4200 x 3600',
        );
        feld.dispatchEvent(new Event('input', { bubbles: true }));
        await warte(100);
        taste(feld, 'Enter');
        const raum = await bis('Fläche', () => document.querySelector('[data-testid="room-size"]'));
        if (!raum.textContent.startsWith('15,12 m²')) throw new Error(raum.textContent);
        // Die Farben kommen aus dem Design. Kennt die Zeichenfläche sie nicht, bliebe sie leer.
        await warte(300);
        const flaeche = document.querySelector('[data-testid="plan-canvas"]');
        const { data } = flaeche.getContext('2d').getImageData(0, 0, flaeche.width, flaeche.height);
        const farben = new Set();
        for (let i = 0; i < data.length; i += 4)
          if (data[i + 3] === 255) farben.add(data.slice(i, i + 3).join());
        if (farben.size < 3) throw new Error(`Nur ${farben.size} Farben im Plan`);
        await rufe('ordner_setzen', { name: 'plan', mitDialog: false });
        await klick('button', 'Als PDF');
        await klick('[role="dialog"] button', 'PDF speichern');
        await bis('Dialog zu', () => !document.querySelector('[role="dialog"]'));
        await gespeichert();
      });
      await pruefe(
        'Modell zeigt den Raum, nimmt ein GLB mit Bild auf und gibt eines aus',
        async () => {
          // Ohne diese Angabe ist das Bild nach dem Anzeigen nicht mehr lesbar.
          const original = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function (art, werte) {
            return original.call(this, art, { ...werte, preserveDrawingBuffer: true });
          };
          await klick('a', 'Modell');
          await element('[role="tab"]', 'Modell');
          await reiter('Eigenschaften');
          const ansicht = await bis('3D-Ansicht', () =>
            document.querySelector('[data-testid="model-canvas"] canvas'),
          );
          await klick('button', 'Quader');
          const probe = Object.assign(document.createElement('canvas'), { width: 60, height: 40 });
          const pinsel = probe.getContext('2d');
          let farben = new Set();
          for (let i = 0; i < 40 && farben.size < 5; i += 1) {
            taste(document.querySelector('[data-testid="model-canvas"]'), 'ArrowLeft');
            await warte(50);
            pinsel.drawImage(ansicht, 0, 0, 60, 40);
            const { data } = pinsel.getImageData(0, 0, 60, 40);
            farben = new Set(
              Array.from({ length: 2400 }, (_, n) => data.slice(n * 4, n * 4 + 4).join()),
            );
            await warte(50);
          }
          if (farben.size < 5) throw new Error(`Nur ${farben.size} Farben im Modell`);
          await waehle('model-file', new File([modellMitBild()], 'Tafel.glb'));
          await bis(
            'Modell ausgewählt',
            () => document.querySelector('[data-testid="selection"] input')?.value === 'Tafel',
          );
          await rufe('ordner_setzen', { name: 'modell', mitDialog: false });
          await klick('button', 'Als GLB');
          await warte(1500);
          const fehler = [...document.querySelectorAll('[role="alert"]')].map((e) => e.textContent);
          if (fehler.join('')) throw new Error(fehler.join());
          // Open CASCADE liegt als eigene WASM-Datei bei und muss sich auch in der App laden lassen.
          await waehle('model-file', new File([QUADER_STEP], 'Klotz.step'));
          await bis(
            'STEP-Körper ausgewählt',
            () => document.querySelector('[data-testid="selection"] input')?.value === 'Klotz',
          );
          await gespeichert();
          await klick('a', 'Projekt');
          await element('[role="tab"]', 'Projektdaten');
          await reiter('Verlauf');
        },
      );
      await pruefe('Körper lässt sich aushöhlen, ein Bild wird gerechnet', async () => {
        const setze = (feld, wert) => {
          feld.value = wert;
          feld.dispatchEvent(new Event('change', { bubbles: true }));
        };
        await klick('a', 'Modell');
        await element('[role="tab"]', 'Modell');
        await reiter('Eigenschaften');
        await klick('button', 'Quader');
        await klick('summary', 'Form bearbeiten');
        const stelle = await bis('Liste der Stellen', () =>
          document.querySelector('[aria-label="Stelle"]'),
        );
        const oben = [...stelle.options].find(({ text }) => text.startsWith('Oben'));
        setze(stelle, oben.value);
        // Das Rechenwerk ist WebAssembly. Ohne passende Sicherheitsregel bliebe der Knopf gesperrt.
        await bis('Rechenwerk geladen', () =>
          [...document.querySelectorAll('button')].some(
            (knopf) => knopf.textContent === 'Ganz durch' && !knopf.disabled,
          ),
        );
        await klick('button', 'Ganz durch');
        await bis(
          'Loch im Quader',
          () => document.querySelector('[aria-label="Stelle"]')?.options.length === 11,
        );
        await reiter('Bild');
        await klick('button', 'Bild rechnen');
        await klick('button', 'So genügt es');
        for (let i = 0; i < 90 && !document.querySelector('[data-testid="photo"]'); i += 1)
          await warte(1000);
        const fehler = [...document.querySelectorAll('[role="alert"]')].map((e) => e.textContent);
        if (fehler.join('')) throw new Error(fehler.join());
        const bild = document.querySelector('[data-testid="photo"]');
        if (!bild?.naturalWidth) throw new Error('Es entstand kein Bild');
        await gespeichert();
        await klick('a', 'Projekt');
        await element('[role="tab"]', 'Projektdaten');
        await reiter('Verlauf');
      });
      await pruefe('Artikel, Kalkulation, Angebot und Moodboard', async () => {
        await klick('a', 'Projekte');
        await klick('a', 'Bibliothek');
        await klick('a', 'Artikel anlegen');
        await tippe('Name', 'Sofa Selbsttest');
        await tippe('Verkaufspreis netto in €', '1.899');
        await tippe('Breite', '1200');
        await tippe('Tiefe', '800');
        await tippe('Höhe', '800');
        await klick('form button', 'Artikel anlegen');
        await element('h2', 'Sofa Selbsttest');
        await klick('a', 'Projekte');
        await klick('a', 'Desktop Küche');
        await klick('a', 'Modell');
        await reiter('Bibliothek');
        const karte = await bis('Artikelkarte', () =>
          [...document.querySelectorAll('[data-testid="product-card"]')].find((kandidat) =>
            kandidat.textContent.includes('Sofa Selbsttest'),
          ),
        );
        [...karte.querySelectorAll('button')].find((b) => text(b) === 'Aufstellen').click();
        await gespeichert();
        await klick('a', 'Kalkulation');
        await bis('Zeile mit Preis', () =>
          document.querySelector('[data-testid="offer-lines"]')?.textContent.includes('1.899,00'),
        );
        // Nur das Sofa anbieten: Für alles andere fehlen hier Preise.
        for (const haken of document.querySelectorAll('[data-testid="offer-lines"] input')) {
          const name = haken.getAttribute('aria-label') ?? '';
          if (haken.type === 'checkbox' && haken.checked && !name.startsWith('Sofa Selbsttest')) {
            haken.click();
            await warte(100);
          }
        }
        await bis('Gesamtpreis', () =>
          document.querySelector('[data-testid="offer-total"]')?.textContent.includes('2.259,81'),
        );
        // Ohne Absender verweist die App zuerst auf dessen Angaben.
        await klick('button', 'Angebot aus der Kalkulation');
        await klick('a', 'Absender anlegen');
        await tippe('Name oder Firma', 'Studio Selbsttest');
        await klick('button', 'Speichern');
        await meldung('Neue Angebote verwenden diesen Absender.');
        window.history.back();
        await klick('button', 'Angebot aus der Kalkulation');
        await bis('Angebot', () =>
          document.querySelector('[data-testid="quote"]')?.textContent.includes('2.259,81'),
        );
        await rufe('ordner_setzen', { name: 'angebot', mitDialog: false });
        await klick('button', 'PDF speichern');
        await warte(800);
        await klick('a', 'Moodboard');
        await klick('button', 'Moodboard anlegen');
        await klick('button', 'Farbe');
        await bis('Farbfläche', () => document.querySelector('[data-testid="board-item"]'));
        await klick('button', 'Als Bild');
        await warte(1500);
        await gespeichert();
        await klick('a', 'Projekt');
      });
      await pruefe('Aufgabe, Termin und Datei im Projekt', async () => {
        // Welcher Reiter vorn liegt, merkt sich die App vom letzten Mal.
        await reiter('Aufgaben');
        await klick('button', 'Aufgabe anlegen');
        await tippe('Titel', AUFGABE);
        await klick('[role="dialog"] button', 'Aufgabe anlegen');
        await element('ul[aria-label="Aufgaben"] button', AUFGABE);
        await reiter('Termine');
        await klick('button', 'Termin anlegen');
        await tippe('Titel', TERMIN);
        await klick('[role="dialog"] button', 'Termin anlegen');
        await element('ul[aria-label="Termine"] button', TERMIN);
        await reiter('Dateien');
        await waehle('add-files', new File([BILD], 'Foto.png'), new File(['x'], 'Programm.exe'));
        await meldung('1 Datei hinzugefügt');
        await meldung('Programm.exe: Diese Art von Datei');
        await klick('button', 'Foto.png ansehen');
        await bis('Vorschau', () => document.querySelector('[role="dialog"] img')?.naturalWidth);
        await klick('[role="dialog"] button', 'Schließen');
      });
      await pruefe('Datei und Kalenderdatei gesichert', async () => {
        await rufe('ordner_setzen', { name: 'dateien', mitDialog: false });
        await klick('button', 'Foto.png sichern');
        await warte(500);
        await reiter('Termine');
        await klick('ul[aria-label="Termine"] button', TERMIN);
        await klick('button', 'Als Kalenderdatei ausgeben');
        await warte(500);
        await klick('[role="dialog"] button', 'Schließen');
      });
      // Ob die Dateien stimmen, prüft run.js.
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
      if (MAC) {
        await pruefe('Das Programmfenster nennt den Namen der App', () => {
          const kennung = navigator.userAgent.split(' ').at(-1);
          if (!/^INTERIOR-STUDIO\/\d/.test(kennung)) throw new Error(navigator.userAgent);
          return kennung;
        });
      }
      await pruefe('Nach außen sind nur die Adressen der Möbelsuche offen', async () => {
        const verstoss = new Promise((fertig) =>
          window.addEventListener('securitypolicyviolation', (ereignis) => {
            if (ereignis.blockedURI.startsWith(GESPERRTE_ADRESSE)) fertig(ereignis.originalPolicy);
          }),
        );
        const abruf = await fetch(GESPERRTE_ADRESSE).then(
          () => 'erlaubt',
          () => 'gesperrt',
        );
        if (abruf !== 'gesperrt') throw new Error('Fremde Adresse erreichbar');
        const regeln = await Promise.race([verstoss, warte(5000)]);
        if (!regeln) throw new Error('Die Inhaltssperre hat nichts gemeldet');
        const adressen = (regel) =>
          (regeln.split(';').find((teil) => teil.trim().startsWith(`${regel} `)) ?? '')
            .split(/\s+/)
            .filter((teil) => teil.startsWith('https:'))
            .sort()
            .join(' ');
        const liste = 'https://api.polyhaven.com';
        const bilder = 'https://cdn.polyhaven.com';
        const dateien = 'https://dl.polyhaven.org';
        const soll = {
          'default-src': '',
          'script-src': '',
          'connect-src': `${liste} ${bilder} ${dateien}`,
          'img-src': bilder,
          'style-src': '',
        };
        for (const [regel, erlaubt] of Object.entries(soll)) {
          const ist = adressen(regel);
          if (ist !== erlaubt) throw new Error(`${regel}: ${ist || 'keine'}`);
        }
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
      await pruefe('Aufgabe, Termin und Datei sind nach dem Neustart noch da', async () => {
        await klick('a', 'Planung');
        const aufgaben = await bis('beide Projekte', () => {
          const treffer = [...document.querySelectorAll('main li')].filter((zeile) =>
            zeile.textContent.includes(AUFGABE),
          );
          // Die importierte Kopie bringt ihre eigene Aufgabe mit. Frühere Läufe stehen davor.
          return treffer.length >= 2 && treffer;
        });
        await element('main button', TERMIN);
        aufgaben
          .findLast((zeile) => zeile.textContent.includes('Schluss'))
          .querySelector('a')
          .click();
        await reiter('Dateien');
        await klick('button', 'Foto.png ansehen');
        await bis('Vorschau', () => document.querySelector('[role="dialog"] img')?.naturalWidth);
        await klick('[role="dialog"] button', 'Schließen');
        await klick('a', 'Projekte');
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
      await pruefe('Planung des Studios', async () => {
        await klick('a', 'Planung');
        const ort = await element('select', 'Ort der Planung');
        ort.value = [...ort.options].find(({ text }) => text === 'Desktop Studio').value;
        ort.dispatchEvent(new Event('change', { bubbles: true }));
        await bis('leere Planung', () =>
          document.querySelector('main').textContent.includes('Noch keine Aufgaben und Termine'),
        );
        await klick('button', 'Aufgabe anlegen');
        await tippe('Titel', 'Gemeinsam');
        await klick('[role="dialog"] button', 'Aufgabe anlegen');
        const haken = await element('input', '„Gemeinsam“ erledigt');
        haken.click();
        await meldung('„Gemeinsam“ ist erledigt');
      });
      const abgeglichen = () =>
        bis('Im Studio', () =>
          document.querySelector('[data-testid="studio-state"]')?.textContent.includes('Im Studio'),
        );
      await pruefe('Projekt mit Datei ins Studio legen', async () => {
        await klick('a', 'Projekte');
        await klick('button', 'Projekt anlegen');
        await tippe('Titel', 'Geteilt');
        await klick('button', 'Anlegen');
        await ueberschrift('Geteilt');
        await reiter('Dateien');
        // Groß genug, um die Brücke für Inhalte zu belasten, und nicht aus lauter Nullen.
        const gross = new Uint8Array(20 * 2 ** 20).map((_, i) => (i * 31) % 251);
        await waehle('add-files', new File([BILD], 'Foto.png'), new File([gross], 'Plan.pdf'));
        await element('button', 'Plan.pdf sichern');
        const beginn = performance.now();
        await klick('button', 'Ins Studio legen …');
        await klick('[role="dialog"] button', 'Ins Studio legen');
        await meldung('„Geteilt“ liegt jetzt in');
        await abgeglichen();
        return `${Math.round(performance.now() - beginn)} ms mit 20 MB`;
      });
      await pruefe('Vom Gerät entfernen und aus dem Studio wieder laden', async () => {
        await klick('a', 'Projekte');
        taste(await element('button', 'Aktionen für Geteilt'), 'Enter');
        await klick('[role="menuitem"]', 'Von diesem Gerät entfernen …');
        await klick('[role="alertdialog"] button', 'Entfernen');
        await meldung('wurde von diesem Gerät entfernt');
        await bis('nur im Studio', () =>
          document.querySelector('tbody').textContent.includes('noch nicht auf diesem Gerät'),
        );
        const beginn = performance.now();
        await klick('a', 'Geteilt');
        await ueberschrift('Geteilt');
        await abgeglichen();
        const dauer = Math.round(performance.now() - beginn);
        await reiter('Dateien');
        await klick('button', 'Foto.png ansehen');
        await bis('Bild', () => document.querySelector('[role="dialog"] img')?.naturalWidth === 1);
        await klick('[role="dialog"] button', 'Schließen');
        await element('button', 'Plan.pdf sichern');
        return `${dauer} ms`;
      });
      await pruefe('Änderung kommt von selbst ins Studio', async () => {
        taste(await tippe('Titel', 'Geteilt und geändert'), 'Enter');
        await gespeichert();
        // Der Abgleich folgt von allein einige Sekunden nach dem Speichern.
        await warte(7000);
        const { text: me } = await rufe('server_request', {
          method: 'GET',
          path: 'me',
          body: null,
        });
        const { orgId } = JSON.parse(me).memberships[0];
        const { text: liste } = await rufe('server_request', {
          method: 'GET',
          path: `orgs/${orgId}/projects`,
          body: null,
        });
        if (!liste.includes('Geteilt und geändert')) throw new Error('Nicht angekommen');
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
