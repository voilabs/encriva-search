// Map tiles for the maps tab: fetched by this server from OpenStreetMap and kept in memory, so the
// browser never talks to a tile server (it would learn the user's IP and where they are looking).
// OSM's tile policy asks for a real User-Agent, caching and light use: one search shows ~12 tiles.
// MAP_TILE_URL points at another tile server ({z}/{x}/{y}), one of your own included, so that not even
// the area looked at reaches OpenStreetMap. A Tor-only search fetches its tiles through Tor as well.
// The satellite layer is EOX's Sentinel-2 cloudless mosaic (CC BY-NC-SA 4.0, keyless); MAP_SAT_URL
// points it elsewhere, MAP_SAT_URL=off removes it. CARTO's styles are not offered: their terms forbid
// serving them through a proxy.
import { TOR_PROXY, DEFAULT_PROXY, readBytesCapped, upstreamSlot } from './http.js';
const SOURCE = process.env.MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const SAT =
    process.env.MAP_SAT_URL === 'off'
        ? ''
        : process.env.MAP_SAT_URL ||
          'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2023_3857/default/g/{z}/{y}/{x}.jpg';
const SOURCES: Record<string, string> = { std: SOURCE, ...(SAT && { sat: SAT }) };
/** The map styles on offer: tile layer, deepest zoom it has, and who to credit. */
export const LAYERS = [
    { id: 'std', max: 19, credit: process.env.MAP_TILE_URL ? '' : 'osm' },
    ...(SAT ? [{ id: 'sat', max: 17, credit: process.env.MAP_SAT_URL ? '' : 'eox' }] : []),
];
// OSM's tile policy asks for a User-Agent that identifies the app and, ideally, a way to reach its operator.
const CONTACT = (process.env.MAP_CONTACT || process.env.TRANSIT_CONTACT || '')
    .replace(/[^\x20-\x7e]|[()]/g, '')
    .trim()
    .slice(0, 120);
const UA = `Encriva/1.0 (self-hosted metasearch; map tiles proxy${CONTACT ? '; ' + CONTACT : ''})`;
const CACHE_MAX = 64 * 1024 * 1024;
const cache = new Map<string, Uint8Array>();
let bytes = 0;
const inflight = new Map<string, Promise<Uint8Array>>();
const type = new Map<string, string>(); // what the tile server sent, PNG unless it said otherwise

/** True when z/x/y names a real tile (zoom 0-19, x and y inside the grid). */
export function validTile(z: number, x: number, y: number): boolean {
    if (![z, x, y].every(Number.isInteger) || z < 0 || z > 19) return false;
    const n = 2 ** z;
    return x >= 0 && x < n && y >= 0 && y < n;
}

/** Handles /tile/z/x/y.png; tor: the asking browser wants nothing to leave without Tor. */
export async function serveTile(
    zs: number | string,
    xs: number | string,
    ys: number | string,
    tor = false,
    layer = 'std',
): Promise<Response> {
    const z = Number(zs),
        x = Number(xs),
        y = Number(ys);
    const src = SOURCES[layer || 'std'];
    if (!src) return new Response('no such layer', { status: 404 });
    if (!validTile(z, x, y)) return new Response('bad tile', { status: 400 });
    if (tor && !TOR_PROXY) return new Response('tor unavailable', { status: 503 });
    const k = `${layer || 'std'}/${z}/${x}/${y}`;
    const hit = cache.get(k);
    if (hit) {
        cache.delete(k);
        cache.set(k, hit);
        return tileResponse(hit, k);
    }
    let p = inflight.get(k);
    if (!p) {
        p = (async () => {
            const proxy = tor ? TOR_PROXY : DEFAULT_PROXY;
            const url = src.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
            return upstreamSlot(url, tor ? 15000 : 8000, async (left) => {
                const r = await fetch(url, {
                    headers: { 'user-agent': UA, accept: 'image/png,image/webp,image/jpeg' },
                    redirect: 'error',
                    signal: AbortSignal.timeout(left),
                    ...(proxy && { proxy }),
                });
                if (!r.ok || !/^image\/(png|jpeg|webp)/.test(r.headers.get('content-type') || '')) {
                    r.body?.cancel().catch(() => {});
                    throw new Error('upstream ' + r.status);
                }
                const body = await readBytesCapped(r, 512 * 1024);
                type.set(k, r.headers.get('content-type')!.split(';')[0]!); // only once the tile is really in
                return body;
            });
        })().finally(() => inflight.delete(k));
        inflight.set(k, p);
    }
    let body: Uint8Array;
    try {
        body = await p;
    } catch {
        return new Response('tile unavailable', { status: 502 });
    }
    if (!cache.has(k)) {
        cache.set(k, body);
        bytes += body.byteLength;
        for (const [key, v] of cache) {
            if (bytes <= CACHE_MAX) break;
            cache.delete(key);
            type.delete(key);
            bytes -= v.byteLength;
        }
    }
    return tileResponse(body, k);
}

const tileResponse = (body: Uint8Array, k: string) =>
    new Response(body as Uint8Array<ArrayBuffer>, {
        headers: {
            'content-type': type.get(k) || 'image/png',
            'cache-control': 'private, max-age=86400',
            'x-content-type-options': 'nosniff',
            'referrer-policy': 'no-referrer',
        },
    });
