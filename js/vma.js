// Kürzung des Verpflegungsmehraufwands bei Mahlzeitengestellung (§ 9 Abs. 4a Satz 8 EStG).
// Frühstück (und Brunch) 20 %, Mittag- und Abendessen je 40 % der vollen Tagespauschale (24 h)
// des Landes bzw. Ortes, an dem die Mahlzeit stattfindet. Die Kürzung gilt auch an An- und Abreisetagen.
// Getränke allein (Kaffee, Wasser, Softdrinks, Alkohol) sind keine Mahlzeit: keine Kürzung.
// Hat der Mitarbeiter an dem Tag keinen Anspruch auf Verpflegungsmehraufwand, wird ebenfalls nichts gekürzt.
// Über die Kürzung wird erst entschieden, wenn jeder Beleg auf Speisen geprüft ist:
// mindestens ein Beleg mit Speisen = Kürzung nach Mahlzeit, alle Belege nur Getränke = keine Kürzung.
(function (root) {
'use strict';
// Beträge in €: full = 24 h, partial = An-/Abreisetag bzw. mehr als 8 h, night = Übernachtungspauschale
// Inland: § 9 Abs. 4a EStG. Ausland: BMF-Schreiben vom 05.12.2025 (gültig ab 01.01.2026).
const RATES = {
  2026: {
    source: 'BMF-Schreiben vom 05.12.2025 (Auslandsreisekosten ab 01.01.2026); Inland § 9 Abs. 4a EStG',
    countries: {
      DE: { full: 28, partial: 14, night: 20 },
      AT: { full: 50, partial: 33, night: 117 },
      CH: { full: 70, partial: 47, night: 195, label: 'übriges Land',
        cities: [
          { names: ['bern', 'berne'], label: 'Bern', full: 82, partial: 55, night: 195 },
          { names: ['genf', 'geneve', 'geneva', 'ginevra'], label: 'Genf', full: 70, partial: 47, night: 197 },
        ] },
      LI: { full: 57, partial: 38, night: 234 },
      NL: { full: 58, partial: 39, night: 167 },
      BE: { full: 59, partial: 40, night: 141 },
      LU: { full: 63, partial: 42, night: 139 },
      DK: { full: 75, partial: 50, night: 183 },
      SE: { full: 66, partial: 44, night: 140 },
      NO: { full: 75, partial: 50, night: 139 },
      FI: { full: 54, partial: 36, night: 171 },
      IS: { full: 62, partial: 41, night: 187 },
    },
  },
};
const SHARE = { 'Frühstück': 0.2, 'Brunch': 0.2, 'Mittagessen': 0.4, 'Abendessen': 0.4, 'Getränke': 0 };
const DRINKS = 'Getränke';
// Seit 01.01.2026 gilt für Speisen in der Gastronomie dauerhaft 7 %, Getränke bleiben bei 19 %.
// Ein inländischer Beleg ab 2026 nur mit 19 % deutet daher auf eine reine Getränkebewirtung hin.
const FOOD_7_SINCE = 2026;
function drinksOnlyByTax({ country, date, gross }) {
  const year = date ? Number(String(date).slice(0, 4)) : new Date().getFullYear();
  const g = gross || {};
  return (country || 'DE') === 'DE' && year >= FOOD_7_SINCE && (g[19] || 0) > 0 && !(g[7] || 0);
}
// Prüfstand der Belege. foods: je Beleg 'ja' (Speisen), 'nein' (nur Getränke) oder leer (noch nicht geprüft).
function foodCheck(foods) {
  const list = Array.isArray(foods) ? foods : [];
  const open = [], food = [], drinks = [];
  list.forEach((f, i) => (f === 'ja' ? food : f === 'nein' ? drinks : open).push(i + 1));
  const status = !list.length ? 'none' : open.length ? 'open' : food.length ? 'food' : 'drinks';
  return { total: list.length, open, food, drinks, status };
}
// Texte über I18n (Deutsch/Englisch); ohne I18n (Tests unter Node) deutsch
const T = (s, v) => (root.I18n ? root.I18n.t(s, v) : String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m)));
const nos = (a) => (a.length > 1 ? T('Belege {list} und {last}', { list: a.slice(0, -1).join(', '), last: a[a.length - 1] }) : T('Beleg {n}', { n: a[0] }));
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]/g, '');
const r2 = (n) => Math.round(n * 100) / 100;

function table(year) {
  const ys = Object.keys(RATES).map(Number).sort((a, b) => a - b);
  let y = ys[0];
  for (const k of ys) if (k <= year) y = k;
  return { year: y, ...RATES[y], exact: y === year };
}

