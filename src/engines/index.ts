// Engine definitions. Each engine has one or more parser strategies, tried in order;
// if all strategies return nothing the core falls back to a generic heuristic parser,
// so a markup change degrades results instead of killing the engine.
import { OWN_ENGINES } from './own/index.js';
import { GOOGLE_CSE } from '../custom.js';
import { SOCIAL } from './social.js';
import type { Engine, RawResult, TimeFilter, ImgFilter } from './types.js';
import type { Element } from '../lib/html.js';
import type { Upstream } from '../types.js';
const enc = encodeURIComponent;
const clean = (s: string | null | undefined) => (s || '').replace(/\s+/g, ' ').trim();

function ddgUnwrap(href: string | null | undefined): string | null {
    if (!href) return null;
    if (href.startsWith('//')) href = 'https:' + href;
    try {
        const u = new URL(href, 'https://duckduckgo.com');
        if (u.pathname === '/l/' && u.searchParams.get('uddg')) return u.searchParams.get('uddg');
        if (u.hostname.endsWith('duckduckgo.com')) return null;
        return u.href;
    } catch {
        return null;
    }
}

function bingUnwrap(href: string | null | undefined): string | null {
    if (!href) return null;
    try {
        const u = new URL(href, 'https://www.bing.com');
        if (u.hostname.endsWith('bing.com') && u.pathname.startsWith('/ck/a')) {
            let v = u.searchParams.get('u') || '';
            if (v.startsWith('a1')) v = v.slice(2);
            const d = Buffer.from(v.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
            return /^https?:\/\//.test(d) ? d : null;
        }
        if (
            u.hostname.endsWith('bing.com') ||
            (u.hostname.endsWith('microsoft.com') && u.pathname.includes('/bing'))
        )
            return null;
        return u.href;
    } catch {
        return null;
    }
}

const bingCC = (lang?: string) => {
    const cc = (lang || 'en-US').split('-')[1]?.toLowerCase();
    return cc && !['us', 'cn', 'ru'].includes(cc) ? `&cc=${cc}&mkt=${lang}` : `&mkt=${lang || 'en-US'}`;
};
const CAPTCHA =
    /captcha|unusual traffic|are you a robot|anomaly-modal|challenge-form|cf-chl|verify you are human/i;

// Safe search (opts.safesearch: 0 off, 1 moderate, 2 strict) in each engine's own words.
// Image filters ({ size: s|m|l, color, type }) in Bing's, Google's and DuckDuckGo's words.
const BING_COLOR: Record<string, string> = {
    mono: 'color2-bw',
    red: 'color2-FGcls_RED',
    orange: 'color2-FGcls_ORANGE',
    yellow: 'color2-FGcls_YELLOW',
    green: 'color2-FGcls_GREEN',
    teal: 'color2-FGcls_TEAL',
    blue: 'color2-FGcls_BLUE',
    purple: 'color2-FGcls_PURPLE',
    pink: 'color2-FGcls_PINK',
    brown: 'color2-FGcls_BROWN',
    black: 'color2-FGcls_BLACK',
    gray: 'color2-FGcls_GRAY',
    white: 'color2-FGcls_WHITE',
};
const bingImg = (f: ImgFilter = {}) =>
    [
        f.size && `+filterui:imagesize-${{ s: 'small', m: 'medium', l: 'large' }[f.size]}`,
        f.color && `+filterui:${BING_COLOR[f.color]}`,
        f.type &&
            `+filterui:photo-${({ photo: 'photo', clipart: 'clipart', line: 'linedrawing', gif: 'animatedgif', transparent: 'transparent' } as Record<string, string>)[f.type]}`,
    ].filter(Boolean);
const ddgKp = (s: number) => (s === 0 ? -1 : s === 2 ? 1 : -2);
// Bing reads the level from its preferences cookie as well as from adlt.
const bingAdult = (s?: number) => ({ cookie: `SRCHHPGUSR=ADLT=${['OFF', 'DEMOTE', 'STRICT'][s ?? 1]}` });

export const ENGINES: Engine[] = [
    {
        id: 'duckduckgo',
        name: 'DuckDuckGo',
        weight: 1.0,
        build: (q, { page, region, safesearch }) => ({
            url: `https://html.duckduckgo.com/html/?q=${enc(q)}${page > 1 ? `&s=${(page - 1) * 30 - 5}&dc=${(page - 1) * 30 - 4}` : ''}&kl=${region || 'wt-wt'}&kp=${ddgKp(safesearch)}`,
        }),
        blocked: (t, s) => s === 202 || /anomaly-modal|challenge/i.test(t),
        parsers: [
            ($) =>
                $('.result:not(.result--ad)')
                    .map((_, el) => {
                        const a = $(el).find('a.result__a').first();
                        return {
                            url: ddgUnwrap(a.attr('href')),
                            title: clean(a.text()),
                            content: clean($(el).find('.result__snippet').text()),
                        };
                    })
                    .get(),
            ($) =>
                $('a.result__a')
                    .map((_, a) => ({
                        url: ddgUnwrap($(a).attr('href')),
                        title: clean($(a).text()),
                        content: '',
                    }))
                    .get(),
        ],
    },
    {
        id: 'ddglite',
        name: 'DuckDuckGo Lite',
        weight: 0.9,
        build: (q, { page, region, safesearch }) => ({
            url: `https://lite.duckduckgo.com/lite/?q=${enc(q)}&kl=${region || 'wt-wt'}&kp=${ddgKp(safesearch)}${page > 1 ? `&s=${(page - 1) * 30 - 5}` : ''}`,
        }),
        blocked: (t, s) => s === 202 || /anomaly-modal|challenge/i.test(t),
        parsers: [
            ($) => {
                const out: RawResult[] = [];
                $('a.result-link').each((_, a) => {
                    const tr = $(a).closest('tr');
                    const snip = tr.nextAll('tr').first().find('.result-snippet').text();
                    out.push({
                        url: ddgUnwrap($(a).attr('href')),
                        title: clean($(a).text()),
                        content: clean(snip),
                    });
                });
                return out;
            },
        ],
    },
    {
        id: 'bing',
        name: 'Bing',
        weight: 1.0,
        build: (q, { page, lang, safesearch }) => ({
            // Bing: setlang + cc (country) — without cc Bing localises by our IP
            url: `https://www.bing.com/search?q=${enc(q)}&form=QBLH${page > 1 ? `&first=${(page - 1) * 10 + 1}` : ''}&setlang=${(lang || 'en').split('-')[0]}${bingCC(lang)}&adlt=${['off', 'moderate', 'strict'][safesearch ?? 1]}`,
            headers: bingAdult(safesearch),
        }),
        blocked: (t, s) => s >= 400 || (/\/challenge\/|turnstile/i.test(t) && !/b_algo/.test(t)),
        parsers: [
            ($) =>
                $('#b_results > li.b_algo')
                    .map((_, el) => {
                        const a = $(el).find('h2 a').first();
                        const content = $(el)
                            .find('.b_caption p, .b_lineclamp2, .b_lineclamp3, .b_lineclamp4, p')
                            .first()
                            .text();
                        return {
                            url: bingUnwrap(a.attr('href')),
                            title: clean(a.text()),
                            content: clean(content).replace(/^\S+ · /, ''),
                        };
                    })
                    .get(),
            ($) =>
                $('li.b_algo h2 a')
                    .map((_, a) => ({
                        url: bingUnwrap($(a).attr('href')),
                        title: clean($(a).text()),
                        content: '',
                    }))
                    .get(),
        ],
    },
    {
        id: 'brave',
        name: 'Brave',
        weight: 1.0,
        build: (q, { page, safesearch }) => ({
            url: `https://search.brave.com/search?q=${enc(q)}&source=web${page > 1 ? `&offset=${page - 1}` : ''}`,
            headers: { cookie: `safesearch=${['off', 'moderate', 'strict'][safesearch ?? 1]}` },
        }),
        blocked: (t, s) => s === 429 || s >= 500 || (CAPTCHA.test(t) && !/data-type="web"/.test(t)),
        parsers: [
            ($) =>
                $('#results .snippet[data-type="web"]')
                    .map((_, el) => {
                        const a = $(el).find('a').first();
                        return {
                            url: a.attr('href'),
                            title: clean($(el).find('.title, .snippet-title').first().text() || a.text()),
                            content: clean(
                                $(el)
                                    .find('.snippet-description, .generic-snippet .content, .description')
                                    .first()
                                    .text(),
                            ),
                        };
                    })
                    .get(),
        ],
    },
    {
        id: 'mojeek',
        name: 'Mojeek',
        weight: 0.7,
        // Mojeek: language + region travel as the lb / arc cookies
        build: (q, { page, lang, safesearch }) => {
            const [l, c] = (lang || 'en-US').split('-');
            return {
                url: `https://www.mojeek.com/search?q=${enc(q)}&safe=${safesearch === 0 ? 0 : 1}${page > 1 ? `&s=${(page - 1) * 10}` : ''}`,
                headers: { cookie: `lb=${l}; arc=${(c || l).toLowerCase()}` },
            };
        },
        blocked: (t, s) => s >= 400 || /<title>Captcha<\/title>/i.test(t),
        parsers: [
            ($) =>
                $('ul.results-standard > li')
                    .map((_, el) => {
                        const a = $(el).find('a.title, h2 a').first();
                        return {
                            url: a.attr('href'),
                            title: clean(a.text()),
                            content: clean($(el).find('p.s').text()),
                        };
                    })
                    .get(),
        ],
    },
    {
        id: 'startpage',
        name: 'Startpage',
        weight: 0.9,
        build: (q, { page, safesearch }) => ({
            url: `https://www.startpage.com/sp/search?query=${enc(q)}&cat=web&qadf=${['none', 'moderate', 'heavy'][safesearch ?? 1]}${page > 1 ? `&page=${page}` : ''}`,
        }),
        blocked: (t, s) => s >= 400 || (/captcha/i.test(t) && !/w-gl__result|result-title/.test(t)),
        parsers: [
            ($) =>
                $('.w-gl__result, .result')
                    .map((_, el) => {
                        const a = $(el).find('a.w-gl__result-title, a.result-title, a.result-link').first();
                        return {
                            url: a.attr('href'),
                            title: clean(a.find('h2,h3').text() || a.text()),
                            content: clean($(el).find('.w-gl__description, p.description').text()),
                        };
                    })
                    .get(),
        ],
    },
    {
        id: 'wikipedia',
        name: 'Wikipedia',
        weight: 0.6,
        json: true,
        maxPage: 1,
        build: (q, { lang }) => {
            const l = (lang || 'en').split('-')[0];
            return {
                url: `https://${l}.wikipedia.org/w/rest.php/v1/search/page?q=${enc(q)}&limit=3`,
                headers: { 'user-agent': 'Encriva/1.0 (metasearch)', accept: 'application/json' },
                meta: l,
            };
        },
        parseJson: (j, meta) =>
            (j.pages || []).map((p: Upstream) => ({
                url: `https://${meta}.wikipedia.org/wiki/${encodeURIComponent(p.key)}`,
                title: p.title,
                content: clean((p.excerpt || '').replace(/<[^>]+>/g, '')) || p.description || '',
            })),
    },
    {
        id: 'seznam',
        name: 'Seznam',
        weight: 0.8,
        build: (q, { page }) => ({
            url: `https://search.seznam.cz/?q=${enc(q)}${page > 1 ? `&from=${(page - 1) * 10}` : ''}`,
        }),
        blocked: (t, s) => s >= 400 || (!/data-e-a="heading"/.test(t) && /captcha/i.test(t)),
        parsers: [
            ($) =>
                $('h3 a[data-e-a="heading"]')
                    .map((_, a) => {
                        let b = $(a).closest('h3').parent();
                        for (let i = 0; i < 3 && b.text().length < 120; i++) b = b.parent();
                        const content = b
                            .find('span,div')
                            .filter((_, x) => $(x).children().length <= 2 && $(x).text().length > 60)
                            .first()
                            .text();
                        return { url: $(a).attr('href'), title: clean($(a).text()), content: clean(content) };
                    })
                    .get(),
        ],
    },
    {
        id: 'mwmbl',
        name: 'Mwmbl',
        weight: 0.6,
        json: true,
        maxPage: 1,
        build: (q) => ({
            url: `https://api.mwmbl.org/api/v1/search/?s=${enc(q)}`,
            headers: { accept: 'application/json' },
        }),
        parseJson: (j) =>
            (Array.isArray(j) ? j : []).slice(0, 10).map((r) => ({
                url: r.url,
                title: clean((r.title || []).map((x: Upstream) => x.value).join('')),
                content: clean((r.extract || []).map((x: Upstream) => x.value).join('')),
            })),
    },
    // ---- Code ----
    {
        id: 'github',
        name: 'GitHub',
        weight: 1.0,
        json: true,
        cat: 'code',
        build: (q, { page }) => ({
            url: `https://api.github.com/search/repositories?q=${enc(q)}&per_page=10&page=${page}`,
            headers: { accept: 'application/vnd.github+json', 'user-agent': 'Encriva/1.0' },
        }),
        parseJson: (j) =>
            (j.items || []).map((r: Upstream) => ({
                url: r.html_url,
                title: r.full_name,
                content: `${r.description || ''} ★ ${r.stargazers_count}${r.language ? ' · ' + r.language : ''}`,
            })),
    },
    {
        id: 'stackoverflow',
        name: 'Stack Overflow',
        weight: 1.0,
        json: true,
        cat: 'code',
        build: (q, { page }) => ({
            url: `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${enc(q)}&site=stackoverflow&pagesize=10&page=${page}`,
            headers: { accept: 'application/json' },
        }),
        parseJson: (j) =>
            (j.items || []).map((r: Upstream) => ({
                url: r.link,
                title: clean(
                    r.title
                        .replace(/&#39;/g, "'")
                        .replace(/&quot;/g, '"')
                        .replace(/&amp;/g, '&'),
                ),
                content: `${r.is_answered ? '✓ yanıtlandı' : 'yanıtsız'} · ${r.score} oy · ${r.answer_count} cevap · ${(r.tags || []).join(', ')}`,
            })),
    },
    {
        id: 'npm',
        name: 'npm',
        weight: 0.7,
        json: true,
        cat: 'code',
        build: (q, { page }) => ({
            url: `https://registry.npmjs.org/-/v1/search?text=${enc(q)}&size=8&from=${(page - 1) * 8}`,
            headers: { accept: 'application/json' },
        }),
        parseJson: (j) =>
            (j.objects || []).map((o: Upstream) => ({
                url: `https://www.npmjs.com/package/${o.package.name}`,
                title: `${o.package.name} — npm`,
                content: `${o.package.description || ''} · v${o.package.version}`,
            })),
    },
    {
        id: 'crates',
        name: 'crates.io',
        weight: 0.6,
        json: true,
        cat: 'code',
        build: (q, { page }) => ({
            url: `https://crates.io/api/v1/crates?q=${enc(q)}&per_page=8&page=${page}`,
            headers: { accept: 'application/json', 'user-agent': 'Encriva/1.0' },
        }),
        parseJson: (j) =>
            (j.crates || []).map((c: Upstream) => ({
                url: `https://crates.io/crates/${c.id}`,
                title: `${c.id} — crates.io`,
                content: `${c.description || ''} · ${c.downloads?.toLocaleString('tr-TR')} indirme`,
            })),
    },
    // ---- News / discussion ----
    {
        id: 'hackernews',
        name: 'Hacker News',
        weight: 0.9,
        json: true,
        cat: 'news',
        build: (q, { page }) => ({
            url: `https://hn.algolia.com/api/v1/search?query=${enc(q)}&hitsPerPage=10&page=${page - 1}&tags=story`,
            headers: { accept: 'application/json' },
        }),
        parseJson: (j) =>
            (j.hits || []).map((h: Upstream) => ({
                url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
                title: h.title,
                content: `${h.points} puan · ${h.num_comments} yorum · ${(h.created_at || '').slice(0, 10)}`,
            })),
    },
    {
        id: 'bingnews',
        name: 'Bing News',
        weight: 1.0,
        cat: 'news',
        build: (q, { page, lang, safesearch }) => ({
            url: `https://www.bing.com/news/search?q=${enc(q)}&format=rss&setlang=${(lang || 'en').split('-')[0]}${bingCC(lang)}${page > 1 ? `&first=${(page - 1) * 10 + 1}` : ''}&adlt=${['off', 'moderate', 'strict'][safesearch ?? 1]}`,
            headers: bingAdult(safesearch),
        }),
        blocked: (t, s) => s >= 400,
        xml: true,
        parsers: [
            ($) =>
                $('item')
                    .map((_, el) => {
                        const tag = (x: Upstream, name: Upstream) =>
                            clean(
                                $(
                                    $(x)
                                        .children()
                                        .toArray()
                                        .find((c) => (c as Element).name === name),
                                ).text(),
                            );
                        const bingThumb = (u: Upstream) =>
                            /^https?:\/\/www\.bing\.com\/th\?/.test(u)
                                ? u.replace(/^http:/, 'https:')
                                : undefined;
                        let url = $(el).find('link').text();
                        try {
                            url = new URL(url).searchParams.get('url') || url;
                        } catch {}
                        return {
                            url,
                            title: clean($(el).find('title').text()),
                            content:
                                clean($(el).find('description').text()) +
                                ' · ' +
                                ($(el).find('pubDate').text() || '').slice(5, 16),
                            at: Date.parse($(el).find('pubDate').text()),
                            src: tag(el, 'News:Source'),
                            thumb: bingThumb(tag(el, 'News:Image')),
                        };
                    })
                    .get(),
        ],
    },
    // ---- Science / books ----
    {
        id: 'arxiv',
        name: 'arXiv',
        weight: 1.0,
        cat: 'science',
        xml: true,
        build: (q, { page }) => ({
            url: `https://export.arxiv.org/api/query?search_query=all:${enc(q)}&max_results=10&start=${(page - 1) * 10}`,
        }),
        blocked: (t, s) => s >= 400,
        parsers: [
            ($) =>
                $('entry')
                    .map((_, el) => ({
                        url: $(el).find('id').first().text().replace('http://', 'https://'),
                        title: clean($(el).find('title').text()),
                        content: clean($(el).find('summary').text()).slice(0, 300),
                    }))
                    .get(),
        ],
    },
    {
        id: 'openlibrary',
        name: 'Open Library',
        weight: 0.8,
        json: true,
        cat: 'science',
        build: (q, { page }) => ({
            url: `https://openlibrary.org/search.json?q=${enc(q)}&limit=8&page=${page}&fields=key,title,author_name,first_publish_year`,
            headers: { accept: 'application/json' },
        }),
        parseJson: (j) =>
            (j.docs || []).map((d: Upstream) => ({
                url: `https://openlibrary.org${d.key}`,
                title: d.title,
                content: `${(d.author_name || []).join(', ')}${d.first_publish_year ? ' · ' + d.first_publish_year : ''}`,
            })),
    },
    {
        id: 'wikidata',
        name: 'Wikidata',
        weight: 0.6,
        json: true,
        cat: 'science',
        maxPage: 1,
        build: (q, { lang }) => ({
            url: `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${enc(q)}&language=${(lang || 'en').split('-')[0]}&uselang=${(lang || 'en').split('-')[0]}&format=json&limit=5`,
            headers: { 'user-agent': 'Encriva/1.0 (metasearch)', accept: 'application/json' },
        }),
        parseJson: (j) =>
            (j.search || []).map((r: Upstream) => ({
                url: r.concepturi,
                title: r.label,
                content: r.description || '',
            })),
    },
];

// ---- More code / science sources (official JSON APIs) ----
ENGINES.push(
    {
        id: 'mdn',
        name: 'MDN',
        weight: 1.0,
        json: true,
        cat: 'code',
        maxPage: 5,
        build: (q, { page }) => ({
            url: `https://developer.mozilla.org/api/v1/search?q=${enc(q)}&locale=en-US&size=10&page=${page}`,
            headers: { accept: 'application/json' },
        }),
        parseJson: (j) =>
            (j.documents || []).map((d: Upstream) => ({
                url: 'https://developer.mozilla.org' + d.mdn_url,
                title: d.title,
                content: d.summary || '',
            })),
    },
    {
        id: 'crossref',
        name: 'Crossref',
        weight: 0.8,
        json: true,
        cat: 'science',
        build: (q, { page }) => ({
            url: `https://api.crossref.org/works?query=${enc(q)}&rows=10&offset=${(page - 1) * 10}&select=DOI,title,author,issued,container-title,URL`,
            headers: { accept: 'application/json', 'user-agent': 'Encriva/1.0 (metasearch)' },
        }),
        parseJson: (j) =>
            (j.message?.items || [])
                .filter((w: Upstream) => w.title?.[0])
                .map((w: Upstream) => ({
                    url: w.URL || `https://doi.org/${w.DOI}`,
                    title: clean(w.title[0].replace(/<[^>]+>/g, '')),
                    content: [
                        (w.author || [])
                            .slice(0, 3)
                            .map((a: Upstream) => [a.given, a.family].filter(Boolean).join(' '))
                            .join(', '),
                        w['container-title']?.[0],
                        w.issued?.['date-parts']?.[0]?.[0],
                    ]
                        .filter(Boolean)
                        .join(' · '),
                })),
    },
);

const bingSize = (s: Upstream) => {
    const m = /(\d+)\s*[×x]\s*(\d+)/.exec(s || '');
    return m ? { w: +m[1], h: +m[2] } : {};
};
// ---- Images: results carry { thumb, img, w, h }; thumbs are proxied by src/imgproxy.ts ----
ENGINES.push(
    {
        id: 'bingimages',
        name: 'Bing Images',
        weight: 1.0,
        cat: 'images',
        imgf: ['size', 'color', 'type'],
        // time and image filters share one qft parameter
        build: (q, { page, lang, safesearch, time, img }) => {
            const qft = [
                time &&
                    `+filterui:age-lt${({ d: 1440, w: 10080, m: 43200 } as Record<string, number>)[time]}`,
                ...bingImg(img ?? undefined),
            ]
                .filter(Boolean)
                .join('');
            return {
                url: `https://www.bing.com/images/async?q=${enc(q)}&setlang=${(lang || 'en').split('-')[0]}${bingCC(lang)}&first=${(page - 1) * 35}&count=35&mmasync=1&adlt=${['off', 'moderate', 'strict'][safesearch ?? 1]}${qft ? `&qft=${enc(qft)}` : ''}`,
                headers: bingAdult(safesearch),
            };
        },
        blocked: (t, s) => s >= 400 || (!/class="iusc"/.test(t) && /challenge|turnstile/i.test(t)),
        parsers: [
            ($) =>
                $('a.iusc')
                    .map((_, a) => {
                        let m;
                        try {
                            m = JSON.parse($(a).attr('m') || '{}');
                        } catch {
                            return null;
                        }
                        return {
                            url: m.purl,
                            title: clean(m.t || m.desc || ''),
                            content: '',
                            thumb: m.turl,
                            img: m.murl,
                            ...bingSize($(a).closest('.imgpt').find('.img_info .nowrap').first().text()),
                        };
                    })
                    .get(),
        ],
    },
    {
        id: 'openverse',
        name: 'Openverse',
        weight: 0.8,
        json: true,
        cat: 'images',
        build: (q, { page, safesearch }) => ({
            url: `https://api.openverse.org/v1/images/?q=${enc(q)}&page_size=20&page=${page}&mature=${safesearch === 0}`,
            headers: { accept: 'application/json', 'user-agent': 'Encriva/1.0 (metasearch)' },
        }),
        parseJson: (j) =>
            (j.results || []).map((r: Upstream) => ({
                url: r.foreign_landing_url,
                title: r.title || 'Görsel',
                content: [r.creator, r.license && `CC ${r.license.toUpperCase()} ${r.license_version || ''}`]
                    .filter(Boolean)
                    .join(' · '),
                thumb: r.thumbnail,
                img: r.url,
                w: r.width,
                h: r.height,
            })),
    },
    {
        id: 'commons',
        name: 'Wikimedia Commons',
        weight: 0.8,
        json: true,
        cat: 'images',
        build: (q, { page }) => ({
            url: `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrsearch=${enc(q + ' filetype:bitmap')}&gsrlimit=20&gsroffset=${(page - 1) * 20}&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiextmetadatafilter=Artist|LicenseShortName&iiurlwidth=360`,
            headers: { accept: 'application/json', 'user-agent': 'Encriva/1.0 (metasearch)' },
        }),
        parseJson: (j) =>
            Object.values<Upstream>(j.query?.pages || {})
                .sort((a, b) => a.index - b.index)
                .map((p) => {
                    const ii = p.imageinfo?.[0] || {};
                    const meta = ii.extmetadata || {};
                    const artist = clean(String(meta.Artist?.value || '').replace(/<[^>]+>/g, ''));
                    return {
                        url: ii.descriptionurl,
                        title: p.title.replace(/^File:/, '').replace(/\.[a-z]+$/i, ''),
                        content: [artist, meta.LicenseShortName?.value].filter(Boolean).join(' · '),
                        thumb: ii.thumburl,
                        img: ii.url,
                        w: ii.width,
                        h: ii.height,
                    };
                }),
    },
);

// ---- Wider coverage: more independent indexes and official JSON APIs ----
const UA = { accept: 'application/json', 'user-agent': 'Encriva/1.0 (metasearch)' };
const strip = (s: Upstream) => clean(String(s || '').replace(/<[^>]+>/g, ''));
const num = (n: Upstream) => (n ?? 0).toLocaleString('tr-TR');

ENGINES.push(
    // code
    {
        id: 'huggingface',
        name: 'Hugging Face',
        weight: 0.7,
        json: true,
        cat: 'code',
        maxPage: 1,
        build: (q) => ({
            url: `https://huggingface.co/api/models?search=${enc(q)}&sort=downloads&direction=-1&limit=8`,
            headers: UA,
        }),
        parseJson: (j) =>
            (Array.isArray(j) ? j : []).map((m) => ({
                url: `https://huggingface.co/${m.id}`,
                title: `${m.id} — Hugging Face`,
                content: [m.pipeline_tag, `${num(m.downloads)} indirme`, `♥ ${m.likes ?? 0}`]
                    .filter(Boolean)
                    .join(' · '),
            })),
    },
    {
        id: 'dockerhub',
        name: 'Docker Hub',
        weight: 0.6,
        json: true,
        cat: 'code',
        build: (q, { page }) => ({
            url: `https://hub.docker.com/v2/search/repositories/?query=${enc(q)}&page_size=8&page=${page}`,
            headers: UA,
        }),
        parseJson: (j) =>
            (j.results || []).map((r: Upstream) => {
                const name = r.repo_name.includes('/') ? r.repo_name : `library/${r.repo_name}`;
                return {
                    url: `https://hub.docker.com/${r.is_official ? '_/' + r.repo_name : 'r/' + name}`,
                    title: `${r.repo_name} — Docker Hub`,
                    content: `${r.short_description || ''} · ★ ${r.star_count} · ${num(r.pull_count)} çekme`,
                };
            }),
    },
    {
        id: 'packagist',
        name: 'Packagist',
        weight: 0.5,
        json: true,
        cat: 'code',
        build: (q, { page }) => ({
            url: `https://packagist.org/search.json?q=${enc(q)}&per_page=8&page=${page}`,
            headers: UA,
        }),
        parseJson: (j) =>
            (j.results || []).map((r: Upstream) => ({
                url: r.url,
                title: `${r.name} — Packagist`,
                content: `${r.description || ''} · ${num(r.downloads)} indirme`,
            })),
    },
    {
        id: 'rubygems',
        name: 'RubyGems',
        weight: 0.5,
        json: true,
        cat: 'code',
        build: (q, { page }) => ({
            url: `https://rubygems.org/api/v1/search.json?query=${enc(q)}&page=${page}`,
            headers: UA,
        }),
        parseJson: (j) =>
            (Array.isArray(j) ? j : []).slice(0, 8).map((g) => ({
                url: g.project_uri,
                title: `${g.name} — RubyGems`,
                content: `${clean(g.info).slice(0, 200)} · v${g.version}`,
            })),
    },
    {
        id: 'superuser',
        name: 'Super User',
        weight: 0.6,
        json: true,
        cat: 'code',
        build: (q, { page }) => ({
            url: `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${enc(q)}&site=superuser&pagesize=6&page=${page}`,
            headers: { accept: 'application/json' },
        }),
        parseJson: (j) =>
            (j.items || []).map((r: Upstream) => ({
                url: r.link,
                title: strip(r.title),
                content: `${r.is_answered ? '✓ yanıtlandı' : 'yanıtsız'} · ${r.score} oy · ${r.answer_count} cevap`,
            })),
    },
    // news / discussion
    {
        id: 'lemmy',
        name: 'Lemmy',
        weight: 0.5,
        json: true,
        cat: 'news',
        build: (q, { page }) => ({
            url: `https://lemmy.world/api/v3/search?q=${enc(q)}&type_=Posts&sort=TopAll&limit=8&page=${page}`,
            headers: UA,
        }),
        parseJson: (j) =>
            (j.posts || []).map((p: Upstream) => ({
                url: p.post.url || p.post.ap_id,
                title: p.post.name,
                content: `${p.community?.name ? 'c/' + p.community.name + ' · ' : ''}${p.counts?.score ?? 0} puan · ${p.counts?.comments ?? 0} yorum`,
            })),
    },
    // science / books
    {
        id: 'openalex',
        name: 'OpenAlex',
        weight: 0.9,
        json: true,
        cat: 'science',
        build: (q, { page }) => ({
            url: `https://api.openalex.org/works?search=${enc(q)}&per-page=10&page=${page}&select=id,doi,title,publication_year,authorships,cited_by_count,primary_location`,
            headers: UA,
        }),
        parseJson: (j) =>
            (j.results || [])
                .filter((w: Upstream) => w.title)
                .map((w: Upstream) => ({
                    url: w.doi || w.primary_location?.landing_page_url || w.id,
                    title: strip(w.title),
                    content: [
                        (w.authorships || [])
                            .slice(0, 3)
                            .map((a: Upstream) => a.author?.display_name)
                            .filter(Boolean)
                            .join(', '),
                        w.primary_location?.source?.display_name,
                        w.publication_year,
                        `${num(w.cited_by_count)} atıf`,
                    ]
                        .filter(Boolean)
                        .join(' · '),
                })),
    },
    {
        id: 'europepmc',
        name: 'Europe PMC',
        weight: 0.7,
        json: true,
        cat: 'science',
        build: (q, { page }) => ({
            url: `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${enc(q)}&format=json&pageSize=8&page=${page}`,
            headers: UA,
        }),
        parseJson: (j) =>
            (j.resultList?.result || []).map((r: Upstream) => ({
                url: r.doi ? `https://doi.org/${r.doi}` : `https://europepmc.org/article/${r.source}/${r.id}`,
                title: strip(r.title),
                content: [r.authorString?.slice(0, 120), r.journalTitle, r.pubYear]
                    .filter(Boolean)
                    .join(' · '),
            })),
    },
    // images
    {
        id: 'wallhaven',
        name: 'Wallhaven',
        weight: 0.5,
        json: true,
        cat: 'images',
        // 100 = SFW only, 110 adds "sketchy"; NSFW needs an API key and is never asked for.
        build: (q, { page, safesearch }) => ({
            url: `https://wallhaven.cc/api/v1/search?q=${enc(q)}&purity=${safesearch === 0 ? 110 : 100}&categories=111&page=${page}`,
            headers: UA,
        }),
        parseJson: (j) =>
            (j.data || []).slice(0, 20).map((w: Upstream) => ({
                url: w.url,
                title: `Duvar kağıdı ${w.resolution}`,
                content: w.category || '',
                thumb: w.thumbs?.small,
                img: w.path,
                w: w.dimension_x,
                h: w.dimension_y,
            })),
    },
);

// ---- Our own engines (src/engines/own), where no engine above has the same id ----
ENGINES.push(...OWN_ENGINES.filter((e) => !ENGINES.some((x) => x.id === e.id)), GOOGLE_CSE, ...SOCIAL);

// ---- Time filters: t = 'd' | 'w' | 'm' | 'y'. Returns a URL suffix, or null if unsupported. ----
// With a time filter set, engines that cannot enforce it are left out of the search.
const DAY_S: Record<string, number> = { d: 86400, w: 7 * 86400, m: 30 * 86400, y: 365 * 86400 };
const since = (t: string) => Math.floor(Date.now() / 1000) - DAY_S[t]!;
const TIME: Record<string, TimeFilter> = {
    duckduckgo: (t) => `&df=${t}`,
    ddglite: (t) => `&df=${t}`,
    bing: (t) => (t === 'y' ? null : `&filters=${enc(`ex1:"ez${{ d: 1, w: 2, m: 3 }[t]}"`)}`),
    brave: (t) => `&tf=p${t}`,
    mojeek: (t) =>
        `&since=${new Date(Date.now() - ({ d: 1, w: 7, m: 30, y: 365 } as Record<string, number>)[t]! * 864e5).toISOString().slice(0, 10).replace(/-/g, '')}`,
    stackoverflow: (t) => `&fromdate=${since(t)}`,
    hackernews: (t) => `&numericFilters=${enc(`created_at_i>${since(t)}`)}`,
    bingnews: (t) => (t === 'y' ? null : `&qft=${enc(`interval="${{ d: 7, w: 8, m: 9 }[t]}"`)}`),
    bingimages: (t) => (t === 'y' ? null : ''), // applied inside build, together with the image filters
    github: (t) => {
        const d = new Date(since(t) * 1000).toISOString().slice(0, 10);
        return { q: ` pushed:>${d}` };
    },
};
for (const e of ENGINES) if (TIME[e.id]) e.time = TIME[e.id];

// ---- Custom date range: t = 'YYYY-MM-DD..YYYY-MM-DD'. Only engines that can enforce a range take part. ----
export const isRange = (t: unknown): t is string =>
    typeof t === 'string' && /^\d{4}-\d{2}-\d{2}\.\.\d{4}-\d{2}-\d{2}$/.test(t);
const rng = (t: string) => {
    const [a = '', b = ''] = t.split('..');
    return {
        a,
        b,
        sa: Math.floor(Date.parse(a + 'T00:00:00Z') / 1000),
        sb: Math.floor(Date.parse(b + 'T23:59:59Z') / 1000),
    };
};
const RANGE: Record<string, TimeFilter> = {
    duckduckgo: (t) => {
        const { a, b } = rng(t);
        return `&df=${a}..${b}`;
    },
    ddglite: (t) => {
        const { a, b } = rng(t);
        return `&df=${a}..${b}`;
    },
    bing: (t) => {
        const { sa, sb } = rng(t);
        return `&filters=${enc(`ex1:"ez5_${Math.floor(sa / 86400)}_${Math.floor(sb / 86400)}"`)}`;
    },
    brave: (t) => {
        const { a, b } = rng(t);
        return `&tf=${a}to${b}`;
    },
    mojeek: (t) => {
        const { a, b } = rng(t);
        return `&since=${a.replace(/-/g, '')}&before=${b.replace(/-/g, '')}`;
    },
    stackoverflow: (t) => {
        const { sa, sb } = rng(t);
        return `&fromdate=${sa}&todate=${sb}`;
    },
    hackernews: (t) => {
        const { sa, sb } = rng(t);
        return `&numericFilters=${enc(`created_at_i>${sa},created_at_i<${sb}`)}`;
    },
    github: (t) => {
        const { a, b } = rng(t);
        return { q: ` pushed:${a}..${b}` };
    },
};
for (const e of ENGINES) {
    const base = e.time;
    e.time = (t) => (isRange(t) ? (RANGE[e.id] ? RANGE[e.id]!(t) : null) : base ? base(t) : null);
    if (!base && !RANGE[e.id]) e.time = undefined;
}

// ---- Strict safe search: in images and videos, only engines that filter adult content, or whose
// catalogue is safe by nature (icons, stock photos, film databases, public broadcasters), take part.
// Engines whose request passes opts.safesearch on are marked automatically.
const SAFE_BY_NATURE = new Set([
    'unsplash',
    'pexels',
    'openclipart',
    'iconify',
    'stocksnap',
    'lucide',
    'devicons',
    'uxwing',
    'picjumbo',
    'flaticon',
    'material_icons',
    'selfhst',
    'shopify_stock',
    'artic',
    'frinkiac',
    'mediathekviewweb',
    'ccc_media',
    'imdb',
    'rottentomatoes',
    'senscritique',
    'ina',
    'moviepilot',
]);
for (const e of ENGINES)
    e.safe = SAFE_BY_NATURE.has(e.id) || /safesearch/.test(String(e.build || '') + String(e.request || ''));
export const STRICT_CATS = new Set(['images', 'videos']);
