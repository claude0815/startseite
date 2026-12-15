#!/usr/bin/env node
// Baut die Startseite nach dist/. Keine Abhängigkeiten, nur Node.js (ab Version 22).
//
//   node scripts/build.mjs                    Vorschau mit erfundenen Beispieldaten (lokal, Pull Requests)
//   node scripts/build.mjs --veroeffentlichen  echte Angaben aus den Umgebungsvariablen (nur im Workflow auf main)
//
// Beim Veröffentlichen bricht das Skript ab, wenn ein Secret fehlt, ein Platzhalter übrig bleibt
// oder die E-Mail-Adresse in irgendeiner Form lesbar in dist/ steht. Es gibt dabei nie Werte aus.

import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BEISPIELDATEN,
  BuildFehler,
  ersetze,
  findeAdresse,
  findeEmailMuster,
  findeFremdeQuellen,
  findePlatzhalter,
  htmlOhneNoindex,
  impressumAusUmgebung,
  maskiere,
  pruefeProjekte,
  roh,
  umschreibung,
  verschluessele,
} from './lib.mjs';

const WURZEL = join(dirname(fileURLToPath(import.meta.url)), '..');
const QUELLE = join(WURZEL, 'src');
const ZIEL = join(WURZEL, 'dist');

const SEITENNAME = 'Kleine Sammlung von Lernwerkzeugen';
const BEGRUESSUNG =
  'Kleine Web-Anwendungen und Webseiten, zu Lernzwecken gebaut. Ohne kommerzielle Absicht, aber mithilfe ' +
  'generativer Machine-Learning-Systeme entwickelt. Alle laufen direkt im Browser, speichern Daten nur auf dem ' +
  'eigenen Gerät und werden über GitHub Pages ausgeliefert, ohne Anfragen an andere Server.';

const lies = (pfad) => readFile(join(QUELLE, pfad), 'utf8');

async function alleDateien(ordner, basis = ordner) {
  const liste = [];
  for (const eintrag of await readdir(ordner, { withFileTypes: true })) {
    const pfad = join(ordner, eintrag.name);
    if (eintrag.isDirectory()) liste.push(...(await alleDateien(pfad, basis)));
    else liste.push({ pfad: relative(basis, pfad), inhalt: await readFile(pfad, 'utf8') });
  }
  return liste;
}

function projektliste(projekte, konto) {
  const sichtbar = projekte.filter((p) => p.sichtbar);
  if (!sichtbar.length) {
    return '    <p class="leer leise">Die Projekte ziehen gerade um und erscheinen hier in Kürze.</p>';
  }
  const eintraege = sichtbar.map((p) => {
    const marken = [`<span class="marke">${p.typ === 'App' ? 'App' : 'Seite'}</span>`];
    if (p.offline) marken.push('<span class="marke">auch offline</span>');
    return [
      '      <li class="projekt">',
      `        <h2><a href="${maskiere(p.url)}">${maskiere(p.titel)}</a></h2>`,
      `        <p>${maskiere(p.beschreibung)}</p>`,
      `        <p class="merkmale">${marken.join(' ')}<a href="https://github.com/${maskiere(konto)}/${maskiere(p.repo)}">Quellcode</a></p>`,
      '      </li>',
    ].join('\n');
  });
  return `    <ul class="projekte">\n${eintraege.join('\n')}\n    </ul>`;
}

function subdomainliste(projekte) {
  const zeilen = projekte.map((p) => `      <li>${maskiere(new URL(p.url).hostname)} (${maskiere(p.titel)})</li>`);
  return `    <ul>\n${zeilen.join('\n')}\n    </ul>`;
}

function datenschutzProjekte(projekte) {
  return projekte
    .map((p) => {
      const punkte = p.datenschutz.map((satz) => `      <li>${maskiere(satz)}</li>`).join('\n');
      return `    <h3>${maskiere(p.titel)} <span class="leise">(${maskiere(new URL(p.url).hostname)})</span></h3>\n    <ul>\n${punkte}\n    </ul>`;
    })
    .join('\n');
}

