// Instant answers: the small cards shown above the results. Each one reads a public API with documented
// terms: Wikipedia's REST API, Frankfurter (European Central Bank rates), CoinGecko, Open-Meteo,
// dictionaryapi.dev (Wiktionary data) and the npm, PyPI and crates.io registries.
// Calculations, units, clocks and small tools are answered in the browser (web/src/lib/answers.ts).
import { fetchText } from './http.js';
import { proxied } from './imgproxy.js';
import { SealedMap } from './vault.js';

export type Answer = { type: string; source?: string; thumb?: string | null; [k: string]: unknown };
export type WikiSummary = {
    title: string;
    desc: string;
    extract: string;
    url: string;
    thumb: string | null;
    [k: string]: unknown;
};

const UA = 'Encriva/1.0 (metasearch)';
const enc = encodeURIComponent;
const tidy = (s: unknown) =>
    String(s ?? '')
        .replace(/<[^>]*>/g, '')
        .replace(/\s+/g, ' ')
        .trim();
const langOf = (lang?: string) => {
    const l = (lang || 'tr-TR').split('-')[0]!.toLowerCase();
    return /^[a-z]{2,3}$/.test(l) ? l : 'en';
};
const regionOf = (lang?: string) => ((lang || 'tr-TR').split('-')[1] || '').toUpperCase();

async function getJson(
    url: string,
    o: { timeout?: number; maxBytes?: number; lang?: string } = {},
): Promise<any> {
    const r = await fetchText(url, {
        timeout: o.timeout ?? 2500,
        lang: o.lang,
        maxBytes: o.maxBytes,
        headers: { accept: 'application/json', 'user-agent': UA },
    });
    if (r.status !== 200) return null;
    try {
        return JSON.parse(r.text);
    } catch {
        return null;
    }
}

/** A small cache: entries expire, and the oldest goes when it is full. Sealed when keys come from what people type. */
function cacheOf<V>(max: number, ttl: number, sealed: boolean) {
    const m: {
        get(k: string): { v: V; exp: number } | undefined;
        set(k: string, v: { v: V; exp: number }): unknown;
        delete(k: string): unknown;
        keys(): IterableIterator<string>;
        size: number;
    } = sealed ? new SealedMap<string, { v: V; exp: number }>() : new Map<string, { v: V; exp: number }>();
    return {
        get: (k: string): { v: V } | undefined => {
            const e = m.get(k);
            return e && e.exp > Date.now() ? e : undefined;
        },
        put: (k: string, v: V, ms = ttl) => {
            m.set(k, { v, exp: Date.now() + ms });
            while (m.size > max) m.delete(m.keys().next().value!);
            return v;
        },
    };
}

// ---------- Wikipedia ----------

type Sum = WikiSummary & { w: number; h: number; ns: number };
const sums = cacheOf<Sum | null>(400, 6 * 3600_000, true);
async function summary(l: string, title: string): Promise<Sum | null> {
    const t = title.trim().replace(/ /g, '_');
    if (!t || t.length > 250) return null;
    const k = l + '|' + t,
        hit = sums.get(k);
    if (hit) return hit.v;
    const j = await getJson(`https://${l}.wikipedia.org/api/rest_v1/page/summary/${enc(t)}?redirect=true`);
    let v: Sum | null = null;
    if (j && j.type === 'standard' && j.title && j.extract) {
        const th = j.thumbnail || {};
        v = {
            title: tidy(j.titles?.normalized || j.title),
            desc: tidy(j.description),
            extract: tidy(j.extract).slice(0, 1200),
            url: String(j.content_urls?.desktop?.page || `https://${l}.wikipedia.org/wiki/${enc(t)}`),
            thumb: proxied(th.source) ?? null,
            w: Number(th.width) || 0,
            h: Number(th.height) || 0,
            ns: Number(j.namespace?.id ?? 0),
        };
    }
    return sums.put(k, v, v ? undefined : 30 * 60_000);
}
const plain = ({ w: _w, h: _h, ns: _ns, ...s }: Sum): WikiSummary => s;

