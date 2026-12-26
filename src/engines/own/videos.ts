// Video engines. Each one was written from the site's own pages, the requests its search page makes,
// or its public API documentation.
import { fetchText } from '../../http.js';
import { htmlToText, load as loadHtml } from '../../lib/html.js';
import {
    qs,
    clean,
    abs,
    offset,
    lang2,
    duration,
    engine,
    type CatalogEngine,
    type EngineOptions,
} from './kit.js';

type J = any;

/** Plain text from a bit of HTML (search highlights, descriptions). */
const text = (s: unknown) =>
    typeof s === 'string' && s ? clean(s.includes('<') || s.includes('&') ? htmlToText(s) : s) : '';
/** A unix time (seconds) as an ISO date. */
const unix = (s: unknown) => {
    const n = Number(s);
    return Number.isFinite(n) && n > 0 ? new Date(n * 1000).toISOString() : undefined;
};
/** Cuts long descriptions down to a snippet. */
const cut = (s: string, n = 300) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const json = (r: { text: string }) => {
    try {
        return JSON.parse(r.text) as J;
    } catch {
        return null;
    }
};
/** Simple text of a YouTube text object ({simpleText} or {runs}). */
const ytText = (t: J) => (t ? clean(t.simpleText ?? (t.runs || []).map((x: J) => x.text).join('')) : '');
/** A PeerTube video as a result; `base` is the instance it was found on. */
const peertubeVideo = (v: J, base: string) => ({
    url: v.url || abs(`/videos/watch/${v.uuid}`, base),
    title: v.name,
    content: cut(text(v.truncatedDescription || v.description)),
    thumb: v.thumbnailUrl || abs(v.thumbnailPath, v.account?.host ? `https://${v.account.host}` : base),
    length: duration(v.duration),
    date: v.publishedAt || v.createdAt,
    author: v.channel?.displayName || v.account?.displayName,
});
const peertubeTime = (o: EngineOptions) => {
    const d = { d: 1, w: 7, m: 31, y: 365 }[o.time as 'd' | 'w' | 'm' | 'y'];
    return d ? new Date(Date.now() - d * 864e5).toISOString() : undefined;
};

// Vimeo's own site gets a short-lived public token from /_next/jwt and uses it on api.vimeo.com.
let vimeoJwt = { token: '', exp: 0 };
async function vimeoToken() {
    if (vimeoJwt.token && Date.now() < vimeoJwt.exp) return vimeoJwt.token;
    const r = await fetchText('https://vimeo.com/_next/jwt', {
        headers: { 'x-requested-with': 'XMLHttpRequest' },
        timeout: 2500,
    });
    const t = json(r)?.token as string | undefined;
    if (!t) return '';
    let exp = Date.now() + 5 * 60e3;
    try {
        exp = JSON.parse(atob(t.split('.')[1]!)).exp * 1000 - 60e3;
    } catch {
        /* keep the default */
    }
    vimeoJwt = { token: t, exp };
    return t;
}

// DuckDuckGo's video endpoint wants the vqd token its result page carries for the same query.
const vqds = new Map<string, string>();
async function ddgVqd(q: string) {
    const hit = vqds.get(q);
    if (hit) return hit;
    const r = await fetchText(`https://duckduckgo.com/?${qs({ q, iax: 'videos', ia: 'videos' })}`, {
        timeout: 2000,
    });
    const i = r.text.indexOf('vqd="');
    if (i < 0) return '';
    const v = r.text.slice(i + 5, r.text.indexOf('"', i + 5));
    if (vqds.size > 200) vqds.clear();
    vqds.set(q, v);
    return v;
}

/** A random buvid3 cookie; bilibili's search API answers 412 without one. */
const buvid = () => `${crypto.randomUUID().toUpperCase()}${Math.floor(Math.random() * 1e5)}infoc`;

// Upload date filter, as YouTube's own filter menu writes it: today, this week, this month, this year.
const YT_TIME: Record<string, string> = { d: 'EgIIAg==', w: 'EgIIAw==', m: 'EgIIBA==', y: 'EgIIBQ==' };

