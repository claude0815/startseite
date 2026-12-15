#!/usr/bin/env node
// Prüft die veröffentlichten Seiten (Abschnitt 10 der Anforderungen).
//
//   node scripts/pruefe-seiten.mjs              Startseite und alle Projekte mit "sichtbar": true
//   node scripts/pruefe-seiten.mjs --alle       auch Projekte mit "sichtbar": false
//   node scripts/pruefe-seiten.mjs --nur quiz   nur die genannte Subdomain (mehrfach möglich; "start" = Startseite)
//   node scripts/pruefe-seiten.mjs --lokal      dist/ über einen lokalen Server, nur die Startseite
//
// Braucht Playwright mit Chromium, weil mehrere Projekte Teile der Seite per JavaScript erzeugen:
//   npm install --no-save playwright && npx playwright install chromium
// Hinter einem Proxy außerdem: NODE_USE_ENV_PROXY=1 (Node ab 22.21).
//
// Das Skript gibt Inhalte des Impressums nie aus und macht keine Screenshots.

import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KI_CRAWLER, robotsErlaubt, SUCHMASCHINEN, UMSCHREIBUNG_MUSTER } from './lib.mjs';
import { starteServer } from './vorschau.mjs';

const WURZEL = join(dirname(fileURLToPath(import.meta.url)), '..');
const argumente = process.argv.slice(2);
const LOKAL = argumente.includes('--lokal');
const ALLE = argumente.includes('--alle');
const NUR = argumente.flatMap((a, i) => (a === '--nur' && argumente[i + 1] ? [argumente[i + 1]] : []));

const NOINDEX = /<meta\s+name=["']robots["']\s+content=["']noindex,\s*nofollow["']\s*\/?>/i;
const PLATZHALTER = /\{\{[^{}]*\}\}/;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;

let fehlerAnzahl = 0;
let warnAnzahl = 0;
const ok = (text) => console.log(`  ✔ ${text}`);
const fehler = (text) => {
  fehlerAnzahl++;
  console.log(`  ✘ ${text}`);
};
const warnung = (text) => {
  warnAnzahl++;
  console.log(`  ! ${text}`);
};

function ladePlaywright() {
  try {
    return createRequire(import.meta.url)('playwright');
  } catch {
    console.error('Playwright fehlt. Einmalig installieren mit:\n  npm install --no-save playwright && npx playwright install chromium');
    process.exit(2);
  }
}

async function hole(url, optionen = {}) {
  try {
    const antwort = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000), ...optionen });
    const text = optionen.method === 'HEAD' ? '' : await antwort.text();
    return { status: antwort.status, ort: antwort.headers.get('location'), text };
  } catch (f) {
    return { status: 0, grund: f?.cause?.code ?? f?.name ?? 'unbekannt', text: '' };
  }
}

