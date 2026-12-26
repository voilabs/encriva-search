// "tekel", "eczane", "kadıköy kafe" on the maps tab: places of one kind around a point, nearest first, from
// Photon (OpenStreetMap data); Nominatim adds opening hours and phones in one request when it answers in time.
// The point says where somebody is: the browser rounds it (about 100 m), and nothing here is logged or cached.
import { fetchText } from './http.js';
import { cleanPlace } from './place.js';
import { okPoint } from './route.js';
import type { LatLon, Upstream } from './types.js';

const UA = 'Encriva/1.0 (self-hosted metasearch; places nearby)';
const API = 'https://photon.komoot.io';
const MAX = 50;
const clean = (s: unknown) =>
    String(s ?? '')
        .replace(/\s+/g, ' ')
        .trim();
const fold = (s: unknown) =>
    clean(s)
        .toLocaleLowerCase('tr')
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();

async function json(url: string, timeout: number): Promise<Upstream> {
    const r = await fetchText(url, {
        headers: { 'user-agent': UA, accept: 'application/json' },
        timeout,
        maxBytes: 4 * 1024 * 1024,
    });
    if (r.status !== 200) throw new Error('status ' + r.status);
    return JSON.parse(r.text);
}

/** Metres between two points, good enough to order places a few km apart. */
function metres(a: LatLon, b: LatLon) {
    const r = Math.PI / 180,
        x = (b[1] - a[1]) * r * Math.cos(((a[0] + b[0]) / 2) * r),
        y = (b[0] - a[0]) * r;
    return Math.hypot(x, y) * 6371008.8;
}

// The larger place wins among namesakes: Kadıköy of İstanbul before the villages called Kadıköy.
const SIZE = [
    'city',
    'state',
    'province',
    'county',
    'administrative',
    'town',
    'district',
    'suburb',
    'quarter',
    'neighbourhood',
    'village',
];
const size = (v: string) => {
    const i = SIZE.indexOf(v);
    return i < 0 ? SIZE.length : i;
};

/** Cities, districts and neighbourhoods for typed text, the exact name and the larger place first. */
export type Area = { name: string; detail: string; at: LatLon };
export async function areas(text: unknown, lang = 'tr'): Promise<Area[]> {
    const q = clean(text);
    if (q.length < 2) return [];
    const l = ['de', 'en', 'fr', 'it'].includes(lang) ? `&lang=${lang}` : '&lang=default'; // else Photon goes by our accept-language header
    const j = await json(
        `${API}/api/?q=${encodeURIComponent(q)}&limit=15${l}${['city', 'district', 'locality', 'county', 'state'].map((x) => '&layer=' + x).join('')}`,
        5000,
    );
    const want = fold(q),
        seen = new Set<string>();
    type Hit = Area & { exact: number; size: number; i: number };
    return (j.features ?? [])
        .map(({ properties: p, geometry: g }: Upstream, i: number): Hit | null => {
            const name = clean(p?.name);
            if (!name || !g?.coordinates) return null;
            const detail = [
                ...new Set(
                    [p.district, p.city, p.county, p.state, p.country]
                        .map(clean)
                        .filter((x) => x && x !== name),
                ),
            ].join(', ');
            return {
                name,
                detail,
                at: [+g.coordinates[1].toFixed(5), +g.coordinates[0].toFixed(5)],
                exact: fold(name) === want ? 0 : 1,
                size: size(p.osm_value),
                i,
            };
        })
        .filter((a: Hit | null): a is Hit => !!a)
        .sort((a: Hit, b: Hit) => a.exact - b.exact || (a.exact ? 0 : a.size - b.size) || a.i - b.i)
        .filter((a: Hit) => !seen.has(a.name + '|' + a.detail) && seen.add(a.name + '|' + a.detail))
        .slice(0, 8)
        .map(({ name, detail, at }: Hit): Area => ({ name, detail, at }));
}

/** The area the words of a search name ("moda kadıköy"), or null when they name none ("kahve dünyası"). */
export async function areaNamed(text: string, lang?: string): Promise<Area | null> {
    const words = fold(text).split(' ');
    return (
        (await areas(text, lang)).find((a) => {
            const all = new Set(fold(a.name + ' ' + a.detail).split(' '));
            return (
                words.every((w) => all.has(w)) &&
                fold(a.name)
                    .split(' ')
                    .every((w) => words.includes(w))
            );
        }) ?? null
    );
}

const TYPE: Record<string, string> = { N: 'node', W: 'way', R: 'relation' };
const tagQs = (tags: string[]) => tags.map((t) => '&osm_tag=' + encodeURIComponent(t)).join('');

