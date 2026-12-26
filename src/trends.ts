// Popular searches of a country, shown when the search box is opened empty. Google's public RSS
// feed is read by us at most once per half hour and country; it learns the country, nothing else.
import { load as loadHtml } from './lib/html.js';
import { fetchText } from './http.js';
import { proxied, torImg } from './imgproxy.js';

const TTL = 30 * 60_000,
    RETRY = 60_000,
    MAX = 10;

/** "tr-TR" → "TR"; a language without a region gets its main country. */
const MAIN: Record<string, string> = { en: 'US', uk: 'UA', ja: 'JP', ko: 'KR', zh: 'TW', ar: 'SA' };
export const geoOf = (lang: string) => {
    const [l = '', c] = String(lang).split('-');
    return (c || MAIN[l] || l).toUpperCase();
};

// The feed of a country also holds names in scripts most people there cannot read: those go.
const SCRIPTS: Record<string, string> = {
    ru: 'Cyrillic',
    uk: 'Cyrillic',
    bg: 'Cyrillic',
    sr: 'Cyrillic',
    kk: 'Cyrillic',
    el: 'Greek',
    ka: 'Georgian',
    he: 'Hebrew',
    ar: 'Arabic',
    fa: 'Arabic',
    ur: 'Arabic',
    hi: 'Devanagari',
    bn: 'Bengali',
    th: 'Thai',
    ko: 'Hangul',
    zh: 'Han',
    ja: 'Han}\\p{Script=Hiragana}\\p{Script=Katakana',
};
export function readable(q: string, lang: string): boolean {
    const own = SCRIPTS[String(lang).split('-')[0]!];
    return !new RegExp(
        `(?![\\p{Script=Latin}\\p{Script=Common}\\p{Script=Inherited}${own ? `\\p{Script=${own}}` : ''}])\\p{L}`,
        'u',
    ).test(q);
}
export type Trend = { q: string; n?: string; img?: string };
const count = (n: unknown) => Number(String(n ?? '').replace(/\D/g, '')) || 0;

export function parseTrends(xml: string): Trend[] {
    const $ = loadHtml(xml, { xmlMode: true }),
        seen = new Set<string>(),
        out: Trend[] = [];
    $('item').each((_, el) => {
        const it = $(el),
            q = it.children('title').text().replace(/\s+/g, ' ').trim(),
            k = q.toLocaleLowerCase('tr');
        if (!q || q.length > 80 || seen.has(k) || out.length >= 40) return;
        seen.add(k);
        const n = it.children('ht\\:approx_traffic').text().trim();
        out.push({
            q,
            n: /^\d[\d.,]*\+?$/.test(n) ? n : undefined,
            img: proxied(it.children('ht\\:picture').text().trim()) || undefined,
        });
    });
    return out;
}

const cache = new Map<string, { v: Trend[]; exp: number }>(),
    inflight = new Map<string, Promise<Trend[]>>();
/** Runs inside withTor() when tor is set. An old list is better than none when the feed is down. */
export async function trends(lang: string, tor = false) {
    const geo = geoOf(lang),
        hit = cache.get(geo);
    const give = (v: Trend[]) =>
        v
            .filter((x) => readable(x.q, lang))
            .sort((a, b) => count(b.n) - count(a.n))
            .slice(0, MAX)
            .map((x) => ({ ...x, img: torImg(x.img, tor) }));
    if (hit && hit.exp > Date.now()) return give(hit.v);
    const key = geo + (tor ? '|t' : ''); // a Tor request never waits on (or starts) a direct one
    if (!inflight.has(key))
        inflight.set(
            key,
            (async () => {
                let v: Trend[] = [];
                try {
                    const r = await fetchText(`https://trends.google.com/trending/rss?geo=${geo}`, {
                        timeout: tor ? 8000 : 4000,
                        lang,
                        headers: { accept: 'application/rss+xml, text/xml' },
                    });
                    if (r.status === 200) v = parseTrends(r.text);
                } catch {}
                cache.set(
                    geo,
                    v.length ? { v, exp: Date.now() + TTL } : { v: hit?.v ?? [], exp: Date.now() + RETRY },
                );
                return cache.get(geo)!.v;
            })().finally(() => inflight.delete(key)),
        );
    return give(await inflight.get(key)!);
}
