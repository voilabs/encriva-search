// Directions for the maps tab. The browser asks us, we ask the routing and address services: they see
// this server, never the user. Start and end points are where somebody is and where they go, so nothing
// here is logged or cached. A Tor-only search routes through Tor (the caller wraps it in withTor).
// ROUTE_URL points at another OSRM server ({profile}, {coords}), your own included.
import { fetchText } from './http.js';
import type { LatLon, Upstream } from './types.js';

const UA = 'Encriva/1.0 (self-hosted metasearch; directions)';
const ROUTE =
    process.env.ROUTE_URL || 'https://routing.openstreetmap.de/routed-{profile}/route/v1/driving/{coords}';
export const MODES = ['car', 'foot', 'bike'];

export const okPoint = (p: unknown): p is LatLon =>
    Array.isArray(p) &&
    p.length === 2 &&
    p.every(Number.isFinite) &&
    Math.abs(p[0]) <= 90 &&
    Math.abs(p[1]) <= 180;
const clean = (s: unknown) =>
    String(s ?? '')
        .replace(/\s+/g, ' ')
        .trim();

/** One OSRM route as we pass it on: length, time, the line and the turns. */
export type Step = {
    type: string;
    mod?: string;
    exit?: number;
    name: string;
    ref?: string;
    rotary?: string;
    distance: number;
    at: LatLon;
};
export type Route = { distance: number; duration: number; line: LatLon[]; steps: Step[] };
const shape = (r: Upstream): Route => ({
    distance: Math.round(r.distance),
    duration: Math.round(r.duration),
    line: r.geometry.coordinates.map(([lon, lat]: [number, number]): LatLon => [
        +lat.toFixed(6),
        +lon.toFixed(6),
    ]),
    steps: r.legs
        .flatMap((l: Upstream) => l.steps)
        .map((s: Upstream) => ({
            type: s.maneuver.type,
            mod: s.maneuver.modifier,
            exit: s.maneuver.exit,
            name: clean(s.name),
            ref: clean(s.ref) || undefined,
            rotary: clean(s.rotary_name) || undefined,
            distance: Math.round(s.distance),
            at: [s.maneuver.location[1], s.maneuver.location[0]],
        })),
});

/**
 * A route from `from` to `to` ([lat, lon] each): the best one, and in `alts` up to two other ways
 * when the router knows them (it does not always).
 */
export async function route(
    from: unknown,
    to: unknown,
    mode = 'car',
    tor = false,
): Promise<(Route & { alts: Route[] }) | null> {
    if (!okPoint(from) || !okPoint(to) || !MODES.includes(mode)) throw new Error('bad request');
    const coords = [from, to].map(([lat, lon]: LatLon) => `${lon.toFixed(6)},${lat.toFixed(6)}`).join(';');
    const url =
        ROUTE.replace('{profile}', mode).replace('{coords}', coords) +
        '?overview=full&geometries=geojson&steps=true&alternatives=2';
    const r = await fetchText(url, {
        headers: { 'user-agent': UA, accept: 'application/json' },
        timeout: tor ? 15000 : 8000,
        maxBytes: 8 * 1024 * 1024,
    });
    if (r.status !== 200) throw new Error('router ' + r.status);
    const j = JSON.parse(r.text);
    const [best, ...others]: Upstream[] = j.code === 'Ok' && Array.isArray(j.routes) ? j.routes : [];
    if (!best) return null;
    return { ...shape(best), alts: others.slice(0, 2).map(shape) };
}