export const VIDEOS: CatalogEngine[] = [
    engine({
        id: 'youtube',
        name: 'YouTube',
        weight: 1.1,
        cat: 'videos',
        maxPage: 1,
        time: (t) => (YT_TIME[t] ? '' : null), // request() adds the upload date filter
        request: (q, o) => ({
            url: `https://www.youtube.com/results?${qs({ search_query: q, hl: lang2(o) || undefined, sp: YT_TIME[o.time ?? ''] })}`,
            headers: { Cookie: 'CONSENT=YES+; SOCS=CAI' },
        }),
        response: (r) => {
            // The results are in the ytInitialData object of the page.
            const k = 'var ytInitialData = ',
                i = r.text.indexOf(k);
            if (i < 0) return [];
            const j = r.text.indexOf(';</script>', i);
            let d: J;
            try {
                d = JSON.parse(r.text.slice(i + k.length, j));
            } catch {
                return [];
            }
            const secs =
                d?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents ||
                [];
            return secs
                .flatMap((s: J) => s.itemSectionRenderer?.contents || [])
                .map((x: J) => x.videoRenderer)
                .filter(Boolean)
                .map((v: J) => ({
                    url: `https://www.youtube.com/watch?v=${v.videoId}`,
                    title: ytText(v.title),
                    content:
                        ytText(v.detailedMetadataSnippets?.[0]?.snippetText) || ytText(v.descriptionSnippet),
                    thumb: `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
                    length: v.lengthText?.simpleText,
                    date: ytText(v.publishedTimeText) || undefined,
                    author: ytText(v.ownerText),
                }));
        },
    }),
    engine({
        id: 'dailymotion',
        name: 'Dailymotion',
        weight: 0.8,
        cat: 'videos',
        // Data API: https://developers.dailymotion.com/api/platform-api/reference/
        request: (q, o) => ({
            url: `https://api.dailymotion.com/videos?${qs({
                search: q,
                page: o.page,
                limit: 10,
                family_filter: o.safesearch ? 'true' : 'false',
                localization: lang2(o) || undefined,
                fields: 'id,title,description,thumbnail_360_url,duration,created_time,owner.screenname,url',
            })}`,
        }),
        response: (r) =>
            (json(r)?.list || []).map((v: J) => ({
                url: v.url || `https://www.dailymotion.com/video/${v.id}`,
                title: v.title,
                content: cut(text(v.description)),
                thumb: v.thumbnail_360_url,
                length: duration(v.duration),
                date: unix(v.created_time),
                author: v['owner.screenname'],
            })),
    }),
    engine({
        id: 'sepiasearch',
        name: 'PeerTube',
        weight: 0.6,
        cat: 'videos',
        // Sepia Search is the PeerTube search index; same API shape as an instance's /api/v1/search/videos.
        request: (q, o) => ({
            url: `https://sepiasearch.org/api/v1/search/videos?${qs({
                search: q,
                start: offset(o, 10),
                count: 10,
                sort: '-match',
                nsfw: o.safesearch ? 'false' : 'both',
                languageOneOf: lang2(o) || undefined,
                startDate: peertubeTime(o),
            })}`,
        }),
        response: (r) => (json(r)?.data || []).map((v: J) => peertubeVideo(v, 'https://sepiasearch.org')),
    }),
    engine({
        id: 'vimeo',
        name: 'Vimeo',
        weight: 0.8,
        cat: 'videos',
        // The site's search page is behind a captcha from here, so this uses the API with the token the
        // site itself hands its pages (https://developer.vimeo.com/api/reference/videos#search_videos).
        request: async (q, o) => {
            const t = await vimeoToken();
            if (!t) return null;
            return {
                url: `https://api.vimeo.com/videos?${qs({ query: q, page: o.page, per_page: 10, fields: 'link,name,description,duration,created_time,pictures.base_link,user.name' })}`,
                headers: { Authorization: `jwt ${t}`, accept: 'application/vnd.vimeo.*+json;version=3.4' },
            };
        },
        response: (r) =>
            (json(r)?.data || []).map((v: J) => ({
                url: v.link,
                title: v.name,
                content: cut(text(v.description)),
                thumb: v.pictures?.base_link ? `${v.pictures.base_link}_640x360` : undefined,
                length: duration(v.duration),
                date: v.created_time,
                author: v.user?.name,
            })),
    }),
    engine({
        id: 'odysee',
        name: 'Odysee',
        weight: 0.6,
        cat: 'videos',
        // Odysee's own search box queries the Lighthouse index.
        request: (q, o) => ({
            url: `https://lighthouse.odysee.tv/search?${qs({
                s: q,
                size: 15,
                from: offset(o, 15),
                mediaType: 'video',
                nsfw: o.safesearch ? 'false' : undefined,
                include: 'channel,thumbnail_url,title,description,duration,release_time',
            })}`,
        }),
        response: (r) =>
            (json(r) || []).map((v: J) => ({
                url: `https://odysee.com/${v.channel ? `${v.channel}/` : ''}${v.name}:${v.claimId}`,
                title: v.title,
                content: cut(text(v.description)),
                thumb: v.thumbnail_url,
                length: duration(v.duration),
                date: v.release_time,
                author: v.channel,
            })),
    }),
    engine({
        id: 'bilibili',
        name: 'Bilibili',
        weight: 0.6,
        cat: 'videos',
        request: (q, o) => ({
            url: `https://api.bilibili.com/x/web-interface/search/type?${qs({ search_type: 'video', keyword: q, page: o.page, page_size: 20 })}`,
            headers: { Referer: 'https://search.bilibili.com/', Cookie: `buvid3=${buvid()}` },
        }),
        response: (r) =>
            (json(r)?.data?.result || [])
                .filter((v: J) => v.type === 'video')
                .map((v: J) => {
                    // duration comes as "m:ss" with minutes past 60 ("75:03").
                    const [m, s] = String(v.duration || '')
                        .split(':')
                        .map(Number);
                    return {
                        url: v.bvid
                            ? `https://www.bilibili.com/video/${v.bvid}`
                            : String(v.arcurl || '').replace(/^http:/, 'https:'),
                        title: text(v.title),
                        content: cut(text(v.description)),
                        thumb: abs(v.pic, 'https://www.bilibili.com/'),
                        length: Number.isFinite(m) && Number.isFinite(s) ? duration(m! * 60 + s!) : undefined,
                        date: unix(v.pubdate),
                        author: v.author,
                    };
                }),
    }),
    engine({
        id: 'rumble',
        name: 'Rumble',
        weight: 0.6,
        cat: 'videos',
        // blocked from here: Cloudflare answers 403 to plain HTTP clients; markup read from a real browser.
        request: (q, o) => ({
            url: `https://rumble.com/search/video?${qs({ q, page: o.page > 1 ? o.page : undefined })}`,
        }),
        response: (r) => {
            const $ = r.$();
            return $('li.video-listing-entry article.video-item')
                .map(function () {
                    const e = $(this),
                        a = e.find('a.video-item--a').first();
                    return {
                        url: abs(String(a.attr('href') || '').split('?')[0], 'https://rumble.com/'),
                        title: clean(e.find('.video-item--title').text()),
                        thumb: e.find('img.video-item--img').attr('src'),
                        length: e.find('.video-item--duration').attr('data-value'),
                        date: e.find('time').attr('datetime'),
                        author: clean(e.find('.video-item--by').text()),
                    };
                })
                .get();
        },
    }),
    engine({
        id: 'bitchute',
        name: 'BitChute',
        weight: 0.4,
        cat: 'videos',
        // The JSON API the bitchute.com search page calls.
        request: (q, o) => ({
            url: 'https://api.bitchute.com/api/beta/search/videos',
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                accept: 'application/json',
                Origin: 'https://www.bitchute.com',
                Referer: 'https://www.bitchute.com/',
            },
            body: JSON.stringify({
                offset: offset(o, 20),
                limit: 20,
                query: q,
                sensitivity_id: o.safesearch ? 'normal' : 'nsfw',
                sort: 'new',
            }),
        }),
        response: (r) =>
            (json(r)?.videos || []).map((v: J) => ({
                url: abs(v.video_url || `/video/${v.video_id}/`, 'https://www.bitchute.com/'),
                title: v.video_name,
                content: cut(text(v.description)),
                thumb: v.thumbnail_url,
                length: v.duration,
                date: v.date_published,
                author: v.channel?.channel_name,
            })),
    }),
    engine({
        id: 'bing_videos',
        name: 'Bing Videos',
        weight: 0.8,
        cat: 'videos',
        request: (q, o) => ({
            url: `https://www.bing.com/videos/asyncv2?${qs({ q, async: 'content', first: offset(o, 35) + 1, count: 35, setlang: lang2(o) || undefined, adlt: ['off', 'moderate', 'strict'][o.safesearch] ?? 'moderate' })}`,
            headers: { Cookie: `SRCHHPGUSR=ADLT=${['OFF', 'DEMOTE', 'STRICT'][o.safesearch] ?? 'DEMOTE'}` },
        }),
        response: (r) => {
            const $ = r.$();
            return $('div.mc_vtvc')
                .map(function () {
                    const e = $(this);
                    let m: J = {};
                    try {
                        m = JSON.parse(e.attr('mmeta') || '{}');
                    } catch {
                        /* skip */
                    }
                    const row = e.find('.mc_vtvc_meta_row');
                    return {
                        url: m.murl || m.pgurl,
                        title:
                            e.find('.mc_vtvc_title').attr('title') || clean(e.find('.mc_vtvc_title').text()),
                        content: clean(
                            row
                                .eq(0)
                                .text()
                                .replace(/(\S)(\d+ \w+ ago)/, '$1 · $2'),
                        ),
                        thumb: e.find('img').attr('data-src-hq') || m.turl,
                        length: clean(e.find('.mc_bc_rc.items').first().text()) || undefined,
                        author: clean(e.find('.mc_vtvc_meta_row_channel').text()) || undefined,
                    };
                })
                .get();
        },
    }),
    engine({
        id: 'acfun',
        name: 'AcFun',
        weight: 0.3,
        cat: 'videos',
        langs: ['zh'],
        timeout: 5000,
        request: (q, o) => ({
            url: `https://www.acfun.cn/search?${qs({ keyword: q, type: 'video', pCursor: o.page })}`,
        }),
        response: (r) => {
            // The video list arrives as the html of one bigPipe pagelet.
            const k = 'bigPipe.onPageletArrive(',
                i = r.text.indexOf(`${k}{"container":"","id":"pagelet_video"`);
            if (i < 0) return [];
            let html = '';
            try {
                html = JSON.parse(r.text.slice(i + k.length, r.text.indexOf(');</script>', i))).html;
            } catch {
                return [];
            }
            const p = loadHtml(html);
            return p('.search-video')
                .map(function () {
                    const e = p(this),
                        a = e.find('.video__main__title a').first();
                    return {
                        url: abs(a.attr('href'), 'https://www.acfun.cn/'),
                        title: clean(a.text()),
                        content: clean(e.find('.video__main__intro').text()),
                        thumb:
                            String(e.find('.video__cover img').attr('src') || '').split('?')[0] || undefined,
                        length: clean(e.find('.video__duration').text()) || undefined,
                        date: clean(e.find('.info__create-time').text()) || undefined,
                        author: clean(e.find('.user-name').text()) || undefined,
                    };
                })
                .get();
        },
    }),
    engine({
        id: 'mediathekviewweb',
        name: 'MediathekViewWeb',
        weight: 0.4,
        cat: 'videos',
        langs: ['de'],
        // API: https://github.com/mediathekview/mediathekviewweb/blob/master/README.md (POST /api/query)
        request: (q, o) => ({
            url: 'https://mediathekviewweb.de/api/query',
            method: 'POST',
            headers: { 'Content-Type': 'text/plain' },
            body: JSON.stringify({
                queries: [{ fields: ['title', 'topic'], query: q }],
                sortBy: 'timestamp',
                sortOrder: 'desc',
                future: false,
                offset: offset(o, 10),
                size: 10,
            }),
        }),
        response: (r) =>
            (json(r)?.result?.results || []).map((v: J) => ({
                url: v.url_website || v.url_video,
                title: `${v.channel}: ${v.title}`,
                content: cut(clean([v.topic, v.description].filter(Boolean).join(' · '))),
                length: duration(v.duration),
                date: unix(v.timestamp),
                author: v.channel,
            })),
    }),
    engine({
        id: 'ccc_media',
        name: 'media.ccc.de',
        weight: 0.4,
        cat: 'videos',
        // API: https://github.com/voc/voctoweb#public-json-api
        request: (q, o) => ({
            url: `https://api.media.ccc.de/public/events/search?${qs({ q, page: o.page })}`,
        }),
        response: (r) =>
            (json(r)?.events || []).map((v: J) => ({
                url: v.frontend_link,
                title: v.title,
                content: cut(
                    clean([v.conference_title, v.subtitle, v.description].filter(Boolean).join(' · ')),
                ),
                thumb: v.thumb_url,
                length: duration(v.duration || v.length),
                date: v.date || v.release_date,
                author: (v.persons || []).join(', ') || undefined,
            })),
    }),
    engine({
        id: 'imdb',
        name: 'IMDb',
        weight: 0.6,
        cat: 'videos',
        maxPage: 1,
        // The suggestion feed the imdb.com search box uses.
        request: (q) => {
            const k = q.trim().toLowerCase().replace(/\s+/g, '_');
            if (!k) return null;
            return {
                url: `https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(k)}.json?includeVideos=0`,
            };
        },
        response: (r) =>
            (json(r)?.d || []).map((v: J) => {
                const kind = String(v.id || '').slice(0, 2);
                const path =
                    kind === 'tt'
                        ? 'title'
                        : kind === 'nm'
                          ? 'name'
                          : kind === 'co'
                            ? 'search/title/?companies='
                            : '';
                if (!path) return null;
                const img = v.i?.imageUrl
                    ? String(v.i.imageUrl).replace('._V1_.', '._V1_UX300_.')
                    : undefined;
                return {
                    url: path.includes('?')
                        ? `https://www.imdb.com/${path}${v.id}`
                        : `https://www.imdb.com/${path}/${v.id}/`,
                    title: v.l,
                    content: clean([v.q, v.y, v.s].filter(Boolean).join(' · ')),
                    thumb: img,
                };
            }),
    }),
    engine({
        id: 'rottentomatoes',
        name: 'Rotten Tomatoes',
        weight: 0.5,
        cat: 'videos',
        maxPage: 1,
        request: (q) => ({ url: `https://www.rottentomatoes.com/search?${qs({ search: q })}` }),
        response: (r) => {
            const $ = r.$();
            return $('search-page-media-row')
                .map(function () {
                    const e = $(this),
                        a = e.find('a[slot="title"]').first();
                    const score = e.attr('tomatometer-score'),
                        year = e.attr('release-year') || e.attr('start-year'),
                        cast = e.attr('cast');
                    return {
                        url: a.attr('href'),
                        title: clean(a.text()),
                        content: [year, score ? `Tomatometer ${score}%` : '', cast]
                            .filter(Boolean)
                            .join(' · '),
                        thumb: e.find('img').attr('src'),
                    };
                })
                .get();
        },
    }),
    engine({
        id: 'google_videos',
        name: 'Google Videos',
        weight: 1,
        cat: 'videos',
        maxPage: 50,
        // blocked from here: google.com answers with a "turn on JavaScript" page to plain HTTP clients.
        // Best effort over the basic-HTML layout it serves to text browsers.
        request: (q, o) => ({
            url: `https://www.google.com/search?${qs({ q, tbm: 'vid', start: offset(o, 10), hl: lang2(o) || 'en', safe: o.safesearch ? 'active' : 'off', ie: 'utf8', oe: 'utf8' })}`,
            headers: {
                'user-agent': 'Lynx/2.9.0dev.12 libwww-FM/2.14 SSL-MM/1.4.1 GNUTLS/3.7.8',
                Cookie: 'CONSENT=YES+',
            },
        }),
        response: (r) => {
            const $ = r.$();
            return $('a[href^="/url?q="]')
                .has('h3, span')
                .map(function () {
                    const a = $(this),
                        u = new URLSearchParams(String(a.attr('href')).slice(5)).get('q') || '';
                    if (!/^https?:/.test(u) || u.includes('google.com/')) return null;
                    const box = a.closest('div').parent();
                    return {
                        url: u,
                        title: clean(a.find('h3, span').first().text()),
                        content: clean(box.text()).slice(0, 300),
                    };
                })
                .get();
        },
    }),
    engine({
        id: 'senscritique',
        name: 'SensCritique',
        weight: 0.4,
        cat: 'videos',
        langs: ['fr'],
        maxPage: 1,
        // The site is behind a Cloudflare challenge, but the GraphQL endpoint its search box calls answers.
        // Its full searchResult query fails upstream, so this uses searchAutocomplete and keeps films and series.
        request: (q) => ({
            url: 'https://apollo.senscritique.com/',
            method: 'POST',
            headers: { 'Content-Type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({
                query: 'query S($k:String!){searchAutocomplete(keywords:$k,limit:30){items{product{title originalTitle url yearOfProduction synopsis duration rating universe medias{picture}}}}}',
                variables: { k: q },
            }),
        }),
        response: (r) =>
            (json(r)?.data?.searchAutocomplete?.items || [])
                .map((x: J) => x.product)
                .filter((v: J) => v && (v.universe === 1 || v.universe === 4))
                .map((v: J) => ({
                    url: abs(v.url, 'https://www.senscritique.com/'),
                    title: v.title,
                    content: cut(
                        clean(
                            [
                                v.originalTitle !== v.title ? v.originalTitle : '',
                                v.yearOfProduction,
                                v.rating ? `${v.rating}/10` : '',
                                v.synopsis,
                            ]
                                .filter(Boolean)
                                .join(' · '),
                        ),
                    ),
                    thumb: v.medias?.picture,
                    length: duration(v.duration),
                })),
    }),
    engine({
        id: 'peertube',
        name: 'PeerTube',
        weight: 0.5,
        cat: 'videos',
        // One instance's search, which also reaches the federation. API: https://docs.joinpeertube.org/api-rest-reference.html#tag/Search
        request: (q, o) => ({
            url: `https://framatube.org/api/v1/search/videos?${qs({
                search: q,
                start: offset(o, 10),
                count: 10,
                sort: '-match',
                nsfw: o.safesearch ? 'false' : 'both',
                languageOneOf: lang2(o) || undefined,
                startDate: peertubeTime(o),
            })}`,
        }),
        response: (r) => (json(r)?.data || []).map((v: J) => peertubeVideo(v, 'https://framatube.org')),
    }),
    engine({
        id: 'iqiyi',
        name: 'iQIYI',
        weight: 0.4,
        cat: 'videos',
        langs: ['zh'],
        timeout: 5000,
        // The endpoint so.iqiyi.com's search page calls.
        request: (q, o) => ({
            url: `https://mesh.if.iqiyi.com/portal/lw/search/homePageV3?${qs({ key: q, current_page: o.page, pageNum: o.page, pageSize: 25, mode: 1, source: 'input', osShortName: 'win10' })}`,
            headers: { Origin: 'https://www.iqiyi.com', Referer: 'https://www.iqiyi.com/' },
        }),
        response: (r) =>
            (json(r)?.data?.templates || [])
                .map((t: J) => t.albumInfo)
                .filter((v: J) => v?.pageUrl)
                .map((v: J) => ({
                    url: v.pageUrl,
                    title: text(v.title),
                    content: cut(
                        clean(
                            [v.year, v.introduction || v.brief, v.subtitle]
                                .filter((x) => typeof x === 'string' || typeof x === 'number')
                                .join(' · '),
                        ),
                    ),
                    thumb: v.img,
                    length: typeof v.duration === 'number' ? duration(v.duration) : v.duration || undefined,
                    date:
                        typeof v.releaseTime === 'number' ? new Date(v.releaseTime).toISOString() : undefined,
                    author: v.uploader || undefined,
                })),
    }),
    engine({
        id: 'ina',
        name: 'INA',
        weight: 0.4,
        cat: 'videos',
        langs: ['fr'],
        // The html fragment the ina.fr search page loads.
        request: (q, o) => ({
            url: `https://www.ina.fr/ajax/recherche?${qs({ q, espace: 1, sort: 'pertinence', order: 'desc', page: o.page > 1 ? o.page : undefined })}`,
        }),
        response: (r) => {
            const $ = r.$();
            return $('.js-search-hits')
                .map(function () {
                    const e = $(this),
                        a = e.find('a').first();
                    return {
                        url: abs(a.attr('href'), 'https://www.ina.fr/'),
                        title: clean(e.find('.title-bloc-small').text()),
                        content: clean(e.find('.sous-titre-fonction').text()),
                        thumb: e.find('img').attr('data-src'),
                        date: clean(e.find('.dateAgenda').text()) || undefined,
                    };
                })
                .get();
        },
    }),
    engine({
        id: 'moviepilot',
        name: 'Moviepilot',
        weight: 0.4,
        cat: 'videos',
        langs: ['de'],
        // The suggestion endpoint moviepilot.de's search box uses.
        request: (q) => ({ url: `https://www.moviepilot.de/api/search?${qs({ q, type: 'suggest' })}` }),
        response: (r) =>
            (json(r) || [])
                .filter((v: J) => v.type === 'movie' || v.type === 'series')
                .map((v: J) => ({
                    url: v.url || abs(v.path, 'https://www.moviepilot.de/'),
                    title: v.title,
                    content: clean([v.info, v.more].filter(Boolean).join(' · ')),
                    thumb:
                        typeof v.image === 'string'
                            ? v.image.replace('/limit/70/100/', '/limit/300/450/')
                            : undefined,
                })),
    }),
    engine({
        id: 'ddg_videos',
        name: 'DuckDuckGo Videos',
        weight: 0.9,
        cat: 'videos',
        timeout: 4000,
        maxPage: 5,
        request: async (q, o) => {
            const vqd = await ddgVqd(q);
            if (!vqd) return null;
            const region = o.region ? o.region.toLowerCase().split('-').reverse().join('-') : 'wt-wt';
            return {
                url: `https://duckduckgo.com/v.js?${qs({ l: region, o: 'json', q, vqd, f: ',,,', p: o.safesearch ? 1 : -1, s: offset(o, 60) || undefined })}`,
                headers: { Referer: 'https://duckduckgo.com/' },
            };
        },
        response: (r) =>
            (json(r)?.results || []).map((v: J) => ({
                url: v.content,
                title: v.title,
                content: cut(clean(v.description)),
                thumb: v.images?.medium || v.images?.large,
                length: v.duration || undefined,
                date: v.published,
                author: v.uploader || v.publisher,
            })),
    }),
    engine({
        id: '360search_videos',
        name: '360 Videos',
        weight: 0.4,
        cat: 'videos',
        langs: ['zh'],
        timeout: 5000,
        // The list endpoint tv.360kan.com's search page calls.
        request: (q, o) => ({
            url: `https://tv.360kan.com/v1/video/list?${qs({ q, start: offset(o, 20), count: 20, pid: 'result' })}`,
        }),
        response: (r) =>
            (json(r)?.data?.result || []).map((v: J) => ({
                url: v.play_urlpc || v.play_url || v.landing_url,
                title: text(v.title),
                content: cut(clean([v.site_name, v.description].filter(Boolean).join(' · '))),
                thumb: v.cover_img,
                length: duration(v.duration),
                date: unix(v.publish_time),
                author: v.user_name || undefined,
            })),
    }),
];
