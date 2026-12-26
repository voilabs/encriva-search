// Autocomplete: the service the user picked (src/suggest-sources.ts), or by default pictures from Bing
// and DuckDuckGo when Bing has nothing. The browser only ever talks
// to us, pictures included. Brave is only asked when picked: a request on every typed letter used up the rate
// Brave allows our address, and its search links are cloaked anyway.
import { randomBytes } from 'node:crypto';
import { load as loadHtml } from './lib/html.js';
import { fetchText } from './http.js';
import { SOURCES, fromSource } from './suggest-sources.js';
import { proxied } from './imgproxy.js';
import { qid, SealedMap } from './vault.js';

const clean = (s: unknown) =>
    String(s ?? '')
        .replace(/\s+/g, ' ')
        .trim();
const norm = (s: unknown) => clean(s).toLocaleLowerCase('tr');
const enc = encodeURIComponent;

export type Suggestion = { q: string; title?: string; desc?: string; img?: string };
export function parseBing(html: string, tor?: boolean): Suggestion[] {
    const $ = loadHtml(html);
    return $('li.sa_sg[query]')
        .not('.sa_expand li')
        .map((_, li) => {
            const el = $(li),
                main = el.children('.sa_tm').first(),
                src = el.children('.sa_sg_icon_area').find('img').attr('src');
            const desc = clean(main.find('.sa_tm_subText').first().text());
            const img = src?.startsWith('/th') ? proxied('https://th.bing.com' + src, tor) : null;
            return {
                q: clean(el.attr('query')),
                ...((desc || img) && {
                    title: clean(main.find('.sa_tm_mainText').text()),
                    desc,
                    img: img || undefined,
                }),
            };
        })
        .get();
}

// Typed text is a query too: kept under an HMAC name, the suggestions encrypted (src/vault.ts).
const inflight = new Map<string, Promise<Suggestion[]>>(),
    cache = new SealedMap<string, { v: Suggestion[]; exp: number }>();
/** tor: this call runs inside withTor(), which is slower. src: a service from SOURCES, else Bing → DuckDuckGo. */
export async function suggestions(q: string, lang: string, tor = false, src = ''): Promise<Suggestion[]> {
    if (!SOURCES[src]) src = '';
    const key = `${tor ? 't' : 'd'}|${src}|${lang}|${norm(q)}`;
    const hit = cache.get(key);
    if (hit && hit.exp > Date.now()) return hit.v;
    const id = qid(key);
    const running = inflight.get(id);
    if (running) return running;
    const p = (
        src
            ? fromSource(src, q, lang, fetchText, tor ? 2500 : 1500).catch((): Suggestion[] => [])
            : load(q, lang, tor)
    )
        .then((v) => {
            if (v.length) {
                cache.set(key, { v, exp: Date.now() + 10 * 60_000 });
                if (cache.size > 3000) cache.delete(cache.keys().next().value!);
            }
            return v;
        })
        .finally(() => inflight.delete(id));
    inflight.set(id, p);
    return p;
}

// Bing first (it has the pictures). When it fails, or has not answered in HEDGE ms, DuckDuckGo is asked
// too and the first good answer wins: a slow Bing no longer holds the list back by its whole timeout.
const HEDGE = 300,
    HEDGE_TOR = 1200;
async function load(q: string, lang: string, tor: boolean): Promise<Suggestion[]> {
    const timeout = tor ? 2500 : 900,
        [l = '', c = l] = lang.split('-');
    const get = async (url: string, parse: (text: string, tor: boolean) => Suggestion[], accept: string) => {
        const r = await fetchText(url, { timeout, lang, headers: { accept } });
        if (r.status !== 200) throw new Error('http ' + r.status);
        const v = parse(r.text, tor).filter((s) => s.q);
        if (!v.length) throw new Error('empty');
        return v;
    };
    const bing = get(
        `https://www.bing.com/AS/Suggestions?qry=${enc(q)}&cvid=${randomBytes(16).toString('hex').toUpperCase()}&mkt=${l}-${c}&cp=${q.length}`,
        (t, tor) => parseBing(t, tor).slice(0, 8),
        'text/html',
    );
    let start = () => {};
    const go = new Promise<void>((res) => {
        start = res;
    });
    const timer = setTimeout(() => start(), tor ? HEDGE_TOR : HEDGE);
    bing.catch(() => start());
    const ddg = go.then(() =>
        get(
            `https://duckduckgo.com/ac/?q=${enc(q)}&kl=${c.toLowerCase()}-${l}`,
            (t) =>
                JSON.parse(t)
                    .map((x: { phrase?: string }) => ({ q: clean(x.phrase) }))
                    .slice(0, 8),
            'application/json',
        ),
    );
    try {
        return await Promise.any([bing, ddg]);
    } catch {
        return [];
    } finally {
        clearTimeout(timer);
    }
}
