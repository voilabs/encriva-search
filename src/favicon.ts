// Same-origin favicon proxy: the browser asks us for /favicon?h=example.com and never talks to
// the result's site itself, so that site learns nothing about who searched. Only public https
// hostnames are fetched (no IP literals, ports or local names), redirects are followed by hand
// and re-checked, responses are size-capped, and results (including misses) are cached.
import { DEFAULT_PROXY, TOR_PROXY } from './http.js';
import { assertPublicUrl, pinTo } from './netguard.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0';
const MAX_ICON = 200 * 1024,
    MAX_HTML = 256 * 1024,
    MAX_ENTRIES = 3000,
    MAX_CONC = 16;
const TTL = 7 * 86400_000,
    MISS_TTL = 6 * 3600_000;
type Icon = { buf: Uint8Array; type: string };
const cache = new Map<string, { r: Icon | null; at: number }>(),
    inflight = new Map<string, Promise<Icon | null>>();
let active = 0;

export const validHost = (h: unknown): h is string =>
    typeof h === 'string' &&
    h.length <= 253 &&
    /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/i.test(h) &&
    !/(^|\.)(localhost|local|internal|lan|home|corp|onion)$/i.test(h);
const safeUrl = (u: string) => {
    try {
        const x = new URL(u);
        return x.protocol === 'https:' && !x.port && validHost(x.hostname) ? x : null;
    } catch {
        return null;
    }
};

// part: a page over the limit is cut, not refused (its <head> comes first).
async function get(
    url: string,
    max: number,
    proxy: string | undefined,
    part = false,
): Promise<(Icon & { url: string }) | null> {
    let u = safeUrl(url);
    for (let hop = 0; u && hop < 3; hop++) {
        // The name must also resolve to public addresses (checked per hop; Tor resolves at the exit).
        const p = pinTo(u, await assertPublicUrl(u, { httpsOnly: true, resolve: !proxy }));
        const res = await fetch(p.url, {
            redirect: 'manual',
            ...(proxy && { proxy }),
            ...(p.tls && { tls: p.tls }),
            headers: { 'user-agent': UA, accept: '*/*', ...p.headers },
            signal: AbortSignal.timeout(2500),
        });
        if (res.status >= 300 && res.status < 400) {
            u = safeUrl(new URL(res.headers.get('location') || '', u).href);
            continue;
        }
        if (!res.ok || (!part && Number(res.headers.get('content-length') || 0) > max)) return null;
        const chunks: Uint8Array[] = [];
        let n = 0;
        for await (const c of res.body!) {
            n += c.byteLength;
            if (n > max && !part) {
                res.body!.cancel().catch(() => {});
                return null;
            }
            chunks.push(c);
            if (n > max) break;
        }
        const buf = new Uint8Array(n);
        let o = 0;
        for (const c of chunks) {
            buf.set(c, o);
            o += c.byteLength;
        }
        return {
            buf,
            type: (res.headers.get('content-type') || '').split(';')[0]!.trim().toLowerCase(),
            url: u.href,
        };
    }
    return null;
}

// Sniff the bytes rather than trusting content-type (many servers send text/html for 404s).
function iconType(buf: Uint8Array, type: string): string | null {
    const b = buf;
    if (b.length < 4) return null;
    if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
    if (b[0] === 0x00 && b[1] === 0x00 && b[2] === 0x01 && b[3] === 0x00) return 'image/x-icon';
    if (b[0] === 0x47 && b[1] === 0x49) return 'image/gif';
    if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
    if (b[0] === 0x52 && b[1] === 0x49 && b.length > 11 && b[8] === 0x57) return 'image/webp';
    if (
        type === 'image/svg+xml' ||
        /^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(new TextDecoder().decode(b.slice(0, 200)))
    )
        return 'image/svg+xml';
    return null;
}

async function fetchIcon(host: string, proxy: string | undefined): Promise<Icon | null> {
    const tryIcon = async (url: string): Promise<Icon | null> => {
        const r = await get(url, MAX_ICON, proxy).catch(() => null);
        const t = r && iconType(r.buf, r.type);
        return r && t ? { buf: r.buf, type: t } : null;
    };
    // 1) <link rel="icon"> from the homepage, 2) /favicon.ico.
    const page = await get(`https://${host}/`, MAX_HTML, proxy, true).catch(() => null);
    if (page && /html/.test(page.type)) {
        const html = new TextDecoder().decode(page.buf);
        const links = [...html.matchAll(/<link\b[^>]*>/gi)]
            .map((m) => m[0])
            .filter((t) => /\brel\s*=\s*["']?[^"'>]*\bicon\b/i.test(t))
            .map((t) => ({
                href: t.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1],
                size: Number(t.match(/\bsizes\s*=\s*["']?(\d+)/i)?.[1] || 0),
                apple: /apple/i.test(t),
            }))
            .filter((l) => l.href && !l.href.startsWith('data:'))
            .sort(
                (a, b) => Number(a.apple) - Number(b.apple) || Math.abs(a.size - 32) - Math.abs(b.size - 32),
            );
        for (const l of links.slice(0, 3)) {
            let abs: string;
            try {
                abs = new URL(l.href!.replace(/&amp;/g, '&'), page.url).href;
            } catch {
                continue;
            }
            const r = await tryIcon(abs);
            if (r) return r;
        }
    }
    return tryIcon(`https://${host}/favicon.ico`);
}

const respond = (r: Icon | null) =>
    r
        ? new Response(r.buf as Uint8Array<ArrayBuffer>, {
              headers: {
                  'content-type': r.type,
                  'cache-control': 'public, max-age=604800',
                  'x-content-type-options': 'nosniff',
                  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
                  'referrer-policy': 'no-referrer',
              },
          })
        : new Response('no icon', { status: 404, headers: { 'cache-control': 'public, max-age=21600' } });

/** Handles /favicon?h=host. Returns a Response. tor: fetch through Tor only (none here: nothing is fetched). */
export async function serveFavicon(h: unknown, tor = false): Promise<Response> {
    const host = String(h || '')
        .toLowerCase()
        .replace(/^www\./, '');
    if (!validHost(host)) return new Response('bad host', { status: 400 });
    const hit = cache.get(host);
    if (hit && Date.now() - hit.at < (hit.r ? TTL : MISS_TTL)) {
        cache.delete(host);
        cache.set(host, hit);
        return respond(hit.r);
    }
    if (tor && !TOR_PROXY) return new Response('tor unavailable', { status: 503 });
    const key = (tor ? 't|' : '') + host;
    let p = inflight.get(key);
    if (!p) {
        if (active >= MAX_CONC) return new Response('busy', { status: 503, headers: { 'retry-after': '1' } });
        active++;
        p = fetchIcon(host, tor ? TOR_PROXY : DEFAULT_PROXY)
            .catch(() => null)
            .finally(() => {
                active--;
                inflight.delete(key);
            });
        inflight.set(key, p);
    }
    const r = await p;
    cache.set(host, { r, at: Date.now() });
    while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value!);
    return respond(r);
}
