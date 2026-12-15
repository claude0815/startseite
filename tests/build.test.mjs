// Tests für scripts/lib.mjs und scripts/build.mjs. Start: npm test (node --test)
// Alle Angaben hier sind erfunden.

import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { baue } from '../scripts/build.mjs';
import {
  BuildFehler,
  entschluessele,
  ersetze,
  fehlendeSecrets,
  findeAdresse,
  findeEmailMuster,
  findeFremdeQuellen,
  findePlatzhalter,
  htmlOhneNoindex,
  impressumAusUmgebung,
  ITERATIONEN,
  maskiere,
  pruefeProjekte,
  roh,
  umschreibung,
  UMSCHREIBUNG_MUSTER,
  verschluessele,
} from '../scripts/lib.mjs';

const TEST = {
  IMPRESSUM_NAME: 'Testine Erfunden-Müller',
  IMPRESSUM_STRASSE: 'Ausgedachte Allee 7b',
  IMPRESSUM_ORT: '99999 Nirgendwo',
  IMPRESSUM_EMAIL: 'post.fach+web@erfunden-test.example',
};

const ordner = [];
async function neuerOrdner() {
  const o = await mkdtemp(join(tmpdir(), 'startseite-test-'));
  ordner.push(o);
  return join(o, 'dist');
}
after(async () => {
  for (const o of ordner) await rm(o, { recursive: true, force: true });
});

describe('ersetze und maskiere', () => {
  it('maskiert Zeichenketten, aber keine roh()-Werte', () => {
    assert.equal(ersetze('<p>{{A}}</p>{{B}}', { A: '<b>&"\'', B: roh('<i>x</i>') }), '<p>&lt;b&gt;&amp;&quot;&#39;</p><i>x</i>');
  });
  it('ersetzt in einem Durchgang und lässt unbekannte Platzhalter stehen', () => {
    assert.equal(ersetze('{{A}} {{C}}', { A: '{{B}}', B: 'nein' }), '{{B}} {{C}}');
  });
  it('maskiere wandelt alle fünf Sonderzeichen um', () => {
    assert.equal(maskiere(`<>&"'`), '&lt;&gt;&amp;&quot;&#39;');
  });
});

describe('Secrets', () => {
  it('meldet fehlende und leere Secrets nur mit Namen', () => {
    assert.deepEqual(fehlendeSecrets({ IMPRESSUM_NAME: 'x', IMPRESSUM_ORT: '  ' }), ['IMPRESSUM_STRASSE', 'IMPRESSUM_ORT', 'IMPRESSUM_EMAIL']);
    assert.throws(() => impressumAusUmgebung({ IMPRESSUM_NAME: TEST.IMPRESSUM_NAME }), (f) => {
      assert.ok(f instanceof BuildFehler);
      assert.match(f.message, /IMPRESSUM_STRASSE/);
      assert.ok(!f.message.includes(TEST.IMPRESSUM_NAME));
      return true;
    });
  });
  it('lehnt eine ungültige E-Mail-Adresse ab, ohne sie zu nennen', () => {
    assert.throws(() => impressumAusUmgebung({ ...TEST, IMPRESSUM_EMAIL: 'kein-at-zeichen' }), (f) => !f.message.includes('kein-at-zeichen'));
  });
  it('lehnt ein Postfach ab', () => {
    assert.throws(() => impressumAusUmgebung({ ...TEST, IMPRESSUM_STRASSE: 'Postfach 12 34' }), /Postfach/);
  });
  it('lehnt Zeilenumbrüche ab, außer einer Zusatzzeile bei der Straße', () => {
    assert.throws(() => impressumAusUmgebung({ ...TEST, IMPRESSUM_NAME: 'A\nB' }), /IMPRESSUM_NAME/);
    assert.throws(() => impressumAusUmgebung({ ...TEST, IMPRESSUM_ORT: '99999\nNirgendwo' }), /IMPRESSUM_ORT/);
    const werte = impressumAusUmgebung({ ...TEST, IMPRESSUM_STRASSE: ' c/o Erfundene Agentur \r\n\r\n Ausgedachte Allee 7b \n' });
    assert.equal(werte.IMPRESSUM_STRASSE, 'c/o Erfundene Agentur\nAusgedachte Allee 7b');
    assert.throws(() => impressumAusUmgebung({ ...TEST, IMPRESSUM_STRASSE: 'a\nb\nc' }), /mehr als zwei Zeilen/);
  });
});

