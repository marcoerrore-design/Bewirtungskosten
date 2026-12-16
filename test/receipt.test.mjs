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

// Echte Texterkennung (Tesseract) von fotografierten Testbons: Störzeichen am Rand, verlesene Ziffern, verschluckte Sätze
const ocr1 = "      ** Gasthaus Zum Löwen »*\n\nE    Marktplatz 3\n\nA    93047 Regensburg\n\nSE Tel. 0941 556677\n\n©    Rechnung Nr. 20231             Tisch 12\n\nA   Datum: 21.10.2026             19:42\n\n3    Bed.: Anna\n\n-    2x Schweinebraten                 29,80 A\n\n;    1x Spätzle                       12,50 A\n3x Helles 8,51                 13,50 A    ;\n1x Apfelschortie                     3,90 A    ;\nSUMME EUR                   so, |\nMwStX Netto MwSt Brutto             }\nA 19%    50,17    9,53    59,70             .\nGegeben Bar                      70,00    3\nRückgeld                         16,3\nVielen Dank für Ihren Besuch!             B\n\nEd na TE\n\n";
r = parseReceipt(ocr1); // Summe unlesbar ("so, |"), größter Betrag wäre "Gegeben 70,00"
assert.equal(r.total, 59.7); assert.equal(r.gross[19], 59.7); assert.equal(r.name, 'Gasthaus Zum Löwen');
assert.equal(r.street, 'Marktplatz 3'); assert.equal(r.zip, '93047'); assert.equal(r.city, 'Regensburg'); assert.equal(r.date, '2026-10-21');
const ocr2 = "    Steakhaus Asado\n\n    Königsallee 60\n\n4    48212 Düsseldorf\n\nBE Rechnung                        #5521\n\n.    Datum 02.10.2026              Zeit 20:58\nRumpsteak 300g                    38,50\nFilet 250g                     44,00\nPommes                           5,50\nRotwein Fl.                     42,00    ;\nWasser                           7,00    j\nZU ZAHLEN                        137,00    ;\nMwSt 19,00 %                  21,87\nNetto                          ıs,ı3\nVisa                           137,00    E\n\n";
r = parseReceipt(ocr2); // "ZU ZAHLEN 137,66" statt 137,00
assert.equal(r.total, 137); assert.equal(r.gross[19], 137); assert.equal(r.name, 'Steakhaus Asado'); assert.equal(r.street, 'Königsallee 60');
const ocr3 = "CAFE KÖNIG                              .\nLichtentaler Str. 12                   #\n76530 Baden-Baden                           E\n12.11.26 09:31 Kasse 2\n2 Kännchen Kaffee               11,80 B   4\n2 Frühstück klein              19,80 B\n1 0-Saft                          4,20 A\n\n;   Summe                           35,80\nB= 7%           Netto 29,53 MwSt 2,07\n\na A= 19%           Netto 3,53 MwSt 0,67\n\nec-Karte                        35,80\n\n";
r = parseReceipt(ocr3); // "B = 7%" nicht erkannt, Satz aus Netto/MwSt
assert.equal(r.gross[7], 31.6); assert.equal(r.gross[19], 4.2); assert.equal(r.gross[0], null); assert.equal(r.total, 35.8);
r = parseReceipt('Trattoria Bella Vista                        -\nLindenstr 22                           :\n10969 Berlin                              8\nGesamt 48,00');
assert.equal(r.name, 'Trattoria Bella Vista'); assert.equal(r.street, 'Lindenstr 22'); assert.equal(r.zip, '10969'); assert.equal(r.city, 'Berlin');
r = parseReceipt('A       Hotel am Stadtpark\n\nE Parkallee 1.3\n\nSE 20144 Hamburg\nRechnungsbetrag 129,50');
assert.equal(r.name, 'Hotel am Stadtpark'); assert.equal(r.street, 'Parkallee 1-3'); assert.equal(r.zip, '20144');
// Datum
for (const [t, d] of [['Datum 21. 10. 2026', '2026-10-21'], ['21. Okt. 2026', '2026-10-21'], ['Wasser 6.80 4.20\n15.11.2026', '2026-11-15'], ['03/11/2026', '2026-11-03'], ['12.50 EUR', null]])
  assert.equal(ctx.Receipt.parseDate(t), d, t);
