// Prüft die Übersetzung: jeder Text, der in den Skripten über t()/T() läuft, hat eine englische Fassung.
import fs from 'node:fs';
import assert from 'node:assert/strict';
globalThis.window = globalThis;
await import('../js/i18n.js');
const { I18n } = globalThis;
const files = ['js/app.js', 'js/vma.js', 'js/pdf-export.js', 'js/crop.js'];
const missing = new Set();
for (const f of files) {
  const s = fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  // erstes Argument von t('…') / T('…') sowie beide Zweige von t(x ? '…' : '…')
  for (const m of s.matchAll(/(?<![\w.])[tT]\(\s*(?:[\w.!=<> ]+\?\s*)?'((?:[^'\\]|\\.)*)'(?:\s*:\s*'((?:[^'\\]|\\.)*)')?/g)) {
    for (const k of [m[1], m[2]]) if (k && k !== 'CSV:' && !(k in I18n.EN)) missing.add(`${f}: ${k}`);
  }
}
assert.deepEqual([...missing], [], 'Ohne englische Übersetzung:\n' + [...missing].join('\n'));
// Feste Texte der Seite
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/<script[\s\S]*?<\/script>|<head>[\s\S]*?<\/head>/g, '');
const texts = [...html.matchAll(/>([^<>]*[A-Za-zÄÖÜäöü][^<>]*)</g)].map((m) => m[1].trim()).filter(Boolean)
  .concat([...html.matchAll(/(?:placeholder|aria-label|title)="([^"]+)"/g)].map((m) => m[1]));
const same = new Set(['Sprache / Language', 'Deutsch', 'English', '▲', '▼', '×', '›', '▾', '⚙︎', '＋', 'z. B. Projekt Müller GmbH, Vertragsverlängerung 2027']);
const staticMissing = texts.filter((x) => !(x in I18n.EN) && !same.has(x) && /[a-zäöü]/i.test(x));
assert.deepEqual(staticMissing, [], 'Feste Texte ohne Übersetzung:\n' + staticMissing.join('\n'));
// Platzhalter, Datum, Präfixe
I18n.setLang('en');
assert.equal(I18n.t('Beleg {n}', { n: 2 }), 'Receipt 2');
assert.equal(I18n.dateLong('2026-11-15'), 'Sunday, 15 November 2026');
assert.equal(I18n.date('2026-11-15'), '15/11/2026');
assert.equal(I18n.t('Projekt A1'), 'Projekt A1');
I18n.setLang('de');
assert.equal(I18n.t('CSV:Typ'), 'Typ');
assert.equal(I18n.t('PL:Gastgeber1'), 'Gastgeber');
assert.equal(I18n.dateLong('2026-11-15'), 'Sonntag, 15.11.2026');
console.log('i18n ok');
