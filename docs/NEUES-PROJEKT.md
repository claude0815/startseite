# Neues Web-Projekt aufnehmen

Checkliste für jedes Projekt, das unter einer eigenen Subdomain erscheinen soll. Erst wenn alles abgehakt ist, wird
das Projekt auf der Startseite sichtbar.

## Im Repo des Projekts

- [ ] **Relative Pfade.** Die Seite muss unter jeder Adresse laufen. Bei Vite `base: './'`, sonst keine Pfade, die
      mit `/` oder `/REPO/` beginnen. Service Worker, Manifest und Tests ebenso.
- [ ] **`noindex`** im `<head>` jeder HTML-Seite, auch von Test- und Unterseiten:
      `<meta name="robots" content="noindex, nofollow">`
- [ ] **`robots.txt`** im Wurzelordner der ausgelieferten Seite (bei Vite in `public/`): eine Kopie von
      [`src/robots.txt`](../src/robots.txt) aus diesem Repo. Nie `Disallow: /` für alle, sonst sehen Suchmaschinen das
      `noindex` nicht.
- [ ] **Links „Impressum“ und „Datenschutz“** auf `https://svscoding.de/impressum/` und
      `https://svscoding.de/datenschutz/`, von jeder Ansicht aus in höchstens zwei Klicks. Kein eigenes Impressum,
      keine eigene Datenschutzseite. In installierbaren Apps (PWA) mit `target="_blank" rel="noopener"`, damit die App
      offen bleibt und man zurückfindet.
- [ ] **Keine fremden Server zur Laufzeit:** keine CDNs, keine Google Fonts, keine eingebetteten Videos, keine
      Statistik, keine Cookies. Schriften und Bibliotheken werden mitgeliefert. Normale Links nach außen sind erlaubt.
- [ ] **Lizenz:** `LICENSE` im Repo, Lizenzen und Quellen fremder Teile sichtbar in der App.
- [ ] **Workflow** in `.github/workflows/`, der testet, baut und nur die Dateien der App per GitHub Actions
      veröffentlicht (keine Werkzeuge, keine Dokumentation). Unter *Settings → Pages → Source* „GitHub Actions“ wählen.
- [ ] **Keine persönlichen Daten:** kein Name, keine Anschrift, keine E-Mail-Adresse, keine Schülerdaten, keine
      Zugangsdaten. Auch nicht in Commits, Issues, Pull Requests, Testdaten, Screenshots oder PDFs.
- [ ] **Nicht bewerben:** Die Adresse der Seite steht nicht in README, Repo-Beschreibung oder im Website-Feld.
- [ ] **`CLAUDE.md`** enthält den Absatz unten (fehlt die Datei, eine kurze anlegen).

## In diesem Repo (`startseite`)

- [ ] Eintrag in [`projekte.json`](../projekte.json) mit `titel`, `beschreibung`, `url` (`https://NAME.svscoding.de/`),
      `repo`, `typ` („App“ oder „Seite“), `offline`, `sichtbar: false` und `datenschutz`.
- [ ] **Datenschutzhinweis noch richtig?** Unter `datenschutz` steht, was das Projekt auf dem Gerät speichert
      (Local Storage, Session Storage, Cache Storage, IndexedDB) und ob es Kamera, Mikrofon, USB, Bluetooth, Standort
      oder Ähnliches nutzt. Jede Aussage am Code prüfen. Tut das Projekt etwas grundsätzlich Neues (zum Beispiel
      Daten an einen Server schicken), reicht der Eintrag nicht: Dann muss auch der Text in
      [`src/seiten/datenschutz.html`](../src/seiten/datenschutz.html) angepasst und neu gelesen werden.
- [ ] Pull Request, Merge. Impressum und Datenschutzhinweis nennen die neue Subdomain jetzt automatisch.

## Subdomain schalten

- [ ] Im Repo des Projekts *Settings → Pages → Custom domain* eintragen, **danach** den CNAME-Eintrag anlegen
      (siehe [`DNS.md`](DNS.md), Schritt 3). Dann *Enforce HTTPS*.
- [ ] `npm run pruefen -- --nur NAME` in diesem Repo läuft ohne Fehler.
- [ ] Auf dem Handy ansehen; bei einer PWA Installation und Offline-Betrieb testen.
- [ ] In `projekte.json` `sichtbar: true` setzen.

## Absatz für die `CLAUDE.md` des Projekts

```markdown
## Veröffentlichung, Impressum und Datenschutz

Diese Seite läuft unter einer eigenen Subdomain von svscoding.de. Impressum und Datenschutzhinweis liegen zentral im
Repo `startseite`. Bei jeder Änderung gilt:

- Jede HTML-Seite hat im `<head>`: `<meta name="robots" content="noindex, nofollow">`
- `robots.txt` im Wurzelordner der ausgelieferten Seite ist eine Kopie von `src/robots.txt` aus `startseite`:
  Suchmaschinen dürfen abrufen (nur so sehen sie das `noindex`), KI-Trainings-Crawler sind ausgesperrt.
  Nie `Disallow: /` für alle.
- Pfade bleiben relativ, die Seite muss unter jeder Adresse laufen.
- Links „Impressum“ (`https://svscoding.de/impressum/`) und „Datenschutz“ (`https://svscoding.de/datenschutz/`)
  sind von jeder Ansicht aus in höchstens zwei Klicks erreichbar. Kein eigenes Impressum, keine eigene
  Datenschutzseite.
- Keine Anfragen an fremde Server zur Laufzeit: keine CDNs, keine Google Fonts, keine eingebetteten Videos, keine
  Statistik, keine Cookies. Normale Links nach außen sind erlaubt.
- Name, Anschrift und E-Mail-Adresse der verantwortlichen Person stehen nie im Repo, auch nicht in Commits, Issues,
  Pull Requests, Testdaten oder Screenshots.
- Die Adresse der Seite nicht in README, Repo-Beschreibung oder Website-Feld eintragen.
- Speichert die App etwas Neues auf dem Gerät oder nutzt sie neu Kamera, USB, Bluetooth o. Ä., muss der Eintrag
  `datenschutz` in `projekte.json` im Repo `startseite` angepasst werden.
```
