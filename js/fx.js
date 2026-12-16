// Fremdwährungen: Umrechnung in Euro zum Referenzkurs der Europäischen Zentralbank (EZB) am Tag der Bewirtung.
// Quelle: frankfurter.dev (frei, ohne API-Key, CORS-fähig), Rückfall auf die ältere Adresse frankfurter.app.
// Abgerufene Kurse werden lokal gespeichert: Derselbe Tag geht danach auch offline, sonst gilt der letzte bekannte Kurs.
(function (root) {
'use strict';
const CURRENCIES = ['EUR', 'CHF', 'GBP', 'USD', 'DKK', 'SEK', 'NOK', 'ISK', 'PLN', 'CZK', 'HUF'];
const BY_COUNTRY = { CH: 'CHF', LI: 'CHF', DK: 'DKK', SE: 'SEK', NO: 'NOK', IS: 'ISK' };
// Landeswährung, z. B. CH → CHF; alle anderen Länder der App zahlen in Euro
const countryCurrency = (country) => BY_COUNTRY[country] || 'EUR';

const CACHE_KEY = 'bewirtung.fxcache.v1';
let cache = {};
try { cache = JSON.parse(root.localStorage?.getItem(CACHE_KEY) || '{}') || {}; } catch { cache = {}; }
const saveCache = () => { try { root.localStorage?.setItem(CACHE_KEY, JSON.stringify(cache)); } catch {} };

const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

async function fetchJson(url, ms = 7000) {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl && setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, ctl ? { signal: ctl.signal } : {});
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { if (timer) clearTimeout(timer); }
}

// Kurs aus dem Netz: 1 Einheit `cur` = rate €. date leer = neuester Kurs.
// An Wochenenden und Feiertagen gibt es keinen EZB-Kurs; dann gilt der letzte Kurs davor (date im Ergebnis).
async function fetchRate(cur, date) {
  const q = date ? `?date=${date}` : '';
  const tries = [
    async () => { const j = await fetchJson(`https://api.frankfurter.dev/v2/rate/${cur}/EUR${q}${q ? '&' : '?'}providers=ECB`); return { rate: j.rate, date: j.date, src: 'EZB' }; },
    async () => { const j = await fetchJson(`https://api.frankfurter.dev/v2/rate/${cur}/EUR${q}`); return { rate: j.rate, date: j.date, src: 'frankfurter.dev' }; },
    async () => { const j = await fetchJson(`https://api.frankfurter.app/${date || 'latest'}?from=${cur}&to=EUR`); return { rate: j.rates && j.rates.EUR, date: j.date, src: 'EZB' }; },
  ];
  let err;
  for (const f of tries) {
    try { const x = await f(); if (x.rate > 0) return x; } catch (e) { err = e; }
  }
  throw err || new Error('kein Kurs');
}

// Kurs für einen Belegtag: { rate, date, src, cached?, stale? }. Wirft, wenn weder Netz noch gespeicherter Kurs da sind.
async function getRate(cur, date) {
  if (!cur || cur === 'EUR') return { rate: 1, date: date || '', src: '' };
  const day = date && date < todayIso() ? date : ''; // heute oder Zukunft: neuester Kurs
  const key = `${cur}|${day}`;
  if (day && cache[key]) return { ...cache[key], cached: true };
  try {
    const x = await fetchRate(cur, day);
    if (day) cache[key] = x;
    cache['last|' + cur] = x;
    saveCache();
    return x;
  } catch (e) {
    const last = cache['last|' + cur];
    if (last) return { ...last, stale: true };
    throw e;
  }
}
// Gespeicherter Kurs ohne Netz (für eine erste Umrechnung, bis der genaue Kurs da ist)
function knownRate(cur, date) {
  if (!cur || cur === 'EUR') return { rate: 1, date: '', src: '' };
  return cache[`${cur}|${date}`] || cache['last|' + cur] || null;
}

root.Fx = { CURRENCIES, countryCurrency, getRate, knownRate, fetchRate };
})(typeof window !== 'undefined' ? window : globalThis);