/** Places for a typed start or end (Photon, OpenStreetMap data), nearest to `near` first when given. */
export type Found = { name: string; detail: string; at: LatLon };
export async function geocode(text: unknown, lang = 'tr', near?: unknown): Promise<Found[]> {
    const q = clean(text);
    if (q.length < 2) return [];
    const l = ['de', 'en', 'fr', 'it'].includes(lang) ? `&lang=${lang}` : '&lang=default'; // else Photon goes by our accept-language header
    const bias = okPoint(near) ? `&lat=${near[0].toFixed(3)}&lon=${near[1].toFixed(3)}` : '';
    const r = await fetchText(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6${l}${bias}`, {
        headers: { 'user-agent': UA, accept: 'application/json' },
        timeout: 4000,
    });
    if (r.status !== 200) throw new Error('geocoder ' + r.status);
    return (JSON.parse(r.text).features || [])
        .map(({ properties: p, geometry: g }: Upstream): Found | null => {
            const name = clean(p.name || [p.street, p.housenumber].filter(Boolean).join(' ') || p.city);
            if (!name || !g?.coordinates) return null;
            const where = [
                p.name && p.street ? [p.street, p.housenumber].filter(Boolean).join(' ') : '',
                p.district,
                p.city || p.town || p.village,
                p.country,
            ]
                .map(clean)
                .filter((x) => x && x !== name);
            return {
                name,
                detail: [...new Set(where)].join(', '),
                at: [+g.coordinates[1].toFixed(6), +g.coordinates[0].toFixed(6)],
            };
        })
        .filter((x: Found | null): x is Found => !!x);
}

/**
 * What is at a pressed point: the place there when one is right under it, else the street or area, with the
 * address. null where OpenStreetMap knows nothing near (the open sea).
 */
export async function reverse(at: unknown, lang = 'tr') {
    if (!okPoint(at)) throw new Error('bad request');
    const l = ['de', 'en', 'fr', 'it'].includes(lang) ? lang : 'default';
    const r = await fetchText(
        `https://photon.komoot.io/reverse?lat=${at[0].toFixed(5)}&lon=${at[1].toFixed(5)}&limit=6&lang=${l}`,
        { headers: { 'user-agent': UA, accept: 'application/json' }, timeout: 5000 },
    );
    if (r.status !== 200) throw new Error('geocoder ' + r.status);
    type Near = { p: Upstream; lat: number; lon: number; size: number; hit: boolean };
    const near: Near[] = (JSON.parse(r.text).features || [])
        .filter((f: Upstream) => f?.geometry?.coordinates && f.properties)
        .map(
            ({
                properties: p,
                geometry: {
                    coordinates: [lon, lat],
                },
            }: Upstream) => {
                const [w, n, e, s] = p.extent ?? [];
                const size = p.extent
                    ? Math.hypot((e - w) * Math.cos((at[0] * Math.PI) / 180), n - s) * 111320
                    : 0;
                // Within its outline (parks and malls as well as houses, but not a whole district), or a few steps from its point.
                const inside =
                    p.extent && at[1] >= w && at[1] <= e && at[0] <= n && at[0] >= s && size < 1500;
                return {
                    p,
                    lat,
                    lon,
                    size,
                    hit:
                        inside ||
                        Math.hypot((lon - at[1]) * Math.cos((at[0] * Math.PI) / 180), lat - at[0]) * 111320 <
                            20,
                };
            },
        );
    if (!near.length) return null;
    // The smallest thing under the finger with a name of its own.
    const place = near
        .filter((x) => x.hit && x.p.type === 'house' && clean(x.p.name))
        .sort((a, b) => a.size - b.size)[0];
    const p = (place ?? near[0]).p;
    const number = /^[\w/ -]{1,8}$/.test(p.housenumber ?? '') ? p.housenumber : ''; // some carry a phone number there
    const street = clean(p.street || (p.type === 'street' ? p.name : '')),
        line = street && [street, number].filter(Boolean).join(' ');
    const area = [
        p.district || p.locality,
        [p.postcode, p.city || p.county].filter(Boolean).join(' '),
        p.state !== p.city ? p.state : '',
        p.country,
    ]
        .map(clean)
        .filter(Boolean);
    const name =
        clean(place?.p.name) || line || clean(p.district || p.locality || p.city || p.name) || area[0];
    if (!name) return null;
    const kind = ({ N: 'node', W: 'way', R: 'relation' } as Record<string, string>)[place?.p.osm_type];
    return {
        name,
        detail: [...new Set([line, ...area])].filter((x) => x && x !== name).join(', '),
        ...(place &&
            kind && {
                osm: `${kind}/${place.p.osm_id}`,
                type: clean(place.p.osm_value === 'yes' ? place.p.osm_key : place.p.osm_value).replace(
                    /_/g,
                    ' ',
                ),
                at: [place.lat, place.lon],
            }),
    };
}
