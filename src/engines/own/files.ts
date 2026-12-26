// Files: torrents, apps, books and shopping. Written against each site's live pages and public APIs.
import { abs, clean, engine, qs, type CatalogEngine } from './kit.js';
import { load } from '../../lib/html.js';

const UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const H = {
    'User-Agent': UA,
    Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
};

/** Bytes as a readable size. */
const bytes = (n: unknown) => {
    let v = Number(n);
    if (!Number.isFinite(v) || v <= 0) return '';
    const u = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0;
    while (v >= 1024 && i < u.length - 1) {
        v /= 1024;
        i++;
    }
    return `${v.toFixed(i ? 1 : 0)} ${u[i]}`;
};

/** A magnet link for an info hash. */
const magnetOf = (hash: string, name: string) =>
    hash ? `magnet:?xt=urn:btih:${hash.toLowerCase()}&dn=${encodeURIComponent(name)}` : undefined;

/** The torrent line under the title: size, seeders, leechers, extra. */
const tline = (size?: string, se?: unknown, le?: unknown, ...extra: (string | undefined)[]) =>
    [
        size,
        se !== undefined && se !== '' ? `${clean(String(se))} seeders` : '',
        le !== undefined && le !== '' ? `${clean(String(le))} leechers` : '',
        ...extra,
    ]
        .filter(Boolean)
        .join(' · ');

const pg = (o: { page: number }) => Math.max(1, o.page);
/** An RSS date as 'YYYY-MM-DD hh:mm' (UTC); '' when it cannot be read. */
const day = (s: string) => {
    const t = new Date(clean(s));
    return Number.isNaN(+t) ? '' : t.toISOString().slice(0, 16).replace('T', ' ');
};