/** Prüfungen ohne Browser: HTTPS, Weiterleitungen, noindex, robots.txt. */
async function pruefeOhneBrowser(ziel) {
  const basis = new URL(ziel.url);

  const start = await hole(ziel.url);
  if (start.status === 200) ok(LOKAL ? 'erreichbar' : 'erreichbar über HTTPS');
  else fehler(`nicht erreichbar (${start.status || start.grund})`);

  if (!LOKAL) {
    const http = await hole(`http://${basis.host}/`);
    if ([301, 308].includes(http.status) && http.ort?.startsWith(`https://${basis.host}/`)) ok('http:// leitet auf https:// weiter');
    else if (http.status === 0) warnung(`http:// ließ sich hier nicht prüfen (${http.grund})`);
    else fehler('http:// leitet nicht auf https:// weiter („Enforce HTTPS“ in Settings → Pages einschalten)');

    const alt = `https://${ziel.konto}.github.io/${ziel.repo}/`;
    const umzug = await hole(alt);
    if ([301, 302, 307, 308].includes(umzug.status) && umzug.ort && new URL(umzug.ort, alt).host === basis.host) {
      ok(`alte Adresse ${ziel.konto}.github.io/${ziel.repo}/ leitet weiter`);
    } else if (umzug.status === 0) warnung(`alte Adresse ließ sich hier nicht prüfen (${umzug.grund})`);
    else fehler(`alte Adresse ${ziel.konto}.github.io/${ziel.repo}/ leitet nicht weiter (Status ${umzug.status})`);
  }

  if (NOINDEX.test(start.text)) ok('noindex im ausgelieferten HTML');
  else fehler('noindex fehlt im ausgelieferten HTML');
  if (PLATZHALTER.test(start.text)) fehler('Platzhalter {{…}} im ausgelieferten HTML');

  const robots = await hole(new URL('/robots.txt', basis).href);
  if (robots.status !== 200) {
    fehler(`robots.txt fehlt (Status ${robots.status || robots.grund})`);
  } else {
    const gesperrt = SUCHMASCHINEN.filter((agent) => !robotsErlaubt(robots.text, agent, '/'));
    if (gesperrt.length) fehler(`robots.txt sperrt Suchmaschinen aus: ${gesperrt.join(', ')}`);
    else ok('robots.txt lässt Suchmaschinen zu');
    const offen = KI_CRAWLER.filter((agent) => robotsErlaubt(robots.text, agent, '/'));
    if (offen.length) warnung(`robots.txt sperrt diese KI-Crawler nicht aus: ${offen.join(', ')}`);
    else ok('robots.txt sperrt die bekannten KI-Crawler aus');
  }
}

/** Prüfungen im Browser: Links auf Impressum und Datenschutz, fremde Server, Platzhalter. */
async function pruefeImBrowser(browser, ziel, rechtlich, eigeneHosts) {
  const kontext = await browser.newContext({ serviceWorkers: 'allow' });
  const fremd = new Set();
  kontext.on('request', (anfrage) => {
    const url = new URL(anfrage.url());
    if (['data:', 'blob:', 'about:'].includes(url.protocol)) return;
    if (!eigeneHosts.includes(url.host)) fremd.add(url.host);
  });
  const seite = await kontext.newPage();
  const fehlerImSkript = [];
  seite.on('pageerror', () => fehlerImSkript.push(1));
  try {
    await seite.goto(ziel.url, { waitUntil: 'load', timeout: 30000 });
    await seite.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    await seite.mouse.move(120, 160);
    await seite.mouse.wheel(0, 600);
    await seite.waitForTimeout(1500);

    const befund = await seite.evaluate((ziele) => {
      const links = [...document.querySelectorAll('a[href]')];
      const zaehle = (erlaubt) => {
        const treffer = links.filter((a) => erlaubt.includes(a.href));
        const sichtbar = treffer.some((a) => {
          const r = a.getBoundingClientRect();
          const s = getComputedStyle(a);
          return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
        });
        return { anzahl: treffer.length, sichtbar };
      };
      return {
        impressum: zaehle(ziele.impressum),
        datenschutz: zaehle(ziele.datenschutz),
        noindex: !!document.querySelector('meta[name="robots"][content*="noindex"]'),
        text: `${document.title}\n${document.body?.innerText ?? ''}`,
      };
    }, rechtlich);

    for (const [name, wert] of [['Impressum', befund.impressum], ['Datenschutz', befund.datenschutz]]) {
      if (!wert.anzahl) fehler(`Link „${name}“ fehlt in der Startansicht`);
      else if (wert.sichtbar) ok(`Link „${name}“ vorhanden und sichtbar`);
      else warnung(`Link „${name}“ vorhanden, aber in der Startansicht nicht sichtbar (z. B. im Menü): von Hand prüfen, höchstens zwei Klicks`);
    }
    if (!befund.noindex) fehler('noindex fehlt im fertig aufgebauten Dokument');
    if (PLATZHALTER.test(befund.text)) fehler('Platzhalter {{…}} im sichtbaren Text');
    else ok('kein Platzhalter {{…}} im sichtbaren Text');
    if (fremd.size) fehler(`Anfragen an fremde Server: ${[...fremd].sort().join(', ')}`);
    else ok('keine Anfragen an fremde Server');
    if (fehlerImSkript.length) warnung(`${fehlerImSkript.length} JavaScript-Fehler beim Laden`);
  } catch (f) {
    fehler(`Seite ließ sich im Browser nicht prüfen (${f?.name ?? 'Fehler'})`);
  } finally {
    await kontext.close();
  }
}

