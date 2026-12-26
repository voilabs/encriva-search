// General web engines. Each adapter was written from the live site (its HTML or JSON as served to us)
// or from the site's own public API documentation. Where a site turned us away, the adapter is a
// best-effort shape from what we could see and is marked "blocked from here".
import type { Query } from '../../lib/html.js';
import { currentProxy, fetchText } from '../../http.js';
import { abs, clean, engine, lang2, offset, qs, type CatalogEngine, type EngineOptions } from './kit.js';

const BROWSER = { accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' };
const JSON_ACCEPT = { accept: 'application/json' };

/** Text of the first match under `el`, folded. */
const txt = ($: Query, el: unknown, sel: string) =>
    clean(
        $(el as never)
            .find(sel)
            .first()
            .text(),
    );

/** Rows matched by `row`, each read as { url, title, content } through the three selectors. */
const rows = ($: Query, row: string, link: string, title: string | null, content: string, base: string) =>
    $(row)
        .toArray()
        .map((el) => {
            const a = $(el).find(link).first();
            return {
                url: abs(a.attr('href'), base),
                title: clean(title ? $(el).find(title).first().text() : a.text()),
                content: txt($, el, content),
            };
        });

/** Locale like en-US from the options, with a fallback. */
const locale = (o: EngineOptions, dflt = 'en-US') => {
    const l = o.lang && o.lang !== 'all' ? o.lang : dflt;
    return l.includes('-') ? l : `${l}-${l.toUpperCase()}`;
};

const words = (q: string) => q.trim().split(/\s+/).length;

// One fixed desktop browser for the sites whose visitor cookie goes with the browser that got it.
const DESKTOP = {
    ...BROWSER,
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
    'accept-language': 'en-US,en;q=0.5',
};

// ---------------------------------------------------------------- visitor cookies
// Some sites set a plain cookie on a visitor's first page (by a redirect or on the home page) and
// expect it back on the next request, as any browser does. These are fetched once per route
// (direct or Tor), kept a while and dropped as soon as the site stops accepting them.
const jars = new Map<string, { cookie: string; until: number }>();
const pending = new Map<string, Promise<string>>();
const jarKey = (url: string) => {
    let p = '';
    try {
        p = currentProxy() || '';
    } catch {
        /* egress denied: the visit throws too */
    }
    return `${new URL(url).host}|${p}`;
};

/** The cookies `url` hands a new visitor, following up to five of its redirects. */
function visitorCookies(
    url: string,
    headers: Record<string, string>,
    ttl = 30 * 60e3,
    timeout = 4000,
): Promise<string> {
    const key = jarKey(url),
        hit = jars.get(key);
    if (hit && hit.until > Date.now()) return Promise.resolve(hit.cookie);
    const running = pending.get(key);
    if (running) return running;
    const p = (async () => {
        const jar = new Map<string, string>();
        let next = url;
        for (let i = 0; i < 5 && next; i++) {
            const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
            const r = await fetchText(next, {
                headers: cookie ? { ...headers, Cookie: cookie } : headers,
                redirect: 'manual',
                timeout,
                maxBytes: 1,
            });
            for (const c of r.headers.getSetCookie?.() ?? []) {
                const kv = c.split(';')[0] ?? '',
                    eq = kv.indexOf('=');
                if (eq > 0) jar.set(kv.slice(0, eq).trim(), kv.slice(eq + 1).trim());
            }
            next = r.status >= 300 && r.status < 400 && r.location ? new URL(r.location, next).href : '';
        }
        const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
        if (cookie) jars.set(key, { cookie, until: Date.now() + ttl });
        return cookie;
    })().finally(() => pending.delete(key));
    pending.set(key, p);
    return p;
}
/** Forgets the cookies for `url` (the site turned them down). */
const dropCookies = (url: string) => {
    try {
        jars.delete(jarKey(url));
    } catch {
        /* bad url */
    }
};

// ---------------------------------------------------------------- weather (wttr.in)
const WEATHER =
    /^(weather|wetter|hava durumu|hava|météo|meteo|clima|tiempo|погода)\s+(.+)$|^(.+?)\s+(weather|wetter|hava durumu|hava|météo|meteo|clima|tiempo|погода)$/i;
const place = (q: string) => {
    const m = q.trim().match(WEATHER);
    return m ? clean(m[2] ?? m[3]) : '';
};

export const GENERAL: CatalogEngine[] = [
    // blocked from here: Google answers scripted clients with an "enable JavaScript" page and old
    // text browsers with "update your browser". The parser reads the classic result blocks.
    engine({
        id: 'google',
        name: 'Google',
        weight: 1.1,
        maxPage: 50,
        time: (t) => (/^[dwmy]$/.test(t) ? '' : null), // request() adds tbs=qdr:<t>
        request: (q, o) => ({
            url: `https://www.google.com/search?${qs({ q, hl: lang2(o) || 'en', start: offset(o) || undefined, safe: o.safesearch ? 'active' : 'off', tbs: /^[dwmy]$/.test(o.time ?? '') ? `qdr:${o.time}` : undefined })}`,
            headers: BROWSER,
        }),
        response: (r) => {
            const $ = r.$();
            return $('div.g, div[data-hveid] > div.MjjYud')
                .toArray()
                .map((el) => {
                    const a = $(el).find('a[href^="http"]').first();
                    return {
                        url: a.attr('href'),
                        title: txt($, el, 'h3'),
                        content: txt($, el, '[data-sncf], .VwiC3b'),
                    };
                });
        },
    }),

    // blocked from here: the v3 API answers {"status":"error","data":{"error_code":50}} with 403.
    engine({
        id: 'qwant',
        name: 'Qwant',
        weight: 1,
        maxPage: 5,
        request: (q, o) => ({
            url: `https://api.qwant.com/v3/search/web?${qs({ q, count: 10, offset: offset(o), locale: locale(o, 'en-GB').replace('-', '_'), device: 'desktop', safesearch: o.safesearch })}`,
            headers: JSON_ACCEPT,
        }),
        response: (r) => {
            const j = r.text.trim().startsWith('{') ? r.json() : null;
            const main = j?.data?.result?.items?.mainline ?? [];
            return main
                .filter((b: any) => b?.type === 'web')
                .flatMap((b: any) => b.items ?? [])
                .map((x: any) => ({ url: x.url, title: clean(x.title), content: clean(x.desc) }));
        },
    }),

    // blocked from here: yep.com and its API sit behind a Cloudflare challenge.
    engine({
        id: 'yep',
        name: 'Yep',
        weight: 0.8,
        maxPage: 1,
        request: (q, o) => ({
            url: `https://api.yep.com/fs/2/search?${qs({ client: 'web', gl: (o.region || lang2(o) || 'all').toString().toUpperCase(), q, type: 'web', safeSearch: o.safesearch ? 'strict' : 'off' })}`,
            headers: JSON_ACCEPT,
        }),
        response: (r) => {
            const j = /^\s*[[{]/.test(r.text) ? r.json() : null;
            const list = Array.isArray(j) ? j[1]?.results : j?.results;
            return (list ?? [])
                .filter((x: any) => x?.type !== 'Ad')
                .map((x: any) => ({
                    url: x.url,
                    title: clean(x.title),
                    content: clean(String(x.snippet ?? '').replace(/<[^>]+>/g, '')),
                }));
        },
    }),

    // blocked: api.swisscows.com answers 402 Payment Required (X-Subscription-Required) to every call.
    engine({
        id: 'swisscows',
        name: 'Swisscows',
        weight: 0.8,
        request: (q, o) => ({
            url: `https://api.swisscows.com/web/search?${qs({ query: q, offset: offset(o), itemsCount: 10, region: locale(o) })}`,
            headers: { ...JSON_ACCEPT, Origin: 'https://swisscows.com' },
        }),
        response: (r) =>
            (r.status === 200 ? (r.json()?.items ?? []) : []).map((x: any) => ({
                url: x.url,
                title: clean(x.title),
                content: clean(x.description),
            })),
    }),

    // blocked from here: AWS WAF challenge page (gokuProps) instead of results.
    engine({
        id: 'dogpile',
        name: 'Dogpile',
        weight: 0.8,
        request: (q, o) => ({
            url: `https://www.dogpile.com/serp?${qs({ q, page: o.page > 1 ? o.page : undefined })}`,
            headers: BROWSER,
        }),
        response: (r) => {
            const $ = r.$();
            return $('.web-bing__result, .web-google__result')
                .toArray()
                .map((el) => {
                    const a = $(el).find('a[class*="title"]').first();
                    return {
                        url: a.attr('href'),
                        title: clean(a.text()),
                        content: txt($, el, '[class*="description"]'),
                    };
                });
        },
    }),

    // Yandex site search (the public search box product), which serves plain HTML.
    engine({
        id: 'yandex',
        name: 'Yandex',
        weight: 0.9,
        request: (q, o) => ({
            url: `https://yandex.com/search/site/?${qs({ text: q, web: 1, searchid: 3131712, p: o.page > 1 ? o.page - 1 : undefined, l10n: lang2(o) || undefined })}`,
            headers: BROWSER,
        }),
        response: (r) =>
            rows(r.$(), 'li.b-serp-item', 'a.b-serp-item__title-link', null, '.b-serp-item__text', r.url),
    }),

    // blocked from here: Cloudflare "Just a moment" page. Shape from the site's dictionary table pages.
    engine({
        id: 'dictzone',
        name: 'Dictzone',
        weight: 1.2,
        maxPage: 1,
        request: (q, o) => {
            const m = q.trim().match(/^([a-z]{2})-([a-z]{2})\s+(.+)$/i);
            if (!m) return null;
            const name: Record<string, string> = {
                en: 'english',
                de: 'german',
                fr: 'french',
                es: 'spanish',
                it: 'italian',
                tr: 'turkish',
                hu: 'hungarian',
                pt: 'portuguese',
                nl: 'dutch',
                pl: 'polish',
                ru: 'russian',
            };
            const a = name[m[1]!.toLowerCase()],
                b = name[m[2]!.toLowerCase()];
            return a && b
                ? {
                      url: `https://dictzone.com/${a}-${b}-dictionary/${encodeURIComponent(m[3]!)}`,
                      headers: BROWSER,
                  }
                : null;
        },
        response: (r) => {
            const $ = r.$();
            const pairs = $('table tr')
                .toArray()
                .slice(0, 12)
                .map((tr) => {
                    const td = $(tr).find('td').toArray();
                    return td.length >= 2 ? clean($(td[1]).text()) : '';
                })
                .filter(Boolean);
            return pairs.length
                ? [
                      {
                          url: r.url,
                          title: r.reqQuery.trim(),
                          content: [...new Set(pairs)].slice(0, 8).join(', '),
                      },
                  ]
                : [];
        },
    }),

    // Wordnik word pages: one result with the first definitions.
    engine({
        id: 'wordnik',
        name: 'Wordnik',
        weight: 1,
        maxPage: 1,
        request: (q) =>
            words(q) > 2
                ? null
                : {
                      url: `https://www.wordnik.com/words/${encodeURIComponent(q.trim().toLowerCase())}`,
                      headers: BROWSER,
                  },
        response: (r) => {
            const $ = r.$();
            const defs = $('#define .guts')
                .first()
                .find('li')
                .toArray()
                .slice(0, 4)
                .map((li) => {
                    const pos = clean($(li).find('abbr').text());
                    const all = clean($(li).text());
                    return pos && all.startsWith(pos) ? `(${pos}) ${clean(all.slice(pos.length))}` : all;
                });
            return defs.length ? [{ url: r.url, title: r.reqQuery.trim(), content: defs.join(' · ') }] : [];
        },
    }),

    // wttr.in JSON (format=j1), only for queries that ask for the weather of a place.
    engine({
        id: 'wttr',
        name: 'wttr.in',
        weight: 1.5,
        maxPage: 1,
        request: (q, o) => {
            const p = place(q);
            return p
                ? {
                      url: `https://wttr.in/${encodeURIComponent(p)}?${qs({ format: 'j1', lang: lang2(o) || undefined })}`,
                      headers: JSON_ACCEPT,
                  }
                : null;
        },
        response: (r) => {
            const j = r.json();
            const c = j?.current_condition?.[0];
            if (!c) return [];
            const area = j.nearest_area?.[0];
            const where = [area?.areaName?.[0]?.value, area?.country?.[0]?.value].filter(Boolean).join(', ');
            const days = (j.weather ?? [])
                .slice(0, 3)
                .map((d: any) => `${d.date}: ${d.mintempC}..${d.maxtempC}°C`)
                .join(' · ');
            return [
                {
                    url: `https://wttr.in/${encodeURIComponent(place(r.reqQuery))}`,
                    title: `${where || place(r.reqQuery)}: ${c.temp_C}°C, ${clean(c.weatherDesc?.[0]?.value)}`,
                    content: `Feels like ${c.FeelsLikeC}°C, humidity ${c.humidity}%, wind ${c.windspeedKmph} km/h ${c.winddir16Point}. ${days}`,
                },
            ];
        },
    }),

    // blocked: the /find/ page loads results from /apis/proxy.php, which answers 403 {"code":"human_check"} (a person check).
    engine({
        id: 'findborg',
        name: 'Findborg',
        weight: 0.7,
        request: (q, o) => ({
            url: `https://www.findborg.com/find/?${qs({ q, page: o.page > 1 ? o.page : undefined })}`,
            headers: BROWSER,
        }),
        response: (r) => anchorsIn(r.$(), 'main article, main li', r.url),
    }),

    // dead: purili.com is parked (its /lander page redirects to a GoDaddy domain-for-sale page).
    engine({
        id: 'purili',
        name: 'Purili',
        weight: 0.6,
        request: (q, o) => ({
            url: `https://www.purili.com/search?${qs({ q, page: o.page > 1 ? o.page : undefined })}`,
            headers: BROWSER,
        }),
        response: (r) => anchorsIn(r.$(), '.result, article', r.url),
    }),

    // blocked from here: /luxsearch serves a shell page that loads results through its own scripts after a verification step.
    engine({
        id: 'luxxle',
        name: 'Luxxle',
        weight: 0.6,
        maxPage: 1,
        timeout: 6000,
        request: (q) => ({ url: `https://luxxle.com/luxsearch?${qs({ q })}`, headers: BROWSER }),
        response: (r) => anchorsIn(r.$(), '.searchResult, .result, article', r.url),
    }),

    // blocked: searchzee.com answers with the Vercel Security Checkpoint (a JavaScript challenge).
    engine({
        id: 'searchzee',
        name: 'Searchzee',
        weight: 0.6,
        request: (q, o) => ({
            url: `https://searchzee.com/search?${qs({ q, page: o.page > 1 ? o.page : undefined })}`,
            headers: BROWSER,
        }),
        response: (r) => anchorsIn(r.$(), '.result, article', r.url),
    }),

    // startgoogle.startpagina.nl (where startpagina.nl/zoeken leads) draws its results from the JSON
    // API it names in its own page settings, search.kompas.services, with the traffic-stream and
    // origin headers its script sends. A query it has not seen before can take several seconds.
    engine({
        id: 'startpagina',
        name: 'Startpagina',
        weight: 0.5,
        langs: ['nl'],
        timeout: 8000,
        request: (q, o) => ({
            url: `https://search.kompas.services/api/v2/search/web?${qs({ q, page_size: 10, page: Math.max(1, o.page) })}`,
            headers: {
                ...DESKTOP,
                ...JSON_ACCEPT,
                'X-Kompas-Traffic-Stream': 'ts3',
                'X-Kompas-Origin': 'homepage',
                Origin: 'https://startgoogle.startpagina.nl',
                Referer: 'https://startgoogle.startpagina.nl/',
            },
        }),
        response: (r) =>
            (r.status === 200 && r.text.trim().startsWith('{') ? (r.json()?.results ?? []) : []).map(
                (x: any) => ({
                    url: x.url || x.original_url,
                    title: clean(x.title),
                    content: clean(x.description),
                    date: x.date || undefined,
                }),
            ),
    }),

    // Keenable's public search API (POST /v1/search/public, an X-Keenable-Title header names the app;
    // an operator key, when set, goes to /v1/search instead), as in docs.keenable.ai.
    engine({
        id: 'keenable',
        name: 'Keenable',
        weight: 0.6,
        maxPage: 1,
        request: (q) => {
            const key = process.env.KEENABLE_API_KEY;
            return {
                url: key ? 'https://api.keenable.ai/v1/search' : 'https://api.keenable.ai/v1/search/public',
                method: 'POST',
                headers: {
                    ...JSON_ACCEPT,
                    'Content-Type': 'application/json',
                    ...(key ? { 'X-API-Key': key } : { 'X-Keenable-Title': 'Encriva' }),
                },
                body: JSON.stringify({ query: q }),
            };
        },
        response: (r) =>
            (r.json()?.results ?? []).map((x: any) => ({
                url: x.url,
                title: clean(x.title),
                content: clean(x.snippet).slice(0, 400),
                date: x.published_at || undefined,
            })),
    }),

    // blocked from here: 403 Forbidden to every request we made.
    engine({
        id: 'iseek',
        name: 'iSeek',
        weight: 0.5,
        maxPage: 2,
        request: (q, o) => ({
            url: `https://www.iseek.com/search?${qs({ q, page: o.page > 1 ? o.page : undefined })}`,
            headers: BROWSER,
        }),
        response: (r) => anchorsIn(r.$(), '.result, article', r.url),
    }),

    // blocked from here: Bunny Shield challenge ("Establishing a secure connection") before any page.
    engine({
        id: 'xprivo',
        name: 'xPrivo',
        weight: 0.6,
        timeout: 6000,
        request: (q, o) => ({
            url: `https://www.xprivo.com/search/?${qs({ q, page: o.page > 1 ? o.page : undefined })}`,
            headers: BROWSER,
        }),
        response: (r) => anchorsIn(r.$(), '.result, article', r.url),
    }),

    // blocked from here: the result page shows ads only, organic results answer with a reCAPTCHA page.
    engine({
        id: 'gmx',
        name: 'GMX',
        weight: 0.7,
        timeout: 5000,
        request: (q, o) => ({
            url: `https://suche.gmx.net/web/result?${qs({ q, page: o.page > 1 ? o.page : undefined })}`,
            headers: BROWSER,
        }),
        response: (r) => anchorsIn(r.$(), '#results li, .web-result', r.url),
    }),

    // t-online web search: results in #google_re .doc.
    engine({
        id: 'tonline',
        name: 't-online',
        weight: 0.6,
        langs: ['de'],
        request: (q, o) => ({
            url: `https://suche.t-online.de/web?${qs({ q, context: 'internet-tab', page: o.page > 1 ? o.page : undefined })}`,
            headers: BROWSER,
        }),
        response: (r) => rows(r.$(), '#google_re div.doc', 'a.tMMRes', '.tMMReshl', '.tMMRest', r.url),
    }),

    // so.com answers a first visit with a redirect to the same page that sets its WZWS4 cookie; the
    // cookie is taken that way once and sent back. Its result pages are large and slow (often 3-5 s).
    engine({
        id: '360search',
        name: '360 Search',
        weight: 0.5,
        langs: ['zh'],
        timeout: 7000,
        request: async (q, o) => {
            const cookie = await visitorCookies('https://www.so.com/s?q=news', DESKTOP, 3600e3);
            return {
                url: `https://www.so.com/s?${qs({ q, pn: o.page > 1 ? o.page : undefined })}`,
                headers: cookie ? { ...DESKTOP, Cookie: cookie } : DESKTOP,
                redirect: 'manual',
            };
        },
        response: (r) => {
            if (r.status !== 200) {
                dropCookies(r.url || 'https://www.so.com/');
                return [];
            }
            const $ = r.$();
            return $('li.res-list')
                .toArray()
                .map((el) => {
                    const a = $(el).find('h3.res-title a, h3 a').first();
                    return {
                        url: a.attr('data-mdurl') || a.attr('href'),
                        title: clean(a.text()),
                        content: txt($, el, '.res-desc, [data-result-summary]'),
                    };
                });
        },
    }),

    // Naver web tab: each document is a .fds-web-doc-root block.
    engine({
        id: 'naver',
        name: 'Naver',
        weight: 0.6,
        langs: ['ko'],
        timeout: 5000,
        request: (q, o) => ({
            url: `https://search.naver.com/search.naver?${qs({ where: 'web', query: q, start: o.page > 1 ? offset(o, 15) + 1 : undefined, page: o.page > 1 ? o.page : undefined })}`,
            headers: BROWSER,
        }),
        response: (r) => {
            const $ = r.$();
            return $('.fds-web-doc-root')
                .toArray()
                .map((el) => {
                    const a = $(el).find('a[data-heatmap-target=".link"]').first();
                    return {
                        url: a.attr('href'),
                        title: clean(a.find('.sds-comps-text-type-headline1').text()) || clean(a.text()),
                        content: txt($, el, '.sds-comps-text-type-body1'),
                    };
                });
        },
    }),

    // blocked from here: every query is sent to a captcha page (/antispider).
    engine({
        id: 'sogou',
        name: 'Sogou',
        weight: 0.5,
        langs: ['zh'],
        request: (q, o) => ({
            url: `https://www.sogou.com/web?${qs({ query: q, page: o.page > 1 ? o.page : undefined })}`,
            headers: BROWSER,
        }),
        response: (r) => {
            const $ = r.$();
            return $('div.vrwrap, div.rb')
                .toArray()
                .map((el) => {
                    const a = $(el).find('h3 a').first();
                    return {
                        url: abs(a.attr('href'), 'https://www.sogou.com/'),
                        title: clean(a.text()),
                        content: txt($, el, '.space-txt, .str-text-info, p'),
                    };
                });
        },
    }),

    // Emojipedia search page: emoji tiles carry the name in aria-label.
    engine({
        id: 'emojipedia',
        name: 'Emojipedia',
        weight: 0.5,
        maxPage: 1,
        langs: ['en'],
        request: (q) => ({ url: `https://emojipedia.org/search?${qs({ q })}`, headers: BROWSER }),
        response: (r) => {
            const $ = r.$();
            return $('a[class*="emojis-list-item"]')
                .toArray()
                .slice(0, 20)
                .map((el) => {
                    const a = $(el),
                        name = a.attr('aria-label') || '';
                    const glyph = clean(a.text()).replace(name, '').trim();
                    return {
                        url: abs(a.attr('href'), 'https://emojipedia.org/'),
                        title: `${glyph} ${name}`.trim(),
                        content: name,
                    };
                });
        },
    }),

    // search.yahoo.com sends a new visitor through two plain redirects (/_bv/y) that set its YBV
    // cookie (a day long), then shows results. The cookie is taken the same way, once, and sent back.
    engine({
        id: 'yahoo',
        name: 'Yahoo',
        weight: 0.9,
        maxPage: 10,
        timeout: 4000,
        request: async (q, o) => {
            const cookie = await visitorCookies(
                'https://search.yahoo.com/search?p=news',
                DESKTOP,
                6 * 3600e3,
            );
            return {
                url: `https://search.yahoo.com/search?${qs({ p: q, b: o.page > 1 ? offset(o) + 1 : undefined, ei: 'UTF-8' })}`,
                headers: cookie ? { ...DESKTOP, Cookie: cookie } : DESKTOP,
                redirect: 'manual',
            };
        },
        response: (r) => {
            if (r.status !== 200) {
                dropCookies(r.url || 'https://search.yahoo.com/');
                return [];
            }
            const $ = r.$();
            return $('ol.searchCenterMiddle > li div.algo')
                .toArray()
                .map((el) => {
                    const a = $(el).find('.compTitle a').first();
                    const href = a.attr('href') || '';
                    const ru = href.match(/\/RU=([^/]+)\//);
                    return {
                        url: ru ? decodeURIComponent(ru[1]!) : href,
                        title: txt($, el, '.compTitle h3'),
                        content: txt($, el, '.compText'),
                    };
                });
        },
    }),

    // blocked from here: requests land on a Baidu security-check page.
    engine({
        id: 'baidu',
        name: 'Baidu',
        weight: 0.8,
        langs: ['zh'],
        timeout: 5000,
        request: (q, o) => ({
            url: `https://www.baidu.com/s?${qs({ wd: q, pn: offset(o) || undefined, rn: 10 })}`,
            headers: BROWSER,
        }),
        response: (r) => {
            const $ = r.$();
            return $('#content_left > div.result, #content_left > div.c-container')
                .toArray()
                .map((el) => {
                    const a = $(el).find('h3 a').first();
                    return {
                        url: $(el).attr('mu') || a.attr('href'),
                        title: clean(a.text()),
                        content: txt($, el, '[class*="content-right"], .c-abstract'),
                    };
                });
        },
    }),

    // Grokipedia full-text search API, as its own site calls it.
    engine({
        id: 'grokipedia',
        name: 'Grokipedia',
        weight: 0.5,
        request: (q, o) => ({
            url: `https://grokipedia.com/api/full-text-search?${qs({ query: q, limit: 10, offset: offset(o) })}`,
            headers: JSON_ACCEPT,
        }),
        response: (r) =>
            (r.json()?.results ?? []).map((x: any) => ({
                url: `https://grokipedia.com/page/${encodeURIComponent(x.slug)}`,
                title: clean(x.title),
                content: clean(x.snippet),
            })),
    }),

    // Neocities site browser by tag: one-word queries only (tags are single words).
    engine({
        id: 'neocities',
        name: 'Neocities',
        weight: 0.3,
        request: (q, o) =>
            words(q) > 1
                ? null
                : {
                      url: `https://neocities.org/browse?${qs({ tag: q.trim().toLowerCase(), page: o.page > 1 ? o.page : undefined })}`,
                      headers: BROWSER,
                  },
        response: (r) => {
            const $ = r.$();
            return $('ul.website-Gallery > li')
                .toArray()
                .map((el) => {
                    const a = $(el).find('.title a').first();
                    const img = $(el).find('a.neo-Screen-Shot img').first().attr('src');
                    return {
                        url: a.attr('href'),
                        title: clean(a.text()) || clean(a.attr('href')),
                        content: clean($(el).find('.site-tags, .tags').text()),
                        thumb: img ? abs(img, 'https://neocities.org/') : undefined,
                    };
                });
        },
    }),

    // The JSON endpoint its own results page calls. It answers {"status":2,"msg":"ip control"} until the
    // caller carries the uid cookie its results page sets for every visitor; that cookie is taken once.
    engine({
        id: 'chinaso',
        name: 'ChinaSo',
        weight: 0.5,
        langs: ['zh'],
        timeout: 5000,
        request: async (q, o) => {
            const cookie = await visitorCookies(
                'https://www.chinaso.com/newssearch/all/allResults?q=news',
                DESKTOP,
                6 * 3600e3,
            );
            return {
                url: `https://www.chinaso.com/v5/general/v1/web/search?${qs({ q, pn: o.page, ps: 10 })}`,
                headers: {
                    ...DESKTOP,
                    ...JSON_ACCEPT,
                    Referer: 'https://www.chinaso.com/',
                    ...(cookie ? { Cookie: cookie } : {}),
                },
            };
        },
        response: (r) => {
            const j = r.text.trim().startsWith('{') ? r.json() : null;
            if (j?.status === 2) dropCookies('https://www.chinaso.com/');
            const list = j?.data?.data ?? j?.data?.list ?? [];
            return (Array.isArray(list) ? list : []).map((x: any) => ({
                url: x.url,
                title: clean(String(x.title ?? '').replace(/<[^>]+>/g, '')),
                content: clean(String(x.snippet ?? x.summary ?? '').replace(/<[^>]+>/g, '')),
                source: x.source || undefined,
                date: x.timestamp ? new Date(x.timestamp * 1000).toISOString() : undefined,
            }));
        },
    }),

    // blocked from here: Azure WAF block page.
    engine({
        id: 'privacywall',
        name: 'PrivacyWall',
        weight: 0.6,
        maxPage: 1,
        request: (q) => ({ url: `https://www.privacywall.org/search/secure?${qs({ q })}`, headers: BROWSER }),
        response: (r) => anchorsIn(r.$(), '.result, article', r.url),
    }),

    // ReaderFunded's free JSON API (readerfunded.com/api): no key for search, one page of up to 50.
    // The search page itself sits behind a Cloudflare check; the API does not.
    engine({
        id: 'readerfunded',
        name: 'ReaderFunded',
        weight: 0.4,
        maxPage: 1,
        request: (q, o) => ({
            url: `https://readerfunded.com/api/search?${qs({ q, top: 20, lang: lang2(o) || 'all', safe: o.safesearch ? undefined : 'off' })}`,
            headers: { ...JSON_ACCEPT, 'user-agent': 'Encriva metasearch' },
        }),
        response: (r) =>
            (r.status === 200 && r.text.trim().startsWith('{') ? (r.json()?.results ?? []) : []).map(
                (x: any) => ({
                    url: x.url,
                    title: clean(x.title),
                    content: clean(x.snippet),
                    date: x.published || undefined,
                    source: x.domain || undefined,
                }),
            ),
    }),

    // Off on purpose: SearchRockit answers metasearch traffic with notices saying automated use is not
    // permitted and asking operators to remove it, so this engine sends nothing.
    engine({
        id: 'searchrockit',
        name: 'SearchRockIt',
        weight: 0.4,
        timeout: 8000,
        request: () => null,
        response: (r) => anchorsIn(r.$(), '[data-result-card]', r.url),
    }),

    // blocked from here: the result page asks for its browser extension before showing anything.
    engine({
        id: 'resulthunter',
        name: 'ResultHunter',
        weight: 0.5,
        request: (q, o) => ({
            url: `https://www.resulthunter.com/search?${qs({ q, page: o.page > 1 ? o.page : undefined })}`,
            headers: BROWSER,
        }),
        response: (r) => anchorsIn(r.$(), '.result, article', r.url),
    }),
];

/** Generic reader for blocked sites: in each block, the first outbound link and its text, plus a paragraph. */
function anchorsIn($: Query, block: string, base: string) {
    const host = (() => {
        try {
            return new URL(base).hostname.replace(/^www\./, '');
        } catch {
            return '';
        }
    })();
    return $(block)
        .toArray()
        .map((el) => {
            const a = $(el)
                .find('a[href^="http"]')
                .toArray()
                .find((n: any) => !String(n.attribs?.href).includes(host));
            if (!a) return null;
            return {
                url: $(a).attr('href'),
                title: clean($(el).find('h2, h3').first().text()) || clean($(a).text()),
                content: txt($, el, 'p'),
            };
        });
}
