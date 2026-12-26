// User-defined engines. The definitions live in the user's browser and travel with each search;
// the server turns them into ordinary engine objects for that one search and keeps nothing.
//
//   { id: 'u_xxx', name, cat, type: 'json' | 'html' | 'gcse', url?, map?, cx?, key? }
//   url  template with {q} {page} {offset} {lang} (offset = (page-1)*10)
//   map  json: { items, title, url, content, thumb }  dot paths, items '' = top level array
//        html: { items, title, url, content, thumb }  CSS selectors, relative to an item
//   gcse Google Programmable Search: cx (search engine id), key (optional API key; without one
//        we use the same token flow as Google's own embed script)
import { fetchText } from './http.js';
import { Blocked } from './engines/own/kit.js';
import type { CatalogEngine, EngineOptions, RawResult, Request } from './engines/types.js';
import type { Upstream } from './types.js';

/** A user-defined engine as the browser sends it, once validated. */
export type CustomDef =
    | { id: string; name: string; cat: string; type: 'gcse'; cx: string; key: string }
    | {
          id: string;
          name: string;
          cat: string;
          type: 'json' | 'html';
          url: string;
          map: { items: string; title: string; url: string; content: string; thumb: string };
      };
type Handlers = Pick<CatalogEngine, 'request' | 'response'>;

const CATS = new Set([
    'web',
    'news',
    'code',
    'science',
    'images',
    'videos',
    'music',
    'files',
    'maps',
    'social',
]);
const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const clean = (t: unknown = '') =>
    String(t)
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

/** Validates one definition from the client. Returns null when anything is off. */
export function validate(d: Upstream): CustomDef | null {
    if (!d || typeof d !== 'object') return null;
    if (!str(d.id, 32) || !/^u_[a-z0-9_]{1,29}$/.test(d.id) || !str(d.name, 40) || !d.name.trim())
        return null;
    const cat = CATS.has(d.cat) ? d.cat : 'web';
    if (d.type === 'gcse') {
        if (
            !str(d.cx, 80) ||
            !/^[\w:-]{5,80}$/.test(d.cx) ||
            (d.key !== undefined && d.key !== '' && !(str(d.key, 80) && /^[\w-]{10,80}$/.test(d.key)))
        )
            return null;
        return { id: d.id, name: d.name.trim(), cat, type: 'gcse', cx: d.cx, key: d.key || '' };
    }
    if (d.type !== 'json' && d.type !== 'html') return null;
    if (!str(d.url, 500) || !/^https?:\/\/[^\s]+$/i.test(d.url) || !d.url.includes('{q}')) return null;
    const m = d.map || {};
    for (const k of ['items', 'title', 'url', 'content', 'thumb'])
        if (m[k] !== undefined && !str(m[k], 120)) return null;
    if (d.type === 'html' && (!m.items || !m.title)) return null;
    return {
        id: d.id,
        name: d.name.trim(),
        cat,
        type: d.type,
        url: d.url,
        map: {
            items: m.items || '',
            title: m.title || 'title',
            url: m.url || 'url',
            content: m.content || '',
            thumb: m.thumb || '',
        },
    };
}

// Never let a user engine reach this machine or the private network: runEngine fetches every
// engine marked `guard` through netguard.guardedFetchText, which checks each redirect hop too.

const get = (o: Upstream, path: string): Upstream =>
    !path ? o : path.split('.').reduce((v, k) => (v == null ? v : v[k]), o);
const fill = (tpl: string, q: string, o: EngineOptions) =>
    tpl
        .replaceAll('{q}', encodeURIComponent(q))
        .replaceAll('{page}', String(o.page))
        .replaceAll('{offset}', String((o.page - 1) * 10))
        .replaceAll('{lang}', (o.lang || 'en').split('-')[0]);
const abs = (u: string, base: string) => {
    try {
        return new URL(u, base).href;
    } catch {
        return '';
    }
};

