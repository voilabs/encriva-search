// Vector tiles and label glyphs for the maps tab, fetched by this server and kept in memory, so the
// browser only ever talks to us. Our own style (web/src/lib/mapstyle.ts) draws them.
//
// Source, in this order:
//   MAP_PMTILES=path         a local PMTiles file (Protomaps schema, made with scripts/map-extract.js); off by default
//   MAP_VECTOR_URL=...       a TileJSON URL or a {z}/{x}/{y} template; default OpenFreeMap (free, no key,
//                            OpenMapTiles schema). MAP_VECTOR_URL=off: no vector map, raster tiles only.
//   MAP_VECTOR_KEY=...       put in place of {key} in the URLs (MapTiler, Stadia, Protomaps API); never sent to browsers
//   MAP_VECTOR_SCHEMA=...    openmaptiles | protomaps, when it cannot be told from the URL
//   MAP_GLYPHS_URL=...       label fonts ({fontstack}/{range}); default OpenFreeMap's
//   MAP_VECTOR_CREDIT=...    attribution text for another provider
// A Tor-only search fetches tiles and glyphs through Tor as well.
import { TOR_PROXY, DEFAULT_PROXY, readBytesCapped, upstreamSlot } from './http.js';
import { Reader, Compression } from './pmtiles.js';

const OFM = 'https://tiles.openfreemap.org/planet';
const PMT = process.env.MAP_PMTILES || '';
const REMOTE = process.env.MAP_VECTOR_URL === 'off' ? '' : process.env.MAP_VECTOR_URL || OFM;
const KEY = process.env.MAP_VECTOR_KEY || '';
const GLYPHS = process.env.MAP_GLYPHS_URL || 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
const UA = 'Encriva/1.0 (self-hosted metasearch; map tiles proxy)';
const withKey = (u: string) => u.replaceAll('{key}', encodeURIComponent(KEY));
const schemaOf = () =>
    process.env.MAP_VECTOR_SCHEMA === 'protomaps' || process.env.MAP_VECTOR_SCHEMA === 'openmaptiles'
        ? process.env.MAP_VECTOR_SCHEMA
        : PMT || /protomaps/i.test(REMOTE)
          ? 'protomaps'
          : 'openmaptiles';
const creditOf = () =>
    process.env.MAP_VECTOR_CREDIT ||
    (PMT || /protomaps/i.test(REMOTE) ? 'Protomaps' : REMOTE === OFM ? 'OpenFreeMap © OpenMapTiles' : '');

export type VectorInfo = { max: number; schema: string; credit: string };
let reader: Reader | null = null,
    template = '',
    info: VectorInfo | null = null,
    checked = 0;

/** The vector map on offer ({ max, schema, credit }) or null; a failed lookup is tried again after a minute. */
export async function vectorInfo(): Promise<VectorInfo | null> {
    if (info || Date.now() - checked < 60_000) return info;
    checked = Date.now();
    try {
        if (PMT) {
            const f = Bun.file(PMT);
            if (!(await f.exists())) throw new Error('file not found');
            const r = new Reader(
                async (offset, length) =>
                    new Uint8Array(await f.slice(offset, offset + length).arrayBuffer()),
            );
            const h = await r.open();
            if (h.tileType !== 1) throw new Error('not vector tiles');
            reader = r;
            info = { max: h.maxZoom, schema: schemaOf()!, credit: creditOf() };
        } else if (REMOTE) {
            let max = 14;
            if (/\{z\}/.test(REMOTE)) template = REMOTE;
            else {
                // A TileJSON: the tile address in it changes with every new build (OpenFreeMap's weekly ones).
                const r = await fetch(withKey(REMOTE), {
                    headers: { 'user-agent': UA, accept: 'application/json' },
                    signal: AbortSignal.timeout(8000),
                    ...(DEFAULT_PROXY && { proxy: DEFAULT_PROXY }),
                });
                const j = await r.json();
                if (!r.ok || typeof j.tiles?.[0] !== 'string') throw new Error('no tiles in TileJSON');
                if (template && template !== j.tiles[0])
                    for (const key of cache.keys())
                        if (key.startsWith('t/')) {
                            bytes -= cache.get(key)!.byteLength;
                            cache.delete(key);
                        } // a new build: old tiles would not match it
                template = j.tiles[0];
                max = Number.isInteger(j.maxzoom) ? j.maxzoom : 14;
                setTimeout(() => {
                    info = null;
                    checked = 0;
                }, 6 * 3600_000).unref?.(); // look again for a newer build
            }
            info = { max: Math.min(max, 15), schema: schemaOf()!, credit: creditOf() };
        }
    } catch (e) {
        console.error(`[map] vector tiles: ${String((e as Error).message).replace(KEY || '\0', '***')}`);
        info = null;
    }
    return info;
}

// Fetched tiles and glyphs, kept gzipped: a few hundred tiles cover a city at every zoom.
const CACHE_MAX = 96 * 1024 * 1024;
const cache = new Map<string, Uint8Array>(),
    inflight = new Map<string, Promise<Uint8Array>>();