console.log('OK');

// Druckgröße der Belege: Originalgröße statt seitenfüllend
{
  const { printSize } = ctx.Receipt;
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.1, `${a} ≈ ${b}`);
  let s = printSize(800, 2400, false, 174, 255);   // Foto Kassenbon → 80 mm breit
  near(s.w, 80); near(s.h, 240);
  s = printSize(600, 3600, false, 174, 255);       // sehr langer Bon → auf Seitenhöhe verkleinert
  near(s.h, 255); near(s.w, 42.5);
  s = printSize(1414, 2000, false, 174, 255);      // Foto A4-Rechnung → Seitenbreite
  near(s.w, 174);
  s = printSize(454, 1200, true, 174, 255);        // PDF-Bon 80 mm (Faktor 2) → echte Größe
  near(s.w, 80.1);
  s = printSize(1190, 1684, true, 174, 255);       // PDF A4 → eingepasst
  assert.ok(s.w <= 174 && s.h <= 255);
  assert.equal(printSize(0, 0, false, 174, 255), null);
}
console.log('printSize ok');

// Währung erkennen (Schweizer Franken & Co.)
{
  const { detectCurrency } = ctx.Receipt;
  const ch = `Restaurant Zunfthaus
Limmatquai 40
CH-8001 Zürich
MWST-Nr. CHE-123.456.789 MWST
16.12.2026 19:42
2 Zürcher Geschnetzeltes   78.00
1 Flasche Wasser            8.50
Total CHF                  86.50
MWST 8.1% von 80.02          6.48
Visa                       86.50`;
  let r = parseReceipt(ch);
  assert.equal(r.currency, 'CHF'); assert.equal(r.total, 86.5); assert.equal(r.date, '2026-12-16');
  // Nur Schweizer Merkmale, kein „CHF“ auf dem Bon
  assert.equal(detectCurrency('Café Sprüngli\nTotal 23.40\nMWST 2.6% 0.59'), 'CHF');
  assert.equal(detectCurrency('UID CHE-109.322.551\nSumme 45.00'), 'CHF');
  // Euro-Umrechnung als Service auf einem Schweizer Bon: Franken bleibt die Belegwährung
  assert.equal(detectCurrency('Total CHF 50.00\nTotal EUR 53.10'), 'CHF');
  assert.equal(detectCurrency('Fr. 12.50 Kaffee'), 'CHF');
  // Deutscher Bon: Wochentag „Fr.“ ist keine Währung
  assert.equal(detectCurrency('Fr. 15.11.2026\nSUMME EUR 31,30'), 'EUR');
  assert.equal(detectCurrency('Fr., 15.11.2026 Summe 31,30'), null);
  assert.equal(detectCurrency(a), 'EUR');
  assert.equal(detectCurrency('Summa 245,00 kr'), 'KR');
  assert.equal(detectCurrency('Total DKK 412,00'), 'DKK');
}
console.log('currency ok');

// Isländische Kronen: Beträge ohne Nachkommastellen
{
  const is = `Kaffibarinn
Bergstaðastræti 1
101 Reykjavík
Kt. 550169-1239  Sími 551 1588
15.12.2026 20:14
2 Bjór            3.800 kr
1 Hamborgari      2.990 kr
Samtals           6.790 kr
VSK 24%           1.314
Kort              6.790`;
  let r = parseReceipt(is, { country: 'IS' });
  assert.equal(r.currency, 'KR'); assert.equal(r.total, 6790); assert.equal(r.date, '2026-12-15'); assert.equal(r.gross[19], 6790);
  r = parseReceipt('Total ISK 12 990\n2 Lamb 11.990\nKaffi 1 000', {});
  assert.equal(r.currency, 'ISK'); assert.equal(r.total, 12990);
  // Ohne Island bleibt alles wie bisher: ganze Zahlen sind keine Beträge
  r = parseReceipt(is, { country: 'DE' });
  assert.notEqual(r.total, 6790);
  // Isländischer Bon mit Nachkommastellen: normale Erkennung
  r = parseReceipt('Samtals 4.590,00 kr\nKort 4.590,00', { country: 'IS' });
  assert.equal(r.total, 4590);
}
console.log('isk ok');
