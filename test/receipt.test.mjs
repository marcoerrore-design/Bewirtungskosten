import fs from 'node:fs';
import vm from 'node:vm';
const ctx = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync(new URL('../js/receipt.js', import.meta.url), 'utf8'), ctx);
const { parseReceipt, parseAmount } = ctx.Receipt;
import assert from 'node:assert/strict';
const a = `Ristorante Da Mario
Hauptstraße 12
80331 München
Tel. 089 123456
Rechnung Nr. 4711   Tisch 5
15.11.2026 20:14
2 Pizza Margherita      19,80
1 Wasser 0,75            6,50
2 Espresso               5,00
SUMME EUR               31,30
MwSt   Netto  MwSt  Brutto
19%    26,30  5,00   31,30
Kartenzahlung           31,30`;
let r = parseReceipt(a);
console.log(r);
assert.equal(r.date, '2026-11-15'); assert.equal(r.total, 31.3); assert.equal(r.gross[19], 31.3);
assert.equal(r.zip, '80331'); assert.equal(r.city, 'München'); assert.equal(r.name, 'Ristorante Da Mario');
const b = `Hotel Seeblick GmbH
Seestr. 4
D-78462 Konstanz
Datum: 03.11.26
Übernachtung Frühstück 2x       30,00
Abendessen 3 Pers.              89,50
Gesamtbetrag                   119,50
A = 7%  Netto 28,04 MwSt 1,96 Brutto 30,00
B = 19% Netto 75,21 MwSt 14,29 Brutto 89,50
Trinkgeld 10,00`;
r = parseReceipt(b); console.log(r);
assert.equal(r.gross[7], 30); assert.equal(r.gross[19], 89.5); assert.equal(r.tip, 10); assert.equal(r.total, 119.5); assert.equal(r.date,'2026-11-03');
const c = `Café Central
Herrengasse 14
1010 Wien
Gesamt 48,20
inkl. 19% MwSt 7,70`;
r = parseReceipt(c); console.log(r); assert.equal(r.gross[19], 48.2);
// Trinkgeld nach der ersten "Summe", aber in der Gesamtsumme enthalten: nicht doppelt zählen
r = parseReceipt(`Gasthaus Krone
Marktplatz 1
80331 München
12.11.2026
Summe 50,00
19% MwSt 7,98 Netto 42,02 Brutto 50,00
Trinkgeld 5,00
Gesamt 55,00`);
assert.equal(r.tip, 5); assert.equal(r.total, 55); assert.equal(r.gross[19], 50); assert.equal(r.gross[0], null);
// EC-Beleg ohne MwSt: Betrag + Trinkgeld = Gesamt
r = parseReceipt(`Kartenzahlung girocard
Betrag EUR 50,00
Trinkgeld EUR 5,00
Gesamt EUR 55,00`);
assert.equal(r.tip, 5); assert.equal(r.gross[19], 50);
// Zwischensumme, dann Trinkgeld, dann Summe ganz oben gefunden
r = parseReceipt(`Bistro
Zwischensumme 40,00
Trinkgeld 4,00
zu zahlen 44,00`);
assert.equal(r.tip, 4); assert.equal(r.gross[19], 40);
// Trinkgeld nach der Summe (nicht enthalten)
r = parseReceipt(`Bistro
Summe 40,00
Trinkgeld 4,00`);
assert.equal(r.tip, 4); assert.equal(r.total, 40); assert.equal(r.gross[19], 40);
// "Summe inkl. Trinkgeld" ist eine Summe, kein Trinkgeld
r = parseReceipt(`Bistro
Summe 40,00
19% MwSt 6,39 Netto 33,61 Brutto 40,00
Summe inkl. Trinkgeld 45,00`);
assert.equal(r.tip, 5); assert.equal(r.total, 45); assert.equal(r.gross[19], 40); assert.equal(r.gross[0], null);
// Trinkgeldvorschläge zählen nicht
r = parseReceipt(`Bistro
Summe 40,00
Trinkgeldvorschlag 10% 4,00`);
assert.equal(r.tip, null); assert.equal(r.gross[19], 40);
assert.equal(parseAmount('1.234,56'), 1234.56); assert.equal(parseAmount('12.50'), 12.5);
console.log('OK');
