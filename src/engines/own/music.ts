// Music and podcast engines, each written against the site's own public API or pages.
import { abs, clean, duration, engine, lang2, offset, qs, type CatalogEngine } from './kit.js';

const strip = (s: unknown) => clean(String(s ?? '').replace(/<[^>]+>/g, ' '));
const join = (...p: unknown[]) => p.map(clean).filter(Boolean).join(' · ');

// The client id soundcloud.com's web app uses, read from the last of the scripts its home page loads.
let scId = { id: '', at: 0 };
let scLoad: Promise<string> | null = null;
async function scClientId() {
    if (scId.id && Date.now() - scId.at < 6 * 3600e3) return scId.id;
    if (!scId.id && Date.now() - scId.at < 60e3) return ''; // a failed read is retried after a minute
    scLoad ??= (async () => {
        try {
            const { fetchText } = await import('../../http.js');
            const home = await fetchText('https://soundcloud.com/', { timeout: 2500 });
            const js = [
                ...home.text.matchAll(
                    /<script crossorigin src="(https:\/\/a-v2\.sndcdn\.com\/assets\/[^"]+\.js)"/g,
                ),
            ].map((m) => m[1]!);
            let id = '';
            for (const u of js.reverse()) {
                const r = await fetchText(u, { timeout: 4000, maxBytes: 8 * 1024 * 1024 }).catch(() => null);
                const m = r && /client_id:"([A-Za-z0-9]{20,40})"/.exec(r.text);
                if (m) {
                    id = m[1]!;
                    break;
                }
            }
            scId = { id, at: Date.now() };
        } catch {
            scId = { id: '', at: Date.now() };
        }
        scLoad = null;
        return scId.id;
    })();
    return scLoad;
}

