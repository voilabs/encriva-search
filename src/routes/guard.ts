// Privacy headers, rate limits and error replies for every route.
import { Elysia } from 'elysia';
import { createHmac, randomBytes } from 'node:crypto';
import { SEC } from './shared.js';
import { errorPage } from './web.js';
import { fromOnion, onionHost } from '../onion.js';
import { hostAllowed } from '../site.js';

// ---------- tiny in-memory rate limiter (memory only, never logged, never the IP itself) ----------
const RATE = Number(process.env.RATE_LIMIT) || 300; // requests / minute / visitor: one search page makes several (page, stream, health, wiki, cards)
const SUGGEST_RATE = RATE * 5; // autocomplete fires per keystroke
const ASSET_RATE = RATE * 20; // one page asks for many thumbnails and tiles
// Everyone coming through the onion address shares Tor's IP, so they share one larger allowance.
const ONION_RATE = Number(process.env.ONION_RATE_LIMIT) || RATE * 20;

// Counters are kept under an HMAC of the IP, never the IP. The key is random, lives only in memory and
// is thrown away with the counters every minute: once a minute is over, not even a dump of this
// process can tell which IPs were counted in it (an IPv4 HMAC could only be reversed with its key).
let key = randomBytes(32),
    hits = new Map<string, number>();
setInterval(() => {
    key = randomBytes(32);
    hits = new Map();
}, 60_000).unref();
const tag = (ip: string) => createHmac('sha256', key).update(ip).digest('base64url').slice(0, 22);
function limited(bucket: string, ip: string, max = RATE) {
    const k = bucket + tag(ip);
    const n = (hits.get(k) ?? 0) + 1;
    hits.set(k, n);
    return n > max;
}

// Only trust X-Forwarded-For when the direct peer is a proxy we configured (TRUSTED_PROXIES,
// comma-separated IPs). Otherwise the socket address is used, so clients can't spoof it.
const TRUSTED = new Set(
    (process.env.TRUSTED_PROXIES || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
);
function clientIp(request: Request, peer: string) {
    if (!TRUSTED.has(peer)) return peer;
    const hops = (request.headers.get('x-forwarded-for') || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    // Walk from the right, skipping our own proxies; the first untrusted hop is the client.
    for (let i = hops.length - 1; i >= 0; i--) if (!TRUSTED.has(hops[i]!)) return hops[i]!;
    return peer;
}

const ASSETS = /^\/(img|img\/full|favicon|sv\/a)$|^\/(tile|vt|vp|glyphs)\//;
const counted = (path: string) =>
    (path.startsWith('/api/') && path !== '/api/config') ||
    path === '/search' ||
    path === '/spyview' ||
    path.startsWith('/spyview/') ||
    path === '/live/ws';

export const guard = new Elysia({ name: 'ose-guard' })
    .onRequest(async ({ request, set, server }) => {
        Object.assign(set.headers, SEC);
        const url = new URL(request.url),
            path = url.pathname;
        const peer = server?.requestIP(request)?.address ?? 'unknown';
        const onion = fromOnion(peer);
        // APP_URL: any other host (the bare IP, another domain pointed here) is turned away before anything else.
        const host = TRUSTED.has(peer)
            ? (request.headers.get('x-forwarded-host')?.split(',')[0] ?? request.headers.get('host'))
            : request.headers.get('host');
        if (!hostAllowed(host, peer, onion))
            return new Response('misdirected request', {
                status: 421,
                headers: { ...SEC, connection: 'close' },
            });
        // Tor Browser offers the onion address to visitors of the HTTPS site (it reads this header only over HTTPS).
        const addr = !onion && onionHost();
        if (addr) set.headers['onion-location'] = `http://${addr}${path}${url.search}`;
        const asset = ASSETS.test(path);
        if (!asset && !counted(path)) return;
        const ip = onion ? 'onion' : clientIp(request, peer);
        const suggest = !asset && path.startsWith('/api/suggest');
        const max = (asset ? ASSET_RATE : suggest ? SUGGEST_RATE : RATE) * (onion ? ONION_RATE / RATE : 1);
        if (limited(asset ? 'i:' : suggest ? 's:' : '', ip, max)) {
            // A page load (/search, /spyview) gets our own page with a countdown; API calls keep the short reply.
            const page = await errorPage(request, 429, { 'retry-after': '60' });
            if (page) return page;
            set.status = 429;
            set.headers['retry-after'] = '60';
            return 'too many requests';
        }
    })
    .onError({ as: 'global' }, async ({ code, set, request }) => {
        if (code === 'VALIDATION') {
            set.status = 400;
            return { error: 'invalid parameters' };
        }
        if (code === 'NOT_FOUND') return (await errorPage(request, 404)) ?? ((set.status = 404), 'not found');
        const page = await errorPage(request, 500);
        if (page) return page;
        set.status = 500;
        return { error: 'internal error' };
    });