export async function baue({ veroeffentlichen = false, umgebung = process.env, ziel = ZIEL } = {}) {
  const daten = JSON.parse(await readFile(join(WURZEL, 'projekte.json'), 'utf8'));
  const fehler = pruefeProjekte(daten);
  if (fehler.length) throw new BuildFehler(`projekte.json ist fehlerhaft:\n  - ${fehler.join('\n  - ')}`);

  const impressum = veroeffentlichen ? impressumAusUmgebung(umgebung) : { ...BEISPIELDATEN };
  const { domain, github_konto: konto, projekte } = daten;

  const rahmen = await lies('rahmen.html');
  const stil = (await lies('stil.css')).trim();

  const seiten = [
    { quelle: 'seiten/start.html', ziel: 'index.html', titel: SEITENNAME, basis: '' },
    { quelle: 'seiten/impressum.html', ziel: 'impressum/index.html', titel: 'Impressum', basis: '../', skript: 'kontakt.js' },
    { quelle: 'seiten/datenschutz.html', ziel: 'datenschutz/index.html', titel: 'Datenschutzhinweis', basis: '../' },
    // 404.html wird unter beliebigen Pfaden ausgeliefert, deshalb mit absoluten Adressen.
    { quelle: 'seiten/404.html', ziel: '404.html', titel: 'Seite nicht gefunden', basis: `https://${domain}/` },
  ];

  const vorschau = veroeffentlichen
    ? ''
    : '    <p class="hinweis" role="note"><strong>Vorschau:</strong> Name, Anschrift und E-Mail-Adresse auf dieser Seite sind erfunden. Die echten Angaben kommen erst beim Veröffentlichen aus den GitHub-Secrets.</p>';

  const werte = {
    SEITENNAME,
    BEGRUESSUNG,
    DOMAIN: domain,
    PROJEKTLISTE: roh(projektliste(projekte, konto)),
    SUBDOMAINLISTE: roh(subdomainliste(projekte)),
    DATENSCHUTZ_PROJEKTE: roh(datenschutzProjekte(projekte)),
    VORSCHAU_HINWEIS: roh(vorschau),
    IMPRESSUM_NAME: impressum.IMPRESSUM_NAME,
    IMPRESSUM_STRASSE: roh(impressum.IMPRESSUM_STRASSE.split('\n').map(maskiere).join('<br>\n      ')),
    IMPRESSUM_ORT: impressum.IMPRESSUM_ORT,
    EMAIL_UMSCHREIBUNG: umschreibung(impressum.IMPRESSUM_EMAIL),
  };

  await rm(ziel, { recursive: true, force: true });
  try {
    for (const seite of seiten) {
      const inhalt = ersetze(await lies(seite.quelle), { ...werte, BASIS: seite.basis });
      const skript = seite.skript ? roh(`  <script src="${seite.skript}" defer></script>`) : '';
      // Auf der Startseite steht der Name schon als Überschrift, dort entfällt die Kopfzeile.
      const kopf = seite.ziel === 'index.html'
        ? ''
        : `  <header class="kopf">\n    <a class="name" href="${maskiere(seite.basis)}">${maskiere(SEITENNAME)}</a>\n  </header>\n`;
      const html = ersetze(rahmen, {
        KOPF: roh(kopf),
        TITEL: seite.titel,
        BASIS: seite.basis,
        STIL: roh(stil),
        INHALT: roh(inhalt),
        SKRIPT: skript,
      });
      await mkdir(dirname(join(ziel, seite.ziel)), { recursive: true });
      await writeFile(join(ziel, seite.ziel), html);
    }

    // Das Geheimnis steht im Skript, die verschlüsselten Daten in k.json. Das Skript lädt k.json erst
    // nach der ersten echten Eingabe.
    const { geheimnis, daten: kontaktDaten } = verschluessele(impressum.IMPRESSUM_EMAIL);
    const kontakt = ersetze(await lies('impressum/kontakt.js'), { KONTAKT_GEHEIMNIS: roh(geheimnis) });
    await writeFile(join(ziel, 'impressum/kontakt.js'), kontakt);
    await writeFile(join(ziel, 'impressum/k.json'), `${JSON.stringify(kontaktDaten)}\n`);
    await writeFile(join(ziel, 'robots.txt'), await lies('robots.txt'));
    await writeFile(join(ziel, 'favicon.svg'), await lies('favicon.svg'));

    await pruefeErgebnis(ziel, impressum, [domain, `www.${domain}`]);
  } catch (fehler) {
    // Nichts Halbfertiges liegen lassen, das versehentlich hochgeladen werden könnte.
    await rm(ziel, { recursive: true, force: true });
    throw fehler;
  }
}

async function pruefeErgebnis(ziel, impressum, erlaubteHosts) {
  const dateien = await alleDateien(ziel);
  const probleme = [];

  for (const pfad of findePlatzhalter(dateien)) probleme.push(`${pfad}: Platzhalter {{…}} übrig geblieben`);
  for (const pfad of htmlOhneNoindex(dateien)) probleme.push(`${pfad}: <meta name="robots" content="noindex, nofollow"> fehlt`);
  for (const pfad of findeFremdeQuellen(dateien, erlaubteHosts)) probleme.push(`${pfad}: bindet etwas von einem fremden Server ein`);
  for (const { pfad, art } of findeAdresse(dateien, impressum.IMPRESSUM_EMAIL)) {
    probleme.push(`${pfad}: E-Mail-Adresse lesbar gefunden (${art})`);
  }
  for (const { pfad, art } of findeEmailMuster(dateien)) probleme.push(`${pfad}: verbotenes Muster gefunden (${art})`);

  // Name und Anschrift gehören nur ins Impressum.
  for (const name of ['IMPRESSUM_NAME', 'IMPRESSUM_STRASSE']) {
    for (const zeile of impressum[name].split('\n')) {
      const wert = maskiere(zeile).toLowerCase();
      for (const { pfad, inhalt } of dateien) {
        if (pfad !== join('impressum', 'index.html') && inhalt.toLowerCase().includes(wert)) {
          probleme.push(`${pfad}: Wert von ${name} steht außerhalb des Impressums`);
        }
      }
    }
  }

  if (probleme.length) {
    throw new BuildFehler(`Prüfung von dist/ fehlgeschlagen:\n  - ${probleme.join('\n  - ')}`);
  }
  return dateien.length;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const veroeffentlichen = process.argv.includes('--veroeffentlichen');
  try {
    await baue({ veroeffentlichen });
    console.log(veroeffentlichen ? 'dist/ gebaut (mit den Angaben aus den Secrets) und geprüft.' : 'dist/ gebaut (Vorschau mit Beispieldaten) und geprüft.');
  } catch (fehler) {
    // Beim Veröffentlichen nur eigene, geprüfte Meldungen ausgeben. Andere Fehler könnten Werte enthalten.
    if (fehler instanceof BuildFehler) console.error(`Abbruch: ${fehler.message}`);
    else if (!veroeffentlichen) console.error('Abbruch:', fehler);
    else console.error(`Abbruch: unerwarteter Fehler (${fehler?.name ?? 'unbekannt'}).`);
    process.exitCode = 1;
  }
}
