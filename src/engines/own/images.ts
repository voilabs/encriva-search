// Image engines. Each one was written from the site's own live pages, its JSON as the browser
// receives it, or its public API documentation.
import { qs, clean, abs, offset, lang2, engine, type CatalogEngine } from './kit.js';
import type { EngineResponse } from '../types.js';
import { load } from '../../lib/html.js';

type J = any;
const num = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : undefined;
};
const json = (r: EngineResponse): J => {
    try {
        return r.json();
    } catch {
        return null;
    }
};
const env = (k: string) => (typeof process !== 'undefined' ? process.env[k] : undefined) || '';
/** The JSON value that starts at `from` in `text` (an object or array), read by bracket counting. */
const jsonAt = (text: string, from: number): J => {
    const open = text[from],
        close = open === '[' ? ']' : '}';
    let depth = 0,
        str = false;
    for (let i = from; i < text.length; i++) {
        const c = text[i];
        if (str) {
            if (c === '\\') i++;
            else if (c === '"') str = false;
            continue;
        }
        if (c === '"') str = true;
        else if (c === open) depth++;
        else if (c === close && --depth === 0) {
            try {
                return JSON.parse(text.slice(from, i + 1));
            } catch {
                return null;
            }
        }
    }
    return null;
};
/** Words of the query, lower case, for the engines that filter a local list. */
const words = (q: string) =>
    q
        .toLowerCase()
        .split(/[\s,]+/)
        .filter(Boolean);
const matchAll = (ws: string[], hay: string) => ws.every((w) => hay.includes(w));

const JSDELIVR = 'https://cdn.jsdelivr.net';

// Flickr's site key, as its pages hand it to every visitor; read again after an hour (the site's own interval).
let flickrSiteKey = { key: '', at: 0 };
let flickrKeyLoad: Promise<string> | null = null;
async function flickrKey() {
    if (flickrSiteKey.key && Date.now() - flickrSiteKey.at < 3600e3) return flickrSiteKey.key;
    if (Date.now() - flickrSiteKey.at < 60e3) return flickrSiteKey.key; // a failed read is retried after a minute
    flickrKeyLoad ??= (async () => {
        try {
            const { fetchText } = await import('../../http.js');
            const r = await fetchText('https://www.flickr.com/explore', { timeout: 2500 });
            const m = /site_key = "([0-9a-f]{32})"/.exec(r.text);
            flickrSiteKey = { key: m ? m[1]! : flickrSiteKey.key, at: Date.now() };
        } catch {
            flickrSiteKey = { ...flickrSiteKey, at: Date.now() };
        }
        flickrKeyLoad = null;
        return flickrSiteKey.key;
    })();
    return flickrKeyLoad;
}