/** Summary for a Wikipedia article address (any language, desktop or mobile). */
export async function wikiPage(u: string): Promise<WikiSummary | null> {
    let x: URL;
    try {
        x = new URL(String(u));
    } catch {
        return null;
    }
    const host = x.hostname.match(/^([a-z]{2,3}(?:-[a-z]{2,8})*)\.(?:m\.)?wikipedia\.org$/);
    const path = x.pathname.match(/^\/wiki\/([^/]+)$/);
    if (x.protocol !== 'https:' || !host || !path) return null;
    let title: string;
    try {
        title = decodeURIComponent(path[1]!);
    } catch {
        return null;
    }
    const s = await summary(host[1]!, title.replace(/_/g, ' '));
    return s && s.ns === 0 ? plain(s) : null;
}

const fold = (s: string) =>
    s
        .toLocaleLowerCase('tr')
        .replace(/\s*\([^)]*\)\s*$/, '')
        .replace(/[_\s]+/g, ' ')
        .trim();

/** The card under the search box: the article whose title is what was typed (or a redirect to it). */
export async function suggestCard(text: unknown, lang = 'tr-TR'): Promise<WikiSummary | null> {
    const q = tidy(typeof text === 'string' ? text : (text as { q?: unknown } | null)?.q);
    if (q.length < 2 || q.length > 80) return null;
    const s = await summary(langOf(lang), q);
    if (!s || s.ns !== 0) return null;
    // The REST API follows redirects; a title that has nothing in common with the text is not what was meant.
    const a = fold(s.title),
        b = fold(q);
    if (a !== b && !a.startsWith(b.split(' ')[0]!) && !b.startsWith(a.split(' ')[0]!)) return null;
    return {
        title: s.title,
        desc: s.desc,
        extract: s.extract.slice(0, 400),
        url: s.url,
        thumb: s.thumb,
        w: s.w,
        h: s.h,
    };
}

// Questions that ask what or who something is.
const WIKI_Q: RegExp[] = [
    /^(.+?)\s+(?:nedir|kimdir|kim|nerededir|nerede|ne demektir)\s*\??$/i,
    /^(?:what|who)\s+(?:is|are|was|were)\s+(?:an?\s+|the\s+)?(.+?)\s*\??$/i,
    /^(?:wiki|wikipedia|vikipedi)\s+(.+)$/i,
    /^(.+?)\s+(?:wiki|wikipedia|vikipedi)$/i,
];
const wikiTerm = (q: string) => {
    for (const re of WIKI_Q) {
        const m = q.match(re);
        if (m) return { term: m[1]!.trim(), en: /^(what|who)\s/i.test(q) };
    }
    return null;
};

/** A Wikipedia summary card for a "what is / X nedir" question (or for q itself, called directly). */
export async function wiki(q: string, lang?: string): Promise<Answer | null> {
    const w = wikiTerm(q.trim()) ?? { term: q.trim(), en: false };
    if (w.term.length < 2 || w.term.length > 100) return null;
    const l = langOf(lang);
    let s = await summary(l, w.term);
    if (!s && w.en && l !== 'en') s = await summary('en', w.term);
    if (!s || s.ns !== 0) return null;
    return {
        type: 'wiki',
        title: s.title,
        desc: s.desc,
        extract: s.extract.slice(0, 600),
        url: s.url,
        thumb: s.thumb,
        source: 'Wikipedia',
    };
}

// ---------- Money: currencies and coins ----------