describe('E-Mail-Schutz', () => {
  it('umschreibt die Adresse lesbar', () => {
    const text = umschreibung('vor.name@sub.beispiel.de');
    assert.equal(text, '„vor.name“ und „sub.beispiel.de“, dazwischen das Zeichen @');
    assert.ok(UMSCHREIBUNG_MUSTER.test(text));
    assert.deepEqual(findeEmailMuster([{ pfad: 'x', inhalt: `<span>${text}</span>` }]), []);
    assert.deepEqual(findeAdresse([{ pfad: 'x', inhalt: `<span>${text}</span>` }], 'vor.name@sub.beispiel.de'), []);
  });
  it('findet leicht auflösbare Umschreibungen', () => {
    const e = 'vor.name@sub.beispiel.de';
    for (const inhalt of [
      'vor (punkt) name (at) sub (punkt) beispiel (punkt) de',
      'vor.name [at] sub.beispiel [dot] de',
      'Vor.Name AT sub DOT beispiel DOT de',
      'vor.name(at)sub.beispiel.de',
      'vor.name<span>@</span>sub.beispiel.de',
    ]) {
      assert.ok(findeAdresse([{ pfad: 'x', inhalt }], e).some((f) => f.art === 'leicht auflösbare Umschreibung'), inhalt);
    }
  });
  it('verschlüsselt umkehrbar und jedes Mal anders', () => {
    const a = verschluessele(TEST.IMPRESSUM_EMAIL, { iterationen: 1000 });
    const b = verschluessele(TEST.IMPRESSUM_EMAIL, { iterationen: 1000 });
    assert.equal(entschluessele(a), TEST.IMPRESSUM_EMAIL);
    assert.equal(entschluessele(b), TEST.IMPRESSUM_EMAIL);
    assert.notEqual(a.geheimnis, b.geheimnis);
    assert.notEqual(a.daten.s, b.daten.s);
    assert.ok(a.daten.t.length >= 3 && a.daten.t.length <= 4);
  });
  it('nutzt standardmäßig die volle Rundenzahl', () => {
    assert.ok(ITERATIONEN >= 1_000_000);
    const d = verschluessele(TEST.IMPRESSUM_EMAIL);
    assert.equal(d.daten.n, ITERATIONEN);
    assert.equal(entschluessele(d), TEST.IMPRESSUM_EMAIL);
  });
  it('ein falsches Geheimnis entschlüsselt nicht', () => {
    const d = verschluessele(TEST.IMPRESSUM_EMAIL, { iterationen: 1000 });
    assert.throws(() => entschluessele({ ...d, geheimnis: '00'.repeat(16) }));
  });
  it('die verschlüsselten Daten enthalten die Adresse in keiner bekannten Form', () => {
    for (let i = 0; i < 50; i++) {
      const json = JSON.stringify(verschluessele(TEST.IMPRESSUM_EMAIL, { iterationen: 1000 }));
      assert.deepEqual(findeAdresse([{ pfad: 'k.json', inhalt: json }], TEST.IMPRESSUM_EMAIL), []);
      assert.deepEqual(findeEmailMuster([{ pfad: 'k.json', inhalt: json }]), []);
    }
  });
  it('findet die Adresse im Klartext, rückwärts, kodiert und als Base64 an jeder Stelle', () => {
    const e = TEST.IMPRESSUM_EMAIL;
    const proben = {
      Klartext: `<p>${e.toUpperCase()}</p>`,
      'Klartext rückwärts': [...e].reverse().join(''),
      'URL-kodiert': `href="?a=${encodeURIComponent(e)}"`,
      'HTML-Entität': e.replace('@', '&#64;'),
      Hex: Buffer.from(e).toString('hex'),
    };
    for (const [art, inhalt] of Object.entries(proben)) {
      assert.ok(findeAdresse([{ pfad: 'x', inhalt }], e).some((f) => f.art === art), art);
    }
    for (const vorne of ['', 'a', 'ab', 'abc', 'mailto:']) {
      const inhalt = `var x = "${Buffer.from(vorne + e + 'xyz').toString('base64')}";`;
      assert.ok(findeAdresse([{ pfad: 'x', inhalt }], e).some((f) => f.art === 'Base64'), `Base64 mit „${vorne}“ davor`);
      const url = Buffer.from(vorne + e).toString('base64url');
      assert.ok(findeAdresse([{ pfad: 'x', inhalt: url }], e).some((f) => f.art === 'Base64'), `base64url mit „${vorne}“ davor`);
    }
  });
  it('findet mailto: und jede Adresse, auch fremde', () => {
    assert.equal(findeEmailMuster([{ pfad: 'a', inhalt: 'MAILTO:x' }])[0].art, 'mailto:');
    assert.equal(findeEmailMuster([{ pfad: 'a', inhalt: 'schreib an jemand@irgendwo.org' }])[0].art, 'E-Mail-Adresse');
    assert.deepEqual(findeEmailMuster([{ pfad: 'a', inhalt: '@media (prefers-color-scheme: dark) {}' }]), []);
  });
});

