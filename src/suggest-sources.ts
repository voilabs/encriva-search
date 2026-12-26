// Autocomplete services a user can pick in the settings (web/src/lib/settings.ts, SUGGEST_FROM).
// Each entry is the endpoint the service's own search box (or its OpenSearch description) asks
// while one types, and a reader for its answer. src/suggest.ts calls fromSource().
import type { FetchOptions, TextResponse } from './http.js';

type Source = {
    name: string;
    url: (q: string, lang: string) => string;
    parse: (text: string) => string[];
    headers?: Record<string, string>;
};

const enc = encodeURIComponent;
const parts = (lang: string) => {
    const [l = 'en', c = l] = String(lang || 'en-US').split('-');
    return {
        l: /^[a-z]{2,3}$/i.test(l) ? l.toLowerCase() : 'en',
        c: /^[a-z]{2}$/i.test(c) ? c.toUpperCase() : 'US',
    };
};
const strs = (v: unknown): string[] =>
    Array.isArray(v)
        ? v.map((x) => (typeof x === 'string' ? x : Array.isArray(x) && typeof x[0] === 'string' ? x[0] : ''))
        : [];
/** OpenSearch suggestions: ["query", ["one", "two", …], …]. */
const openSearch = (text: string) => strs((JSON.parse(text) as unknown[])?.[1]);
const JSON_ACCEPT = { accept: 'application/json, text/javascript, */*;q=0.1' };

export const SOURCES: Record<string, Source> = {
    bing: {
        name: 'Bing',
        url: (q, lang) => {
            const { l, c } = parts(lang);
            return `https://api.bing.com/osjson.aspx?query=${enc(q)}&mkt=${l}-${c}`;
        },
        parse: openSearch,
        headers: JSON_ACCEPT,
    },
    // Brave turns away requests that do not look like they come from its own page.
    brave: {
        name: 'Brave',
        url: (q) => `https://search.brave.com/api/suggest?q=${enc(q)}&rich=false`,
        parse: openSearch,
        headers: {
            accept: '*/*',
            referer: 'https://search.brave.com/',
            'sec-fetch-site': 'same-origin',
            'sec-fetch-mode': 'cors',
            'sec-fetch-dest': 'empty',
        },
    },
    duckduckgo: {
        name: 'DuckDuckGo',
        url: (q, lang) => {
            const { l, c } = parts(lang);
            return `https://duckduckgo.com/ac/?q=${enc(q)}&kl=${c.toLowerCase()}-${l}&type=list`;
        },
        parse: openSearch,
        headers: JSON_ACCEPT,
    },
    google: {
        name: 'Google',
        url: (q, lang) => {
            const { l, c } = parts(lang);
            return `https://suggestqueries.google.com/complete/search?client=firefox&q=${enc(q)}&hl=${l}&gl=${c.toLowerCase()}`;
        },
        parse: openSearch,
        headers: JSON_ACCEPT,
    },
    kagi: {
        name: 'Kagi',
        url: (q) => `https://kagi.com/api/autosuggest?q=${enc(q)}`,
        parse: openSearch,
        headers: JSON_ACCEPT,
    },
    // Mwmbl mixes in "go: <site>" shortcuts; only the words are kept.
    mwmbl: {
        name: 'Mwmbl',
        url: (q) => `https://api.mwmbl.org/search/complete?q=${enc(q)}`,
        parse: (t) =>
            openSearch(t)
                .filter((s) => !/^go:/i.test(s))
                .map((s) => s.replace(/^search:\s*/i, '')),
        headers: JSON_ACCEPT,
    },
    wikipedia: {
        name: 'Wikipedia',
        url: (q, lang) =>
            `https://${parts(lang).l}.wikipedia.org/w/api.php?action=opensearch&search=${enc(q)}&limit=10&namespace=0&format=json`,
        parse: openSearch,
        headers: { ...JSON_ACCEPT, 'user-agent': 'Encriva/1.0 (metasearch)' },
    },
    yandex: {
        name: 'Yandex',
        url: (q, lang) => `https://suggest.yandex.com/suggest-ff.cgi?part=${enc(q)}&uil=${parts(lang).l}`,
        parse: openSearch,
        headers: JSON_ACCEPT,
    },
    naver: {
        name: 'Naver',
        url: (q) =>
            `https://ac.search.naver.com/nx/ac?q=${enc(q)}&st=100&frm=nv&r_format=json&r_enc=UTF-8&q_enc=UTF-8`,
        parse: (t) => strs((JSON.parse(t) as { items?: unknown[][] })?.items?.[0]),
        headers: { ...JSON_ACCEPT, referer: 'https://www.naver.com/' },
    },
    baidu: {
        name: 'Baidu',
        url: (q) => `https://www.baidu.com/sugrec?prod=pc&wd=${enc(q)}`,
        parse: (t) => ((JSON.parse(t) as { g?: { q?: unknown }[] })?.g ?? []).map((x) => String(x?.q ?? '')),
        headers: JSON_ACCEPT,
    },
    '360search': {
        name: '360 Search',
        url: (q) => `https://sug.so.360.cn/suggest?word=${enc(q)}&encodein=utf-8&encodeout=utf-8&format=json`,
        parse: (t) =>
            ((JSON.parse(t) as { result?: { word?: unknown }[] })?.result ?? []).map((x) =>
                String(x?.word ?? ''),
            ),
        headers: JSON_ACCEPT,
    },
    seznam: {
        name: 'Seznam',
        url: (q) => `https://suggest.seznam.cz/fulltext/cs?phrase=${enc(q)}&count=10`,
        parse: (t) =>
            ((JSON.parse(t) as { result?: { itemType?: string; text?: unknown }[] })?.result ?? [])
                .filter((x) => !x?.itemType || x.itemType === 'ItemType.TEXT')
                .map((x) =>
                    Array.isArray(x?.text)
                        ? x.text.map((p: { text?: unknown }) => String(p?.text ?? '')).join('')
                        : String(x?.text ?? ''),
                ),
        headers: JSON_ACCEPT,
    },
};

const MAX = 10;
const low = (t: string, lang: string) => {
    try {
        return t.toLocaleLowerCase(lang || 'en');
    } catch {
        return t.toLowerCase();
    }
};
/** Asks one service. Unknown ids throw; a bad or failed answer gives []. */
export async function fromSource(
    id: string,
    q: string,
    lang: string,
    fetchText: (url: string, o: FetchOptions) => Promise<TextResponse>,
    timeout: number,
): Promise<{ q: string }[]> {
    const s = Object.hasOwn(SOURCES, id) ? SOURCES[id] : undefined;
    if (!s) throw new Error('unknown suggestion source: ' + id);
    let raw: string[] = [];
    try {
        const r = await fetchText(s.url(q, lang), { timeout, lang, headers: s.headers ?? {} });
        if (r.status !== 200) return [];
        raw = s.parse(r.text);
    } catch {
        return [];
    }
    const seen = new Set<string>(),
        out: { q: string }[] = [];
    for (const v of Array.isArray(raw) ? raw : []) {
        const t = String(v ?? '')
            .replace(/<[^>]*>/g, '')
            .replace(/&amp;/g, '&')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'")
            .replace(/\s+/g, ' ')
            .trim();
        const k = low(t, lang);
        if (!t || t.length > 200 || seen.has(k)) continue;
        seen.add(k);
        out.push({ q: t });
        if (out.length >= MAX) break;
    }
    return out;
}