// Currencies the ECB publishes reference rates for (what Frankfurter serves).
const FIAT = new Set(
    'AUD BGN BRL CAD CHF CNY CZK DKK EUR GBP HKD HUF IDR ILS INR ISK JPY KRW MXN MYR NOK NZD PHP PLN RON SEK SGD THB TRY USD ZAR'.split(
        ' ',
    ),
);
const FIAT_WORDS: Record<string, string> = {
    $: 'USD',
    dolar: 'USD',
    doları: 'USD',
    dolari: 'USD',
    dollar: 'USD',
    dollars: 'USD',
    usd: 'USD',
    '€': 'EUR',
    euro: 'EUR',
    euros: 'EUR',
    avro: 'EUR',
    eur: 'EUR',
    '₺': 'TRY',
    tl: 'TRY',
    lira: 'TRY',
    lirası: 'TRY',
    lirasi: 'TRY',
    try: 'TRY',
    '£': 'GBP',
    sterlin: 'GBP',
    pound: 'GBP',
    pounds: 'GBP',
    gbp: 'GBP',
    '¥': 'JPY',
    yen: 'JPY',
    yeni: 'JPY',
    frank: 'CHF',
    franc: 'CHF',
    francs: 'CHF',
    ruble: 'RUB',
    yuan: 'CNY',
    rupi: 'INR',
    rupee: 'INR',
    rupees: 'INR',
    real: 'BRL',
    won: 'KRW',
    zloty: 'PLN',
    złoty: 'PLN',
    kron: 'SEK',
};
// CoinGecko ids for the common coins; the symbols that are also ordinary words are left out.
const COINS: Record<string, [string, string]> = {
    btc: ['bitcoin', 'BTC'],
    bitcoin: ['bitcoin', 'BTC'],
    '₿': ['bitcoin', 'BTC'],
    eth: ['ethereum', 'ETH'],
    ethereum: ['ethereum', 'ETH'],
    ether: ['ethereum', 'ETH'],
    usdt: ['tether', 'USDT'],
    tether: ['tether', 'USDT'],
    usdc: ['usd-coin', 'USDC'],
    bnb: ['binancecoin', 'BNB'],
    xrp: ['ripple', 'XRP'],
    ripple: ['ripple', 'XRP'],
    sol: ['solana', 'SOL'],
    solana: ['solana', 'SOL'],
    ada: ['cardano', 'ADA'],
    cardano: ['cardano', 'ADA'],
    doge: ['dogecoin', 'DOGE'],
    dogecoin: ['dogecoin', 'DOGE'],
    trx: ['tron', 'TRX'],
    tron: ['tron', 'TRX'],
    avax: ['avalanche-2', 'AVAX'],
    avalanche: ['avalanche-2', 'AVAX'],
    shib: ['shiba-inu', 'SHIB'],
    ltc: ['litecoin', 'LTC'],
    litecoin: ['litecoin', 'LTC'],
    bch: ['bitcoin-cash', 'BCH'],
    xlm: ['stellar', 'XLM'],
    stellar: ['stellar', 'XLM'],
    atom: ['cosmos', 'ATOM'],
    cosmos: ['cosmos', 'ATOM'],
    xmr: ['monero', 'XMR'],
    monero: ['monero', 'XMR'],
    polkadot: ['polkadot', 'DOT'],
    chainlink: ['chainlink', 'LINK'],
    toncoin: ['the-open-network', 'TON'],
    pepe: ['pepe', 'PEPE'],
    sui: ['sui', 'SUI'],
};
// A coin named on its own is a price question; these names say so clearly enough.
const BARE_COINS = new Set([
    'btc',
    'bitcoin',
    'eth',
    'ethereum',
    'dogecoin',
    'solana',
    'litecoin',
    'cardano',
    'ripple',
    'monero',
    'tether',
]);
const ASK = new Set([
    'kaç',
    'kac',
    'kaça',
    'ne',
    'kadar',
    'fiyatı',
    'fiyati',
    'fiyat',
    'kuru',
    'kur',
    'değeri',
    'degeri',
    'price',
    'rate',
    'value',
    'exchange',
    'convert',
    'çevir',
    'eder',
    'ediyor',
    'today',
    'bugün',
]);
const GLUE = new Set([
    'to',
    'in',
    'into',
    'as',
    'of',
    '=',
    '->',
    '→',
    'karşılığı',
    'karsiligi',
    'için',
    'kaç?',
    'türk',
    'turk',
    'amerikan',
    'us',
    'american',
    'british',
    'ingiliz',
    'japon',
    'japanese',
    'isviçre',
    'swiss',
    'çin',
    'chinese',
    'is',
    'how',
    'much',
    'many',
    'what',
    'the',
    'a',
    'an',
    'cinsinden',
    'olarak',
]);

