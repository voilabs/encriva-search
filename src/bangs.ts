// Bangs: "!w kedi", "kedi !gh". A short list on purpose: the big names and our own tabs.
// Anything else is one line in Settings > Bangs (the user's own bangs, this browser only).
// - Engine bangs (!g, !yt, !gh…) search only that engine through Encriva: still proxied, still
//   anonymous, results on our page.
// - Tab bangs (!i, !v, !maps…) switch the tab.
// - External bangs redirect the browser to another site, which then sees the query and the
//   user's IP: the UI labels these clearly.
import { ENGINES } from './engines/index.js';

const ENGINE: Record<string, string> = {
    g: 'google',
    google: 'google',
    b: 'bing',
    bing: 'bing',
    ddg: 'duckduckgo',
    br: 'brave',
    brave: 'brave',
    ya: 'yandex',
    yandex: 'yandex',
    w: 'wikipedia',
    wiki: 'wikipedia',
    yt: 'youtube',
    youtube: 'youtube',
    gh: 'github',
    github: 'github',
    so: 'stackoverflow',
    sc: 'soundcloud',
    steam: 'steam',
};

const CATEGORY: Record<string, [category: string, label: string]> = {
    web: ['web', 'Web'],
    i: ['images', 'Görseller'],
    images: ['images', 'Görseller'],
    gorsel: ['images', 'Görseller'],
    v: ['videos', 'Videolar'],
    video: ['videos', 'Videolar'],
    n: ['news', 'Haberler'],
    news: ['news', 'Haberler'],
    haber: ['news', 'Haberler'],
    m: ['music', 'Müzik'],
    music: ['music', 'Müzik'],
    muzik: ['music', 'Müzik'],
    maps: ['maps', 'Haritalar'],
    harita: ['maps', 'Haritalar'],
    code: ['code', 'Kod'],
    kod: ['code', 'Kod'],
    sci: ['science', 'Bilim & Kitap'],
    bilim: ['science', 'Bilim & Kitap'],
    social: ['social', 'Sosyal'],
    sosyal: ['social', 'Sosyal'],
    files: ['files', 'Dosyalar'],
    dosya: ['files', 'Dosyalar'],
};

const byId = Object.fromEntries(ENGINES.map((e) => [e.id, e]));
/** A bang that stays on our page: one engine, or a tab. */
export type InternalBang = { engines?: string[]; category: string; label: string };
/** A bang that sends the browser to another site. */
export type ExternalBang = { label: string; url: (q: string) => string };
export type Parsed = {
    query: string;
    bang?: string;
    internal?: InternalBang;
    redirect?: string;
    label?: string;
};

export const INTERNAL: Record<string, InternalBang> = Object.create(null); // no prototype: "!constructor" is an ordinary word
for (const [k, id] of Object.entries(ENGINE)) {
    const en = byId[id];
    if (en) INTERNAL[k] = { engines: [id], category: en.cat || 'web', label: en.name };
}
for (const [k, [category, label]] of Object.entries(CATEGORY)) INTERNAL[k] = { category, label };

const e = encodeURIComponent;
const ext = (label: string, url: (q: string) => string): ExternalBang => ({ label, url });
const X = ext('X (Twitter)', (q) => `https://x.com/search?q=${e(q)}`);
const REDDIT = ext('Reddit', (q) => `https://www.reddit.com/search/?q=${e(q)}`);
const AMAZON = ext('Amazon', (q) => `https://www.amazon.com/s?k=${e(q)}`);
export const EXTERNAL: Record<string, ExternalBang> = Object.assign(Object.create(null), {
    r: REDDIT,
    reddit: REDDIT,
    x: X,
    a: AMAZON,
    amazon: AMAZON,
    ebay: ext('eBay', (q) => `https://www.ebay.com/sch/i.html?_nkw=${e(q)}`),
    li: ext('LinkedIn', (q) => `https://www.linkedin.com/search/results/all/?keywords=${e(q)}`),
    pin: ext('Pinterest', (q) => `https://www.pinterest.com/search/pins/?q=${e(q)}`),
    ttv: ext('Twitch', (q) => `https://www.twitch.tv/search?term=${e(q)}`),
    spot: ext('Spotify', (q) => `https://open.spotify.com/search/${e(q)}`),
    imdb: ext('IMDb', (q) => `https://www.imdb.com/find/?q=${e(q)}`),
});

const BANG = /(?:^|\s)!([a-z0-9_]{1,20})(?=\s|$)/i;

/** Returns { query, bang?, internal?, redirect? }. The bang token is removed from the query. */
export function parseBang(raw: string): Parsed {
    const m = raw.match(BANG);
    if (!m) return { query: raw };
    const name = m[1]!.toLowerCase(),
        at = m.index ?? 0;
    const query = (raw.slice(0, at) + ' ' + raw.slice(at + m[0].length)).replace(/\s+/g, ' ').trim();
    const own = INTERNAL[name],
        away = EXTERNAL[name];
    if (own) return { query, bang: name, internal: own };
    if (away && query) return { query, bang: name, redirect: away.url(query), label: away.label };
    return { query: raw };
}

const KIND = (v: InternalBang) => (v.engines ? 'engine' : 'category');
export function bangList() {
    return [
        ...Object.entries(INTERNAL).map(([k, v]) => ({
            bang: k,
            label: v.label,
            kind: KIND(v),
            category: v.category || 'web',
            external: false,
        })),
        ...Object.entries(EXTERNAL).map(([k, v]) => ({
            bang: k,
            label: v.label,
            kind: 'external',
            external: true,
        })),
    ];
}