describe('Prüfungen von dist/', () => {
  it('findet übrig gebliebene Platzhalter', () => {
    assert.deepEqual(findePlatzhalter([{ pfad: 'a', inhalt: 'x {{IMPRESSUM_NAME}}' }, { pfad: 'b', inhalt: 'x { y }' }]), ['a']);
  });
  it('findet HTML ohne noindex', () => {
    const mit = '<meta name="robots" content="noindex, nofollow">';
    assert.deepEqual(htmlOhneNoindex([{ pfad: 'a.html', inhalt: mit }, { pfad: 'b.html', inhalt: '<p>' }, { pfad: 'c.txt', inhalt: '' }]), ['b.html']);
  });
  it('findet fremde Einbindungen, erlaubt aber Links und die eigene Domain', () => {
    const erlaubt = ['beispiel.de'];
    const pruefe = (inhalt) => findeFremdeQuellen([{ pfad: 'x', inhalt }], erlaubt).length > 0;
    assert.ok(pruefe('<script src="https://cdn.example.com/a.js"></script>'));
    assert.ok(pruefe('<link rel="stylesheet" href="//fonts.example.com/x.css">'));
    assert.ok(pruefe('<img srcset="a.png 1x, https://bilder.example.com/b.png 2x">'));
    assert.ok(pruefe('body { background: url("https://bilder.example.com/x.png") }'));
    assert.ok(pruefe('@import "https://fonts.example.com/x.css";'));
    assert.ok(!pruefe('<a href="https://github.com/x">Quellcode</a>'));
    assert.ok(!pruefe('<link rel="icon" href="https://beispiel.de/favicon.svg">'));
    assert.ok(!pruefe('<script src="kontakt.js" defer></script><img src="/a.png">'));
  });
});

describe('projekte.json', () => {
  const gut = {
    domain: 'beispiel.de',
    github_konto: 'konto',
    projekte: [{ titel: 'T', beschreibung: 'B', url: 'https://quiz.beispiel.de/', repo: 'r', typ: 'App', offline: true, sichtbar: false, datenschutz: ['Speichert nichts auf Ihrem Gerät.'] }],
  };
  it('akzeptiert einen gültigen Eintrag', () => {
    assert.deepEqual(pruefeProjekte(gut), []);
  });
  it('meldet fehlende Felder und falsche Adressen', () => {
    const schlecht = structuredClone(gut);
    Object.assign(schlecht.projekte[0], { url: 'http://beispiel.de/quiz/', typ: 'Spiel', sichtbar: 'ja', datenschutz: [] });
    delete schlecht.projekte[0].titel;
    const fehler = pruefeProjekte(schlecht).join('\n');
    for (const teil of ['titel', 'typ', 'sichtbar', 'datenschutz', 'url']) assert.match(fehler, new RegExp(teil));
  });
  it('meldet doppelte Subdomains', () => {
    const doppelt = structuredClone(gut);
    doppelt.projekte.push(structuredClone(gut.projekte[0]));
    assert.match(pruefeProjekte(doppelt).join(), /doppelt/);
  });
  it('die echte projekte.json ist gültig', async () => {
    const daten = JSON.parse(await readFile(new URL('../projekte.json', import.meta.url), 'utf8'));
    assert.deepEqual(pruefeProjekte(daten), []);
  });
});