function defaultFiat(lang?: string): string {
    const r = regionOf(lang),
        l = langOf(lang);
    const byRegion: Record<string, string> = {
        TR: 'TRY',
        US: 'USD',
        GB: 'GBP',
        JP: 'JPY',
        CH: 'CHF',
        CA: 'CAD',
        AU: 'AUD',
        IN: 'INR',
        BR: 'BRL',
        CN: 'CNY',
        KR: 'KRW',
        PL: 'PLN',
        SE: 'SEK',
        NO: 'NOK',
        DK: 'DKK',
        CZ: 'CZK',
        HU: 'HUF',
        MX: 'MXN',
        ZA: 'ZAR',
    };
    if (byRegion[r]) return byRegion[r]!;
    if (/^(AT|BE|CY|DE|EE|ES|FI|FR|GR|HR|IE|IT|LT|LU|LV|MT|NL|PT|SI|SK)$/.test(r)) return 'EUR';
    return (
        (
            {
                tr: 'TRY',
                de: 'EUR',
                fr: 'EUR',
                es: 'EUR',
                it: 'EUR',
                nl: 'EUR',
                pt: 'EUR',
                fi: 'EUR',
                el: 'EUR',
                ja: 'JPY',
                ko: 'KRW',
                zh: 'CNY',
                pl: 'PLN',
                sv: 'SEK',
                cs: 'CZK',
            } as Record<string, string>
        )[l] ?? 'USD'
    );
}

function amountOf(t: string, lang?: string): number | null {
    let s = t;
    if (s.includes('.') && s.includes(','))
        s =
            s.lastIndexOf(',') > s.lastIndexOf('.')
                ? s.replace(/\./g, '').replace(',', '.')
                : s.replace(/,/g, '');
    else if (s.includes(','))
        s =
            /^\d{1,3}(,\d{3})+$/.test(s) && !/^(tr|de|fr|es|it|nl|pt|pl|ru|cs)$/.test(langOf(lang))
                ? s.replace(/,/g, '')
                : s.replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s) && /^(tr|de|es|it|nl|pt|pl|cs)$/.test(langOf(lang)))
        s = s.replace(/\./g, '');
    const n = Number(s);
    return Number.isFinite(n) && n > 0 && n < 1e15 ? n : null;
}

type Money = { coin?: [string, string]; from: string; to: string; amount: number };
/** Reads "100 usd to try", "dolar kaç tl", "2,5 btc eur", "bitcoin fiyatı". */
function money(q: string, lang?: string): Money | null {
    const s = q
        .toLowerCase()
        .replace(/[?!]/g, ' ')
        .replace(/([$€£¥₺₿])/g, ' $1 ')
        .replace(/(\d)([^\d\s.,])/g, '$1 $2')
        .replace(/([^\d\s.,])(\d)/g, '$1 $2')
        .trim();
    const toks = s.split(/\s+/).filter(Boolean);
    if (!toks.length || toks.length > 8) return null;
    let amount: number | null = null,
        asked = false;
    const units: string[] = [];
    for (const t of toks) {
        if (/^\d[\d.,]*$/.test(t)) {
            if (amount !== null || units.length) return null;
            amount = amountOf(t, lang);
            if (amount === null) return null;
            continue;
        } // "euro 2024" is not money
        if (ASK.has(t)) {
            asked = true;
            continue;
        }
        if (GLUE.has(t)) continue;
        if (COINS[t] || FIAT_WORDS[t] || (t.length === 3 && FIAT.has(t.toUpperCase()))) {
            units.push(t);
            continue;
        }
        return null;
    }
    if (!units.length || units.length > 2) return null;
    const fiat = (t: string) => FIAT_WORDS[t] ?? (FIAT.has(t.toUpperCase()) ? t.toUpperCase() : null);
    const [a, b] = units as [string, string | undefined];
    const coin = COINS[a];
    if (units.length === 1 && amount === null && !asked && !(coin && BARE_COINS.has(a))) return null;
    const def = defaultFiat(lang);
    if (coin) {
        const to = b ? fiat(b) : def;
        return to ? { coin, from: coin[1], to, amount: amount ?? 1 } : null;
    }
    const from = fiat(a);
    if (!from || (b && COINS[b])) return null;
    const to = b ? fiat(b) : def !== from ? def : from === 'USD' ? 'EUR' : 'USD';
    if (!to || to === from) return null;
    return { from, to, amount: amount ?? 1 };
}

