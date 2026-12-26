// Small things the app asks for around a search: instant answers, suggestions, bangs, settings.
import { Elysia, t } from 'elysia';
import { withTor } from '../http.js';
import { bangList } from '../bangs.js';
import { answer, wikiPage, suggestCard } from '../answers.js';
import { suggestions } from '../suggest.js';
import { trends } from '../trends.js';
import { publicConfig } from '../config.js';
import { BUILD, onionHost } from '../onion.js';
import {
    LangCode,
    TorFlag,
    lockedOff,
    lockedText,
    suggestSource,
    torBlocked,
    torThumb,
    torWanted,
    viaTor,
} from './shared.js';

const card = async (q: string, lang: string | undefined, tor: unknown) =>
    (torBlocked(tor)
        ? null
        : torThumb(await viaTor(tor, () => suggestCard(q, lang)).catch(() => null), tor)) ?? { none: true };

export const infoRoutes = new Elysia({ name: 'ose-info' })
    .get('/api/config', () => publicConfig())
    // What a visitor can check about this server (the privacy page shows it): its code and onion address.
    .get('/api/about', () => ({ ...BUILD, onion: onionHost() }))
    .get('/api/bangs', () => (lockedOff('bangs') ? [] : bangList()))
    .get(
        '/api/wiki',
        async ({ query }) =>
            (torBlocked(query.t)
                ? null
                : torThumb(await viaTor(query.t, () => wikiPage(query.u)).catch(() => null), query.t)) ?? {
                none: true,
            },
        { query: t.Object({ u: t.String({ maxLength: 500 }), t: TorFlag() }) },
    )
    .post(
        '/api/answer',
        ({ body }) =>
            lockedOff('instant') || torBlocked(body.tor)
                ? {}
                : viaTor(body.tor, () => answer(body.q))
                      .then((a) => torThumb(a, body.tor) ?? {})
                      .catch(() => ({})),
        { body: t.Object({ q: t.String({ maxLength: 200 }), tor: t.Optional(t.Boolean()) }) },
    )

    // Exact-match info card under the suggestions (Wikipedia, fetched by us; thumbnail proxied).
    // GET for old pages; the app POSTs it when the user's queries are encrypted, so the words stay out of URLs and access logs.
    .get('/api/suggest/card', ({ query }) => card(query.q, query.lang, query.t), {
        query: t.Object({ q: t.String({ maxLength: 80 }), lang: t.Optional(LangCode()), t: TorFlag() }),
    })
    .post('/api/suggest/card', ({ body }) => card(body.q, body.lang, body.tor), {
        body: t.Object({
            q: t.String({ maxLength: 80 }),
            lang: t.Optional(LangCode()),
            tor: t.Optional(t.Boolean()),
        }),
    })
    // Popular searches of the country, for the box before anything is typed.
    .get(
        '/api/suggest/trends',
        ({ query }) => {
            if (lockedOff('trends') || torBlocked(query.t)) return [];
            const tor = torWanted(query.t);
            return withTor(tor, () => trends(lockedText('lang') ?? query.lang ?? 'tr-TR', tor));
        },
        { query: t.Object({ lang: t.Optional(LangCode()), t: TorFlag() }) },
    )
    // Autocomplete: proxied so the browser never talks to the suggestion provider.
    .post(
        '/api/suggest',
        async ({ body }) => {
            const q = body.q.toWellFormed().trim();
            if (q.length < 2 || lockedOff('autocomplete') || torBlocked(body.tor)) return [];
            const tor = torWanted(body.tor);
            return withTor(tor, () =>
                suggestions(q, lockedText('lang') ?? body.lang ?? 'tr-TR', tor, suggestSource(body.src)),
            ).catch(() => []);
        },
        {
            body: t.Object({
                q: t.String({ maxLength: 120 }),
                lang: t.Optional(LangCode()),
                src: t.Optional(t.String({ pattern: '^[a-z0-9]{0,20}$' })),
                tor: t.Optional(t.Boolean()),
            }),
        },
    );
