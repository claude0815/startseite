# Startseite

Schlichte Startseite mit der Liste meiner Web-Projekte, dazu das gemeinsame Impressum und der gemeinsame
Datenschutzhinweis, auf die alle Projekte verlinken. Reines HTML und CSS, gebaut von einem kleinen Node-Skript ohne
Abhängigkeiten.

## Aufbau

| Pfad | Inhalt |
|---|---|
| `projekte.json` | Alle Projekte. Daraus entstehen Projektliste, Geltungsbereich im Impressum und Datenschutzangaben |
| `src/rahmen.html`, `src/stil.css` | Gemeinsamer Rahmen und Gestaltung aller Seiten |
| `src/seiten/` | Startseite, Impressum, Datenschutzhinweis, 404-Seite |
| `src/impressum/kontakt.js` | Lädt nach der ersten echten Eingabe `impressum/k.json`, leitet den Schlüssel absichtlich aufwendig ab (PBKDF2) und setzt die E-Mail-Adresse als Link ein |
| `src/robots.txt` | Suchmaschinen dürfen die Seiten abrufen, nur so sehen sie das `noindex` (in die Ergebnisse kommen die Seiten dadurch nicht). KI-Trainings-Crawler sind ausgesperrt. Vorlage auch für die Projekte |
| `scripts/build.mjs` | Baut nach `dist/` und prüft das Ergebnis |
| `scripts/pruefe-seiten.mjs` | Prüft die veröffentlichten Seiten im Browser |
| `docs/DNS.md` | Einträge beim Domain-Anbieter |
| `docs/NEUES-PROJEKT.md` | Checkliste für neue Projekte |

## Befehle

Voraussetzung: Node.js 22 oder neuer.

```bash
npm test                # Tests für Build-Skript und E-Mail-Schutz
npm run build           # dist/ mit erfundenen Beispieldaten
npm run vorschau        # bauen und unter http://localhost:8080/ ansehen
npm run pruefen:lokal   # bauen und dist/ im Browser prüfen
npm run pruefen         # die veröffentlichten Seiten prüfen
```

Die beiden Prüfungen brauchen einmalig Playwright: `npm install --no-save playwright && npx playwright install chromium`.

## Echte Angaben im Impressum

Name, Anschrift und E-Mail-Adresse stehen nie im Repo. Im Repo gibt es nur Platzhalter wie `{{IMPRESSUM_NAME}}`.
Lokal und in Pull Requests werden erfundene Beispieldaten eingesetzt, und die Seite zeigt einen Hinweis „Vorschau“.
Nur der Workflow auf `main` baut mit den echten Angaben aus GitHub-Secrets. Fehlt dabei ein Secret, bleibt ein
Platzhalter übrig oder steht die E-Mail-Adresse irgendwo lesbar in `dist/`, bricht er ab, ohne Werte auszugeben.

## Einrichten (einmalig)

1. **Settings → Pages → Build and deployment → Source:** „GitHub Actions“.
2. **Settings → Environments:** `github-pages` öffnen. Gibt es die Umgebung noch nicht: **New environment**, Name
   `github-pages`, **Configure environment**.
3. **Deployment branches and tags:** „Selected branches and tags“ wählen → **Add deployment branch or tag rule** →
   Ref type „Branch“, Name `main` → **Add rule**. Damit kommen nur Läufe von `main` an die Secrets.
4. **Environment secrets → Add environment secret**, viermal:

   | Name | Inhalt |
   |---|---|
   | `IMPRESSUM_NAME` | Vor- und Nachname |
   | `IMPRESSUM_STRASSE` | Straße und Hausnummer (kein Postfach). Davor ist eine Zusatzzeile wie „c/o …“ erlaubt, also höchstens zwei Zeilen |
   | `IMPRESSUM_ORT` | Postleitzahl und Ort |
   | `IMPRESSUM_EMAIL` | die eigene Adresse fürs Impressum |

   Bitte als **Environment secrets** der Umgebung `github-pages` anlegen, nicht als Repository secrets.
5. **Actions → „Prüfen und veröffentlichen“ → Run workflow** auf `main`, oder den nächsten Pull Request mergen.

Danach die Domain einrichten, siehe [`docs/DNS.md`](docs/DNS.md).

**Spam an die Impressum-Adresse?** Neue Adresse einrichten, das Secret `IMPRESSUM_EMAIL` ersetzen und den Workflow
neu starten.

## Regeln

Die verbindlichen Regeln stehen in [`CLAUDE.md`](CLAUDE.md). Commits nur mit der `noreply`-Adresse von GitHub
(*Settings → Emails → Keep my email addresses private* im eigenen Konto).

## Lizenz

MIT, siehe [`LICENSE`](LICENSE).