const rates = cacheOf<{ date: string; rates: Record<string, number> } | null>(40, 3600_000, false);
async function ratesFor(base: string) {
    const hit = rates.get(base);
    if (hit) return hit.v;
    const j = await getJson(`https://api.frankfurter.dev/v1/latest?base=${base}`);
    const v =
        j && j.rates && typeof j.date === 'string'
            ? { date: j.date, rates: j.rates as Record<string, number> }
            : null;
    return rates.put(base, v, v ? undefined : 5 * 60_000);
}
async function currency(m: Money): Promise<Answer | null> {
    if (!FIAT.has(m.from) || !FIAT.has(m.to)) return null;
    const r = await ratesFor(m.from),
        rate = r?.rates[m.to];
    if (!r || typeof rate !== 'number') return null;
    return {
        type: 'currency',
        from: m.from,
        to: m.to,
        amount: m.amount,
        rate,
        value: m.amount * rate,
        date: r.date,
        source: 'ECB · Frankfurter',
    };
}

const prices = cacheOf<{ price: number; change: number | null } | null>(200, 60_000, false);
async function coinPrice(id: string, vs: string) {
    const k = id + '|' + vs,
        hit = prices.get(k);
    if (hit) return hit.v;
    const j = await getJson(
        `https://api.coingecko.com/api/v3/simple/price?ids=${enc(id)}&vs_currencies=${vs}&include_24hr_change=true`,
    );
    const p = j?.[id]?.[vs],
        c = j?.[id]?.[vs + '_24h_change'];
    return prices.put(
        k,
        typeof p === 'number'
            ? { price: p, change: typeof c === 'number' ? Math.round(c * 100) / 100 : null }
            : null,
    );
}

/** Price of a coin in money: "btc", "2 eth usd", "bitcoin kaç tl". */
export async function crypto(q: string, lang?: string): Promise<Answer | null> {
    const m = money(q, lang);
    if (!m?.coin) return null;
    const p = await coinPrice(m.coin[0], m.to.toLowerCase());
    if (!p) return null;
    return {
        type: 'crypto',
        coin: m.coin[1],
        to: m.to,
        amount: m.amount,
        price: p.price,
        value: m.amount * p.price,
        change: p.change,
        source: 'CoinGecko',
    };
}

// ---------- Weather ----------

const WMO: [number[], string, string, string][] = [
    [[0], '☀️', 'Açık', 'Clear sky'],
    [[1], '🌤️', 'Az bulutlu', 'Mainly clear'],
    [[2], '⛅', 'Parçalı bulutlu', 'Partly cloudy'],
    [[3], '☁️', 'Kapalı', 'Overcast'],
    [[45, 48], '🌫️', 'Sisli', 'Fog'],
    [[51, 53, 55, 56, 57], '🌦️', 'Çisenti', 'Drizzle'],
    [[61, 63, 65, 66, 67], '🌧️', 'Yağmurlu', 'Rain'],
    [[71, 73, 75, 77], '🌨️', 'Karlı', 'Snow'],
    [[80, 81, 82], '🌦️', 'Sağanak', 'Rain showers'],
    [[85, 86], '🌨️', 'Kar sağanağı', 'Snow showers'],
    [[95, 96, 99], '⛈️', 'Gök gürültülü fırtına', 'Thunderstorm'],
];
const wmo = (c: unknown) => WMO.find(([cs]) => cs.includes(Number(c))) ?? WMO[3]!;
const WEATHER_Q: RegExp[] = [
    /^(.+?)\s+(?:hava durumu|hava durumu nasıl|havası|havasi|havası nasıl)\s*\??$/i,
    /^hava durumu\s+(.+)$/i,
    /^(?:weather|forecast|weather forecast)\s+(?:in\s+|for\s+)?(.+)$/i,
    /^(.+?)\s+(?:weather|forecast|weather forecast)$/i,
];
const places = cacheOf<{ name: string; lat: number; lon: number } | null>(300, 24 * 3600_000, true);
const forecasts = cacheOf<any>(200, 15 * 60_000, false);