export const FILES: CatalogEngine[] = [
    // apibay.org is the JSON backend of the Pirate Bay site.
    engine({
        id: 'piratebay',
        name: 'The Pirate Bay',
        weight: 0.8,
        cat: 'files',
        maxPage: 1,
        request: (q) => ({
            url: `https://apibay.org/q.php?${qs({ q, cat: 0 })}`,
            headers: { 'User-Agent': UA },
        }),
        response: (r) => {
            const j = r.json() as any[];
            if (!Array.isArray(j)) return [];
            return j
                .filter((x) => x && x.id !== '0' && /^[0-9a-f]{40}$/i.test(x.info_hash))
                .map((x) => ({
                    url: `https://thepiratebay.org/description.php?id=${x.id}`,
                    title: x.name,
                    content: tline(
                        bytes(x.size),
                        x.seeders,
                        x.leechers,
                        x.username ? `by ${x.username}` : '',
                        x.added ? new Date(Number(x.added) * 1000).toISOString().slice(0, 10) : '',
                    ),
                    magnet: magnetOf(x.info_hash, x.name),
                }));
        },
    }),
    // Page 1 comes from the search's RSS view (about two thirds of the bytes of the html list, and simpler
    // to read); later pages from the html list, which the feed does not page.
    engine({
        id: 'nyaa',
        name: 'Nyaa',
        weight: 0.6,
        cat: 'files',
        request: (q, o) => ({
            url: `https://nyaa.si/?${qs({ page: pg(o) > 1 ? undefined : 'rss', f: 0, c: '0_0', q, p: pg(o) > 1 ? pg(o) : undefined })}`,
            headers: H,
        }),
        response: (r) => {
            if (r.text.trimStart().startsWith('<rss')) {
                const $ = load(r.text, { xml: true });
                return $('item')
                    .map((_, it) => {
                        const f = (k: string) => clean($(it).children(`nyaa\\:${k}`).text());
                        const title = clean($(it).children('title').text());
                        return {
                            url: clean($(it).children('guid').text()),
                            title,
                            content: tline(
                                f('size'),
                                f('seeders'),
                                f('leechers'),
                                f('category'),
                                day($(it).children('pubDate').text()),
                            ),
                            magnet: f('infoHash')
                                ? `${magnetOf(f('infoHash'), title)}&tr=${encodeURIComponent('http://nyaa.tracker.wf:7777/announce')}`
                                : undefined,
                        };
                    })
                    .get();
            }
            const $ = r.$();
            return $('table.torrent-list tbody tr')
                .map((_, tr) => {
                    const td = $(tr).children('td');
                    const a = td.eq(1).find('a[href^="/view/"]').not('.comments').last();
                    const n = td.length;
                    return {
                        url: abs(a.attr('href'), 'https://nyaa.si/'),
                        title: clean(a.attr('title') || a.text()),
                        content: tline(
                            clean(td.eq(3).text()),
                            td.eq(n - 3).text(),
                            td.eq(n - 2).text(),
                            clean(td.eq(0).find('a').attr('title')),
                            clean(td.eq(4).text()),
                        ),
                        magnet: td.eq(2).find('a[href^="magnet:"]').attr('href'),
                    };
                })
                .get();
        },
    }),
    // blocked from here: 403 Cloudflare challenge on 1337x.to and its mirrors; layout is the usual table-list.
    engine({
        id: '1337x',
        name: '1337x',
        weight: 0.7,
        cat: 'files',
        request: (q, o) => ({
            url: `https://1337x.to/search/${encodeURIComponent(q)}/${pg(o)}/`,
            headers: H,
        }),
        response: (r) => {
            const $ = r.$();
            return $('table.table-list tbody tr')
                .map((_, tr) => {
                    const a = $(tr).find('td.name a[href^="/torrent/"]').first();
                    const size = $(tr).find('td.size').clone();
                    size.find('span').remove();
                    return {
                        url: abs(a.attr('href'), 'https://1337x.to/'),
                        title: clean(a.text()),
                        content: tline(
                            clean(size.text()),
                            $(tr).find('td.seeds').text(),
                            $(tr).find('td.leeches').text(),
                            clean($(tr).find('td.coll-date').text()),
                        ),
                    };
                })
                .get();
        },
    }),
    // BT4G offers an RSS view of each search; the link is the magnet, the description holds name<br>size<br>type<br>hash.
    engine({
        id: 'bt4g',
        name: 'BT4G',
        weight: 0.6,
        cat: 'files',
        xml: true,
        request: (q, o) => ({
            url: `https://bt4gprx.com/search?${qs({ q, page: 'rss', p: pg(o) > 1 ? pg(o) : undefined })}`,
            headers: H,
        }),
        response: (r) => {
            const $ = r.$();
            return $('item')
                .map((_, it) => {
                    const link = clean($(it).children('link').text());
                    const parts = $(it)
                        .children('description')
                        .text()
                        .split(/<br\s*\/?>/i)
                        .map(clean);
                    return {
                        url: clean($(it).children('guid').text()) || undefined,
                        title: clean($(it).children('title').text()),
                        content: [parts[1], parts[2]].filter(Boolean).join(' · '),
                        magnet: link.startsWith('magnet:') ? link : undefined,
                    };
                })
                .get();
        },
    }),
    // blocked from here: annas-archive.org does not resolve on this network and .li is a parked domain.
    engine({
        id: 'annas_archive',
        name: "Anna's Archive",
        weight: 0.7,
        cat: 'files',
        timeout: 7000,
        request: (q, o) => ({
            url: `https://annas-archive.org/search?${qs({ q, page: pg(o) > 1 ? pg(o) : undefined })}`,
            headers: H,
        }),
        response: (r) => {
            const $ = r.$();
            const seen = new Set<string>();
            const out: any[] = [];
            $('a[href^="/md5/"]').each((_, el) => {
                const href = $(el).attr('href')!;
                const t = clean($(el).find('h3').text() || $(el).text());
                if (seen.has(href) || !t) return;
                seen.add(href);
                out.push({
                    url: abs(href, 'https://annas-archive.org/'),
                    title: t,
                    content: clean($(el).find('div').first().text()).slice(0, 300),
                });
            });
            return out;
        },
    }),
    // iTunes Search API (public, documented).
    engine({
        id: 'apple_app_store',
        name: 'App Store',
        weight: 0.7,
        cat: 'files',
        maxPage: 1,
        request: (q, o) => {
            const cc = (o.region?.split('-')[1] || o.lang.split('-')[1] || 'us').toLowerCase();
            return {
                url: `https://itunes.apple.com/search?${qs({ term: q, entity: 'software', country: cc, limit: 20 })}`,
            };
        },
        response: (r) =>
            ((r.json() as any)?.results || []).map((x: any) => ({
                url: x.trackViewUrl,
                title: x.trackName,
                content: [
                    x.sellerName,
                    x.formattedPrice,
                    x.averageUserRating ? `${Number(x.averageUserRating).toFixed(1)} stars` : '',
                    clean(x.description).slice(0, 220),
                ]
                    .filter(Boolean)
                    .join(' · '),
                thumbnail: x.artworkUrl100,
            })),
    }),
    // Steam store search JSON used by the store's own search box.
    engine({
        id: 'steam',
        name: 'Steam',
        weight: 0.7,
        cat: 'files',
        maxPage: 1,
        request: (q, o) => {
            const cc = (o.region?.split('-')[1] || o.lang.split('-')[1] || 'US').toUpperCase();
            return {
                url: `https://store.steampowered.com/api/storesearch/?${qs({ term: q, l: 'english', cc })}`,
            };
        },
        response: (r) =>
            ((r.json() as any)?.items || []).map((x: any) => {
                const p = x.price;
                const os = Object.entries(x.platforms || {})
                    .filter(([, v]) => v)
                    .map(([k]) => k)
                    .join('/');
                return {
                    url: `https://store.steampowered.com/${x.type === 'app' ? 'app' : x.type}/${x.id}/`,
                    title: x.name,
                    content: [
                        p
                            ? `${(p.final / 100).toFixed(2)} ${p.currency}${p.initial > p.final ? ` (was ${(p.initial / 100).toFixed(2)})` : ''}`
                            : 'Free',
                        x.metascore ? `Metascore ${x.metascore}` : '',
                        os,
                    ]
                        .filter(Boolean)
                        .join(' · '),
                    thumbnail: x.tiny_image,
                };
            }),
    }),
    // blocked from here: Cloudflare "Just a moment" on search.php and rss.php times out; written for the RSS feed.
    engine({
        id: 'tokyotoshokan',
        name: 'Tokyo Toshokan',
        weight: 0.4,
        cat: 'files',
        xml: true,
        request: (q) => ({ url: `https://www.tokyotosho.info/rss.php?${qs({ terms: q })}`, headers: H }),
        response: (r) => {
            const $ = r.$();
            return $('item')
                .map((_, it) => {
                    const link = clean($(it).children('link').text());
                    const desc = clean(
                        $(it)
                            .children('description')
                            .text()
                            .replace(/<[^>]+>/g, ' '),
                    );
                    const m = desc.match(/magnet:\?\S+/);
                    return {
                        url: clean($(it).children('guid').text()) || link,
                        title: clean($(it).children('title').text()),
                        content: desc.replace(/magnet:\?\S+/, '').slice(0, 250),
                        magnet: m?.[0],
                    };
                })
                .get();
        },
    }),
    engine({
        id: 'kickass',
        name: 'Kickass',
        weight: 0.5,
        cat: 'files',
        request: (q, o) => ({
            url: `https://kickasstorrents.to/usearch/${encodeURIComponent(q)}/${pg(o) > 1 ? `${pg(o)}/` : ''}`,
            headers: H,
        }),
        response: (r) => {
            const $ = r.$();
            return $('tr.odd, tr.even')
                .map((_, tr) => {
                    const a = $(tr).find('a.cellMainLink').first();
                    const td = $(tr).children('td');
                    return {
                        url: abs(a.attr('href'), 'https://kickasstorrents.to/'),
                        title: clean(a.text()),
                        content: tline(
                            clean(td.eq(1).text()),
                            td.eq(4).text(),
                            td.eq(5).text(),
                            clean(td.eq(3).text()),
                        ),
                    };
                })
                .get();
        },
    }),
    // blocked from here: 403 bot wall on ebay.com/.de/.co.uk; written for the s-item result list.
    engine({
        id: 'ebay',
        name: 'eBay',
        weight: 0.5,
        cat: 'files',
        request: (q, o) => ({
            url: `https://www.ebay.com/sch/i.html?${qs({ _nkw: q, _pgn: pg(o) })}`,
            headers: H,
        }),
        response: (r) => {
            const $ = r.$();
            return $('li.s-item, li.s-card')
                .map((_, li) => {
                    const a = $(li).find('a.s-item__link, a.su-link').first();
                    const t = clean($(li).find('.s-item__title, .s-card__title').first().text()).replace(
                        /^New Listing/i,
                        '',
                    );
                    return {
                        url: a.attr('href')?.split('?')[0],
                        title: /^shop on ebay$/i.test(t) ? '' : t,
                        content: [
                            clean($(li).find('.s-item__price, .s-card__price').first().text()),
                            clean($(li).find('.s-item__subtitle, .SECONDARY_INFO').first().text()),
                        ]
                            .filter(Boolean)
                            .join(' · '),
                        thumbnail: $(li).find('img').attr('src'),
                    };
                })
                .get();
        },
    }),
    engine({
        id: 'apkmirror',
        name: 'APKMirror',
        weight: 0.4,
        cat: 'files',
        request: (q, o) => ({
            url: `https://www.apkmirror.com/${pg(o) > 1 ? `page/${pg(o)}/` : ''}?${qs({ post_type: 'app_release', searchtype: 'apk', s: q })}`,
            headers: H,
        }),
        response: (r) => {
            const $ = r.$();
            return $('.appRow')
                .map((_, row) => {
                    const a = $(row).find('h5.appRowTitle a').first();
                    return {
                        url: abs(a.attr('href'), 'https://www.apkmirror.com/'),
                        title: clean(a.text()),
                        content: [
                            clean($(row).find('a.byDeveloper').text()),
                            clean($(row).find('.dateyear_utc').first().text()),
                        ]
                            .filter(Boolean)
                            .join(' · '),
                    };
                })
                .get();
        },
    }),
    // btdig.com does not resolve here; the www host answers.
    engine({
        id: 'btdigg',
        name: 'BTDigg',
        weight: 0.4,
        cat: 'files',
        request: (q, o) => ({
            url: `https://www.btdig.com/search?${qs({ q, p: pg(o) - 1, order: 0 })}`,
            headers: H,
        }),
        response: (r) => {
            const $ = r.$();
            return $('.one_result')
                .map((_, el) => {
                    const a = $(el).find('.torrent_name a').first();
                    return {
                        url: a.attr('href'),
                        title: clean(a.text()),
                        content: [
                            clean($(el).find('.torrent_size').text()),
                            clean($(el).find('.torrent_files').text()) &&
                                `${clean($(el).find('.torrent_files').text())} files`,
                        ]
                            .filter(Boolean)
                            .join(' · '),
                        magnet: $(el).find('.torrent_magnet a[href^="magnet:"]').attr('href'),
                    };
                })
                .get();
        },
    }),
    // Answers with a German Accept-Language; an English one gets a 403.
    engine({
        id: 'geizhals',
        name: 'Geizhals',
        weight: 0.4,
        cat: 'files',
        langs: ['de'],
        request: (q, o) => ({
            url: `https://geizhals.de/?${qs({ fs: q, pg: pg(o) > 1 ? pg(o) : undefined })}`,
            headers: { ...H, 'Accept-Language': 'de-DE,de;q=0.9' },
        }),
        response: (r) => {
            const $ = r.$();
            return $('.listview__item, .galleryview__item, article.productlist__product')
                .map((_, el) => {
                    const a = $(el)
                        .find('a.listview__name-link, a.galleryview__name-link, .productlist__name a')
                        .first();
                    return {
                        url: abs(a.attr('href'), 'https://geizhals.de/'),
                        title: clean(a.text()),
                        content: clean(
                            $(el).find('.price, .listview__price, .galleryview__price').first().text(),
                        ),
                    };
                })
                .get();
        },
    }),
];