/**
 * Places with one of `tags` ("shop:alcohol"), and places called `name` among those tagged `in`, around `at`,
 * nearest first. A wider box is asked only when the near one holds few by that name.
 */
export type NearQuery = { at: unknown; tags?: string[]; name?: string; in?: string[] };
export async function near({ at, tags = [], name, in: within = [] }: NearQuery) {
    if (!okPoint(at) || (!tags.length && !name)) throw new Error('bad request');
    const [lat, lon] = at.map((x) => +x.toFixed(3)) as LatLon;
    const box = (km: number) => {
        const a = km / 111,
            o = km / (111 * Math.max(0.1, Math.cos((lat * Math.PI) / 180)));
        return [lon - o, lat - a, lon + o, lat + a].map((x) => x.toFixed(4)).join(',');
    };
    const want = name && fold(name);
    // Photon forgives spelling: a place asked for by name has to carry it.
    const called = async () => {
        const ask = (km: number): Promise<Upstream[]> =>
            json(
                `${API}/api/?q=${encodeURIComponent(name!)}&lat=${lat}&lon=${lon}&limit=${MAX}&lang=default&bbox=${box(km)}${tagQs(within)}`,
                5000,
            ).then((j) =>
                (j.features ?? []).filter((f: Upstream) => fold(f.properties?.name).includes(want as string)),
            );
        const first = await ask(4);
        return first.length >= 8 ? first : ask(25);
    };
    const asked = await Promise.allSettled<Promise<Upstream[]>>([
        ...(tags.length
            ? [
                  json(
                      `${API}/reverse?lat=${lat}&lon=${lon}&radius=25&limit=${MAX}&lang=default${tagQs(tags)}`,
                      6000,
                  ).then((j) => j.features ?? []),
              ]
            : []),
        ...(name ? [called()] : []),
    ]);
    if (asked.every((x) => x.status === 'rejected')) throw (asked[0] as PromiseRejectedResult).reason;
    type Found = {
        far: number;
        id: string;
        url: string;
        title: string;
        geo: LatLon;
        place: Record<string, unknown>;
    };
    const seen = new Set<string>(),
        out: Found[] = [];
    for (const { properties: p, geometry: g } of asked.flatMap((x) =>
        x.status === 'fulfilled' ? x.value : [],
    )) {
        const t = TYPE[p?.osm_type],
            title = clean(p?.name),
            url = `https://openstreetmap.org/${t}/${p?.osm_id}`;
        if (!t || !title || !g?.coordinates || seen.has(url)) continue;
        seen.add(url);
        const geo: LatLon = [g.coordinates[1], g.coordinates[0]];
        const address = [
            [p.street, p.housenumber].filter(Boolean).join(' '),
            p.district || p.locality,
            p.city || p.town || p.village,
        ]
            .map(clean)
            .filter(Boolean)
            .join(', ');
        out.push({
            far: metres([lat, lon], geo),
            id: p.osm_type + p.osm_id,
            url,
            title,
            geo,
            place: { type: clean(p.osm_value).replace(/_/g, ' '), address },
        });
    }
    const list = out.sort((a, b) => a.far - b.far).slice(0, MAX);
    if (list.length) {
        const more = await json(
            `https://nominatim.openstreetmap.org/lookup?osm_ids=${list.map((x) => x.id).join(',')}&format=jsonv2&extratags=1&addressdetails=0`,
            2000,
        ).catch(() => []);
        const by = new Map<string, Upstream>(
            (Array.isArray(more) ? more : []).map((x: Upstream) => [
                String(x.osm_type).charAt(0).toUpperCase() + x.osm_id,
                x.extratags,
            ]),
        );
        for (const x of list) {
            const e = by.get(x.id);
            if (e)
                Object.assign(x.place, {
                    hours: e.opening_hours,
                    website: e.website || e['contact:website'],
                    phone: e.phone || e['contact:phone'],
                    wheelchair: e.wheelchair,
                    wikidata: e.wikidata,
                    commons: e.wikimedia_commons?.startsWith('File:') ? e.wikimedia_commons : undefined,
                });
        }
    }
    return list.map(({ url, title, geo, place }, i) => ({
        url,
        title,
        geo,
        content: '',
        engines: ['photon'],
        score: MAX - i,
        host: 'openstreetmap.org',
        place,
    }));
}

/** As `near`, with the place fields cleaned for the page (photos signed for our own /img). */
export const nearResults = async (o: NearQuery, tor?: boolean) =>
    (await near(o)).map((r) => ({ ...r, place: cleanPlace(r.place, tor) }));