export const MUSIC: CatalogEngine[] = [
    // SoundCloud's v2 API (the one soundcloud.com itself calls) wants a client id. SOUNDCLOUD_CLIENT_ID is used
    // when set; otherwise the public id the site's own web app ships in its scripts is read (and kept six hours).
    engine({
        id: 'soundcloud',
        name: 'SoundCloud',
        weight: 1,
        cat: 'music',
        request: async (q, o) => {
            const id = process.env.SOUNDCLOUD_CLIENT_ID || (await scClientId());
            if (!id) return null;
            return {
                url: `https://api-v2.soundcloud.com/search/tracks?${qs({ q, client_id: id, limit: 20, offset: offset(o, 20), app_locale: lang2(o) || 'en' })}`,
                headers: {
                    accept: 'application/json',
                    Origin: 'https://soundcloud.com',
                    Referer: 'https://soundcloud.com/',
                },
            };
        },
        response: (r) => {
            if (r.status === 401 || r.status === 403) scId = { id: '', at: 0 };
            let j: any;
            try {
                j = r.json();
            } catch {
                return [];
            }
            return (j?.collection || []).map((t: any) => ({
                url: t.permalink_url,
                title: t.title,
                content: join(t.user?.username, t.genre),
                thumb: t.artwork_url || t.user?.avatar_url,
                length: duration((t.full_duration || t.duration) / 1000),
            }));
        },
    }),
    engine({
        id: 'deezer',
        name: 'Deezer',
        weight: 0.9,
        cat: 'music',
        request: (q, o) => ({
            url: `https://api.deezer.com/search?${qs({ q, index: offset(o, 20), limit: 20 })}`,
        }),
        response: (r) =>
            (r.json().data || []).map((t: any) => ({
                url: t.link,
                title: t.title,
                content: join(t.artist?.name, t.album?.title),
                thumb: t.album?.cover_medium,
                length: duration(t.duration),
            })),
    }),
    engine({
        id: 'mixcloud',
        name: 'Mixcloud',
        weight: 0.6,
        cat: 'music',
        request: (q, o) => ({
            url: `https://api.mixcloud.com/search/?${qs({ q, type: 'cloudcast', limit: 20, offset: offset(o, 20) })}`,
        }),
        response: (r) =>
            (r.json().data || []).map((c: any) => ({
                url: c.url,
                title: c.name,
                content: join(
                    c.user?.name,
                    (c.tags || [])
                        .map((t: any) => t.name)
                        .slice(0, 3)
                        .join(', '),
                ),
                thumb: c.pictures?.medium || c.pictures?.thumbnail,
                length: duration(c.audio_length),
            })),
    }),
    engine({
        id: 'radiobrowser',
        name: 'Radio Browser',
        weight: 0.5,
        cat: 'music',
        request: (q, o) => ({
            url: `https://de1.api.radio-browser.info/json/stations/search?${qs({ name: q, limit: 20, offset: offset(o, 20), hidebroken: true, order: 'votes', reverse: true })}`,
        }),
        response: (r) =>
            (r.json() || []).map((s: any) => ({
                url: /^https?:/.test(s.homepage || '') ? s.homepage : s.url_resolved || s.url,
                title: clean(s.name),
                content: join(
                    s.country,
                    s.language,
                    String(s.tags || '')
                        .split(',')
                        .slice(0, 4)
                        .join(', '),
                    s.codec && s.bitrate ? `${s.codec} ${s.bitrate} kbps` : s.codec,
                ),
                thumb: /^https?:/.test(s.favicon || '') ? s.favicon : undefined,
            })),
    }),
    engine({
        id: 'genius',
        name: 'Genius',
        weight: 0.8,
        cat: 'music',
        request: (q, o) => ({
            url: `https://genius.com/api/search/song?${qs({ q, page: Math.max(1, o.page), per_page: 20 })}`,
        }),
        response: (r) =>
            (r.json().response?.sections || [])
                .flatMap((s: any) => s.hits || [])
                .map((h: any) => h.result)
                .filter(Boolean)
                .map((s: any) => ({
                    url: s.url,
                    title: s.full_title || s.title,
                    content: join(s.artist_names, s.release_date_for_display),
                    thumb: s.song_art_image_thumbnail_url || s.header_image_thumbnail_url,
                })),
    }),
    // The search page sits behind a bot check; the site's own search box uses this autocomplete endpoint.
    engine({
        id: 'bandcamp',
        name: 'Bandcamp',
        weight: 0.7,
        cat: 'music',
        maxPage: 1,
        request: (q) => ({
            url: 'https://bandcamp.com/api/bcsearch_public_api/1/autocomplete_elastic',
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ search_text: q, search_filter: '', full_page: false, fan_id: null }),
        }),
        response: (r) =>
            (r.json().auto?.results || []).map((x: any) => {
                const kind = (
                    { b: x.is_label ? 'Label' : 'Artist', a: 'Album', t: 'Track' } as Record<string, string>
                )[x.type];
                if (!kind) return null;
                return {
                    url: x.item_url_path || x.item_url_root,
                    title: x.name,
                    content: join(
                        kind,
                        x.band_name,
                        x.album_name,
                        x.location,
                        x.genre_name || (x.tag_names || []).join(', '),
                    ),
                    thumb: x.img,
                };
            }),
    }),
    engine({
        id: 'fyyd',
        name: 'fyyd',
        weight: 0.4,
        cat: 'music',
        timeout: 4000,
        request: (q, o) => ({
            url: `https://api.fyyd.de/0.2/search/podcast?${qs({ title: q, term: q, count: 10, page: Math.max(1, o.page) - 1 })}`,
        }),
        response: (r) =>
            (r.json().data || []).map((p: any) => ({
                url: p.htmlURL || (p.slug ? `https://fyyd.de/podcast/${p.slug}` : ''),
                title: p.title,
                content: strip(p.subtitle || p.description).slice(0, 300),
                thumb: p.smallImageURL || p.imgURL,
            })),
    }),
    // The search page carries its results as JSON inside the page; podcast pages live at /podcasts/<slug>-<id>.
    engine({
        id: 'podchaser',
        name: 'Podchaser',
        weight: 0.4,
        cat: 'music',
        maxPage: 1,
        request: (q) => ({ url: `https://www.podchaser.com/search/podcasts/q/${encodeURIComponent(q)}` }),
        response: (r) => {
            const t = r.text.replace(/\\u002F/g, '/').replace(/\\"/g, '"');
            const out = [],
                seen = new Set<string>();
            for (const m of t.matchAll(
                /\{"id":(\d+),"title":"((?:[^"\\]|\\.)*)","image_url":"([^"]*)"(?:,"language":"[^"]*")?,"slug":"([^"]+)"/g,
            )) {
                if (seen.has(m[1]!)) continue;
                seen.add(m[1]!);
                out.push({
                    url: `https://www.podchaser.com/podcasts/${m[4]}-${m[1]}`,
                    title: clean(m[2]),
                    content: 'Podcast',
                    thumb: m[3] || undefined,
                });
            }
            return out;
        },
    }),
    // blocked from here: api.music.yandex.net answers 451 (Unavailable For Legal Reasons) outside its markets.
    engine({
        id: 'yandex_music',
        name: 'Yandex Music',
        weight: 0.4,
        cat: 'music',
        request: (q, o) => ({
            url: `https://api.music.yandex.net/search?${qs({ text: q, type: 'track', page: Math.max(1, o.page) - 1, 'page-size': 20 })}`,
            headers: { 'Accept-Language': lang2(o) || 'en' },
        }),
        response: (r) =>
            (r.json().result?.tracks?.results || []).map((t: any) => {
                const alb = t.albums?.[0];
                return {
                    url: alb
                        ? `https://music.yandex.ru/album/${alb.id}/track/${t.id}`
                        : `https://music.yandex.ru/track/${t.id}`,
                    title: t.title,
                    content: join((t.artists || []).map((a: any) => a.name).join(', '), alb?.title),
                    thumb: t.coverUri
                        ? abs(
                              `https://${String(t.coverUri).replace('%%', '200x200')}`,
                              'https://music.yandex.ru',
                          )
                        : undefined,
                    length: duration(t.durationMs / 1000),
                };
            }),
    }),
];