async function weather(q: string, lang?: string): Promise<Answer | null> {
    let place = '';
    for (const re of WEATHER_Q) {
        const m = q.match(re);
        if (m) {
            place = m[1]!.trim();
            break;
        }
    }
    place = place.replace(/['’](?:da|de|ta|te|nın|nin|nun|nün|ın|in|un|ün|ya|ye|a|e)$/i, ''); // "istanbul'da" -> istanbul
    if (place.length < 2 || place.length > 60 || /^(bugün|yarın|today|tomorrow|now|şimdi)$/i.test(place))
        return null;
    const l = langOf(lang),
        tr = l === 'tr';
    const pk = l + '|' + place.toLowerCase();
    let p = places.get(pk)?.v;
    if (p === undefined) {
        const g = await getJson(
            `https://geocoding-api.open-meteo.com/v1/search?name=${enc(place)}&count=1&language=${l}&format=json`,
        );
        const r = g?.results?.[0];
        p = places.put(
            pk,
            r
                ? {
                      name: [r.name, r.admin1 !== r.name ? r.admin1 : '', r.country]
                          .filter(Boolean)
                          .join(', '),
                      lat: r.latitude,
                      lon: r.longitude,
                  }
                : null,
        );
    }
    if (!p) return null;
    const fk = `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`;
    let f = forecasts.get(fk)?.v;
    if (!f) {
        f = await getJson(
            `https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=5`,
        );
        if (!f?.current || !f?.daily) return null;
        forecasts.put(fk, f);
    }
    const c = f.current,
        d = f.daily,
        now = wmo(c.weather_code);
    const days = (d.time as string[]).slice(0, 5).map((date, i) => ({
        date,
        max: Math.round(d.temperature_2m_max[i]),
        min: Math.round(d.temperature_2m_min[i]),
        icon: wmo(d.weather_code[i])[1],
    }));
    return {
        type: 'weather',
        place: p.name,
        temp: Math.round(c.temperature_2m),
        feels: Math.round(c.apparent_temperature),
        humidity: Math.round(c.relative_humidity_2m),
        wind: Math.round(c.wind_speed_10m),
        desc: tr ? now[2] : now[3],
        icon: now[1],
        days,
        source: 'Open-Meteo',
    };
}

// ---------- Dictionary ----------

const DICT_Q: RegExp[] = [
    /^define\s+([a-z][a-z'-]{0,39})$/i,
    /^(?:definition|meaning)\s+of\s+([a-z][a-z'-]{0,39})$/i,
    /^what\s+does\s+([a-z][a-z'-]{0,39})\s+mean\s*\??$/i,
    /^([a-z][a-z'-]{0,39})\s+(?:definition|meaning|define)$/i,
    /^([a-z][a-z'-]{0,39})\s+(?:ne demek|anlamı|anlami|ingilizce anlamı|ingilizce anlami)\s*\??$/i,
];
const words = cacheOf<Answer | null>(300, 24 * 3600_000, true);

/** English definitions for "define X", "X meaning", "X ne demek" (single English-looking words). */
export async function dict(q: string): Promise<Answer | null> {
    let w = '';
    for (const re of DICT_Q) {
        const m = q.trim().match(re);
        if (m) {
            w = m[1]!.toLowerCase();
            break;
        }
    }
    if (!w) return null;
    const hit = words.get(w);
    if (hit) return hit.v;
    const j = await getJson(`https://api.dictionaryapi.dev/api/v2/entries/en/${enc(w)}`);
    if (!Array.isArray(j) || !j.length) return words.put(w, null, 3600_000);
    const byPos = new Map<string, string[]>();
    for (const e of j)
        for (const m of e?.meanings ?? []) {
            const pos = tidy(m?.partOfSpeech) || '—',
                defs = byPos.get(pos) ?? [];
            for (const d of m?.definitions ?? []) {
                const t = tidy(d?.definition);
                if (t && !defs.includes(t) && defs.length < 6) defs.push(t);
            }
            byPos.set(pos, defs);
        }
    const entries = [...byPos].filter(([, defs]) => defs.length).map(([pos, defs]) => ({ pos, defs }));
    if (!entries.length) return words.put(w, null, 3600_000);
    const url = String(j[0]?.sourceUrls?.[0] || `https://en.wiktionary.org/wiki/${enc(w)}`);
    return words.put(w, {
        type: 'dict',
        word: tidy(j[0]?.word) || w,
        lang: 'en',
        entries,
        url,
        source: 'Wiktionary',
    });
}

// ---------- Packages ----------

const PKG_Q: [RegExp, 'npm' | 'pypi' | 'crates'][] = [
    [/^(?:npm|npmjs|yarn|pnpm|bun)\s+(?:i\s+|install\s+|add\s+)?(@?[a-z0-9][\w.-]*(?:\/[\w.-]+)?)$/i, 'npm'],
    [/^(@?[a-z0-9][\w.-]*(?:\/[\w.-]+)?)\s+(?:npm|npm package)$/i, 'npm'],
    [/^(?:pip3?|pypi)\s+(?:install\s+)?([a-z0-9][\w.-]*)$/i, 'pypi'],
    [/^([a-z0-9][\w.-]*)\s+(?:pypi|pip)$/i, 'pypi'],
    [/^(?:cargo\s+(?:add|install)|crates?|crates\.io|rust crate)\s+([a-z0-9][\w-]*)$/i, 'crates'],
    [/^([a-z0-9][\w-]*)\s+(?:crate|crates\.io)$/i, 'crates'],
];
const pkgs = cacheOf<Answer | null>(300, 3600_000, true);

async function npm(name: string): Promise<Answer | null> {
    const j = await getJson(`https://registry.npmjs.org/${enc(name).replace(/^%40/, '@')}/latest`);
    if (!j?.name || !j.version) return null;
    const lic = typeof j.license === 'string' ? j.license : j.license?.type || '';
    return {
        type: 'pkg',
        reg: 'npm',
        name: j.name,
        version: j.version,
        desc: tidy(j.description),
        license: tidy(lic),
        home: typeof j.homepage === 'string' ? j.homepage : '',
        url: `https://www.npmjs.com/package/${j.name}`,
        install: `npm i ${j.name}`,
    };
}
async function pypi(name: string): Promise<Answer | null> {
    const j = await getJson(`https://pypi.org/pypi/${enc(name)}/json`, { maxBytes: 12 * 1024 * 1024 });
    const i = j?.info;
    if (!i?.name || !i.version) return null;
    const urls = i.project_urls || {},
        home = i.home_page || urls.Homepage || urls.homepage || urls.Home || urls.Source || '';
    const lic =
        i.license_expression || (typeof i.license === 'string' && i.license.length <= 40 ? i.license : '');
    return {
        type: 'pkg',
        reg: 'pypi',
        name: i.name,
        version: i.version,
        desc: tidy(i.summary),
        license: tidy(lic),
        home: String(home),
        url: i.package_url || `https://pypi.org/project/${i.name}/`,
        install: `pip install ${i.name}`,
    };
}
async function crates(name: string): Promise<Answer | null> {
    const j = await getJson(`https://crates.io/api/v1/crates/${enc(name)}?include=default_version`);
    const c = j?.crate;
    if (!c?.name) return null;
    const version = c.max_stable_version || c.default_version || c.newest_version || '';
    const lic =
        (j.versions || []).find((v: { num?: string }) => v?.num === version)?.license ||
        j.versions?.[0]?.license ||
        '';
    return {
        type: 'pkg',
        reg: 'crates',
        name: c.name,
        version,
        desc: tidy(c.description),
        license: tidy(lic),
        home: c.homepage || c.repository || '',
        url: `https://crates.io/crates/${c.name}`,
        install: `cargo add ${c.name}`,
    };
}

/** Package card for "npm react", "pip install requests", "serde crate". */
export async function pkg(q: string): Promise<Answer | null> {
    for (const [re, reg] of PKG_Q) {
        const m = q.trim().match(re);
        if (!m) continue;
        const name = m[1]!.toLowerCase(),
            k = reg + '|' + name,
            hit = pkgs.get(k);
        if (hit) return hit.v;
        return pkgs.put(k, await (reg === 'npm' ? npm(name) : reg === 'pypi' ? pypi(name) : crates(name)));
    }
    return null;
}

// ---------- The pick ----------

const answers = cacheOf<Answer | null>(500, 5 * 60_000, true);

/** The instant answer for a query: package, coin, currency, weather, dictionary or Wikipedia, else null. */
export async function answer(q: string, lang?: string): Promise<Answer | null> {
    const t = String(q ?? '')
        .replace(/\s+/g, ' ')
        .trim();
    if (t.length < 2 || t.length > 120) return null;
    const k = (lang || '') + '|' + t.toLowerCase(),
        hit = answers.get(k);
    if (hit) return hit.v;
    const m = money(t, lang);
    const v =
        (await pkg(t)) ??
        (m?.coin ? await crypto(t, lang) : m ? await currency(m) : null) ??
        (await weather(t, lang)) ??
        (await dict(t)) ??
        (wikiTerm(t) ? await wiki(t, lang) : null);
    return answers.put(k, v);
}
