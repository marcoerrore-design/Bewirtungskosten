import assert from 'node:assert/strict';
import '../js/vma.js';
const { Vma } = globalThis;

// Getränke allein: keine Mahlzeit, keine Kürzung
const d = Vma.compute({ country: 'DE', date: '2026-03-10', meal: 'Getränke' });
assert.equal(d.ok, true);
assert.equal(d.drinksOnly, true);
assert.equal(d.cut, 0);
assert.equal(d.restFull, 28);
assert.equal(d.restPartial, 14);

// Mahlzeiten werden weiter gekürzt
assert.equal(Vma.compute({ country: 'DE', date: '2026-03-10', meal: 'Mittagessen' }).cut, 11.2);
assert.equal(Vma.compute({ country: 'DE', date: '2026-03-10', meal: 'Frühstück' }).cut, 5.6);

// Erkennung über den Steuersatz: Inland ab 2026, nur 19 %
assert.equal(Vma.drinksOnlyByTax({ country: 'DE', date: '2026-03-10', gross: { 19: 12.5, 7: 0 } }), true);
assert.equal(Vma.drinksOnlyByTax({ country: 'DE', date: '2026-03-10', gross: { 19: 12.5, 7: 30 } }), false);
assert.equal(Vma.drinksOnlyByTax({ country: 'DE', date: '2025-12-10', gross: { 19: 12.5 } }), false);
assert.equal(Vma.drinksOnlyByTax({ country: 'AT', date: '2026-03-10', gross: { 19: 12.5 } }), false);
assert.equal(Vma.drinksOnlyByTax({ country: 'DE', date: '2026-03-10', gross: { 7: 9 } }), false);
// Kein Anspruch auf Verpflegungsmehraufwand: keine Kürzung, auch ohne gewählte Mahlzeit
const n = Vma.compute({ country: 'DE', date: '2026-03-10', meal: 'Abendessen', claim: false });
assert.equal(n.ok, true);
assert.equal(n.noClaim, true);
assert.equal(n.cut, 0);
assert.equal(Vma.compute({ country: 'DE', date: '2026-03-10', meal: '', claim: false }).cut, 0);
assert.equal(Vma.compute({ country: 'DE', date: '2026-03-10', meal: 'Abendessen', claim: true }).cut, 11.2);

// Erst alle Belege auf Speisen prüfen
const base = { country: 'DE', date: '2026-03-10', meal: 'Abendessen' };
const o = Vma.compute({ ...base, foods: ['ja', ''] });
assert.equal(o.ok, false);
assert.equal(o.pending, true);
assert.deepEqual(o.check.open, [2]);
assert.equal(o.cut, undefined);
// Getränke-Mahlzeit ändert nichts, solange ein Beleg ungeprüft ist
assert.equal(Vma.compute({ ...base, meal: 'Getränke', foods: ['nein', ''] }).pending, true);
// Mindestens ein Beleg mit Speisen: Kürzung nach Mahlzeit
assert.equal(Vma.compute({ ...base, foods: ['nein', 'ja'] }).cut, 11.2);
// Alle Belege nur Getränke: keine Kürzung, auch wenn eine Mahlzeit gewählt ist
const dd = Vma.compute({ ...base, foods: ['nein', 'nein'] });
assert.equal(dd.ok, true); assert.equal(dd.drinksOnly, true); assert.equal(dd.cut, 0);
// Speisen auf dem Beleg, aber Mahlzeit „Nur Getränke“: Widerspruch, keine Entscheidung
assert.equal(Vma.compute({ ...base, meal: 'Getränke', foods: ['ja'] }).ok, false);
// Kein Anspruch: Prüfung nicht nötig
assert.equal(Vma.compute({ ...base, claim: false, foods: [''] }).noClaim, true);
// Ohne Belege bleibt es bei der Mahlzeit
assert.equal(Vma.compute({ ...base, foods: [] }).cut, 11.2);
assert.equal(Vma.foodCheck(['ja', 'nein', '']).status, 'open');

// Mehrere Locations: Mahlzeiten je Location
const m = Vma.compute({ ...base, meal: 'Mittagessen', places: [{ city: 'Köln', meal: 'Abendessen' }] });
assert.equal(m.ok, true); assert.equal(m.cut, 22.4); assert.equal(m.mealKind, 'Mittagessen + Abendessen'); assert.equal(m.restFull, 5.6);
// Getränke an der 2. Location: nur die Mahlzeit der 1. zählt
assert.equal(Vma.compute({ ...base, places: [{ meal: 'Getränke' }] }).cut, 11.2);
// gleiche Mahlzeit zweimal (Essen, dann Dessert woanders): nur einmal gekürzt
const dup = Vma.compute({ ...base, places: [{ meal: 'Abendessen' }] });
assert.equal(dup.cut, 11.2); assert.equal(dup.items[1].dup, true);
// Brunch und Frühstück sind dieselbe Mahlzeit
assert.equal(Vma.compute({ ...base, meal: 'Frühstück', places: [{ meal: 'Brunch' }] }).cut, 5.6);
// höchstens die volle Tagespauschale
assert.equal(Vma.compute({ ...base, meal: 'Frühstück', places: [{ meal: 'Mittagessen' }, { meal: 'Abendessen' }] }).cut, 28);
// fehlende Mahlzeit bei der 2. Location
const miss = Vma.compute({ ...base, places: [{ meal: '' }] });
assert.equal(miss.ok, false); assert.match(miss.reason, /2\. Location/);
// Speisen auf einem Beleg, aber überall „Nur Getränke“
assert.equal(Vma.compute({ ...base, meal: 'Getränke', places: [{ meal: 'Getränke' }], foods: ['ja', 'nein'] }).ok, false);
// Speisen an der 2. Location reichen
assert.equal(Vma.compute({ ...base, meal: 'Getränke', places: [{ meal: 'Abendessen' }], foods: ['nein', 'ja'] }).cut, 11.2);
// alle Belege nur Getränke: keine Kürzung, auch ohne Mahlzeit bei der 2. Location
assert.equal(Vma.compute({ ...base, places: [{ meal: '' }], foods: ['nein', 'nein'] }).cut, 0);
console.log('vma tests ok');
