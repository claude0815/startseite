# Domain und DNS

Die Einträge für `svscoding.de`, in der Reihenfolge, in der sie gebraucht werden. Werte geprüft in der
GitHub-Dokumentation, Stand Dezember 2026.

Grundregeln:

- **Kein Eintrag mit `*`** (Wildcard). GitHub warnt ausdrücklich davor, weil sonst Fremde Unter-Subdomains übernehmen
  können, selbst bei verifizierter Domain.
- **Mail-Einträge nicht anfassen:** MX, SPF (TXT mit `v=spf1`), DKIM (Namen mit `_domainkey`) und DMARC (`_dmarc`).
  Sonst kommt an Adressen der Domain keine Post mehr an.
- Bei CNAME-Werten wollen manche Anbieter einen Punkt am Ende (`claude0815.github.io.`), manche nicht. Beides meint
  dasselbe.
- Falls es CAA-Einträge gibt, muss einer `letsencrypt.org` erlauben. GitHub holt das Zertifikat dort.
- Änderungen können bis zu 24 Stunden brauchen, meist geht es schneller.

## Schritt 1: Domain bei GitHub verifizieren (einmalig)

1. Auf github.com oben rechts auf das Profilbild → **Settings** → in der linken Leiste **Pages**
   (die Seite des Kontos, nicht die eines Repos).
2. **Add a domain** → `svscoding.de` → **Add domain**.
3. GitHub zeigt einen TXT-Eintrag an. Beim Anbieter anlegen:

   | Typ | Name | Wert |
   |---|---|---|
   | TXT | `_github-pages-challenge-claude0815` | der Wert, den GitHub anzeigt |

4. Zurück bei GitHub auf **Verify** klicken (eventuell über **Continue verifying**, falls die Seite inzwischen
   geschlossen war).
5. **Den TXT-Eintrag dauerhaft stehen lassen.** Nur solange er da ist, bleibt die Domain verifiziert.

## Schritt 2: Hauptdomain `svscoding.de` (Phase 2)

Erst wenn die Startseite einmal veröffentlicht wurde (siehe README, Abschnitt „Einrichten“):

1. Im Repo `startseite` → **Settings** → **Pages** → unter **Custom domain** `svscoding.de` eintragen → **Save**.
   Erst danach die DNS-Einträge anlegen, sonst könnte jemand anderes die Domain kurz für sich eintragen.
2. **Parkseite entfernen:** Der Anbieter leitet `svscoding.de` zurzeit auf eine eigene Seite weiter. Alle
   vorhandenen A-, AAAA- und CNAME-Einträge sowie Weiterleitungen für `@` (die Domain selbst) und für `www` löschen.
   Nur diese, die Mail-Einträge bleiben.
3. Neu anlegen:

   | Typ | Name | Wert |
   |---|---|---|
   | A | `@` | `185.199.108.153` |
   | A | `@` | `185.199.109.153` |
   | A | `@` | `185.199.110.153` |
   | A | `@` | `185.199.111.153` |
   | AAAA | `@` | `2606:50c0:8000::153` |
   | AAAA | `@` | `2606:50c0:8001::153` |
   | AAAA | `@` | `2606:50c0:8002::153` |
   | AAAA | `@` | `2606:50c0:8003::153` |
   | CNAME | `www` | `claude0815.github.io` |

   Mit dem `www`-Eintrag leitet GitHub `www.svscoding.de` automatisch auf `svscoding.de` weiter.
4. Warten, bis unter **Settings → Pages** die Prüfung grün ist und das Zertifikat da ist. Dann **Enforce HTTPS**
   anhaken. Das kann bis zu 24 Stunden dauern, bis der Haken anklickbar ist.

## Schritt 3: Je Projekt eine Subdomain (Phase 3 und 4)

Für jedes Projekt erst dann, wenn ich Bescheid gebe, dass der Umzug im Projekt gemergt ist. Ablauf je Projekt:

1. Im Repo des Projekts → **Settings** → **Pages** → **Custom domain** eintragen → **Save**.
2. Beim Anbieter den CNAME-Eintrag anlegen.
3. Sobald das Zertifikat da ist: **Enforce HTTPS** anhaken.

| Repo | Custom domain | Typ | Name | Wert |
|---|---|---|---|---|
| `gyoquiz` | `quiz.svscoding.de` | CNAME | `quiz` | `claude0815.github.io` |
| `silhouette` | `schnitt.svscoding.de` | CNAME | `schnitt` | `claude0815.github.io` |
| `animations` | `animationen.svscoding.de` | CNAME | `animationen` | `claude0815.github.io` |
| `wuerfelwelt` | `wuerfel.svscoding.de` | CNAME | `wuerfel` | `claude0815.github.io` |
| `wtr-trainer` | `rechner.svscoding.de` | CNAME | `rechner` | `claude0815.github.io` |
| `javascript-girocode-bezahlcode` | `girocode.svscoding.de` | CNAME | `girocode` | `claude0815.github.io` |

Danach leitet die alte Adresse `claude0815.github.io/REPO/` von selbst auf die Subdomain weiter.

Eine `CNAME`-Datei im Repo ist nicht nötig: Bei Veröffentlichung per GitHub Actions ignoriert GitHub sie.

## Kontrolle

Im Repo `startseite`:

```bash
npm run pruefen
```

Oder von Hand, zum Beispiel unter macOS oder Linux:

```bash
dig svscoding.de +noall +answer -t A
```

```bash
dig quiz.svscoding.de +noall +answer
```

## Projekt stilllegen

1. **Zuerst** den CNAME-Eintrag der Subdomain beim Anbieter löschen.
2. Dann im Repo unter **Settings → Pages** die Custom domain entfernen und Pages abschalten.
3. Den Eintrag aus `projekte.json` entfernen. Damit verschwindet er auch aus Impressum und Datenschutzhinweis.

Andersherum entstünde eine Lücke, in der ein DNS-Eintrag auf eine abgeschaltete Seite zeigt.