// Google Programmable Search, two ways in:
//   key + cx  the Custom Search JSON API (developers.google.com/custom-search/v1/reference/rest/v1/cse/list)
//   cx alone  the endpoint a public cse.google.com page itself calls: cse.js?cx=… hands out a short-lived
//             token, and /cse/element/v1 answers with JSONP. Google refuses this one now and then.
type CseToken = { tok: string; lib: string; exp: string; until: number };
const CSE_TOKENS = new Map<string, CseToken>();
const CSE_TOKEN_MS = 20 * 60_000;
const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, '');
/** The time filter as a date range ("date:r:FROM:TO", which both ways understand), or the API's dateRestrict. */
function cseTime(t: string | undefined, api: boolean): string {
    if (!t) return '';
    if (/^[dwmy]$/.test(t)) {
        if (api) return `&dateRestrict=${t}1`;
        const from = new Date(
            Date.now() - { d: 1, w: 7, m: 31, y: 366 }[t as 'd' | 'w' | 'm' | 'y'] * 86400_000,
        );
        return `&sort=${encodeURIComponent(`date:r:${ymd(from)}:${ymd(new Date())}`)}`;
    }
    const m = t.match(/^(\d{4})-(\d{2})-(\d{2})\.\.(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `&sort=${encodeURIComponent(`date:r:${m[1]}${m[2]}${m[3]}:${m[4]}${m[5]}${m[6]}`)}` : '';
}
async function cseToken(cx: string): Promise<CseToken | null> {
    const hit = CSE_TOKENS.get(cx);
    if (hit && hit.until > Date.now()) return hit;
    const r = await fetchText(`https://cse.google.com/cse.js?cx=${encodeURIComponent(cx)}`, {
        timeout: 2500,
        headers: { accept: '*/*', referer: 'https://cse.google.com/' },
    });
    if (r.status === 429 || /<title>Sorry/i.test(r.text)) throw new Blocked();
    const tok = r.text.match(/"cse_token"\s*:\s*"([^"]+)"/)?.[1];
    if (r.status !== 200 || !tok) return null;
    const lib = r.text.match(/"cselibVersion"\s*:\s*"([^"]+)"/)?.[1] ?? '';
    const exp = [...(r.text.match(/"exp"\s*:\s*\[([^\]]*)\]/)?.[1] ?? '').matchAll(/"([^"]+)"/g)]
        .map((x) => x[1])
        .join(',');
    const v = { tok, lib, exp, until: Date.now() + CSE_TOKEN_MS };
    CSE_TOKENS.delete(cx);
    CSE_TOKENS.set(cx, v);
    while (CSE_TOKENS.size > 50) CSE_TOKENS.delete(CSE_TOKENS.keys().next().value!);
    return v;
}
const cxOf = (u: string) => {
    try {
        return new URL(u).searchParams.get('cx') || '';
    } catch {
        return '';
    }
};
const num = (v: unknown) => (Number(v) > 0 ? Number(v) : undefined);

export function gcse(d: { cx?: string; key?: string; cat?: string }): Handlers {
    const refuse = (cx: string) => {
        CSE_TOKENS.delete(cx);
        return new Blocked();
    };
    return {
        request: async (q, o): Promise<Request | null> => {
            const cx = d.cx || '';
            if (!cx || o.page > 10) return null; // both ways stop at the hundredth result
            const [l = 'en', c = ''] = (o.lang || 'en').split('-');
            const images = (d.cat || o.category) === 'images',
                safe = o.safesearch === 0 ? 'off' : 'active';
            const common = `cx=${encodeURIComponent(cx)}&q=${encodeURIComponent(q)}&num=10&safe=${safe}&hl=${l}${c ? `&gl=${c.toLowerCase()}` : ''}`;
            if (d.key) {
                return {
                    url: `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(d.key)}&${common}&start=${(o.page - 1) * 10 + 1}${images ? '&searchType=image' : ''}${cseTime(o.time, true)}`,
                    headers: { accept: 'application/json' },
                };
            }
            const t = await cseToken(cx);
            if (!t) return null;
            const cb = 'google.search.cse.api' + Math.floor(Math.random() * 90000 + 10000);
            return {
                url: `https://cse.google.com/cse/element/v1?rsz=filtered_cse&source=gcsc&${common}&start=${(o.page - 1) * 10}&cselibv=${t.lib}&cse_tok=${encodeURIComponent(t.tok)}${t.exp ? `&exp=${t.exp}` : ''}${images ? '&searchtype=image' : ''}${cseTime(o.time, false)}&callback=${cb}`,
                headers: { accept: '*/*', referer: 'https://cse.google.com/' },
            };
        },
        response: (r) => {
            const text = String(r.text ?? ''),
                cx = d.cx || cxOf(r.url);
            if (r.status === 429 || /<title>Sorry/i.test(text)) throw refuse(cx);
            const images = d.cat === 'images' || /[?&]search[tT]ype=image/.test(r.url || '');
            const json = text.trimStart().startsWith('{');
            let j: Upstream;
            try {
                j = JSON.parse(json ? text : text.slice(text.indexOf('(') + 1, text.lastIndexOf(')')));
            } catch {
                throw new Error('google cse: unreadable answer');
            }
            if (j?.error) {
                const e = j.error,
                    reason = String(e.errors?.[0]?.reason || e.status || '');
                if (Number(e.code) === 429 || /rateLimit|dailyLimit|RESOURCE_EXHAUSTED/i.test(reason))
                    throw refuse(cx);
                throw new Error('google cse: ' + clean(e.message || reason || 'error'));
            }
            if (json) {
                return (Array.isArray(j?.items) ? j.items : []).map((x: Upstream): RawResult =>
                    images
                        ? {
                              url: x.image?.contextLink,
                              title: clean(x.title),
                              content: '',
                              img: x.link,
                              thumb: x.image?.thumbnailLink,
                              w: num(x.image?.width),
                              h: num(x.image?.height),
                          }
                        : {
                              url: x.link,
                              title: clean(x.title),
                              content: clean(x.snippet),
                              ...(x.pagemap?.cse_thumbnail?.[0]?.src && {
                                  thumb: x.pagemap.cse_thumbnail[0].src,
                              }),
                          },
                );
            }
            return (Array.isArray(j?.results) ? j.results : []).map((x: Upstream): RawResult =>
                images
                    ? {
                          url: x.originalContextUrl || x.contextUrl,
                          title: clean(x.titleNoFormatting || x.title),
                          content: clean(x.contentNoFormatting || ''),
                          img: x.unescapedUrl || x.url,
                          thumb: x.tbUrl,
                          w: num(x.width),
                          h: num(x.height),
                      }
                    : {
                          url: x.unescapedUrl || x.url,
                          title: clean(x.titleNoFormatting || x.title),
                          content: clean(x.contentNoFormatting || x.content),
                          ...((x.richSnippet?.cseThumbnail?.src || x.richSnippet?.cseImage?.src) && {
                              thumb: x.richSnippet?.cseThumbnail?.src || x.richSnippet?.cseImage?.src,
                          }),
                      },
            );
        },
    };
}