/** Zusätzliche Prüfungen der Startseite: Unterseiten, 404, Impressum mit und ohne JavaScript. */
async function pruefeStartseite(browser, ziel, rechtlich, eigeneHosts) {
  const basis = new URL(ziel.url);
  for (const pfad of ['impressum/', 'datenschutz/']) {
    const antwort = await hole(new URL(pfad, basis).href);
    if (antwort.status !== 200) fehler(`/${pfad} nicht erreichbar (${antwort.status || antwort.grund})`);
    else if (!NOINDEX.test(antwort.text)) fehler(`/${pfad}: noindex fehlt`);
    else if (PLATZHALTER.test(antwort.text)) fehler(`/${pfad}: Platzhalter {{…}} übrig`);
    else if (!/href="[^"]*impressum\/">Impressum<\/a>/.test(antwort.text) || !/href="[^"]*datenschutz\/">Datenschutz<\/a>/.test(antwort.text)) {
      fehler(`/${pfad}: Fußzeile ohne Links „Impressum“ und „Datenschutz“`);
    } else ok(`/${pfad} erreichbar, mit noindex und Fußzeile`);
  }

  const leer = await hole(new URL(`gibt-es-nicht-${Date.now()}/`, basis).href);
  if (leer.status === 404 && NOINDEX.test(leer.text) && /Zur Startseite/.test(leer.text)) ok('404-Seite mit noindex und Link zur Startseite');
  else fehler(`404-Seite stimmt nicht (Status ${leer.status || leer.grund})`);

  // Impressum ohne JavaScript: Umschreibung lesbar, keine Adresse und kein mailto: im ausgelieferten Code.
  const impressumUrl = new URL('impressum/', basis).href;
  const roh = await hole(impressumUrl);
  const skript = await hole(new URL('impressum/kontakt.js', basis).href);
  const daten = await hole(new URL('impressum/k.json', basis).href);
  if (roh.status !== 200 || skript.status !== 200 || daten.status !== 200) {
    fehler('Impressum, impressum/kontakt.js oder impressum/k.json nicht erreichbar, E-Mail-Schutz nicht prüfbar');
    return;
  }
  const umschreibung = roh.text.match(/<span id="kontakt-mail">([^<]*)<\/span>/)?.[1] ?? '';
  if (UMSCHREIBUNG_MUSTER.test(umschreibung.trim())) ok('Impressum ohne JavaScript: Umschreibung der E-Mail-Adresse lesbar');
  else fehler('Impressum ohne JavaScript: keine lesbare Umschreibung der E-Mail-Adresse');
  for (const [name, text] of [['HTML', roh.text], ['kontakt.js', skript.text], ['k.json', daten.text]]) {
    if (EMAIL.test(text)) fehler(`Impressum (${name}): E-Mail-Adresse im Klartext`);
    else if (/mailto:/i.test(text)) fehler(`Impressum (${name}): „mailto:“ im ausgelieferten Code`);
    else ok(`Impressum (${name}): keine Adresse im Klartext, kein „mailto:“`);
  }

  // Im Browser: vor der ersten Eingabe kein mailto:, danach ein funktionierender Link.
  const kontext = await browser.newContext();
  const fremd = new Set();
  let datenGeladen = 0;
  kontext.on('request', (anfrage) => {
    const url = new URL(anfrage.url());
    if (url.pathname.endsWith('/impressum/k.json')) datenGeladen++;
    if (!['data:', 'blob:', 'about:'].includes(url.protocol) && !eigeneHosts.includes(url.host)) fremd.add(url.host);
  });
  const seite = await kontext.newPage();
  try {
    await seite.goto(impressumUrl, { waitUntil: 'load', timeout: 30000 });
    await seite.waitForTimeout(1500);
    const vorher = await seite.locator('a[href^="mailto:"]').count();
    if (vorher === 0 && datenGeladen === 0) ok('Impressum im Browser: vor der ersten Eingabe kein mailto:-Link, k.json nicht geladen');
    else if (vorher) fehler('Impressum im Browser: mailto:-Link schon vor der ersten Eingabe');
    else fehler('Impressum im Browser: k.json schon vor der ersten Eingabe geladen');
    await seite.mouse.move(200, 200);
    await seite.mouse.move(240, 260);
    const link = seite.locator('#kontakt-mail a[href^="mailto:"]');
    // PBKDF2 kostet absichtlich Zeit, auf langsamen Rechnern bis zu einigen Sekunden.
    await link.waitFor({ timeout: 20000 });
    const stimmt = await link.evaluate((a) => {
      const adresse = a.getAttribute('href').slice('mailto:'.length);
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adresse) && a.textContent === adresse;
    });
    if (stimmt) ok('Impressum im Browser: nach einer Eingabe ein gültiger mailto:-Link');
    else fehler('Impressum im Browser: Link nach der Eingabe ist ungültig');
  } catch (f) {
    fehler(`Impressum im Browser: kein mailto:-Link nach einer Eingabe (${f?.name ?? 'Fehler'})`);
  } finally {
    await kontext.close();
  }
  if (fremd.size) fehler(`Impressum: Anfragen an fremde Server: ${[...fremd].sort().join(', ')}`);
}

