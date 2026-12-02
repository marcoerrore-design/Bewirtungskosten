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
console.log('vma tests ok');
