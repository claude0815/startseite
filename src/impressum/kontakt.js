// Setzt die E-Mail-Adresse im Impressum erst nach einer echten Eingabe zusammen.
//
// Bis dahin steht im HTML nur die lesbare Umschreibung. Erst nach der ersten echten Eingabe (Tippen,
// Mausbewegung, Scrollen, Taste) lädt das Skript die verschlüsselten Daten aus k.json, leitet den Schlüssel
// mit PBKDF2 ab (absichtlich aufwendig, rund 0,25 bis 1 Sekunde) und entschlüsselt die Adresse (AES-GCM).
// Geheimnis und Daten erzeugt das Build-Skript bei jedem Bauen neu.
// Ohne JavaScript, ohne Web Crypto (z. B. über http://) oder bei einem Fehler bleibt die Umschreibung stehen.
(function () {
  'use strict';
  var GEHEIMNIS = '{{KONTAKT_GEHEIMNIS}}';
  var ziel = document.getElementById('kontakt-mail');
  var krypto = window.crypto && window.crypto.subtle;
  if (!ziel || !krypto || !window.fetch || !window.TextDecoder) return;

  var arten = ['pointermove', 'pointerdown', 'touchstart', 'keydown', 'wheel', 'scroll'];
  var optionen = { capture: true, passive: true };
  var gestartet = false;

  function bytes(hex) {
    var aus = new Uint8Array(hex.length / 2);
    for (var i = 0; i < aus.length; i++) aus[i] = parseInt(hex.substr(i * 2, 2), 16);
    return aus;
  }

  function adresse() {
    return fetch('k.json', { cache: 'no-store', credentials: 'omit' })
      .then(function (antwort) {
        if (!antwort.ok) throw new Error('k.json');
        return antwort.json();
      })
      .then(function (d) {
        var teile = d.t.slice().sort(function (a, b) { return a[0] - b[0]; });
        var geheim = bytes(teile.map(function (t) { return t[1]; }).join(''));
        return krypto.importKey('raw', bytes(GEHEIMNIS), 'PBKDF2', false, ['deriveKey'])
          .then(function (basis) {
            return krypto.deriveKey(
              { name: 'PBKDF2', salt: bytes(d.s), iterations: d.n, hash: 'SHA-256' },
              basis,
              { name: 'AES-GCM', length: 256 },
              false,
              ['decrypt']
            );
          })
          .then(function (schluessel) {
            return krypto.decrypt({ name: 'AES-GCM', iv: bytes(d.i) }, schluessel, geheim);
          });
      })
      .then(function (klar) { return new TextDecoder().decode(klar); });
  }

  function einsetzen(ereignis) {
    if (!ereignis.isTrusted || gestartet) return;
    gestartet = true;
    arten.forEach(function (art) { window.removeEventListener(art, einsetzen, optionen); });
    adresse().then(function (text) {
      var link = document.createElement('a');
      link.href = String.fromCharCode(109, 97, 105, 108, 116, 111, 58) + text;
      link.textContent = text;
      ziel.textContent = '';
      ziel.appendChild(link);
    }).catch(function () { /* Die Umschreibung bleibt stehen. */ });
  }

  arten.forEach(function (art) { window.addEventListener(art, einsetzen, optionen); });
})();
