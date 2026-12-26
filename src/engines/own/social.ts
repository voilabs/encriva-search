// Social engines: the Mastodon search API, Tootfinder's REST endpoint and Boardreader's forum search.
import { clean, engine, qs, type CatalogEngine } from './kit.js';

const strip = (s: unknown) =>
    clean(
        String(s ?? '')
            .replace(/<[^>]+>/g, ' ')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'"),
    );
const MASTODON = 'https://mastodon.social';

/** Boardreader marks the matched words as [Keyword]…[/Keyword]. */
const unmark = (s: unknown) => strip(String(s ?? '').replace(/\[\/?Keyword\]/g, ''));
// Boardreader's language filter takes English names.
const BR_LANGS: Record<string, string> = {
    en: 'English',
    de: 'German',
    fr: 'French',
    es: 'Spanish',
    it: 'Italian',
    pt: 'Portuguese',
    ru: 'Russian',
    tr: 'Turkish',
    nl: 'Dutch',
    pl: 'Polish',
    ja: 'Japanese',
    zh: 'Chinese',
    ko: 'Korean',
    ar: 'Arabic',
    sv: 'Swedish',
    uk: 'Ukrainian',
};
const lang2name = (l: string) => (l && l !== 'all' ? BR_LANGS[l.split('-')[0]!.toLowerCase()] : undefined);
// The session id boardreader.com's pages set in localStorage (currentSessionId); read again after 30 minutes.
let brSid = { id: '', at: 0 };
let brLoad: Promise<string> | null = null;
async function brSession() {
    if (brSid.id && Date.now() - brSid.at < 30 * 60e3) return brSid.id;
    if (!brSid.id && brSid.at && Date.now() - brSid.at < 60e3) return '';
    brLoad ??= (async () => {
        try {
            const { fetchText } = await import('../../http.js');
            const r = await fetchText('https://boardreader.com/', { timeout: 2500 });
            const m = /localStorage\.setItem\('currentSessionId', '([\w.]+)'\)/.exec(r.text);
            brSid = { id: m ? m[1]! : '', at: Date.now() };
        } catch {
            brSid = { id: '', at: Date.now() };
        }
        brLoad = null;
        return brSid.id;
    })();
    return brLoad;
}

export const SOCIAL: CatalogEngine[] = [
    engine({
        id: 'mastodon',
        name: 'Mastodon (kişiler)',
        weight: 0.4,
        cat: 'social',
        maxPage: 1,
        request: (q) => ({
            url: `${MASTODON}/api/v2/search?${qs({ q, type: 'accounts', limit: 40, resolve: false })}`,
        }),
        response: (r) =>
            (r.json().accounts || []).map((a: any) => ({
                url: a.url,
                title: `${clean(a.display_name) || a.username} (@${a.acct})`,
                content: [
                    strip(a.note).slice(0, 300),
                    a.followers_count != null ? `${a.followers_count} followers` : '',
                ]
                    .filter(Boolean)
                    .join(' · '),
                thumb: a.avatar_static || a.avatar,
            })),
    }),
    engine({
        id: 'mastodon_tags',
        name: 'Mastodon (etiketler)',
        weight: 0.5,
        cat: 'social',
        maxPage: 1,
        // Hashtags federate, so any large instance knows them; mas.to answers this search in about 0.5 s where
        // mastodon.social took 1.5 to 4 s.
        request: (q) => ({
            url: `https://mas.to/api/v2/search?${qs({ q: q.replace(/^#/, ''), type: 'hashtags', limit: 40 })}`,
            headers: { accept: 'application/json' },
        }),
        response: (r) =>
            (r.json().hashtags || []).map((h: any) => {
                const week = (h.history || []).reduce((n: number, d: any) => n + (+d.uses || 0), 0);
                const people = (h.history || []).reduce((n: number, d: any) => n + (+d.accounts || 0), 0);
                return {
                    url: h.url,
                    title: `#${h.name}`,
                    content: `${week} posts by ${people} people in the last week`,
                };
            }),
    }),
    // The endpoint prints PHP warnings ahead of its JSON, so the array is cut out of the text.
    engine({
        id: 'tootfinder',
        name: 'Tootfinder',
        weight: 0.6,
        cat: 'social',
        maxPage: 1,
        request: (q) => ({ url: `https://www.tootfinder.ch/rest/api/search/${encodeURIComponent(q)}` }),
        response: (r) => {
            const i = r.text.indexOf('[{');
            if (i < 0) return [];
            let list: any[];
            try {
                list = JSON.parse(r.text.slice(i));
            } catch {
                return [];
            }
            return list.map((s) => {
                const text = strip(s.content || s.spoiler);
                const who = clean(s.account?.display_name) || s.account?.acct || '';
                return {
                    url: s.url || s.uri,
                    title: who ? `${who}: ${text.slice(0, 80)}` : text.slice(0, 90),
                    content: text.slice(0, 400),
                    thumb: s.media_attachments?.[0]?.preview_url,
                    publishedDate: s.created_at,
                };
            });
        },
    }),
    // The JSON endpoint (return.php) boardreader.com's search page calls. It answers 204 without the
    // session id that every page of the site hands its visitors inline; that id is read once and kept.
    engine({
        id: 'boardreader',
        name: 'Boardreader',
        weight: 0.4,
        cat: 'social',
        request: async (q, o) => {
            const sid = await brSession();
            if (!sid) return null;
            return {
                url: `https://boardreader.com/return.php?${qs({ query: q, page: o.page > 1 ? o.page : undefined, limit: 20, language: lang2name(o.lang), session_id: sid })}`,
                headers: {
                    Referer: `https://boardreader.com/s/${encodeURIComponent(q)}.html`,
                    Accept: 'application/json, text/plain, */*',
                },
            };
        },
        response: (r) => {
            if (r.status === 204 || !r.text) {
                brSid = { id: '', at: 0 };
                return [];
            }
            let j: any;
            try {
                j = r.json();
            } catch {
                return [];
            }
            return (j?.SearchResults || []).map((x: any) => ({
                url: String(x.UrlWithAnchor || x.Url || '')
                    .replace(/&amp;/g, '&')
                    .replace(/#$/, ''),
                title: unmark(x.Subject || x.ThreadTitle),
                content: [unmark(x.Text).slice(0, 400), clean(x.SiteTitle || x.Domain)]
                    .filter(Boolean)
                    .join(' · '),
                author: clean(x.Author) || undefined,
                publishedDate: x.Published,
            }));
        },
    }),
];
