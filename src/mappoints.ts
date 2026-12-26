// The best-known places of an area, for the map's pins seen from further off. Vector tiles carry places only at
// their deepest zoom (14), so this server reads the four tiles under one of zoom 13 and keeps the few that count:
// how well known a place is shows in how many languages it has a name in (Ayasofya 71, a corner shop none).
import { vectorInfo, vectorTile } from './vtiles.js';
import { pickPlaces, tilePoints } from './placetiles.js';

type Place = {
    names: Record<string, string>;
    type: string;
    lat: number;
    lon: number;
    score: number;
    osm?: string;
};
const cache = new Map<string, Place[]>(),
    inflight = new Map<string, Promise<Place[]>>(),
    CACHE_MAX = 4000;

/** Handles /vp/13/x/y: [{ name, type, lat, lon, osm, score }]. */
export async function servePlaces(
    zs: number | string,
    xs: number | string,
    ys: number | string,
    lang: string,
    tor = false,
): Promise<Response> {
    const z = Number(zs),
        x = Number(xs),
        y = Number(ys);
    if (z !== 13 || ![x, y].every((v) => Number.isInteger(v) && v >= 0 && v < 2 ** z))
        return new Response('bad tile', { status: 400 });
    const v = await vectorInfo();
    if (v?.schema !== 'openmaptiles' || v.max < 14) return Response.json([]);
    const k = `${x}/${y}`;
    let list = cache.get(k);
    if (!list) {
        const ik = `${tor}/${k}`;
        let p = inflight.get(ik);
        if (!p) {
            p = (async () => {
                const all = await Promise.all(
                    [0, 1, 2, 3].map(async (i) => {
                        const tx = x * 2 + (i & 1),
                            ty = y * 2 + (i >> 1),
                            gz = await vectorTile(14, tx, ty, tor);
                        if (!gz.byteLength) return [];
                        const n = 2 ** 14;
                        return pickPlaces(
                            tilePoints(Bun.gunzipSync(gz as Uint8Array<ArrayBuffer>), 'poi').filter(
                                (q) => q.x >= 0 && q.x < 1 && q.y >= 0 && q.y < 1,
                            ),
                        ).map((q) => ({
                            ...q,
                            lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * (ty + q.y)) / n))) * 180) / Math.PI,
                            lon: ((tx + q.x) / n) * 360 - 180,
                        }));
                    }),
                );
                // Planetiler writes the OSM id as id × 10 + 1 for a node, 2 for a way, 3 for a relation.
                const best: Place[] = pickPlaces(all.flat()).map((p) => {
                    const { id = 0, tags, score } = p,
                        { lat, lon } = p as typeof p & { lat: number; lon: number };
                    return {
                        names: Object.fromEntries(
                            Object.entries(tags).filter(([t]) => t === 'name' || /^name:[a-z]{2}$/.test(t)),
                        ) as Record<string, string>,
                        type: String(tags.subclass).replace(/_/g, ' '),
                        lat: +lat.toFixed(6),
                        lon: +lon.toFixed(6),
                        score,
                        osm:
                            id > 10 && [1, 2, 3].includes(id % 10)
                                ? `${['node', 'way', 'relation'][(id % 10) - 1]}/${Math.floor(id / 10)}`
                                : undefined,
                    };
                });
                cache.set(k, best);
                if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
                return best;
            })().finally(() => inflight.delete(ik));
            inflight.set(ik, p);
        }
        try {
            list = await p;
        } catch {
            return new Response('places unavailable', { status: 502 });
        }
    }
    return Response.json(
        list.map(({ names, ...p }) => ({ name: names[`name:${lang}`] ?? names.name, ...p })),
        { headers: { 'cache-control': 'public, max-age=86400' } },
    );
}
