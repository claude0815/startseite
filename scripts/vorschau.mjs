#!/usr/bin/env node
// Kleiner Server für dist/, ohne Abhängigkeiten. Verhält sich bei Ordnern und 404 wie GitHub Pages.
//   npm run vorschau        → http://localhost:8080/

import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const TYPEN = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json',
};

export function starteServer(ordner, port = 8080) {
  const server = createServer(async (anfrage, antwort) => {
    const pfad = decodeURIComponent(new URL(anfrage.url, 'http://x').pathname);
    let datei = normalize(join(ordner, pfad));
    if (!datei.startsWith(ordner + sep) && datei !== ordner) {
      antwort.writeHead(400).end();
      return;
    }
    try {
      const info = await stat(datei);
      if (info.isDirectory()) {
        if (!pfad.endsWith('/')) {
          antwort.writeHead(301, { Location: `${pfad}/` }).end();
          return;
        }
        datei = join(datei, 'index.html');
      }
      const inhalt = await readFile(datei);
      antwort.writeHead(200, { 'Content-Type': TYPEN[extname(datei)] ?? 'application/octet-stream' }).end(inhalt);
    } catch {
      const seite = await readFile(join(ordner, '404.html')).catch(() => 'Nicht gefunden');
      antwort.writeHead(404, { 'Content-Type': TYPEN['.html'] }).end(seite);
    }
  });
  return new Promise((fertig) => server.listen(port, '127.0.0.1', () => fertig(server)));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const ordner = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
  const port = Number(process.env.PORT) || 8080;
  await starteServer(ordner, port);
  console.log(`Vorschau: http://localhost:${port}/  (beenden mit Strg+C)`);
}
