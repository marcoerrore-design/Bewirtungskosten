// Heuristisches Auslesen von Kassenbons / Rechnungen (Text aus OCR oder PDF).
// Alles, was hier erkannt wird, landet nur als Vorschlag im Formular und bleibt änderbar.
(function (root) {
'use strict';
const AMOUNT_RE = /(?<![\d,.])-?\d{1,3}(?:[.\s']\d{3})*[,.]\d{2}(?![\d%])/g;
// Isländische Kronen haben keine Nachkommastellen: „4.590 kr“, „12 990“, „590“.
// Nicht als Betrag: Datum/Uhrzeit (15.12.2026, 19:42), Prozent (24 %), Teile von Telefonnummern und längeren Ziffernfolgen.
const AMOUNT_INT_RE = /(?<![\d,.:\/+-])(?:\d{1,3}(?:[.\s]\d{3})+|\d{1,6})(?![\d%:\/]|[,.]\d|\s\d{3}(?!\d)|\s*%)/g;
let amountRe = AMOUNT_RE;

function parseAmount(s) {
  if (s == null) return NaN;
  let t = String(s).trim().replace(/[€\s']/g, '');
  if (!t) return NaN;
  const lastComma = t.lastIndexOf(','), lastDot = t.lastIndexOf('.');
  const dec = Math.max(lastComma, lastDot);
  if (dec >= 0 && t.length - dec - 1 <= 2) {
    t = t.slice(0, dec).replace(/[.,]/g, '') + '.' + t.slice(dec + 1);
  } else {
    t = t.replace(/[.,]/g, '');
  }
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

function amountsIn(line) {
  if (amountRe === AMOUNT_INT_RE && /\b(?:tel|sími|simi|fax|kt\.|kennitala|vsk[- ]?nr|nr\.)/i.test(line)) return [];
  return (line.match(amountRe) || []).map(parseAmount).filter((n) => Number.isFinite(n));
}

const near = (a, b, tol = 0.02) => Math.abs(a - b) <= tol;
const r2 = (n) => Math.round(n * 100) / 100;

// Ermittelt aus den Zahlen einer MwSt-Zeile den Bruttobetrag für den Satz `rate`.
function grossFromVatLine(nums, rate, line = '') {
  const f = rate / 100;
  const n = nums.filter((x) => x > 0);
  // Tripel Netto + Steuer = Brutto
  for (let i = 0; i < n.length; i++)
    for (let j = 0; j < n.length; j++)
      for (let k = 0; k < n.length; k++)
        if (i !== j && j !== k && i !== k && near(n[i] + n[j], n[k]) && near(n[i] * f, n[j], Math.max(0.03, n[k] * 0.002)))
          return r2(n[k]);
  // Paare
  for (let i = 0; i < n.length; i++)
    for (let j = 0; j < n.length; j++) {
      if (i === j) continue;
      const a = n[i], b = n[j];
      if (near(a * f, b, 0.03) && a > b) return r2(a + b); // Netto, Steuer
      if (near(b * f / (1 + f), a, 0.03) && b > a) return r2(b); // Steuer, Brutto
      if (near(a * (1 + f), b, 0.03) && b > a) return r2(b); // Netto, Brutto
    }
  if (n.length === 1) {
    const x = n[0];
    if (/netto|net\b/i.test(line)) return r2(x * (1 + f));
    if (/brutto|umsatz|gesamt/i.test(line)) return r2(x);
  }
  return null;
}

const RATE_RES = [
  { rate: 19, re: /(?<![\d,.])19(?:[,.]0{1,2})?\s*%|mwst\.?\s*19\b|ust\.?\s*19\b/i },
  { rate: 7, re: /(?<![\d,.])7(?:[,.]0{1,2})?\s*%|mwst\.?\s*7\b|ust\.?\s*7\b/i },
];

// Zuordnung "A = 19 %" / "B = 7 %" wie auf vielen Kassenbons
function letterRateMap(lines) {
  const map = {};
  for (const l of lines) {
    const m = [...l.matchAll(/\b([A-D])\s*[=:]?\s*(19|7|0)(?:[,.]0{1,2})?\s*%/g)];
    for (const x of m) map[x[1]] = Number(x[2]);
  }
  return map;
}

const TOTAL_KEYS = [
  /zu\s*zahlen|endbetrag|gesamtbetrag|rechnungsbetrag|(?:summe|total|gesamt)\s*(?:eur|chf|sfr|fr\.)/i,
  /\bsumme\b|\bgesamt\b|\btotal\b|\btotaal\b|\bsumma\b|\bi\s*alt\b|\byhteens|\bsamtals\b|til\s*greiðslu|\balls\b/i,
  /\bbar\b|\bec[- ]?karte|kartenzahlung|girocard|visa|mastercard|amex|\bkarte\b|\bbetrag\b/i,
];
const TIP_RE = /trinkgeld|\btip\b|gratuity|\bfooi\b|dricks|drikkepenger|tippi|þjórfé/i;
// Zeilen wie "Trinkgeldvorschlag 10 %" nennen nur einen Vorschlag, kein gezahltes Trinkgeld
const TIP_SUGGEST_RE = /vorschlag|empfehlung|empfohlen|suggest/i;
// Zeilen wie "Summe inkl. Trinkgeld" oder "Total mit Tip" sind eine Gesamtsumme, kein Trinkgeld
const TIP_TOTAL_RE = /inkl|incl|einschl|\bmit\b|\bsumme\b|\bgesamt|\btotal\b|endbetrag|zu\s*zahlen/i;
const HEADER_WORDS = /^(rechnung|quittung|beleg|bon|kassenbon|bewirtung|kopie|duplikat|willkommen|herzlich|tisch|table|bedienung|kasse)/i;

const MONTHS = { jan: 1, feb: 2, mär: 3, mae: 3, mar: 3, apr: 4, mai: 5, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, dez: 12, dec: 12 };
function parseDate(text) {
  // Auch mit Leerzeichen, wie die Texterkennung sie gern einfügt: "21. 10. 2026", "21.10 .2026"
  // Erstes gültiges Datum nehmen (Beträge wie "6.80 4.20" oder Telefonnummern nicht als Datum lesen)
  for (const x of text.matchAll(/(?<![\d,.])(\d{1,2}) ?[.\/-] ?(\d{1,2}) ?[.\/-] ?(\d{4}|\d{2})(?![\d,]|\.\d)/g)) {
    let [, d, mo, y] = x;
    if (y.length === 2) y = '20' + y;
    const dd = Number(d), mm = Number(mo);
    if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12 && y >= '2000') return `${y}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  }
  let m = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  // "21. Okt. 2026", "5 November 2026"
  m = text.match(/\b(\d{1,2})\.? ?([A-Za-zÄäÖöÜü]{3})[a-zäöü]*\.? ?(20\d{2})\b/);
  if (m && MONTHS[m[2].toLowerCase()] && Number(m[1]) >= 1 && Number(m[1]) <= 31) return `${m[3]}-${String(MONTHS[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}

// OCR-Zeile säubern: Störzeichen vom Rand des Bons (Tischkante, Schatten) am Zeilenanfang und -ende entfernen,
// gesperrt gedruckte Wörter („S U M M E“) zusammenziehen. Braucht die Original-Abstände (preserve_interword_spaces).
const JUNK = /^[^\p{L}\p{N}€%#*]{1,3}$/u;
function cleanLine(raw) {
  let l = String(raw).replace(/\t/g, '    ').trim();
  for (let i = 0; i < 3; i++) {
    const before = l;
    // Satzzeichen-Krümel oder einzelnes Zeichen mit großem Abstand am Anfang, z. B. "}    93047 Regensburg", "A    Hotel …"
    l = l.replace(/^(\S{1,3})\s+(?=\S)/, (m, t) => (JUNK.test(t) || (t.length === 1 && /\s{3,}$/.test(m) && !/^\s*[=:]?\s*\d+(?:[,.]\d+)?\s*%/.test(l.slice(m.length))) ? '' : m));
    // … und am Ende, z. B. "Trattoria Bella Vista   -", "59,70    E", "10969 Berlin      8"
    l = l.replace(/\s+(\S{1,3})$/, (m, t) => (JUNK.test(t) || (t.length <= 2 && /^\s{3,}/.test(m) && !/\d[,.]\d{2}$/.test(t)) ? '' : m));
    if (l === before) break;
  }
  l = l.replace(/\b(?:[A-ZÄÖÜ] ){2,}[A-ZÄÖÜ]\b/g, (m) => m.replace(/ /g, ''));
  return l.replace(/\s+/g, ' ').trim();
}

// Steuersatz einer MwSt-Zeile aus einem Paar Netto/Steuer erkennen (nur eindeutig 19 % oder 7 %)
function rateFromRatio(nums) {
  const n = nums.filter((x) => x > 0), found = new Set();
  for (const a of n) for (const b of n) {
    if (a <= b || b < 0.05) continue;
    for (const rate of [19, 7]) if (near(a * rate / 100, b, Math.max(0.02, a * 0.0005))) found.add(rate);
  }
  return found.size === 1 ? [...found][0] : null;
}

// Ein Betrag gilt als bestätigt, wenn ihn zwei andere Beträge des Bons als Netto + Steuer (19 % / 7 %) ergeben.
function confirmed(x, all) {
  for (const a of all) for (const b of all)
    if (a > b && near(a + b, x, 0.005) && (near(a * 0.19, b, 0.03) || near(a * 0.07, b, 0.03))) return true;
  return false;
}
// Ziffern, die die Texterkennung gern verwechselt (0/6/8/9/3/5): gleiche Länge, höchstens zwei Ziffern anders
const lookalike = (a, b) => {
  const x = a.toFixed(2), y = b.toFixed(2);
  if (x.length !== y.length || x === y) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) { if (!/[068935]/.test(x[i]) || !/[068935]/.test(y[i])) return false; d++; }
  return d <= 2;
};
// Gesamtsumme gegenprüfen: Ist sie falsch gelesen (137,66 statt 137,00), steht der richtige Betrag meist noch einmal
// auf dem Bon (Kartenzahlung, Brutto) und lässt sich aus Netto + Steuer bestätigen.
// Steht die Summe nicht lesbar neben „Summe“, ist der größte Betrag oft „Gegeben“; dann lieber die Brutto-Summe der MwSt-Aufstellung.
function checkTotal(total, lines, gross, tip) {
  const all = lines.flatMap(amountsIn);
  const vat = r2((gross[19] || 0) + (gross[7] || 0));
  const vatOk = vat > 0 && (all.filter((x) => near(x, vat, 0.001)).length > 1 || confirmed(vat, all));
  if (total == null) return vatOk ? vat : total;
  if (all.filter((x) => near(x, total, 0.001)).length > 1 || confirmed(total, all)) return total;
  // Summe = Zwischensumme + Trinkgeld: kein Lesefehler, sondern die Summe inklusive Trinkgeld
  if (tip != null && all.some((x) => near(x + tip, total, 0.005))) return total;
  const alt = [...new Set(all)].filter((x) => lookalike(total, x) && confirmed(x, all));
  if (alt.length === 1) return alt[0];
  const keyed = lines.some((l) => (TOTAL_KEYS[0].test(l) || TOTAL_KEYS[1].test(l)) && amountsIn(l).some((x) => near(x, total, 0.001)));
  return !keyed && vatOk && vat < total && !lines.some((l) => TIP_RE.test(l)) ? vat : total;
}

// Währung des Belegs: ISO-Code (EUR, CHF, …), 'KR' für Kronen ohne Landesangabe, null wenn nichts zu sehen ist.
// Gezählt wird, wie oft eine Währung vorkommt; Schweizer Belege erkennt man auch an der UID (CHE-123.456.789)
// und an den Schweizer MWST-Sätzen (8,1 % / 2,6 % / 3,8 %, bis 2023 7,7 % / 2,5 % / 3,7 %).
// Steht auf einem Schweizer Bon zusätzlich ein Euro-Betrag (Umrechnung als Service), gewinnt die Landeswährung bei Gleichstand.
const CUR_RES = [
  // „Fr. 12.50“, aber nicht der Wochentag „Fr. 15.11.2026“
  ['CHF', /\bCHF\b|\bS?Fr\.(?=\s*\d+[.,]\d{2}(?![.,]?\d))|\bSFr\b/gi],
  ['EUR', /\bEUR\b|€|\bEuro\b/gi],
  ['GBP', /\bGBP\b|£/g],
  ['USD', /\bUSD\b|US\$/g],
  ['DKK', /\bDKK\b/g], ['SEK', /\bSEK\b/g], ['NOK', /\bNOK\b/g], ['ISK', /\bISK\b/g],
  ['PLN', /\bPLN\b|\bzł\b/gi], ['CZK', /\bCZK\b|\bKč\b/g], ['HUF', /\bHUF\b/g],
  ['KR', /(?<!\p{L})kr\.?(?=\s*\d)|\d\s*kr\b/giu],
];
function detectCurrency(text) {
  const s = String(text || '');
  const n = {};
  for (const [cur, re] of CUR_RES) n[cur] = (s.match(re) || []).length;
  // Schweizer Merkmale zählen wie ein Treffer
  if (/\bCHE[- ]?\d{3}[. ]?\d{3}[. ]?\d{3}\b/.test(s)) n.CHF++;
  if (/MWST[^\n]{0,30}(?<![\d,.])(?:8[.,]1|2[.,]6|3[.,]8|7[.,]7|2[.,]5|3[.,]7)0?\s*%|(?<![\d,.])(?:8[.,]1|2[.,]6|3[.,]8)0?\s*%[^\n]{0,30}MWST/i.test(s)) n.CHF++;
  let best = null;
  for (const [cur] of CUR_RES) {
    if (!n[cur]) continue;
    if (!best || n[cur] > n[best] || (n[cur] === n[best] && best === 'EUR')) best = cur;
  }
  return best;
}

// Ganze Beträge ohne Nachkommastellen lesen: bei isländischen Kronen (ISK auf dem Beleg, oder „kr“ bzw. keine Angabe
// bei einer Location in Island), solange der Beleg keine Beträge mit zwei Nachkommastellen enthält.
function wholeAmounts(text, cur, country) {
  if (!(cur === 'ISK' || (country === 'IS' && (cur === 'KR' || cur == null)))) return false;
  const noDates = String(text || '').replace(/\d{1,2} ?[.\/-] ?\d{1,2} ?[.\/-] ?\d{2,4}/g, ' ');
  return !(noDates.match(AMOUNT_RE) || []).length;
}
function parseReceipt(text, opts = {}) {
  const cur = detectCurrency(text);
  amountRe = wholeAmounts(text, cur, opts.country) ? AMOUNT_INT_RE : AMOUNT_RE;
  try { return parse(text, cur); } finally { amountRe = AMOUNT_RE; }
}
function parse(text, cur) {
  const lines = String(text || '').split(/\r?\n/).map(cleanLine).filter(Boolean);
  const res = { date: parseDate(text || ''), currency: cur, total: null, tip: null, gross: { 19: null, 7: null, 0: null }, name: null, street: null, zip: null, city: null };

  // Kopf: Name, Straße, PLZ/Ort
  const head = lines.slice(0, 12);
  for (const l of head) {
    const pm = l.match(/\b(?:(?:D|A|CH|NL|DK|S|SE|N|NO|FI|L|B)[- ])?(\d{4,5}|\d{3}\s\d{2}|\d{4}\s?[A-Z]{2})\s+([A-ZÄÖÜÅØÆ][A-Za-zÄÖÜäöüßÅØÆåøæéè .'\/-]{1,40})$/);
    if (pm && !res.zip && !/tel|fax|uid|ust|steuer|st-?nr/i.test(l)) { res.zip = pm[1].replace(/\s+(?=[A-Z])/, ' '); res.city = pm[2].trim(); continue; }
    if (!res.street && /(str\.|str\b|straße|strasse|weg\b|platz\b|gasse\b|allee\b|ring\b|damm\b|ufer\b|markt\b|gade\b|gatan\b|gata\b|straat\b|laan\b|plein\b|gracht\b|vej\b|veien\b)/i.test(l) && /\d/.test(l)) { res.street = l.replace(/^[A-Za-z] (?=[A-ZÄÖÜ][a-zäöüß])/, '').replace(/(\d)\.(\d{1,2})$/, '$1-$2'); continue; }
  }
  for (const l of head.slice(0, 5)) {
    const letters = (l.match(/[A-Za-zÄÖÜäöüß]/g) || []).length;
    if (letters >= 3 && !HEADER_WORDS.test(l) && !/\d{4,}/.test(l) && l !== res.street) { res.name = l.replace(/[*_=~»«•·|]+/g, '').replace(/\s+/g, ' ').trim(); break; }
  }

  // Trinkgeld
  let tipIdx = -1, tipTotal = null, tipTotalIdx = -1;
  lines.forEach((l, i) => {
    if (!TIP_RE.test(l) || TIP_SUGGEST_RE.test(l)) return;
    const a = amountsIn(l);
    if (!a.length) return;
    if (TIP_TOTAL_RE.test(l)) { if (tipTotal == null) { tipTotal = Math.max(...a); tipTotalIdx = i; } }
    else if (res.tip == null) { res.tip = a[a.length - 1]; tipIdx = i; }
  });

  // Gesamtsumme
  let totalIdx = -1;
  outer: for (const re of TOTAL_KEYS) {
    for (let i = lines.length - 1; i >= 0; i--) {
      const l = lines[i];
      if (!re.test(l) || TIP_RE.test(l) || /netto|mwst|ust|steuer|zwischen|rückgeld|gegeben|change/i.test(l)) continue;
      let a = amountsIn(l);
      if (!a.length && lines[i + 1]) a = amountsIn(lines[i + 1]);
      if (a.length) { res.total = Math.max(...a); totalIdx = i; break outer; }
    }
  }
  if (res.total == null) {
    const all = lines.filter((l) => !TIP_RE.test(l) || TIP_TOTAL_RE.test(l)).flatMap(amountsIn);
    if (all.length) res.total = Math.max(...all);
  }
  // "Summe inkl. Trinkgeld": das ist der gezahlte Betrag; ohne eigene Trinkgeld-Zeile ergibt sich das Trinkgeld aus der Differenz
  let inclLine = false;
  if (tipTotal != null && (res.total == null || tipTotal > res.total + 0.005)) {
    if (res.tip == null && res.total != null) { res.tip = r2(tipTotal - res.total); tipIdx = tipTotalIdx; }
    res.total = tipTotal; totalIdx = tipTotalIdx; inclLine = true;
  }

  // MwSt-Aufteilung
  const letters = letterRateMap(lines);
  for (const l of lines) {
    if (TIP_RE.test(l)) continue;
    let rate = null;
    for (const { rate: r, re } of RATE_RES) if (re.test(l)) { rate = r; break; }
    if (rate == null) {
      const lm = l.match(/^([A-D])\s+(?:=\s*)?\d/);
      if (lm && letters[lm[1]] != null && /mwst|ust|netto|brutto|steuer|%/i.test(lines.join(' '))) rate = letters[lm[1]];
    }
    // Satz nicht lesbar (z. B. „B = 7%“ verschluckt): aus dem Verhältnis Netto zu Steuer ableiten
    if (rate == null && /netto|mwst|ust|steuer/i.test(l)) rate = rateFromRatio(amountsIn(l));
    if (rate == null || rate === 0 || res.gross[rate] != null) continue;
    const nums = amountsIn(l.replace(/(?<![\d,.])(19|7)(?:[,.]0{1,2})?\s*%/g, ' '));
    const g = grossFromVatLine(nums, rate, l);
    if (g != null) res.gross[rate] = g;
  }
  res.total = checkTotal(res.total, lines, res.gross, res.tip);

  // Fallbacks
  const known = r2((res.gross[19] || 0) + (res.gross[7] || 0));
  const included = res.tip != null && res.total != null && res.total > res.tip * 2 &&
    (inclLine || tipIncluded(lines, res, known, tipIdx, totalIdx));
  // Speisen und Getränke = Summe ohne Trinkgeld (das Trinkgeld steht im eigenen Feld und wird dort hinzugerechnet)
  const base = res.total != null ? r2(res.total - (included ? res.tip : 0)) : null;
  if (base != null) {
    if (!known) res.gross[19] = base;
    else if (base - known > 0.05) res.gross[0] = r2(base - known);
  }
  return res;
}

// Ist das Trinkgeld in der erkannten Summe schon enthalten?
function tipIncluded(lines, res, known, tipIdx, totalIdx) {
  const { tip, total } = res;
  // Mit MwSt-Aufteilung entscheiden die Beträge: Aufteilung + Trinkgeld = Summe bzw. Aufteilung = Summe
  if (known > 0) {
    if (near(known + tip, total, 0.05)) return true;
    if (near(known, total, 0.05)) return false;
  }
  // Eine Zwischensumme, die zusammen mit dem Trinkgeld die Summe ergibt
  const sub = lines.some((l, i) => i !== totalIdx && !TIP_RE.test(l) && amountsIn(l).some((a) => near(a + tip, total)));
  if (sub) return true;
  // Sonst die Reihenfolge: Trinkgeld-Zeile vor der Summen-Zeile
  return tipIdx >= 0 && totalIdx > tipIdx;
}

// Druckgröße einer Belegseite in mm, möglichst wie das Original.
// PDF-Seiten werden mit Faktor 2 gerendert (144 px je Zoll), ihre echte Größe ist also bekannt.
// Bei Fotos ist sie es nicht: Schmale, lange Bilder sind fast immer Kassenbons (Bonrolle ~80 mm),
// alles andere (A4-Rechnung, quer) wird wie bisher auf die Seite eingepasst.
// Es wird nie über die geschätzte Originalgröße hinaus vergrößert, nur verkleinert, wenn es nicht passt.
const RECEIPT_MM = 80;
function printSize(pxW, pxH, isPdf, maxW, maxH) {
  if (!(pxW > 0 && pxH > 0)) return null;
  let w, h;
  if (isPdf) { w = pxW * 25.4 / 144; h = pxH * 25.4 / 144; }
  else if (pxH / pxW >= 1.5) { w = RECEIPT_MM; h = w * pxH / pxW; }
  else { w = maxW; h = w * pxH / pxW; }
  const k = Math.min(1, maxW / w, maxH / h);
  return { w: w * k, h: h * k };
}

root.Receipt = { printSize, parseReceipt, detectCurrency, parseAmount, parseDate, grossFromVatLine };
})(typeof window !== 'undefined' ? window : globalThis);