async function main() {
  const daten = JSON.parse(await readFile(join(WURZEL, 'projekte.json'), 'utf8'));
  const { domain, github_konto: konto } = daten;
  let server;
  let startUrl = `https://${domain}/`;
  if (LOKAL) {
    server = await starteServer(join(WURZEL, 'dist'), 0);
    startUrl = `http://127.0.0.1:${server.address().port}/`;
  }

  const ziele = [{ name: LOKAL ? 'dist/ (lokal)' : domain, url: startUrl, repo: 'startseite', konto, start: true, kurz: 'start' }];
  if (!LOKAL) {
    for (const p of daten.projekte) {
      if (!p.sichtbar && !ALLE && !NUR.length) continue;
      ziele.push({ name: new URL(p.url).hostname, url: p.url, repo: p.repo, konto, kurz: new URL(p.url).hostname.split('.')[0] });
    }
  }
  const auswahl = NUR.length ? ziele.filter((z) => NUR.includes(z.kurz) || NUR.includes(z.repo) || NUR.includes(z.name)) : ziele;
  if (!auswahl.length) {
    console.error('Keine passende Adresse gefunden.');
    process.exit(2);
  }

  const rechtlich = {
    impressum: [`https://${domain}/impressum/`, new URL('impressum/', startUrl).href],
    datenschutz: [`https://${domain}/datenschutz/`, new URL('datenschutz/', startUrl).href],
  };

  const { chromium } = ladePlaywright();
  const browser = await chromium.launch();
  try {
    for (const ziel of auswahl) {
      console.log(`\n${ziel.name}  (${ziel.repo})`);
      const eigeneHosts = [new URL(ziel.url).host];
      if (ziel.start) eigeneHosts.push(domain, `www.${domain}`);
      await pruefeOhneBrowser(ziel);
      await pruefeImBrowser(browser, ziel, rechtlich, eigeneHosts);
      if (ziel.start) await pruefeStartseite(browser, ziel, rechtlich, eigeneHosts);
    }
  } finally {
    await browser.close();
    server?.close();
  }

  const uebersprungen = LOKAL || NUR.length || ALLE ? [] : daten.projekte.filter((p) => !p.sichtbar);
  if (uebersprungen.length) {
    console.log(`\nNicht geprüft, weil "sichtbar": false: ${uebersprungen.map((p) => new URL(p.url).hostname).join(', ')} (mit --alle einschließen)`);
  }
  console.log(`\nErgebnis: ${fehlerAnzahl} Fehler, ${warnAnzahl} Warnungen`);
  process.exitCode = fehlerAnzahl ? 1 : 0;
}

await main();