export const IMAGES: CatalogEngine[] = [
    // Official API (https://unsplash.com/documentation#search-photos); the site itself refuses scripted visitors.
    engine({
        id: 'unsplash',
        name: 'Unsplash',
        weight: 0.8,
        cat: 'images',
        key: 'UNSPLASH_ACCESS_KEY',
        request: (q, o) => {
            const k = env('UNSPLASH_ACCESS_KEY');
            if (!k) return null;
            const color =
                o.img?.color &&
                [
                    'black_and_white',
                    'black',
                    'white',
                    'yellow',
                    'orange',
                    'red',
                    'purple',
                    'magenta',
                    'green',
                    'teal',
                    'blue',
                ].includes(o.img.color)
                    ? o.img.color
                    : undefined;
            return {
                url: `https://api.unsplash.com/search/photos?${qs({ query: q, page: o.page, per_page: 30, color, lang: lang2(o) || undefined, content_filter: o.safesearch ? 'high' : 'low' })}`,
                headers: { Authorization: `Client-ID ${k}`, 'Accept-Version': 'v1' },
            };
        },
        response: (r) =>
            (json(r)?.results || []).map((p: J) => ({
                url: p.links?.html,
                title: clean(p.alt_description || p.description) || 'Unsplash photo',
                content: clean(p.description),
                img: p.urls?.regular,
                thumb: p.urls?.small,
                w: num(p.width),
                h: num(p.height),
                author: p.user?.name,
            })),
    }),

    // Official API (https://www.pexels.com/api/documentation/); the site is behind a browser challenge.
    engine({
        id: 'pexels',
        name: 'Pexels',
        weight: 0.8,
        cat: 'images',
        key: 'PEXELS_API_KEY',
        imgf: ['size', 'color'],
        request: (q, o) => {
            const k = env('PEXELS_API_KEY');
            if (!k) return null;
            const size = o.img?.size ? { s: 'small', m: 'medium', l: 'large' }[o.img.size] : undefined;
            return {
                url: `https://api.pexels.com/v1/search?${qs({ query: q, page: o.page, per_page: 40, size, color: o.img?.color || undefined })}`,
                headers: { Authorization: k },
            };
        },
        response: (r) =>
            (json(r)?.photos || []).map((p: J) => ({
                url: p.url,
                title: clean(p.alt) || 'Pexels photo',
                img: p.src?.large2x || p.src?.original,
                thumb: p.src?.medium,
                w: num(p.width),
                h: num(p.height),
                author: p.photographer,
            })),
    }),

    // flickr.photos.search on api.flickr.com with the site key flickr.com puts in every page it serves
    // (YUI_config.flickr.api.site_key), the call its own search grid makes. The key is read once an hour;
    // without it the search page itself is read (its photos are a model export in an inline script).
    engine({
        id: 'flickr',
        name: 'Flickr',
        weight: 0.7,
        cat: 'images',
        request: async (q, o) => {
            const key = await flickrKey();
            if (!key)
                return {
                    url: `https://www.flickr.com/search/?${qs({ text: q, page: o.page > 1 ? o.page : undefined })}`,
                };
            return {
                url: `https://api.flickr.com/services/rest?${qs({
                    method: 'flickr.photos.search',
                    api_key: key,
                    text: q,
                    page: o.page,
                    per_page: 30,
                    sort: 'relevance',
                    media: 'photos',
                    safe_search: o.safesearch ? (o.safesearch > 1 ? 1 : 2) : 3,
                    extras: 'description,owner_name,path_alias,url_n,url_z,url_c,url_l',
                    format: 'json',
                    nojsoncallback: 1,
                    hermes: 1,
                    hermesClient: 1,
                    csrf: '',
                })}`,
                headers: {
                    accept: 'application/json',
                    Origin: 'https://www.flickr.com',
                    Referer: 'https://www.flickr.com/',
                },
            };
        },
        response: (r) => {
            const t = r.text;
            if (t.startsWith('{')) {
                const d = json(r);
                if (d?.stat === 'fail' && d.code === 100) flickrSiteKey = { key: '', at: 0 };
                return (d?.photos?.photo || []).map((p: J) => {
                    const big = p.url_l ? 'l' : p.url_c ? 'c' : p.url_z ? 'z' : 'n',
                        small = p.url_n ? 'n' : p.url_z ? 'z' : big;
                    return {
                        url: `https://www.flickr.com/photos/${p.pathalias || p.owner}/${p.id}/`,
                        title: clean(p.title) || 'Flickr photo',
                        content: clean(p.description?._content),
                        img: p[`url_${big}`],
                        thumb: p[`url_${small}`],
                        w: num(p[`width_${big}`]),
                        h: num(p[`height_${big}`]),
                        author: p.ownername,
                    };
                });
            }
            const i = t.indexOf('modelExport:');
            if (i < 0) return [];
            const m = jsonAt(t, t.indexOf('{', i));
            if (!m?.legend) return [];
            const out = [];
            for (const path of m.legend as (string | number)[][]) {
                const p = path.reduce((a: J, k) => a?.[k], m.main);
                if (!p?.sizes?.data || !p.id) continue;
                const s = p.sizes.data,
                    big = s.l || s.c || s.z || s.m,
                    small = s.n || s.m || s.q;
                out.push({
                    url: `https://www.flickr.com/photos/${p.pathAlias || p.ownerNsid}/${p.id}/`,
                    title: clean(p.title) || 'Flickr photo',
                    content: clean(p.description),
                    img: abs(big?.data?.url, 'https:'),
                    thumb: abs(small?.data?.url, 'https:'),
                    w: num(big?.data?.width),
                    h: num(big?.data?.height),
                    author: p.realname || p.username,
                });
            }
            return out;
        },
    }),

    // Public API (https://api.artic.edu/docs/); images come from its IIIF server.
    engine({
        id: 'artic',
        name: 'Art Institute of Chicago',
        weight: 0.5,
        cat: 'images',
        request: (q, o) => ({
            url: `https://api.artic.edu/api/v1/artworks/search?${qs({ q, page: o.page, limit: 20, fields: 'id,title,image_id,artist_display,date_display,medium_display,thumbnail' })}`,
        }),
        response: (r) => {
            const j = json(r),
                iiif = j?.config?.iiif_url || 'https://www.artic.edu/iiif/2';
            return (j?.data || [])
                .filter((a: J) => a.image_id)
                .map((a: J) => ({
                    url: `https://www.artic.edu/artworks/${a.id}`,
                    title: clean(a.title),
                    content: [clean(a.date_display), clean(a.medium_display)].filter(Boolean).join(' · '),
                    img: `${iiif}/${a.image_id}/full/843,/0/default.jpg`,
                    thumb: `${iiif}/${a.image_id}/full/400,/0/default.jpg`,
                    w: num(a.thumbnail?.width),
                    h: num(a.thumbnail?.height),
                    author: clean(String(a.artist_display || '').split('\n')[0]),
                }));
        },
    }),

    // Search page: every tile is an <img property="contentUrl"> inside the link to the deviation.
    engine({
        id: 'deviantart',
        name: 'DeviantArt',
        weight: 0.6,
        cat: 'images',
        maxPage: 1,
        request: (q) => ({ url: `https://www.deviantart.com/search?${qs({ q })}` }),
        response: (r) => {
            const $ = r.$();
            return $('img[property="contentUrl"]')
                .map((_, el) => {
                    const img = $(el),
                        a = img.closest('a'),
                        href = a.attr('href') || '';
                    if (!href.includes('/art/')) return null;
                    const srcset = img.attr('srcset') || img.attr('srcSet') || '',
                        big = srcset.split(/\s+/)[0];
                    const label = a.attr('aria-label') || '',
                        by = label.match(/ by (.+?), /);
                    return {
                        url: href,
                        title: clean(img.attr('alt')),
                        img: big || img.attr('src'),
                        thumb: img.attr('src'),
                        author: by?.[1],
                    };
                })
                .get();
        },
    }),

    // Official API (https://pixabay.com/api/docs/); the site is behind a browser challenge.
    engine({
        id: 'pixabay',
        name: 'Pixabay',
        weight: 0.7,
        cat: 'images',
        key: 'PIXABAY_API_KEY',
        imgf: ['color', 'type'],
        request: (q, o) => {
            const k = env('PIXABAY_API_KEY');
            if (!k) return null;
            const t = o.img?.type,
                image_type =
                    t === 'clipart'
                        ? 'illustration'
                        : t === 'lineart'
                          ? 'vector'
                          : t === 'photo'
                            ? 'photo'
                            : undefined;
            const colors =
                o.img?.color === 'gray'
                    ? 'grayscale'
                    : o.img?.color === 'trans'
                      ? 'transparent'
                      : o.img?.color || undefined;
            return {
                url: `https://pixabay.com/api/?${qs({ key: k, q, page: o.page, per_page: 50, lang: lang2(o) || undefined, image_type, colors, safesearch: o.safesearch ? 'true' : undefined })}`,
            };
        },
        response: (r) =>
            (json(r)?.hits || []).map((h: J) => ({
                url: h.pageURL,
                title: clean(h.tags) || 'Pixabay image',
                img: h.largeImageURL,
                thumb: h.webformatURL,
                w: num(h.imageWidth),
                h: num(h.imageHeight),
                author: h.user,
            })),
    }),

    // Search page: links of class image-list-link; the thumbnail drops its size letter for the full image.
    engine({
        id: 'imgur',
        name: 'Imgur',
        weight: 0.5,
        cat: 'images',
        request: (q, o) => ({
            url: `https://imgur.com/search/score/all/page/${o.page - 1}?${qs({ scrolled: '', q })}`,
        }),
        response: (r) => {
            const $ = r.$();
            return $('a.image-list-link')
                .map((_, el) => {
                    const a = $(el),
                        img = a.find('img'),
                        src = abs(img.attr('src'), 'https://i.imgur.com/');
                    return {
                        url: abs(a.attr('href'), 'https://imgur.com/'),
                        title: clean(img.attr('alt')) || 'Imgur post',
                        img: src.replace(/b(\.\w+)$/, '$1'),
                        thumb: src,
                    };
                })
                .get();
        },
    }),

    // Search page: each clip links to /detail/<id>/...; /image/<px>/<id> serves it at any width.
    engine({
        id: 'openclipart',
        name: 'Openclipart',
        weight: 0.4,
        cat: 'images',
        request: (q, o) => ({
            url: `https://openclipart.org/search/?${qs({ p: o.page > 1 ? o.page : undefined, query: q })}`,
        }),
        response: (r) => {
            const $ = r.$();
            return $('picture[data-ocal-clip-id]')
                .map((_, el) => {
                    const p = $(el),
                        id = p.attr('data-ocal-clip-id'),
                        a = p.closest('a'),
                        img = p.find('img');
                    return {
                        url: abs(a.attr('href'), 'https://openclipart.org/'),
                        title: clean(img.attr('alt')) || 'Clipart',
                        img: `https://openclipart.org/image/800px/${id}`,
                        thumb: `https://openclipart.org/image/200px/${id}`,
                    };
                })
                .get();
        },
    }),

    // Public API (https://iconify.design/docs/api/search.html); each hit is "prefix:name".
    engine({
        id: 'iconify',
        name: 'Iconify',
        weight: 0.4,
        cat: 'images',
        request: (q, o) => ({
            url: `https://api.iconify.design/search?${qs({ query: q, limit: Math.min(999, 64 * o.page) })}`,
            meta: { page: o.page },
        }),
        response: (r) => {
            const j = json(r),
                icons: string[] = j?.icons || [];
            // The API has no offset: page n asks for 64n icons and keeps the last 64.
            return icons.slice(Math.max(0, icons.length - 64)).map((id) => {
                const [prefix, name] = id.split(':');
                if (!prefix || !name) return null;
                const set = j.collections?.[prefix]?.name;
                return {
                    url: `https://icon-sets.iconify.design/${prefix}/?icon-filter=${encodeURIComponent(name)}`,
                    title: id,
                    content: set,
                    img: `https://api.iconify.design/${prefix}/${name}.svg?height=256`,
                    thumb: `https://api.iconify.design/${prefix}/${name}.svg?height=96`,
                    w: 256,
                    h: 256,
                };
            });
        },
    }),

    // Search page; thumbnails come in fixed sizes under /img-thumbs/<size>/. Only one page is served.
    engine({
        id: 'stocksnap',
        name: 'StockSnap',
        weight: 0.5,
        cat: 'images',
        request: (q, o) =>
            o.page > 1 ? null : { url: `https://stocksnap.io/search/${encodeURIComponent(q)}` },
        response: (r) => {
            const $ = r.$();
            return $('a.photo-grid-preview')
                .map((_, el) => {
                    const a = $(el),
                        img = a.find('img'),
                        src = img.attr('src') || '';
                    return {
                        url: abs(a.attr('href'), 'https://stocksnap.io/'),
                        title:
                            clean(
                                (img.attr('alt') || '').replace(/^Free /, '').replace(/ stock photo$/, ''),
                            ) || 'StockSnap photo',
                        img: src.replace('/280h/', '/960w/'),
                        thumb: src,
                        w: num(img.attr('width')),
                        h: num(img.attr('height')),
                    };
                })
                .get();
        },
    }),

    // Search page: the GIF records ride in the page's streamed data (escaped JSON), so they are read
    // with one pattern; media URLs follow the public media.giphy.com/media/<id>/ layout.
    engine({
        id: 'giphy',
        name: 'Giphy',
        weight: 0.4,
        cat: 'images',
        timeout: 5000,
        request: (q, o) =>
            o.page > 1
                ? null
                : { url: `https://giphy.com/search/${encodeURIComponent(q.trim().replace(/\s+/g, '-'))}` },
        response: (r) => {
            const out = [],
                seen = new Set<string>();
            const re =
                /\\"type\\":\\"(?:gif|sticker)\\",\\"id\\":\\"(\w+)\\"[^]*?\\"url\\":\\"([^\\]+)\\"[^]*?\\"title\\":\\"((?:[^\\]|\\\\.)*?)\\"/g;
            for (let m; (m = re.exec(r.text)) && out.length < 50;) {
                const [, id, url, title] = m;
                if (seen.has(id!)) continue;
                seen.add(id!);
                out.push({
                    url,
                    title: clean(title) || 'GIF',
                    img: `https://media.giphy.com/media/${id}/giphy.gif`,
                    thumb: `https://media.giphy.com/media/${id}/200w.webp`,
                });
            }
            return out;
        },
    }),

    // The image grid's own JSON feed (asearch=isch); the HTML page wants JavaScript.
    engine({
        id: 'google_images',
        name: 'Google Images',
        weight: 1,
        cat: 'images',
        imgf: ['size', 'color', 'type'],
        maxPage: 50,
        request: (q, o) => {
            const f = o.img || {},
                tbs: string[] = [];
            if (f.size) tbs.push(`isz:${{ s: 'i', m: 'm', l: 'l' }[f.size]}`);
            if (f.color)
                tbs.push(
                    f.color === 'gray'
                        ? 'ic:gray'
                        : f.color === 'trans'
                          ? 'ic:trans'
                          : f.color === 'color'
                            ? 'ic:color'
                            : `ic:specific,isc:${f.color}`,
                );
            if (f.type) tbs.push(`itp:${f.type}`);
            return {
                url: `https://www.google.com/search?${qs({ q, tbm: 'isch', asearch: 'isch', async: `_fmt:json,p:1,ijn:${o.page - 1}`, hl: lang2(o) || 'en', tbs: tbs.join(',') || undefined, safe: o.safesearch ? 'active' : 'off' })}`,
                headers: {
                    'user-agent':
                        'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
                    accept: '*/*',
                },
            };
        },
        response: (r) => {
            const t = r.text,
                i = t.indexOf('{');
            if (i < 0) return [];
            let j: J;
            try {
                j = JSON.parse(t.slice(i));
            } catch {
                return [];
            }
            return (j?.ischj?.metadata || []).map((m: J) => ({
                url: m.result?.referrer_url,
                title: clean(m.result?.page_title) || clean(m.text_in_grid?.snippet),
                content: m.result?.site_title,
                img: m.original_image?.url,
                thumb: m.thumbnail?.url,
                w: num(m.original_image?.width),
                h: num(m.original_image?.height),
                size: m.gsa?.file_size,
            }));
        },
    }),

    // The search JSON the site's own page calls (plain curl meets a Cloudflare challenge; browser-like headers pass).
    engine({
        id: '9gag',
        name: '9GAG',
        weight: 0.3,
        cat: 'images',
        request: (q, o) => ({
            url: `https://9gag.com/v1/search-posts?${qs({ query: q, c: offset(o, 10) || undefined })}`,
            headers: { accept: 'application/json' },
        }),
        response: (r) =>
            (json(r)?.data?.posts || []).map((p: J) => {
                const im = p.images?.image700 || p.images?.image460;
                return {
                    url: p.url,
                    title: clean(p.title) || '9GAG post',
                    img: p.images?.image700?.url || im?.url,
                    thumb: p.images?.image460?.url || im?.url,
                    w: num(im?.width),
                    h: num(im?.height),
                };
            }),
    }),

    // The search JSON the site's own page calls.
    engine({
        id: 'artstation',
        name: 'ArtStation',
        weight: 0.6,
        cat: 'images',
        timeout: 4000,
        request: (q, o) => ({
            url: `https://www.artstation.com/api/v2/search/projects.json?${qs({ query: q, page: o.page, per_page: 30 })}`,
            headers: { accept: 'application/json' },
        }),
        response: (r) =>
            (json(r)?.data || [])
                .filter((p: J) => !p.is_adult_content || !r.reqQuery)
                .map((p: J) => {
                    const t = p.smaller_square_cover_url || '';
                    return {
                        url: p.url,
                        title: clean(p.title) || 'Artwork',
                        img: t.replace('/smaller_square/', '/large/'),
                        thumb: t.replace('/smaller_square/', '/small_square/'),
                        author: p.user?.full_name,
                        nsfw: !!p.is_adult_content,
                    };
                }),
    }),

    // The lucide-static package's tag list (name -> tags); icons are matched here by name and tag.
    engine({
        id: 'lucide',
        name: 'Lucide',
        weight: 0.3,
        cat: 'images',
        maxPage: 1,
        request: () => ({ url: `${JSDELIVR}/npm/lucide-static/tags.json` }),
        response: (r) => {
            const j = json(r) || {},
                ws = words(r.reqQuery);
            return Object.entries(j as Record<string, string[]>)
                .filter(([n, tags]) => matchAll(ws, `${n} ${tags.join(' ')}`.toLowerCase()))
                .sort(
                    ([a], [b]) => Number(!matchAll(ws, a)) - Number(!matchAll(ws, b)) || a.length - b.length,
                )
                .slice(0, 60)
                .map(([n, tags]) => ({
                    url: `https://lucide.dev/icons/${n}`,
                    title: n,
                    content: tags.join(', '),
                    img: `${JSDELIVR}/npm/lucide-static/icons/${n}.svg`,
                    thumb: `${JSDELIVR}/npm/lucide-static/icons/${n}.svg`,
                    w: 24,
                    h: 24,
                }));
        },
    }),

    // The project's devicon.json (names, alt names, tags, versions).
    engine({
        id: 'devicons',
        name: 'Devicons',
        weight: 0.3,
        cat: 'images',
        maxPage: 1,
        request: () => ({ url: `${JSDELIVR}/gh/devicons/devicon/devicon.json` }),
        response: (r) => {
            const ws = words(r.reqQuery);
            return ((json(r) || []) as J[])
                .filter((d) =>
                    matchAll(ws, [d.name, ...(d.altnames || []), ...(d.tags || [])].join(' ').toLowerCase()),
                )
                .slice(0, 40)
                .flatMap((d) =>
                    (d.versions?.svg || []).slice(0, 3).map((v: string) => {
                        const src = `${JSDELIVR}/gh/devicons/devicon/icons/${d.name}/${d.name}-${v}.svg`;
                        return {
                            url: `https://github.com/devicons/devicon/blob/master/icons/${d.name}/${d.name}-${v}.svg`,
                            title: `${d.name} (${v})`,
                            content: (d.tags || []).join(', '),
                            img: src,
                            thumb: src,
                        };
                    }),
                );
        },
    }),

    // Site search page: tiles are a.post-thumbnail around the SVG.
    engine({
        id: 'uxwing',
        name: 'UXWing',
        weight: 0.3,
        cat: 'images',
        maxPage: 1,
        request: (q) => ({ url: `https://uxwing.com/?${qs({ s: q })}` }),
        response: (r) => {
            const $ = r.$();
            return $('a.post-thumbnail')
                .map((_, el) => {
                    const a = $(el),
                        img = a.find('img');
                    return {
                        url: a.attr('href'),
                        title: clean(a.attr('title') || img.attr('alt')),
                        img: img.attr('src'),
                        thumb: img.attr('src'),
                    };
                })
                .get();
        },
    }),

    // blocked from here: api.500px.com answers scripted requests with a redirect; the site is a JS app
    engine({
        id: '500px',
        name: '500px',
        weight: 0.6,
        cat: 'images',
        // The GraphQL query (searchResource) the 500px.com search page sends to api-neo.500px.com.
        // Its cursors are base64 of "pos-<index>", so page n starts after "pos-<n*30-1>".
        request: (q, o) => ({
            url: 'https://api-neo.500px.com/graphql',
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                accept: 'application/json',
                Origin: 'https://500px.com',
                Referer: 'https://500px.com/',
            },
            body: JSON.stringify({
                operationName: 'searchResource',
                query: 'query searchResource($keyword:String!,$first:Int!,$after:String,$excludeNsfw:Boolean){searchResource(keyword:$keyword,first:$first,after:$after,resourceTypes:[PHOTO],type:TEXT,sort:RELEVANCE,excludeNsfw:$excludeNsfw){edges{node{... on Photo{id title description width height urls{size_600 size_1024} uploader{username displayName}}}}}}',
                variables: {
                    keyword: q,
                    first: 30,
                    after: o.page > 1 ? btoa(`pos-${offset(o, 30) - 1}`) : undefined,
                    excludeNsfw: o.safesearch ? true : undefined,
                },
            }),
        }),
        response: (r) =>
            (json(r)?.data?.searchResource?.edges || [])
                .map((e: J) => e?.node)
                .filter((p: J) => p?.id)
                .map((p: J) => ({
                    url: `https://500px.com/photo/${p.id}`,
                    title: clean(p.title) || '500px photo',
                    content: clean(p.description),
                    img: p.urls?.size_1024 || p.urls?.size_600,
                    thumb: p.urls?.size_600,
                    w: num(p.width),
                    h: num(p.height),
                    author: p.uploader?.displayName || p.uploader?.username,
                })),
    }),

    // The search resource the site's own grid calls.
    engine({
        id: 'pinterest',
        name: 'Pinterest',
        weight: 0.6,
        cat: 'images',
        maxPage: 1,
        request: (q) => ({
            url: `https://www.pinterest.com/resource/BaseSearchResource/get/?${qs({ source_url: `/search/pins/?q=${encodeURIComponent(q)}`, data: JSON.stringify({ options: { query: q, scope: 'pins', page_size: 25 }, context: {} }) })}`,
            headers: {
                accept: 'application/json',
                'x-requested-with': 'XMLHttpRequest',
                'x-pinterest-pws-handler': 'www/search/[scope].js',
            },
        }),
        response: (r) =>
            (json(r)?.resource_response?.data?.results || [])
                .filter((p: J) => p.images && p.type === 'pin')
                .map((p: J) => {
                    const big = p.images.orig || p.images['736x'],
                        small = p.images['236x'] || p.images['474x'];
                    return {
                        url: `https://www.pinterest.com/pin/${p.id}/`,
                        title: clean(p.grid_title || p.title || p.description || p.auto_alt_text) || 'Pin',
                        content: clean(p.description),
                        img: big?.url,
                        thumb: small?.url,
                        w: num(big?.width),
                        h: num(big?.height),
                        author: typeof p.pinner === 'string' ? p.pinner : p.pinner?.full_name,
                        source: p.link || undefined,
                    };
                }),
    }),

    // The site's WordPress REST API (wp/v2/posts); its html search page answers scripted visitors with 403.
    engine({
        id: 'picjumbo',
        name: 'Picjumbo',
        weight: 0.4,
        cat: 'images',
        request: (q, o) => ({
            url: `https://picjumbo.com/wp-json/wp/v2/posts?${qs({ search: q, page: o.page, per_page: 30, orderby: 'relevance', _fields: 'link,title,jetpack_featured_media_url,yoast_head_json.og_image' })}`,
            headers: { accept: 'application/json' },
        }),
        response: (r) => {
            const d = json(r);
            return (Array.isArray(d) ? d : []).map((p: J) => {
                const og = p.yoast_head_json?.og_image?.[0],
                    src = p.jetpack_featured_media_url || og?.url;
                if (!src) return null;
                return {
                    url: p.link,
                    title: clean(load(`<p>${p.title?.rendered || ''}</p>`)('p').text()) || 'Picjumbo photo',
                    img: og?.url || src,
                    thumb: `https://i0.wp.com/${String(src).replace(/^https?:\/\//, '')}?w=500`,
                    w: num(og?.width),
                    h: num(og?.height),
                };
            });
        },
    }),

    // blocked from here: every flaticon.com page answers 403 to scripted requests
    engine({
        id: 'flaticon',
        name: 'Flaticon',
        weight: 0.4,
        cat: 'images',
        request: (q, o) => ({
            url: `https://www.flaticon.com/search${o.page > 1 ? `/${o.page}` : ''}?${qs({ word: q })}`,
        }),
        response: (r) => {
            const $ = r.$();
            return $('li.icon--item, li.icon--holder')
                .map((_, el) => {
                    const li = $(el),
                        a = li.find('a').first(),
                        img = li.find('img').first(),
                        src = img.attr('data-src') || img.attr('src') || '';
                    return {
                        url: a.attr('href'),
                        title: clean(a.attr('title') || img.attr('alt')),
                        img: src.replace('/128/', '/512/'),
                        thumb: src,
                    };
                })
                .get();
        },
    }),

    // The results page embeds its state (window.__INITIAL_STATE__); the JSON API refuses scripts.
    engine({
        id: 'sogou_images',
        name: 'Sogou Images',
        weight: 0.4,
        cat: 'images',
        langs: ['zh'],
        timeout: 5000,
        request: (q, o) => ({
            url: `https://pic.sogou.com/pics?${qs({ query: q, start: offset(o, 48) || undefined })}`,
        }),
        response: (r) => {
            const t = r.text,
                i = t.indexOf('window.__INITIAL_STATE__');
            if (i < 0) return [];
            const s = jsonAt(t, t.indexOf('{', i));
            return (s?.searchList?.searchList || []).map((p: J) => ({
                url: p.url,
                title: clean(p.title) || clean(p.ch_site_name),
                content: p.ch_site_name,
                img: p.oriPicUrl,
                thumb: p.thumbUrl,
                w: num(p.width),
                h: num(p.height),
            }));
        },
    }),

    // The search API its own page posts to; files live on the site's S3 bucket.
    engine({
        id: 'findthatmeme',
        name: 'FindThatMeme',
        weight: 0.3,
        cat: 'images',
        request: (q, o) => ({
            url: 'https://findthatmeme.com/api/v1/search',
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ search: q, offset: offset(o, 50) }),
        }),
        response: (r) => {
            const base = 'https://s3.thehackerblog.com/findthatmeme/';
            return ((json(r) || []) as J[]).map((m) => {
                const img = m.image_url || (m.image_path ? base + m.image_path : ''),
                    thumb = m.thumbnail_url || (m.thumbnail ? base + m.thumbnail : img);
                return {
                    url: m.source_page_url,
                    title: clean(m.transcription).slice(0, 120) || 'Meme',
                    content: clean(m.transcription),
                    img: m.type === 'VIDEO' ? thumb : img,
                    thumb,
                    date: m.created_at,
                };
            });
        },
    }),

    // Public JSON search; frames at /img/<episode>/<timestamp>.jpg.
    engine({
        id: 'frinkiac',
        name: 'Frinkiac',
        weight: 0.3,
        cat: 'images',
        maxPage: 1,
        request: (q) => ({ url: `https://frinkiac.com/api/search?${qs({ q })}` }),
        response: (r) =>
            ((json(r) || []) as J[]).slice(0, 40).map((f) => ({
                url: `https://frinkiac.com/caption/${f.Episode}/${f.Timestamp}`,
                title: `${f.Episode}${f.Title ? ` · ${f.Title}` : ''}`,
                content: clean(f.Content),
                img: `https://frinkiac.com/img/${f.Episode}/${f.Timestamp}.jpg`,
                thumb: `https://frinkiac.com/img/${f.Episode}/${f.Timestamp}/medium.jpg`,
                w: num(f.VideoWidth),
                h: num(f.VideoHeight),
            })),
    }),

    // blocked from here: i.js answers scripted requests with a JS challenge ({"challenge": ...}).
    // The token (vqd) is read from the search page first, inside request().
    engine({
        id: 'ddg_images',
        name: 'DuckDuckGo Images',
        weight: 0.9,
        cat: 'images',
        timeout: 4000,
        maxPage: 5,
        imgf: ['size', 'color', 'type'],
        request: async (q, o) => {
            const { fetchText } = await import('../../http.js');
            const page = await fetchText(
                `https://duckduckgo.com/?${qs({ q, iax: 'images', ia: 'images' })}`,
                { timeout: 2000 },
            ).catch(() => null);
            const at = page?.text.indexOf('vqd="') ?? -1;
            if (!page || at < 0) return null;
            const vqd = page.text.slice(at + 5, page.text.indexOf('"', at + 5));
            const f = o.img || {},
                color = f.color === 'gray' ? 'Monochrome' : f.color === 'color' ? 'color' : f.color || '';
            const filt = [
                f.size ? `size:${{ s: 'Small', m: 'Medium', l: 'Large' }[f.size]}` : '',
                color ? `color:${color}` : '',
                f.type
                    ? `type:${{ clipart: 'clipart', lineart: 'line', animated: 'gif', face: 'photo' }[f.type] || f.type}`
                    : '',
                '',
                '',
            ].join(',');
            const region =
                o.region ||
                (o.lang && o.lang !== 'all'
                    ? `${o.lang.split('-')[1] || 'us'}-${lang2(o)}`.toLowerCase()
                    : 'wt-wt');
            return {
                url: `https://duckduckgo.com/i.js?${qs({ l: region, o: 'json', q, vqd, f: filt, p: o.safesearch ? 1 : -1, s: offset(o, 100) || undefined })}`,
                headers: { referer: 'https://duckduckgo.com/', accept: 'application/json' },
            };
        },
        response: (r) =>
            (json(r)?.results || []).map((x: J) => ({
                url: x.url,
                title: clean(x.title),
                content: x.source,
                img: x.image,
                thumb: x.thumbnail,
                w: num(x.width),
                h: num(x.height),
            })),
    }),

    // The gallery's own loader (backend/lm2.php) returns XML with an HTML fragment in CDATA.
    engine({
        id: 'www1x',
        name: '1x',
        weight: 0.3,
        cat: 'images',
        maxPage: 1,
        timeout: 6000,
        request: (q) => ({
            url: `https://1x.com/backend/lm2.php?${qs({ style: 'normal', mode: 'search', from: 0, autoload: '', search: q, alreadyloaded: '' })}`,
        }),
        response: (r) => {
            const t = r.text,
                a = t.indexOf('<![CDATA['),
                b = t.indexOf(']]>', a);
            if (a < 0 || b < 0) return [];
            const $ = load(t.slice(a + 9, b));
            return $('div.photos-feed-item[id^="imgcontainer-"]')
                .map((_, el) => {
                    const d = $(el),
                        id = (d.attr('id') || '').slice('imgcontainer-'.length),
                        src = d.find('img.photos-feed-image').attr('src') || '';
                    return {
                        url: `https://1x.com/photo/${id}`,
                        title: clean(d.find('.photos-feed-data-title').first().text()) || '1x photo',
                        img: src,
                        thumb: src.replace('-hd2.', '-sd.'),
                        author: clean(d.find('.photos-feed-data-name a').first().text()),
                    };
                })
                .get();
        },
    }),

    // Google Fonts' icon metadata (names, tags, categories, versions); matched here.
    engine({
        id: 'material_icons',
        name: 'Material Icons',
        weight: 0.3,
        cat: 'images',
        maxPage: 1,
        request: () => ({ url: 'https://fonts.google.com/metadata/icons', maxBytes: 4 * 1024 * 1024 }),
        response: (r) => {
            const t = r.text,
                i = t.indexOf('{');
            if (i < 0) return [];
            let j: J;
            try {
                j = JSON.parse(t.slice(i));
            } catch {
                return [];
            }
            const ws = words(r.reqQuery.replace(/[\s-]+/g, ' '));
            return ((j.icons || []) as J[])
                .filter((x) =>
                    matchAll(
                        ws,
                        `${x.name.replace(/_/g, ' ')} ${(x.tags || []).join(' ')} ${(x.categories || []).join(' ')}`.toLowerCase(),
                    ),
                )
                .sort((a, b) => (b.popularity || 0) - (a.popularity || 0))
                .slice(0, 60)
                .map((x) => {
                    const src = `https://fonts.gstatic.com/s/i/materialicons/${x.name}/v${x.version}/24px.svg`;
                    return {
                        url: `https://fonts.google.com/icons?selected=Material+Icons:${x.name}`,
                        title: x.name,
                        content: (x.categories || []).join(', '),
                        img: src,
                        thumb: src,
                        w: 24,
                        h: 24,
                    };
                });
        },
    }),

    // The icon index of the selfh.st icons repository.
    engine({
        id: 'selfhst',
        name: 'selfh.st icons',
        weight: 0.3,
        cat: 'images',
        maxPage: 1,
        request: () => ({ url: `${JSDELIVR}/gh/selfhst/icons/index.json` }),
        response: (r) => {
            const ws = words(r.reqQuery);
            return ((json(r) || []) as J[])
                .filter((x) =>
                    matchAll(
                        ws,
                        `${x.Name} ${x.Reference} ${x.Category || ''} ${x.Tags || ''}`.toLowerCase(),
                    ),
                )
                .slice(0, 60)
                .map((x) => {
                    const src =
                        x.SVG === 'Yes'
                            ? `${JSDELIVR}/gh/selfhst/icons/svg/${x.Reference}.svg`
                            : `${JSDELIVR}/gh/selfhst/icons/png/${x.Reference}.png`;
                    return {
                        url: `https://selfh.st/icons/#${x.Reference}`,
                        title: x.Name,
                        content: x.Category,
                        img: src,
                        thumb: src,
                    };
                });
        },
    }),

    // Burst search page: .photo-tile cards with a data-srcset of widths.
    engine({
        id: 'shopify_stock',
        name: 'Burst (Shopify)',
        weight: 0.4,
        cat: 'images',
        request: (q, o) => ({
            url: `https://www.shopify.com/stock-photos/photos/search?${qs({ q, page: o.page > 1 ? o.page : undefined })}`,
        }),
        response: (r) => {
            const $ = r.$();
            return $('.photo-tile')
                .map((_, el) => {
                    const t = $(el),
                        a = t.find('a.photo-tile__image-wrapper'),
                        img = t.find('img.photo-card__image');
                    const set = (img.attr('data-srcset') || '')
                        .split(',')
                        .map((s) => s.trim().split(/\s+/)[0])
                        .filter(Boolean);
                    return {
                        url: abs(a.attr('href'), 'https://www.shopify.com/'),
                        title: clean(t.find('.photo-tile__title').text() || img.attr('data-photo-title')),
                        img: img.attr('src'),
                        thumb: set[0] || img.attr('src'),
                    };
                })
                .get();
        },
    }),
];