describe('Build', () => {
  it('Vorschau: baut alle Seiten mit Beispieldaten und Hinweis', async () => {
    const ziel = await neuerOrdner();
    await baue({ ziel });
    for (const datei of ['index.html', 'impressum/index.html', 'impressum/kontakt.js', 'impressum/k.json', 'datenschutz/index.html', '404.html', 'robots.txt', 'favicon.svg']) {
      await stat(join(ziel, datei));
    }
    const impressum = await readFile(join(ziel, 'impressum/index.html'), 'utf8');
    assert.match(impressum, /Erika Beispiel/);
    assert.match(impressum, /Vorschau:/);
    for (const datei of ['index.html', 'impressum/index.html', 'datenschutz/index.html', '404.html']) {
      const html = await readFile(join(ziel, datei), 'utf8');
      assert.match(html, /impressum\/">Impressum<\/a>/, `${datei}: Link Impressum`);
      assert.match(html, /datenschutz\/">Datenschutz<\/a>/, `${datei}: Link Datenschutz`);
    }
  });

  it('Veröffentlichen ohne Secrets: Abbruch, nichts in dist/', async () => {
    const ziel = await neuerOrdner();
    await assert.rejects(baue({ ziel, veroeffentlichen: true, umgebung: {} }), /IMPRESSUM_NAME, IMPRESSUM_STRASSE, IMPRESSUM_ORT, IMPRESSUM_EMAIL/);
    await assert.rejects(stat(ziel));
  });

  it('Veröffentlichen mit c/o-Zeile: zwei Zeilen, beide maskiert', async () => {
    const ziel = await neuerOrdner();
    await baue({ ziel, veroeffentlichen: true, umgebung: { ...TEST, IMPRESSUM_STRASSE: 'c/o Erfunden & Partner\nAusgedachte Allee 7b' } });
    const impressum = await readFile(join(ziel, 'impressum/index.html'), 'utf8');
    assert.match(impressum, /c\/o Erfunden &amp; Partner<br>\s*Ausgedachte Allee 7b<br>\s*99999 Nirgendwo/);
  });
  it('Veröffentlichen mit Secrets: echte Angaben nur im Impressum, Adresse nur verschlüsselt', async () => {
    const ziel = await neuerOrdner();
    await baue({ ziel, veroeffentlichen: true, umgebung: TEST });
    const impressum = await readFile(join(ziel, 'impressum/index.html'), 'utf8');
    assert.ok(impressum.includes(maskiere(TEST.IMPRESSUM_NAME)));
    assert.ok(impressum.includes(maskiere(TEST.IMPRESSUM_STRASSE)));
    assert.ok(impressum.includes(umschreibung(TEST.IMPRESSUM_EMAIL)));
    assert.ok(!impressum.includes('Vorschau:'));
    assert.ok(!impressum.includes('Erika Beispiel'));
    const js = await readFile(join(ziel, 'impressum/kontakt.js'), 'utf8');
    const geheimnis = js.match(/var GEHEIMNIS = '([0-9a-f]{32})';/)[1];
    const daten = JSON.parse(await readFile(join(ziel, 'impressum/k.json'), 'utf8'));
    assert.equal(entschluessele({ geheimnis, daten }), TEST.IMPRESSUM_EMAIL);
    const start = await readFile(join(ziel, 'index.html'), 'utf8');
    assert.ok(!start.includes(maskiere(TEST.IMPRESSUM_NAME)));
  });

  it('Veröffentlichen: ein Wert mit Platzhalter führt zum Abbruch', async () => {
    const ziel = await neuerOrdner();
    await assert.rejects(baue({ ziel, veroeffentlichen: true, umgebung: { ...TEST, IMPRESSUM_ORT: '{{IMPRESSUM_ORT}}' } }), /Platzhalter/);
    await assert.rejects(stat(ziel));
  });

  it('Veröffentlichen: ein Name, der woanders auf den Seiten steht, führt zum Abbruch', async () => {
    const ziel = await neuerOrdner();
    await assert.rejects(baue({ ziel, veroeffentlichen: true, umgebung: { ...TEST, IMPRESSUM_NAME: 'Datenschutz' } }), /IMPRESSUM_NAME steht außerhalb/);
  });
});

describe('robots.txt', async () => {
  const { robotsErlaubt, SUCHMASCHINEN, KI_CRAWLER } = await import('../scripts/lib.mjs');
  it('die eigene robots.txt lässt Suchmaschinen zu und sperrt KI-Crawler aus', async () => {
    const text = await readFile(new URL('../src/robots.txt', import.meta.url), 'utf8');
    for (const agent of SUCHMASCHINEN) assert.ok(robotsErlaubt(text, agent, '/'), agent);
    for (const agent of [...KI_CRAWLER, '__usage_ai-training']) assert.ok(!robotsErlaubt(text, agent, '/'), agent);
  });
  it('erkennt ein Aussperren aller Crawler', () => {
    assert.ok(!robotsErlaubt('User-agent: *\nDisallow: /', 'Googlebot'));
    assert.ok(!robotsErlaubt('User-agent: *\nDisallow: /*', 'Bingbot'));
    assert.ok(robotsErlaubt('User-agent: *\nDisallow:', 'Bingbot'));
    assert.ok(robotsErlaubt('User-agent: *\nDisallow: /\nAllow: /', 'Bingbot'));
    assert.ok(robotsErlaubt('User-agent: Googlebot\nAllow: /\n\nUser-agent: *\nDisallow: /', 'Googlebot'));
    assert.ok(!robotsErlaubt('User-agent: Googlebot\nAllow: /\n\nUser-agent: *\nDisallow: /', 'Bingbot'));
    assert.ok(robotsErlaubt('User-agent: *\nDisallow: /privat$', 'Bingbot', '/'));
  });
});
