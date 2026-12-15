// Reine Hilfsfunktionen für build.mjs und die Tests. Keine Abhängigkeiten, kein Dateizugriff.
//
// Grundsatz: Keine Funktion hier gibt Werte aus dem Impressum aus. Fehlermeldungen nennen nur
// Namen von Secrets, Dateipfade und die Art eines Fundes, nie den Inhalt.

import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes, randomInt } from 'node:crypto';

/** Namen der GitHub-Actions-Secrets, die beim Veröffentlichen gesetzt sein müssen. */
export const SECRETS = ['IMPRESSUM_NAME', 'IMPRESSUM_STRASSE', 'IMPRESSUM_ORT', 'IMPRESSUM_EMAIL'];

/** Erkennbar erfundene Werte für lokale Builds und Pull Requests. */
export const BEISPIELDATEN = {
  IMPRESSUM_NAME: 'Erika Beispiel',
  IMPRESSUM_STRASSE: 'Musterweg 1',
  IMPRESSUM_ORT: '12345 Beispielstadt',
  IMPRESSUM_EMAIL: 'impressum@beispiel.invalid',
};

/** Fehler, deren Meldung gefahrlos ausgegeben werden darf. */
export class BuildFehler extends Error {}

const HTML_ZEICHEN = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function maskiere(text) {
  return String(text).replace(/[&<>"']/g, (z) => HTML_ZEICHEN[z]);
}

/** Markiert fertiges HTML, das beim Ersetzen nicht noch einmal maskiert wird. */
export function roh(html) {
  return { roh: String(html) };
}

/**
 * Ersetzt {{NAME}} in einem Durchgang. Zeichenketten werden HTML-maskiert, Werte aus roh() nicht.
 * Eingesetzte Werte werden nicht erneut durchsucht. Unbekannte Platzhalter bleiben stehen und
 * fallen in der Prüfung auf übrig gebliebene Platzhalter auf.
 */
export function ersetze(vorlage, werte) {
  return vorlage.replace(/\{\{([A-Z0-9_]+)\}\}/g, (ganz, name) => {
    if (!Object.hasOwn(werte, name)) return ganz;
    const wert = werte[name];
    return typeof wert === 'object' && wert !== null ? wert.roh : maskiere(wert);
  });
}

/** Liefert die Namen der fehlenden oder leeren Secrets. */
export function fehlendeSecrets(umgebung) {
  return SECRETS.filter((name) => !String(umgebung[name] ?? '').trim());
}

/** Nimmt die Werte aus der Umgebung, prüft sie grob und gibt sie bereinigt zurück. */
export function impressumAusUmgebung(umgebung) {
  const fehlend = fehlendeSecrets(umgebung);
  if (fehlend.length) {
    throw new BuildFehler(`Diese Secrets fehlen oder sind leer: ${fehlend.join(', ')}`);
  }
  const werte = Object.fromEntries(SECRETS.map((name) => [name, String(umgebung[name]).trim()]));
  // IMPRESSUM_STRASSE darf eine Zusatzzeile davor haben, z. B. „c/o …“. Leere Zeilen fallen weg.
  const strasse = werte.IMPRESSUM_STRASSE.split(/\r\n|\r|\n/).map((zeile) => zeile.trim()).filter(Boolean);
  if (strasse.length > 2) {
    throw new BuildFehler('IMPRESSUM_STRASSE hat mehr als zwei Zeilen. Erlaubt sind eine Zusatzzeile wie „c/o …“ und darunter Straße mit Hausnummer.');
  }
  werte.IMPRESSUM_STRASSE = strasse.join('\n');
  if (!istEmail(werte.IMPRESSUM_EMAIL)) {
    throw new BuildFehler('IMPRESSUM_EMAIL sieht nicht wie eine E-Mail-Adresse aus.');
  }
  if (/postfach|\bpf\b/i.test(werte.IMPRESSUM_STRASSE)) {
    throw new BuildFehler('IMPRESSUM_STRASSE scheint ein Postfach zu sein. Nötig ist eine ladungsfähige Anschrift.');
  }
  for (const name of SECRETS) {
    if (name !== 'IMPRESSUM_STRASSE' && /[\r\n]/.test(werte[name])) {
      throw new BuildFehler(`${name} enthält einen Zeilenumbruch.`);
    }
  }
  return werte;
}

export function istEmail(text) {
  return /^[^\s@<>"'()]+@[^\s@<>"'()]+\.[^\s@<>"'()]+$/.test(text);
}

/**
 * Lesbare Umschreibung für das Impressum ohne JavaScript, z. B.
 * „kontakt“ und „beispiel.de“, dazwischen das Zeichen @
 * Bewusst nicht „kontakt (at) beispiel (punkt) de“: Dieses Muster lösen Adress-Sammler längst auf.
 */
export function umschreibung(email) {
  const [lokal, domain] = email.split('@');
  return `„${lokal}“ und „${domain}“, dazwischen das Zeichen @`;
}

/** Erkennt die Umschreibung im ausgelieferten HTML (Teile können HTML-maskiert sein). */
export const UMSCHREIBUNG_MUSTER = /^„[^“<]+“ und „[^“<]+\.[^“<]+“, dazwischen das Zeichen @$/;

const hex = (bytes) => Buffer.from(bytes).toString('hex');

/**
 * Runden für PBKDF2. Die Rechnung kostet im Browser je nach Gerät etwa 0,25 bis 1 Sekunde, einmal nach der
 * ersten Eingabe. Für einen Menschen kaum spürbar, für massenhaftes Abgrasen mit ausgeführtem JavaScript teuer.
 */
export const ITERATIONEN = 2_000_000;

/**
 * Verschlüsselt die Adresse für das Impressum.
 * - `geheimnis` (16 Zufallsbytes) kommt in impressum/kontakt.js.
 * - `daten` kommt in impressum/k.json, die das Skript erst nach der ersten echten Eingabe lädt:
 *   Salz, IV, Rundenzahl und der Geheimtext (AES-256-GCM mit angehängtem Prüfwert), in 3 bis 4 Teile
 *   zerlegt und in zufälliger Reihenfolge mit Position abgelegt.
 * Der Schlüssel entsteht per PBKDF2-SHA-256 aus Geheimnis und Salz. Bei jedem Build ist alles neu.
 */
export function verschluessele(email, { iterationen = ITERATIONEN, zufall = randomInt } = {}) {
  const geheimnis = randomBytes(16);
  const salz = randomBytes(16);
  const iv = randomBytes(12);
  const schluessel = pbkdf2Sync(geheimnis, salz, iterationen, 32, 'sha256');
  const chiffre = createCipheriv('aes-256-gcm', schluessel, iv);
  const geheim = Buffer.concat([chiffre.update(email, 'utf8'), chiffre.final(), chiffre.getAuthTag()]);
  const anzahl = 3 + zufall(0, 2);
  const grenzen = new Set();
  while (grenzen.size < anzahl - 1) grenzen.add(zufall(1, geheim.length));
  const schnitte = [0, ...[...grenzen].sort((a, b) => a - b), geheim.length];
  const teile = [];
  for (let i = 0; i < schnitte.length - 1; i++) teile.push([i, hex(geheim.subarray(schnitte[i], schnitte[i + 1]))]);
  for (let i = teile.length - 1; i > 0; i--) {
    const j = zufall(0, i + 1);
    [teile[i], teile[j]] = [teile[j], teile[i]];
  }
  return { geheimnis: hex(geheimnis), daten: { n: iterationen, s: hex(salz), i: hex(iv), t: teile } };
}

/** Gegenstück zu verschluessele(); dieselbe Rechnung macht src/impressum/kontakt.js mit Web Crypto. */
export function entschluessele({ geheimnis, daten }) {
  const geheim = Buffer.from([...daten.t].sort((a, b) => a[0] - b[0]).map((t) => t[1]).join(''), 'hex');
  const schluessel = pbkdf2Sync(Buffer.from(geheimnis, 'hex'), Buffer.from(daten.s, 'hex'), daten.n, 32, 'sha256');
  const entschluesselung = createDecipheriv('aes-256-gcm', schluessel, Buffer.from(daten.i, 'hex'));
  entschluesselung.setAuthTag(geheim.subarray(geheim.length - 16));
  return Buffer.concat([entschluesselung.update(geheim.subarray(0, geheim.length - 16)), entschluesselung.final()]).toString('utf8');
}

/**
 * Base64-Stücke, die in jeder Base64-Kodierung eines längeren Textes auftauchen, der die Adresse
 * enthält – egal, an welcher Stelle sie steht (drei mögliche Verschiebungen).
 */
function base64Stuecke(bytes) {
  const stuecke = [];
  for (let vorne = 0; vorne < 3; vorne++) {
    const kodiert = Buffer.concat([Buffer.alloc(vorne), bytes]).toString('base64');
    const anfang = Math.ceil((vorne * 8) / 6);
    const ende = Math.floor(((vorne + bytes.length) * 8) / 6);
    const stueck = kodiert.slice(anfang, ende);
    stuecke.push(stueck, stueck.replace(/\+/g, '-').replace(/\//g, '_'));
  }
  return stuecke;
}

/** Alle Formen, in denen die Adresse im ausgelieferten Code nicht vorkommen darf. */
export function verboteneFormen(email) {
  const bytes = Buffer.from(email, 'utf8');
  const formen = [
    ['Klartext', email, true],
    ['Klartext rückwärts', [...email].reverse().join(''), true],
    ['URL-kodiert', encodeURIComponent(email), true],
    ['HTML-Entität', email.replace('@', '&#64;'), true],
    ['HTML-Entität', email.replace('@', '&#x40;'), true],
    ['HTML-Entität', email.replace('@', '&commat;'), true],
    ['Hex', bytes.toString('hex'), true],
  ];
  for (const stueck of base64Stuecke(bytes)) formen.push(['Base64', stueck, false]);
  return formen;
}

/**
 * Macht die üblichen Verschleierungen rückgängig, die Adress-Sammler ohnehin auflösen:
 * „name (at) domain (punkt) de“, „name [at] domain [dot] de“, „name at domain dot de“,
 * „name<span>@</span>domain.de“. Erwartet Kleinbuchstaben.
 */
function entschleiere(klein) {
  return klein
    .replace(/<[^>]*>/g, '')
    .replace(/\s*[([{]\s*(at|ät|aet|klammeraffe)\s*[)\]}]\s*/g, '@')
    .replace(/\s*[([{]\s*(dot|punkt)\s*[)\]}]\s*/g, '.')
    .replace(/\s+(at|ät)\s+/g, '@')
    .replace(/\s+(dot|punkt)\s+/g, '.');
}

/** Sucht in den Dateien nach der Adresse. Gibt nur Pfad und Art des Fundes zurück. */
export function findeAdresse(dateien, email) {
  const formen = verboteneFormen(email);
  const funde = [];
  for (const { pfad, inhalt } of dateien) {
    const klein = inhalt.toLowerCase();
    for (const [art, muster, ohneGross] of formen) {
      const gefunden = ohneGross ? klein.includes(muster.toLowerCase()) : inhalt.includes(muster);
      if (gefunden) funde.push({ pfad, art });
    }
    if (!klein.includes(email.toLowerCase()) && entschleiere(klein).includes(email.toLowerCase())) {
      funde.push({ pfad, art: 'leicht auflösbare Umschreibung' });
    }
  }
  return funde;
}

/** Jede Zeichenkette, die wie eine E-Mail-Adresse oder ein mailto:-Link aussieht. */
export function findeEmailMuster(dateien) {
  const funde = [];
  for (const { pfad, inhalt } of dateien) {
    if (/mailto:/i.test(inhalt)) funde.push({ pfad, art: 'mailto:' });
    if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/.test(inhalt)) {
      funde.push({ pfad, art: 'E-Mail-Adresse' });
    }
  }
  return funde;
}

export function findePlatzhalter(dateien) {
  return dateien.filter(({ inhalt }) => /\{\{[^{}]*\}\}/.test(inhalt)).map(({ pfad }) => pfad);
}

const NOINDEX = /<meta\s+name=["']robots["']\s+content=["']noindex,\s*nofollow["']\s*\/?>/i;

export function htmlOhneNoindex(dateien) {
  return dateien.filter(({ pfad, inhalt }) => pfad.endsWith('.html') && !NOINDEX.test(inhalt)).map(({ pfad }) => pfad);
}

/**
 * Findet Einbindungen von fremden Servern (Skripte, Stile, Bilder, Frames, Schriften).
 * Normale Links (<a href>) sind erlaubt. Absolute Adressen auf erlaubten Hosts ebenso.
 */
export function findeFremdeQuellen(dateien, erlaubteHosts = []) {
  const funde = [];
  const fremd = (adresse) => {
    const text = adresse.trim();
    if (!/^(https?:)?\/\//i.test(text)) return false;
    try {
      return !erlaubteHosts.includes(new URL(text, 'https://platzhalter.invalid/').hostname);
    } catch {
      return true;
    }
  };
  const tag = /<(script|link|img|iframe|source|video|audio|embed|object|track|input)\b[^>]*>/gi;
  const attribut = /\b(src|href|data|srcset|poster)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  const cssUrl = /url\(\s*(["']?)([^"')]+)\1\s*\)/gi;
  const cssImport = /@import\s+(["'])([^"']+)\1/gi;
  for (const { pfad, inhalt } of dateien) {
    const adressen = [];
    for (const t of inhalt.matchAll(tag)) {
      for (const a of t[0].matchAll(attribut)) {
        const wert = a[3] ?? a[4] ?? a[5] ?? '';
        adressen.push(...(a[1].toLowerCase() === 'srcset' ? wert.split(',').map((s) => s.trim().split(/\s+/)[0]) : [wert]));
      }
    }
    for (const m of inhalt.matchAll(cssUrl)) adressen.push(m[2]);
    for (const m of inhalt.matchAll(cssImport)) adressen.push(m[2]);
    if (adressen.some(fremd)) funde.push(pfad);
  }
  return funde;
}

/** Prüft projekte.json und gibt eine Liste verständlicher Fehler zurück. */
export function pruefeProjekte(daten) {
  const fehler = [];
  if (!daten || typeof daten !== 'object') return ['projekte.json ist kein Objekt.'];
  if (typeof daten.domain !== 'string' || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(daten.domain)) {
    fehler.push('„domain“ fehlt oder ist ungültig.');
  }
  if (typeof daten.github_konto !== 'string' || !/^[A-Za-z0-9-]+$/.test(daten.github_konto)) {
    fehler.push('„github_konto“ fehlt oder ist ungültig.');
  }
  if (!Array.isArray(daten.projekte)) return [...fehler, '„projekte“ muss eine Liste sein.'];
  const urls = new Set();
  daten.projekte.forEach((p, i) => {
    const wo = `Projekt ${i + 1}${typeof p?.titel === 'string' ? ` („${p.titel}“)` : ''}`;
    for (const feld of ['titel', 'beschreibung', 'url', 'repo']) {
      if (typeof p?.[feld] !== 'string' || !p[feld].trim()) fehler.push(`${wo}: „${feld}“ fehlt.`);
    }
    if (!['App', 'Seite'].includes(p?.typ)) fehler.push(`${wo}: „typ“ muss „App“ oder „Seite“ sein.`);
    for (const feld of ['offline', 'sichtbar']) {
      if (typeof p?.[feld] !== 'boolean') fehler.push(`${wo}: „${feld}“ muss true oder false sein.`);
    }
    if (!Array.isArray(p?.datenschutz) || !p.datenschutz.length || p.datenschutz.some((s) => typeof s !== 'string' || !s.trim())) {
      fehler.push(`${wo}: „datenschutz“ braucht mindestens einen Satz (auch wenn er „Speichert nichts auf Ihrem Gerät.“ lautet).`);
    }
    if (typeof p?.repo === 'string' && !/^[A-Za-z0-9._-]+$/.test(p.repo)) fehler.push(`${wo}: „repo“ ist ungültig.`);
    if (typeof p?.url === 'string' && typeof daten.domain === 'string') {
      let url;
      try {
        url = new URL(p.url);
      } catch {
        fehler.push(`${wo}: „url“ ist keine gültige Adresse.`);
      }
      if (url) {
        const sub = url.hostname.endsWith(`.${daten.domain}`) ? url.hostname.slice(0, -daten.domain.length - 1) : '';
        if (url.protocol !== 'https:' || !/^[a-z0-9-]+$/.test(sub) || url.pathname !== '/' || url.search || url.hash) {
          fehler.push(`${wo}: „url“ muss die Form https://NAME.${daten.domain}/ haben.`);
        }
        if (urls.has(url.hostname)) fehler.push(`${wo}: Die Subdomain ${url.hostname} ist doppelt vergeben.`);
        urls.add(url.hostname);
      }
    }
  });
  return fehler;
}

/** Liest robots.txt in Gruppen (vereinfacht nach RFC 9309). */
export function robotsGruppen(text) {
  const gruppen = [];
  let aktuell = null;
  let letzteWarAgent = false;
  for (const zeile of text.split(/\r?\n/)) {
    const inhalt = zeile.replace(/#.*/, '').trim();
    const m = inhalt.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const feld = m[1].toLowerCase();
    const wert = m[2].trim();
    if (feld === 'user-agent') {
      if (!letzteWarAgent || !aktuell) {
        aktuell = { agenten: [], regeln: [] };
        gruppen.push(aktuell);
      }
      aktuell.agenten.push(wert.toLowerCase());
      letzteWarAgent = true;
    } else {
      if ((feld === 'allow' || feld === 'disallow') && aktuell) aktuell.regeln.push({ erlaubt: feld === 'allow', pfad: wert });
      letzteWarAgent = false;
    }
  }
  return gruppen;
}

function passtPfad(muster, pfad) {
  const teile = muster.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&'));
  let quelle = `^${teile.join('.*')}`;
  if (quelle.endsWith('\\$')) quelle = `${quelle.slice(0, -2)}$`;
  return new RegExp(quelle).test(pfad);
}

/** Darf der Crawler `agent` den Pfad abrufen? Längste passende Regel gewinnt, bei Gleichstand Allow. */
export function robotsErlaubt(text, agent, pfad = '/') {
  const gruppen = robotsGruppen(text);
  const name = agent.toLowerCase();
  let passend = gruppen.filter((g) => g.agenten.includes(name));
  if (!passend.length) passend = gruppen.filter((g) => g.agenten.includes('*'));
  const regeln = passend.flatMap((g) => g.regeln).filter((r) => r.pfad !== '' && passtPfad(r.pfad, pfad));
  if (!regeln.length) return true;
  regeln.sort((a, b) => b.pfad.length - a.pfad.length || Number(b.erlaubt) - Number(a.erlaubt));
  return regeln[0].erlaubt;
}

/** Suchmaschinen, die nicht ausgesperrt sein dürfen, und KI-Crawler, die ausgesperrt sein sollen. */
export const SUCHMASCHINEN = ['*', 'Googlebot', 'Bingbot', 'DuckDuckBot', 'Applebot', 'YandexBot'];
export const KI_CRAWLER = ['GPTBot', 'ClaudeBot', 'CCBot', 'Google-Extended', 'Applebot-Extended', 'Meta-ExternalAgent', 'Bytespider'];