let bytes = 0;
function remember(k: string, body: Uint8Array) {
    cache.set(k, body);
    bytes += body.byteLength;
    for (const [key, v] of cache) {
        if (bytes <= CACHE_MAX) break;
        cache.delete(key);
        bytes -= v.byteLength;
    }
}
async function upstream(k: string, url: string, tor: boolean, accept: string): Promise<Uint8Array> {
    const hit = cache.get(k);
    if (hit) {
        cache.delete(k);
        cache.set(k, hit);
        return hit;
    }
    let p = inflight.get(k);
    if (!p) {
        p = (async () => {
            const proxy = tor ? TOR_PROXY : DEFAULT_PROXY;
            const raw = await upstreamSlot(url, tor ? 15000 : 8000, async (left) => {
                const r = await fetch(url, {
                    headers: { 'user-agent': UA, accept },
                    redirect: 'error',
                    signal: AbortSignal.timeout(left),
                    ...(proxy && { proxy }),
                });
                if (r.status === 404 || r.status === 204) {
                    r.body?.cancel().catch(() => {});
                    return new Uint8Array(0);
                } // nothing there: an empty tile
                if (!r.ok) {
                    r.body?.cancel().catch(() => {});
                    throw new Error('upstream ' + r.status);
                }
                return readBytesCapped(r, 4 * 1024 * 1024); // fetch has already undone any content-encoding
            });
            const body = raw.byteLength ? Bun.gzipSync(raw as Uint8Array<ArrayBuffer>) : raw;
            remember(k, body);
            return body;
        })().finally(() => inflight.delete(k));
        inflight.set(k, p);
    }
    return p;
}

const pbf = (body: Uint8Array, cacheFor: number) =>
    body.byteLength
        ? new Response(body as Uint8Array<ArrayBuffer>, {
              headers: {
                  'content-type': 'application/x-protobuf',
                  'content-encoding': 'gzip',
                  'cache-control': `public, max-age=${cacheFor}`,
                  'x-content-type-options': 'nosniff',
              },
          })
        : new Response(null, { status: 204, headers: { 'cache-control': `public, max-age=${cacheFor}` } });

/** One remote tile, gzipped (empty where there is nothing). */
export function vectorTile(z: number, x: number, y: number, tor = false): Promise<Uint8Array> {
    if (tor && !TOR_PROXY) throw new Error('tor unavailable');
    return upstream(
        `t/${z}/${x}/${y}`,
        withKey(template).replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)),
        tor,
        'application/x-protobuf,application/vnd.mapbox-vector-tile,*/*',
    );
}

/** Handles /vt/z/x/y.mvt: gzipped protobuf, 204 for a tile with nothing in it. */
export async function serveVector(
    zs: number | string,
    xs: number | string,
    ys: number | string,
    tor = false,
): Promise<Response> {
    const z = Number(zs),
        x = Number(xs),
        y = Number(ys);
    if (![z, x, y].every(Number.isInteger) || z < 0 || z > 15 || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z)
        return new Response('bad tile', { status: 400 });
    const v = await vectorInfo();
    if (!v) return new Response('no vector tiles', { status: 404 });
    if (z > v.max) return new Response(null, { status: 204 });
    try {
        if (reader) {
            const body = await reader.tile(z, x, y);
            if (!body) return pbf(new Uint8Array(0), 86400);
            return reader.header!.tileCompression === Compression.gzip
                ? pbf(body, 86400)
                : pbf(Bun.gzipSync(body as Uint8Array<ArrayBuffer>), 86400);
        }
        if (tor && !TOR_PROXY) return new Response('tor unavailable', { status: 503 });
        return pbf(await vectorTile(z, x, y, tor), 86400);
    } catch {
        return new Response('tile unavailable', { status: 502 });
    }
}

// The fonts our style asks for; OpenFreeMap carries these three.
const FONTS = new Set(['Noto Sans Regular', 'Noto Sans Bold', 'Noto Sans Italic']);

/** Handles /glyphs/<font>/<start>-<end>.pbf. A range that cannot be had is an empty set: labels lose letters, not the map. */
export async function serveGlyphs(stack: unknown, range: unknown, tor = false): Promise<Response> {
    const r = String(range).replace(/\.pbf$/, '');
    const font = String(stack).split(',')[0]!.trim();
    if (!/^\d{1,5}-\d{1,5}$/.test(r) || !FONTS.has(font)) return new Response('not found', { status: 404 });
    if (tor && !TOR_PROXY) return pbf(new Uint8Array(0), 60);
    const url = withKey(GLYPHS).replace('{fontstack}', encodeURIComponent(font)).replace('{range}', r);
    try {
        return pbf(await upstream(`g/${font}/${r}`, url, tor, 'application/x-protobuf,*/*'), 604800);
    } catch {
        return pbf(new Uint8Array(0), 60);
    }
}
