// Setzt die E-Mail-Adresse im Impressum erst nach einer echten Eingabe zusammen.
// Bis dahin steht im HTML nur die lesbare Umschreibung. Die Daten unten erzeugt das Build-Skript
// bei jedem Bauen neu: zerlegt, mit einem Zufallsschlüssel verknüpft (XOR), in vertauschter Reihenfolge.
(function () {
  'use strict';
  var daten = {{KONTAKT_DATEN}};
  var ziel = document.getElementById('kontakt-mail');
  if (!ziel || !window.TextDecoder) return;

  var arten = ['pointermove', 'pointerdown', 'touchstart', 'keydown', 'wheel', 'scroll'];
  var optionen = { capture: true, passive: true };

  function bytes(hex) {
    var aus = [];
    for (var i = 0; i < hex.length; i += 2) aus.push(parseInt(hex.substr(i, 2), 16));
    return aus;
  }

  function adresse() {
    var teile = daten.t.slice().sort(function (a, b) { return a[0] - b[0]; });
    var geheim = bytes(teile.map(function (t) { return t[1]; }).join(''));
    var schluessel = bytes(daten.k.split('').reverse().join(''));
    var klar = new Uint8Array(geheim.length);
    for (var i = 0; i < geheim.length; i++) klar[i] = geheim[i] ^ schluessel[i];
    return new TextDecoder().decode(klar);
  }

  function einsetzen(ereignis) {
    if (!ereignis.isTrusted) return;
    arten.forEach(function (art) { window.removeEventListener(art, einsetzen, optionen); });
    var text = adresse();
    var link = document.createElement('a');
    link.href = String.fromCharCode(109, 97, 105, 108, 116, 111, 58) + text;
    link.textContent = text;
    ziel.textContent = '';
    ziel.appendChild(link);
  }

  arten.forEach(function (art) { window.addEventListener(art, einsetzen, optionen); });
})();
