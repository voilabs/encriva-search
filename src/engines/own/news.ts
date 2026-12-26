// News engines. Each one was written by looking at the site's own search page, feed or JSON
// endpoint as it answers today.
import { engine, qs, clean, abs, offset, lang2, type CatalogEngine, type EngineOptions } from './kit.js';

const UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const BROWSER = {
    'user-agent': UA,
    accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
};

/** A date as ISO text; undefined when it does not parse. */
const iso = (v: unknown) => {
    if (v === undefined || v === null || v === '') return undefined;
    const d = typeof v === 'number' ? new Date(v < 1e12 ? v * 1000 : v) : new Date(String(v));
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
};

/** "10 hours ago", "3 days ago" and the like, turned into an ISO date. */
const ago = (s: string) => {
    const m = /(\d+)\s*(minute|min|hour|hr|day|week|month|year)s?\s+ago/i.exec(s);
    if (!m) return undefined;
    const unit: Record<string, number> = {
        minute: 6e4,
        min: 6e4,
        hour: 3.6e6,
        hr: 3.6e6,
        day: 8.64e7,
        week: 6.048e8,
        month: 2.592e9,
        year: 3.1536e10,
    };
    return new Date(Date.now() - Number(m[1]) * unit[m[2]!.toLowerCase()]!).toISOString();
};

/** Days in a d | w | m | y time filter. */
const DAYS: Record<string, number> = { d: 1, w: 7, m: 31, y: 365 };

/** Region part of the locale ('de-AT' -> 'AT'), falling back to a guess from the language. */
const country = (o: EngineOptions, l: string) => {
    const r = (o.region || (o.lang?.includes('-') ? o.lang.split('-')[1] : '') || '').toUpperCase();
    return (
        r ||
        ({ en: 'US', ja: 'JP', zh: 'CN', ko: 'KR', sv: 'SE', da: 'DK', cs: 'CZ', el: 'GR', uk: 'UA' }[l] ??
            l.toUpperCase())
    );
};

/** Yahoo wraps outgoing links as .../RU=<encoded target>/RK=...; this takes the target out. */
const unyahoo = (href: string) => {
    const m = /\/RU=([^/]+)\//.exec(href);
    if (!m) return href;
    try {
        return decodeURIComponent(m[1]!);
    } catch {
        return href;
    }
};

