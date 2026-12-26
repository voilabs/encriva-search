// Small web and reference engines: Marginalia's public API, Jisho's word API and Chefkoch's recipe search.
import { clean, engine, offset, qs, type CatalogEngine } from './kit.js';

export const WEB: CatalogEngine[] = [
    // Marginalia documents "public" as the shared key anyone may use; it is rate limited across all its users
    // (429 "Daily Limit Exceeded" once the day's share is gone). A free own key goes in MARGINALIA_KEY.
    engine({
        id: 'marginalia',
        name: 'Marginalia',
        weight: 0.5,
        cat: 'web',
        request: (q, o) => ({
            url: `https://api2.marginalia-search.com/search?${qs({ query: q, count: 20, page: o.page > 1 ? o.page : undefined })}`,
            headers: { 'API-Key': process.env.MARGINALIA_KEY || 'public', accept: 'application/json' },
        }),
        response: (r) => {
            if (r.status !== 200 || !r.text.startsWith('{')) return [];
            return (r.json().results || []).map((x: any) => ({
                url: x.url,
                title: clean(x.title) || x.url,
                content: clean(x.description),
            }));
        },
    }),
    engine({
        id: 'jisho',
        name: 'Jisho',
        weight: 0.5,
        cat: 'web',
        langs: ['ja'],
        maxPage: 1,
        request: (q) => ({ url: `https://jisho.org/api/v1/search/words?${qs({ keyword: q })}` }),
        response: (r) =>
            (r.json().data || []).map((w: any) => {
                const ja = w.japanese?.[0] || {},
                    word = ja.word || ja.reading || w.slug;
                const senses = (w.senses || [])
                    .slice(0, 3)
                    .map(
                        (s: any, i: number) =>
                            `${i + 1}. ${(s.english_definitions || []).join(', ')}${s.parts_of_speech?.length ? ` (${s.parts_of_speech.join(', ')})` : ''}`,
                    );
                return {
                    url: `https://jisho.org/word/${encodeURIComponent(w.slug)}`,
                    title: ja.word && ja.reading ? `${word} 【${ja.reading}】` : word,
                    content: [senses.join(' '), w.is_common ? 'common' : '', (w.jlpt || []).join(' ')]
                        .filter(Boolean)
                        .join(' · '),
                };
            }),
    }),
    // blocked for Bun: api.chefkoch.de answers curl with the same headers but sends 403 to Bun's TLS client
    // on every host (www, api, rss), so it would only work by imitating another TLS fingerprint.
    engine({
        id: 'chefkoch',
        name: 'Chefkoch',
        weight: 0.4,
        cat: 'web',
        langs: ['de'],
        request: (q, o) => ({
            url: `https://api.chefkoch.de/v2/search-gateway/recipes?${qs({ query: q, limit: 20, offset: offset(o, 20) })}`,
        }),
        response: (r) =>
            (r.status === 200 ? r.json().results || [] : []).map((x: any) => {
                const p = x.recipe || x;
                return {
                    url: p.siteUrl || (p.id ? `https://www.chefkoch.de/rezepte/${p.id}` : ''),
                    title: clean(p.title),
                    content: [
                        clean(p.subtitle),
                        p.rating?.rating ? `${(+p.rating.rating).toFixed(1)}★ (${p.rating.numVotes})` : '',
                        p.totalTime || p.preparationTime ? `${p.totalTime || p.preparationTime} min` : '',
                    ]
                        .filter(Boolean)
                        .join(' · '),
                    thumb: p.previewImageUrlTemplate
                        ? String(p.previewImageUrlTemplate).replace('<format>', 'crop-240x300')
                        : undefined,
                };
            }),
    }),
];