// Liefert die maßgebliche Pauschale für Land/Ort und Jahr, oder null wenn das Land fehlt.
function rateFor(country, city, year) {
  const t = table(year || new Date().getFullYear());
  const c = t.countries[country];
  if (!c) return null;
  const n = norm(city);
  const hit = (c.cities || []).find((x) => x.names.some((m) => n === m || n.startsWith(m)));
  const r = hit || c;
  return { year: t.year, exact: t.exact, source: t.source, country, place: hit ? hit.label : (c.label || ''), full: r.full, partial: r.partial, night: r.night };
}

// Berechnet die Kürzung. meal: Frühstück | Brunch | Mittagessen | Abendessen | Getränke (Mahlzeit der 1. Location)
// places: weitere Locations desselben Tages [{ city, meal }]. Jede Mahlzeitart wird je Tag nur einmal gekürzt
// (Brunch zählt als Frühstück), insgesamt höchstens bis zur vollen Tagespauschale.
// claim: Anspruch auf Verpflegungsmehraufwand an diesem Tag (Standard: ja). Ohne Anspruch keine Kürzung.
// foods: Prüfung der Belege auf Speisen (siehe foodCheck). Ohne Angabe zählt allein die Mahlzeit.
const kindOf = (meal) => (meal === 'Brunch' ? 'Frühstück' : meal);
function compute({ country, city, date, meal, claim = true, foods, places = [] }) {
  const year = date ? Number(String(date).slice(0, 4)) : new Date().getFullYear();
  const cc = country || 'DE';
  const locs = [{ no: 1, city, meal: meal || '' }, ...places.map((q, i) => ({ no: i + 2, city: q.city, meal: q.meal || '' }))];
  const multi = locs.length > 1;
  const rate = rateFor(cc, city, year);
  const check = foodCheck(foods);
  const at = (l) => (multi ? T(' bei der {n}. Location', { n: l.no }) : '');
  if (claim === false) return { ok: true, rate, meal, mealKind: kindOf(meal), noClaim: true, drinksOnly: meal === DRINKS, check, multi, items: [], share: 0, cut: 0, restFull: 0, restPartial: 0 };
  if (check.status === 'open') return { ok: false, pending: true, rate, meal, check, multi,
    reason: T(check.open.length > 1 ? 'Noch offen: Erst alle Belege auf Speisen prüfen ({list} sind noch nicht geprüft). Bis dahin wird nicht über die Kürzung entschieden.' : 'Noch offen: Erst alle Belege auf Speisen prüfen ({list} ist noch nicht geprüft). Bis dahin wird nicht über die Kürzung entschieden.', { list: nos(check.open) }) };
  // Alle Belege nur Getränke: an keiner Location eine Mahlzeit
  if (check.status === 'drinks') for (const l of locs) l.meal = DRINKS;
  if (check.status === 'food' && locs.every((l) => l.meal === DRINKS)) return { ok: false, rate, meal, check, multi,
    reason: T(check.food.length > 1 ? '{list} enthalten Speisen. Bitte unter „Mahlzeit“{where} Frühstück, Brunch, Mittag- oder Abendessen wählen.' : '{list} enthält Speisen. Bitte unter „Mahlzeit“{where} Frühstück, Brunch, Mittag- oder Abendessen wählen.', { list: nos(check.food), where: multi ? T(' bei der passenden Location') : '' }) };
  if (!rate) return { ok: false, reason: T('Für dieses Land ist keine Pauschale hinterlegt.') };
  const missing = locs.find((l) => l.meal !== DRINKS && !SHARE[l.meal]);
  if (missing) return { ok: false, rate, check, multi, reason: T('Bitte unter „Tag und Ort“ die Mahlzeit{where} auswählen.', { where: at(missing) }) };
  const seen = new Set();
  const items = locs.map((l) => {
    const r = rateFor(cc, l.city, year) || rate;
    const mealKind = l.meal === DRINKS ? DRINKS : kindOf(l.meal);
    const drinks = l.meal === DRINKS, dup = !drinks && seen.has(mealKind);
    if (!drinks) seen.add(mealKind);
    const share = drinks || dup ? 0 : SHARE[l.meal];
    return { no: l.no, meal: l.meal, mealKind, rate: r, drinks, dup, share, cut: r2(r.full * share) };
  });
  const drinksOnly = items.every((x) => x.drinks);
  const counted = items.filter((x) => x.share);
  const cut = Math.min(rate.full, r2(items.reduce((a, x) => a + x.cut, 0)));
  return {
    ok: true, rate, meal: locs[0].meal, check, multi, items, drinksOnly, cut,
    mealKind: drinksOnly ? DRINKS : counted.map((x) => x.mealKind).join(' + '),
    share: r2(counted.reduce((a, x) => a + x.share, 0)),
    // Verbleibender Verpflegungsmehraufwand für den Tag (nicht unter 0)
    restFull: Math.max(0, r2(rate.full - cut)),
    restPartial: Math.max(0, r2(rate.partial - cut)),
  };
}

root.Vma = { RATES, DRINKS, rateFor, compute, foodCheck, drinksOnlyByTax };
})(typeof window !== 'undefined' ? window : globalThis);
