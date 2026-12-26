// SpyView: a result page through Tor, rewritten so it can't run code or load anything from the site;
// its reader mode; and the live mode, where the page runs in the render container and the user gets frames.
import { Elysia, t } from 'elysia';
import {
    servePage,
    serveAsset,
    PAGE_HEADERS,
    modeOff,
    staleLink,
    unseal,
    entryUrl,
    checkTarget,
    seal,
} from '../spyview.js';
import { SV_LANGS } from '../spyview-i18n.js';
import { livePage, liveWs, LIVE_HEADERS } from '../live.js';
import { SPY, modePath } from '../spymodes.js';

const svLang = (l: unknown) => (SV_LANGS.includes(String(l)) ? String(l) : 'tr');
/** Sends the browser on to another SpyView address, leaving nothing behind. */
const moveTo = (location: string) =>
    new Response(null, {
        status: 303,
        headers: { location, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' },
    });
const page = (html: string, status: number) => new Response(html, { status, headers: PAGE_HEADERS });
const Tok = () => t.Object({ tok: t.String({ maxLength: 6000 }) });
const Lang = () => t.Optional(t.String({ maxLength: 5 }));

export const spyRoutes = new Elysia({ name: 'ose-spy' })
    // Entry: ?u= (base64url from the app, or a plain URL) is sealed and redirected to /spyview/<token>,
    // so the address bar and history never show the target in clear text.
    .get(
        '/spyview',
        async ({ query }) => {
            const lang = svLang(query.l);
            let url = '';
            try {
                url = await checkTarget(entryUrl(query.u));
            } catch {}
            const mode = SPY.pick(query.m === 'live' ? 'live' : query.r === '1' ? 'reader' : 'private');
            if (!mode) return page(modeOff(lang), 403);
            if (url) return moveTo(modePath(seal(url), lang, mode));
            const r = await servePage('', lang);
            return page(r.html, r.status);
        },
        {
            query: t.Object({
                u: t.Optional(t.String({ maxLength: 6000 })),
                l: Lang(),
                m: t.Optional(t.String({ maxLength: 4 })),
                r: t.Optional(t.String({ maxLength: 1 })),
            }),
        },
    )
    .get(
        '/spyview/:tok',
        async ({ params, query, set }) => {
            const lang = svLang(query.l);
            const want = query.r === '1' ? 'reader' : 'private',
                mode = SPY.pick(want);
            if (mode && mode !== want) return moveTo(modePath(params.tok, lang, mode));
            // Our own page's headers replace the app's CSP: no script source, sandboxed.
            Object.assign(set.headers, PAGE_HEADERS);
            if (!mode) return page(modeOff(lang), 403);
            const target = unseal(params.tok);
            if (!target) return page(staleLink(lang), 410);
            const r = await servePage(target, lang, mode === 'reader' ? 'reader' : 'full');
            set.status = r.status;
            return page(r.html, r.status);
        },
        { params: Tok(), query: t.Object({ l: Lang(), r: t.Optional(t.String({ maxLength: 1 })) }) },
    )
    // Live SpyView (src/live.ts).
    .get(
        '/spyview/live/:tok',
        ({ params, query }) => {
            const lang = svLang(query.l);
            const mode = SPY.pick('live');
            if (!mode) return page(modeOff(lang), 403);
            if (mode !== 'live') return moveTo(modePath(params.tok, lang, mode));
            if (!unseal(params.tok)) return page(staleLink(lang), 410);
            const html = livePage(params.tok, lang);
            return new Response(html ?? 'Not available', {
                status: html ? 200 : 404,
                headers: html ? LIVE_HEADERS : { 'content-type': 'text/plain' },
            });
        },
        { params: Tok(), query: t.Object({ l: Lang() }) },
    )
    .ws('/live/ws', liveWs)
    // The page's images, styles and fonts, signed so this is not an open proxy.
    .get('/sv/a', ({ query }) => serveAsset(query.u, query.s), {
        query: t.Object({ u: t.String({ maxLength: 6000 }), s: t.String({ maxLength: 40 }) }),
    });
