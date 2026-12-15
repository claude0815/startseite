# CLAUDE.md – Startseite, Subdomains und gemeinsames Impressum

Dieses Repo baut die schlichte Startseite unter `https://DOMAIN` mit Projektliste, dem **einzigen** Impressum
(`/impressum/`) und dem **einzigen** Datenschutzhinweis (`/datenschutz/`). Alle Web-Projekte liegen in eigenen Repos,
laufen unter eigenen Subdomains und verlinken hierher.

`DOMAIN` steht für die registrierte Domain. Sie und alle Subdomains stehen in `projekte.json`, nur dort und in den
Dokumenten unter `docs/` wird sie ausgeschrieben.

## Verbindliche Regeln

Diese Regeln gelten für dieses Repo und für jede Änderung an den Web-Projekten. Sie haben Vorrang vor allem anderen.

1. **Name, Anschrift und E-Mail-Adresse der verantwortlichen Person stehen niemals in einem Repo.** Das gilt für Code,
   README, Commit-Nachrichten, Issues, Pull Requests, Testdaten, Screenshots und Logs. Ein Commit bleibt in der
   Historie, auch wenn die Datei später gelöscht wird. Nicht danach fragen: Die Werte kommen ausschließlich als
   GitHub-Actions-Secrets (`IMPRESSUM_NAME`, `IMPRESSUM_STRASSE`, `IMPRESSUM_ORT`, `IMPRESSUM_EMAIL`) in den Build.
   Im Repo stehen nur Platzhalter (`{{IMPRESSUM_NAME}}` …) und erkennbar erfundene Beispieldaten.
2. **Keine Anfragen an fremde Server zur Laufzeit:** keine CDNs, keine Google Fonts, keine eingebetteten Videos,
   keine Statistik. Normale Links nach außen sind erlaubt.
3. **Jede HTML-Seite** enthält im `<head>`: `<meta name="robots" content="noindex, nofollow">`
4. **`robots.txt` darf Suchmaschinen nicht aussperren.** `noindex` wirkt nur, wenn die Suchmaschine die Seite abrufen
   darf. Ausgesperrt werden nur bekannte KI-Trainings-Crawler.
5. **Kein Wildcard-DNS-Eintrag** (`*.DOMAIN`). Jede Subdomain bekommt einen eigenen Eintrag.
6. Änderungen an bestehenden Repos nur per Pull Request, ein PR pro Repo. Gemergt wird von Hand, nicht von Claude.
7. Was nur in den GitHub-Einstellungen oder beim Domain-Anbieter erledigt werden kann, wird als kurze Klickanleitung
   beschrieben, nicht selbst versucht.

## Weitere feste Vorgaben

- Keine Werbung, keine Tracker, keine Cookies, keine kommerziellen Zwecke. Kein Login, kein Passwortschutz.
- Reines HTML und CSS, dazu ein Node-Build-Skript **ohne Abhängigkeiten**, das nach `dist/` baut.
  Systemschrift, hell und dunkel, mobil gut bedienbar, barrierearm.
- Fehlt beim Veröffentlichen ein Secret oder bleibt ein Platzhalter `{{…}}` übrig, **bricht der Build ab**.
  Secrets nur im Veröffentlichungs-Job auf `main`. Werte HTML-maskieren und nie ausgeben (auch nicht in Logs).
  Die fertige Seite nur als Pages-Artefakt hochladen, mit kürzester Aufbewahrung.
- Die E-Mail-Adresse steht nur auf `/impressum/` und im ausgelieferten HTML, CSS und JavaScript nie im Klartext
  (kein `name@domain`, kein `mailto:`, kein einfaches Base64). Ohne JavaScript steht dort eine lesbare Umschreibung
  (nicht „(at)/(punkt)“, das lösen Adress-Sammler auf);
  erst nach einer echten Eingabe setzt ein eigenes Skript einen `mailto:`-Link zusammen. Dafür lädt es erst dann
  `impressum/k.json` (AES-256-GCM, Schlüssel per PBKDF2-SHA-256 mit `ITERATIONEN` Runden aus `scripts/lib.mjs`,
  bei jedem Build neu). Das Build-Skript durchsucht `dist/` nach der Adresse (Klartext, Base64 und weitere Formen)
  und bricht bei einem Treffer ab, ohne sie auszugeben.
- `DOMAIN` und die Subdomains **nicht bewerben**: nicht in README, Repo-Beschreibung oder Website-Feld.
  Im Code (`projekte.json`, Impressum-Links) sind sie unvermeidbar.
- Keine PDFs oder Bilder mit persönlichen Daten ablegen (GitHub Pages erlaubt kein `X-Robots-Tag`).
- Das Repo heißt nicht `claude0815.github.io` und bekommt keine `CNAME`-Datei (Veröffentlichung per GitHub Actions).
- Prüfskripte geben Inhalte des Impressums nie aus und machen davon keine Screenshots.

## Befehle

```bash
npm test                # node --test: Build-Skript, E-Mail-Schutz, robots.txt, projekte.json
npm run build           # dist/ mit erfundenen Beispieldaten (lokal und in Pull Requests)
npm run vorschau        # bauen und unter http://localhost:8080/ ansehen
npm run pruefen:lokal   # bauen und dist/ im Browser prüfen (Playwright)
npm run pruefen         # veröffentlichte Seiten prüfen; hinter einem Proxy mit NODE_USE_ENV_PROXY=1
```

`node scripts/build.mjs --veroeffentlichen` läuft nur im Workflow auf `main`, mit den Secrets als Umgebungsvariablen.

## Aufbau

- `projekte.json`: alle Projekte (`titel`, `beschreibung`, `url`, `repo`, `typ`, `offline`, `sichtbar`,
  `datenschutz`). Daraus entstehen Projektliste (nur `sichtbar: true`), Geltungsbereich im Impressum und die
  Angaben je Projekt im Datenschutzhinweis (alle Projekte). `scripts/lib.mjs` prüft das Format.
- `src/rahmen.html` und `src/stil.css` (wird eingebettet), Seiteninhalte in `src/seiten/`, `src/impressum/kontakt.js`,
  `src/robots.txt` (auch Vorlage für die Projekte), `src/favicon.svg`.
- `scripts/build.mjs` baut und prüft `dist/`, `scripts/lib.mjs` enthält die reinen, getesteten Funktionen,
  `scripts/pruefe-seiten.mjs` das Prüfskript, `scripts/vorschau.mjs` einen kleinen Server.
- `docs/DNS.md` (DNS-Einträge), `docs/NEUES-PROJEKT.md` (Checkliste und Absatz für die `CLAUDE.md` der Projekte).
- `.github/workflows/veroeffentlichen.yml`: Job `pruefen` mit Beispieldaten, Job `veroeffentlichen` nur auf `main`
  mit den Secrets aus der Umgebung `github-pages`.

Ändert sich, was ein Projekt speichert oder an Geräte-Schnittstellen nutzt, muss sein Eintrag `datenschutz` in
`projekte.json` angepasst werden. Jede Aussage dort ist am Code des Projekts geprüft.