function generic(d: Extract<CustomDef, { type: 'json' | 'html' }>): Handlers {
    const m = d.map;
    return {
        request: async (q, o) => {
            const url = fill(d.url, q, o);
            return {
                url,
                headers: d.type === 'json' ? { accept: 'application/json' } : ({} as Record<string, string>),
            };
        },
        response: (r) => {
            if (d.type === 'json') {
                const items = get(r.json(), m.items);
                return (Array.isArray(items) ? items : [])
                    .slice(0, 50)
                    .map((x: Upstream): RawResult | null => {
                        const url = abs(String(get(x, m.url) ?? ''), d.url);
                        return url
                            ? {
                                  url,
                                  title: clean(get(x, m.title) ?? url),
                                  content: clean(get(x, m.content) ?? '').slice(0, 400),
                                  ...(m.thumb && get(x, m.thumb)
                                      ? { thumb: abs(String(get(x, m.thumb)), d.url) }
                                      : {}),
                              }
                            : null;
                    })
                    .filter(Boolean);
            }
            const $ = r.$();
            return $(m.items)
                .slice(0, 50)
                .map((_, el) => {
                    const t = $(el).find(m.title).first();
                    const a = m.url
                        ? $(el).find(m.url).first()
                        : t.is('a')
                          ? t
                          : t.find('a').first().length
                            ? t.find('a').first()
                            : $(el).find('a').first();
                    const url = abs(a.attr('href') || '', r.url || d.url);
                    const img = m.thumb ? $(el).find(m.thumb).first() : null;
                    return url && /^https?:/.test(url)
                        ? {
                              url,
                              title: clean(t.text()) || url,
                              content: m.content
                                  ? clean($(el).find(m.content).first().text()).slice(0, 400)
                                  : '',
                              ...(img?.length
                                  ? {
                                        thumb: abs(
                                            img.attr('src') || img.attr('data-src') || '',
                                            r.url || d.url,
                                        ),
                                    }
                                  : {}),
                          }
                        : null;
                })
                .get()
                .filter(Boolean);
        },
    };
}

/** Builds engine objects for one search. Invalid entries are dropped silently. */
export function buildCustom(list: unknown): CatalogEngine[] {
    if (!Array.isArray(list)) return [];
    return list
        .slice(0, 30)
        .map(validate)
        .filter((d): d is CustomDef => !!d)
        .map((d) => ({
            id: d.id,
            name: d.name,
            cat: d.cat,
            weight: 0.8,
            maxPage: 10,
            timeout: 4000,
            custom: true,
            guard: d.type !== 'gcse',
            sig: JSON.stringify(d),
            ...(d.type === 'gcse' ? { ...gcse(d), time: () => '' } : generic(d)),
        }));
}

// Built-in Google Programmable Search. The search engine id (cx) and the optional API key come from
// the user's settings (sent with each search) or from GOOGLE_CSE_CX / GOOGLE_CSE_KEY on the server.
// With neither, the engine sits out.
const envCse = { cx: process.env.GOOGLE_CSE_CX || '', key: process.env.GOOGLE_CSE_KEY || '' };
export const GOOGLE_CSE: CatalogEngine = {
    id: 'google_cse',
    name: 'Google CSE',
    cat: 'web',
    weight: 1,
    maxPage: 10,
    timeout: 4000,
    time: () => '', // the request carries the time filter itself
    request: (q, o) => {
        const own = o.gcse as { cx?: string; key?: string } | undefined,
            c = own?.cx ? own : envCse;
        if (!c.cx) return null;
        return gcse({ cx: c.cx, key: c.key || '', cat: o.category === 'images' ? 'images' : 'web' }).request(
            q,
            o,
        );
    },
    // The JSON API answers with an object, the keyless endpoint with JSONP.
    response: (r) =>
        gcse({
            key: String(r.text ?? '')
                .trimStart()
                .startsWith('{')
                ? 'api'
                : '',
        }).response(r),
};