/** The vqd token DuckDuckGo hands its own pages before they may ask its JSON endpoints. */
async function ddgToken(q: string) {
    const r = await fetch(`https://duckduckgo.com/?${qs({ q, ia: 'news', iar: 'news' })}`, {
        headers: BROWSER,
        signal: AbortSignal.timeout(3000),
    });
    const t = await r.text();
    return /vqd=["']?([\d-]+)/.exec(t)?.[1] ?? '';
}

export const NEWS: CatalogEngine[] = [
    engine({
        id: 'yahoo_news',
        name: 'Yahoo News',
        weight: 0.8,
        cat: 'news',
        // The news search takes no date filter; results come newest-first already.
        request: (q, o) => ({
            url: `https://news.search.yahoo.com/search?${qs({ p: q, b: offset(o) + 1 })}`,
            headers: BROWSER,
        }),
        response: (r) => {
            const $ = r.$();
            return $('ul.compArticleList > li')
                .get()
                .map((li) => {
                    const el = $(li),
                        a = el.find('h4.s-title a').first();
                    const thumb = el.find('a.thmb img.s-img').attr('src');
                    return {
                        url: unyahoo(a.attr('href') ?? ''),
                        title: clean(el.find('a.thmb').attr('title') || a.text()),
                        content: clean(el.find('p.s-desc').text()),
                        source: clean(el.find('.s-source').contents().first().text()),
                        date: ago(el.find('.s-time').text()),
                        thumb: thumb || undefined,
                    };
                });
        },
    }),

    engine({
        id: 'reuters',
        name: 'Reuters',
        weight: 0.9,
        cat: 'news',
        // blocked from here: 401 from the bot shield (DataDome) on every request to reuters.com.
        // The shape below is the JSON the site's own search page loads.
        time: (t) => (DAYS[t] ? t : null),
        request: (q, o) => {
            const query: Record<string, unknown> = {
                keyword: q,
                offset: offset(o, 20),
                orderby: 'display_date:desc',
                size: 20,
                website: 'reuters',
            };
            const t = typeof o.time === 'string' ? DAYS[o.time] : undefined;
            if (t) query.start_date = new Date(Date.now() - t * 8.64e7).toISOString();
            return {
                url: `https://www.reuters.com/pf/api/v3/content/fetch/articles-by-search-v2?${qs({ query: JSON.stringify(query) })}`,
                headers: { ...BROWSER, accept: 'application/json' },
            };
        },
        response: (r) => {
            if (r.status !== 200) return [];
            const j = r.json() as any;
            return (j?.result?.articles ?? []).map((a: any) => ({
                url: abs(a.canonical_url, 'https://www.reuters.com'),
                title: a.title,
                content: clean(a.description),
                date: iso(a.display_time ?? a.published_time),
                thumb: a.thumbnail?.url || a.thumbnail?.resizer_url || undefined,
            }));
        },
    }),

    engine({
        id: 'tagesschau',
        name: 'Tagesschau',
        weight: 0.6,
        cat: 'news',
        langs: ['de'],
        request: (q, o) => ({
            url: `https://www.tagesschau.de/api2u/search/?${qs({ searchText: q, pageSize: 10, resultPage: Math.max(1, o.page) - 1 })}`,
        }),
        response: (r) => {
            const j = r.json() as any;
            return (j?.searchResults ?? []).map((x: any) => {
                const v = x.teaserImage?.imageVariants ?? {};
                return {
                    url: x.detailsweb || x.shareURL,
                    title: x.topline ? `${x.topline}: ${x.title}` : x.title,
                    content: clean(x.firstSentence),
                    date: iso(x.date),
                    thumb: v['16x9-512'] || v['16x9-384'] || v['16x9-256'] || undefined,
                };
            });
        },
    }),

    engine({
        id: 'google_news',
        name: 'Google News',
        weight: 1,
        cat: 'news',
        maxPage: 50,
        xml: true,
        // The RSS search feed; `when:` in the query is how Google News itself narrows by age.
        time: (t) => (DAYS[t] ? { q: `when:${DAYS[t]}d` } : null),
        request: (q, o) => {
            if (o.page > 1) return null; // the feed has one page
            const l = lang2(o) || 'en',
                c = country(o, l);
            const t = typeof o.time === 'string' && DAYS[o.time] ? ` when:${DAYS[o.time]}d` : '';
            return {
                url: `https://news.google.com/rss/search?${qs({ q: q + t, hl: `${l}-${c}`, gl: c, ceid: `${c}:${l}` })}`,
            };
        },
        response: (r) => {
            const $ = r.$();
            return $('item')
                .get()
                .map((it) => {
                    const el = $(it),
                        src = clean(el.find('source').text());
                    let title = clean(el.find('title').text());
                    if (src && title.endsWith(` - ${src}`)) title = title.slice(0, -(src.length + 3));
                    return {
                        url: clean(el.find('link').text()),
                        title,
                        content: src,
                        source: src,
                        date: iso(clean(el.find('pubDate').text())),
                    };
                });
        },
    }),

    engine({
        id: 'ddg_news',
        name: 'DuckDuckGo News',
        weight: 0.9,
        cat: 'news',
        timeout: 4000,
        maxPage: 5,
        time: (t) => (DAYS[t] ? t : null),
        request: async (q, o) => {
            const vqd = await ddgToken(q);
            if (!vqd) return null;
            const l = lang2(o),
                reg = l ? `${country(o, l).toLowerCase()}-${l}` : 'wt-wt';
            const df = typeof o.time === 'string' && DAYS[o.time] ? o.time : undefined;
            return {
                url: `https://duckduckgo.com/news.js?${qs({ q, l: reg, o: 'json', noamp: 1, vqd, p: o.safesearch ? 1 : -1, s: offset(o, 30) || undefined, df })}`,
                headers: { ...BROWSER, accept: 'application/json', Referer: 'https://duckduckgo.com/' },
            };
        },
        response: (r) => {
            const j = r.json() as any;
            return (j?.results ?? []).map((x: any) => ({
                url: x.url,
                title: x.title,
                content: clean(String(x.excerpt ?? '').replace(/<[^>]+>/g, '')),
                source: x.source,
                date: iso(x.date),
                thumb: x.image || undefined,
            }));
        },
    }),

    engine({
        id: 'ansa',
        name: 'ANSA',
        weight: 0.5,
        cat: 'news',
        langs: ['it'],
        request: (q, o) =>
            o.page > 1
                ? null
                : {
                      url: `https://www.ansa.it/ricerca/ansait/search.shtml?${qs({ any: q })}`,
                      headers: BROWSER,
                  },
        response: (r) => {
            const $ = r.$();
            return $('.search-results article.article-teaser')
                .get()
                .map((art) => {
                    const el = $(art),
                        a = el.find('.title a').first();
                    const img = el.find('img').first().attr('src');
                    return {
                        url: abs(a.attr('href'), 'https://www.ansa.it/'),
                        title: clean(a.text()),
                        content: clean(el.find('.summary').text()),
                        date: iso(el.find('time').attr('datetime')),
                        thumb: img ? abs(img, 'https://www.ansa.it/') : undefined,
                    };
                });
        },
    }),

    engine({
        id: 'il_post',
        name: 'Il Post',
        weight: 0.5,
        cat: 'news',
        langs: ['it'],
        // The JSON API the site's own /cerca page asks.
        request: (q, o) => ({
            url: `https://api.ilpost.org/search/api/site_search/?${qs({ qs: q, pg: Math.max(1, o.page), sort: 'date_d', filters: '' })}`,
        }),
        response: (r) => {
            const j = r.json() as any;
            return (j?.docs ?? []).map((d: any) => ({
                url: d.link,
                title: d.title,
                content: clean(d.summary),
                date: iso(d.timestamp),
                thumb: d.image || undefined,
            }));
        },
    }),

    engine({
        id: 'sogou_wechat',
        name: 'Sogou WeChat',
        weight: 0.4,
        cat: 'news',
        langs: ['zh'],
        timeout: 5000,
        // blocked from here: weixin.sogou.com answers 200 with an empty body to requests from this network.
        // Best effort from the layout of the public article search page.
        request: (q, o) => ({
            url: `https://weixin.sogou.com/weixin?${qs({ type: 2, query: q, ie: 'utf8', page: Math.max(1, o.page) })}`,
            headers: { ...BROWSER, 'accept-language': 'zh-CN,zh;q=0.9' },
        }),
        response: (r) => {
            const $ = r.$();
            return $('ul.news-list > li')
                .get()
                .map((li) => {
                    const el = $(li),
                        a = el.find('h3 a').first();
                    const ts = /timeConvert\('(\d+)'\)/.exec(el.find('.s-p').html() ?? '')?.[1];
                    const img = el.find('.img-box img').attr('src');
                    return {
                        url: abs(a.attr('href'), 'https://weixin.sogou.com/'),
                        title: clean(a.text()),
                        content: clean(el.find('p.txt-info').text()),
                        source: clean(el.find('.all-time-y2').text()) || undefined,
                        date: ts ? iso(Number(ts)) : undefined,
                        thumb: img ? abs(img, 'https://weixin.sogou.com/') : undefined,
                    };
                });
        },
    }),
];
