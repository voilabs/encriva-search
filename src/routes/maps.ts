// The maps tab: directions, places, and the tiles, all fetched by us so map servers never see the user.
// Everything that names a place or a point is a POST: it stays out of addresses and logs, like a search.
import { Elysia, t } from 'elysia';
import { serveTile, LAYERS } from '../tiles.js';
import { vectorInfo, serveVector, serveGlyphs } from '../vtiles.js';
import { servePlaces } from '../mappoints.js';
import { placeImage } from '../place.js';
import { placeDetails, placeSources } from '../placeinfo.js';
import { route, geocode, reverse, MODES } from '../route.js';
import { transit } from '../transit.js';
import { areas, areaNamed, nearResults } from '../near.js';
import { LangCode, Point, TorFlag, ndjson, torBlocked, torWanted, viaTor } from './shared.js';

const Tor = () => t.Optional(t.Boolean());
const Lang2 = () => t.Optional(t.String({ pattern: '^[a-z]{2}$' }));

export const mapRoutes = new Elysia({ name: 'ose-maps' })
    // Directions. Where somebody is and where they go stay out of request addresses.
    .post(
        '/api/route',
        async ({ body, set }) => {
            if (torBlocked(body.tor)) {
                set.status = 503;
                return { error: 'tor unavailable' };
            }
            try {
                return (
                    (await viaTor<unknown>(body.tor, () =>
                        body.mode === 'transit'
                            ? transit(
                                  body.from,
                                  body.to,
                                  { time: body.time, arrive: body.arrive },
                                  torWanted(body.tor),
                              )
                            : route(body.from, body.to, body.mode, torWanted(body.tor)),
                    )) ?? { error: 'no route' }
                );
            } catch {
                set.status = 502;
                return { error: 'router unavailable' };
            }
        },
        {
            body: t.Object({
                from: Point(),
                to: Point(),
                mode: t.Union([...MODES, 'transit'].map((m) => t.Literal(m))),
                time: t.Optional(
                    t.String({ pattern: '^\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d(\\.\\d{1,3})?Z$' }),
                ),
                arrive: t.Optional(t.Boolean()),
                tor: Tor(),
            }),
        },
    )
    .post(
        '/api/geocode',
        async ({ body }) => {
            if (torBlocked(body.tor)) return [];
            return viaTor(body.tor, () =>
                geocode(body.q.toWellFormed(), (body.lang ?? 'tr').split('-')[0], body.near),
            ).catch(() => []);
        },
        {
            body: t.Object({
                q: t.String({ maxLength: 120 }),
                lang: t.Optional(LangCode()),
                near: t.Optional(Point()),
                tor: Tor(),
            }),
        },
    )

    // What is at a point pressed on the map.
    .post(
        '/api/reverse',
        async ({ body, set }) => {
            if (torBlocked(body.tor)) {
                set.status = 503;
                return { error: 'tor unavailable' };
            }
            try {
                return (await viaTor(body.tor, () => reverse(body.at, body.lang ?? 'tr'))) ?? { none: true };
            } catch {
                set.status = 502;
                return { error: 'geocoder unavailable' };
            }
        },
        { body: t.Object({ at: Point(), lang: Lang2(), tor: Tor() }) },
    )

    // Places of one kind around a point ("tekel" near me), and the cities and districts to choose one from.
    .post(
        '/api/near',
        async ({ body, set }) => {
            if (torBlocked(body.tor)) {
                set.status = 503;
                return [];
            }
            try {
                return await viaTor(body.tor, () => nearResults(body, torWanted(body.tor)));
            } catch {
                set.status = 502;
                return [];
            }
        },
        {
            body: t.Object({
                at: Point(),
                name: t.Optional(t.String({ minLength: 2, maxLength: 60 })),
                tags: t.Optional(
                    t.Array(t.String({ pattern: '^[a-z_]{2,20}:[a-z_]{2,30}$' }), { maxItems: 6 }),
                ),
                in: t.Optional(
                    t.Array(t.String({ pattern: '^[a-z_]{2,20}(:[a-z_]{2,30})?$' }), { maxItems: 6 }),
                ),
                tor: Tor(),
            }),
        },
    )
    .post(
        '/api/areas',
        async ({ body, set }) => {
            if (torBlocked(body.tor)) {
                set.status = 503;
                return [];
            }
            const q = body.q.toWellFormed(),
                lang = (body.lang ?? 'tr').split('-')[0]!;
            try {
                return await viaTor(body.tor, async () => {
                    if (!body.one) return areas(q, lang);
                    const a = await areaNamed(q, lang);
                    return a ? [a] : [];
                });
            } catch {
                set.status = 502;
                return [];
            }
        },
        {
            body: t.Object({
                q: t.String({ maxLength: 120 }),
                lang: t.Optional(LangCode()),
                one: t.Optional(t.Boolean()),
                tor: Tor(),
            }),
        },
    )

    // More about a place the maps tab opened, from the sources the user picked (src/placeinfo.ts).
    .get('/api/placesources', () => placeSources())
    .post(
        '/api/place',
        async ({ body, set }) => {
            if (torBlocked(body.tor)) {
                set.status = 503;
                return { fields: {}, photos: [], answered: [] };
            }
            // One JSON line each time a source answers (the merged state so far), so the panel fills in as they come.
            const tor = torWanted(body.tor),
                enc = new TextEncoder();
            return ndjson(
                new ReadableStream({
                    async start(c) {
                        let last = '';
                        const send = (v: unknown) => {
                            const line = JSON.stringify(v);
                            if (line !== last) {
                                last = line;
                                try {
                                    c.enqueue(enc.encode(line + '\n'));
                                } catch {
                                    /* the browser went away */
                                }
                            }
                        };
                        try {
                            send(
                                await viaTor(body.tor, () =>
                                    placeDetails(body, { sources: body.sources, lang: body.lang, tor }, send),
                                ),
                            );
                        } catch {
                            send({ fields: {}, photos: [], answered: [] });
                        }
                        try {
                            c.close();
                        } catch {
                            /* closed */
                        }
                    },
                }),
            );
        },
        {
            body: t.Object({
                osm: t.Optional(t.String({ pattern: '^(node|way|relation)/[0-9]{1,12}$' })),
                wikidata: t.Optional(t.String({ pattern: '^Q[0-9]{1,12}$' })),
                lat: t.Optional(t.Number({ minimum: -90, maximum: 90 })),
                lon: t.Optional(t.Number({ minimum: -180, maximum: 180 })),
                name: t.Optional(t.String({ maxLength: 120 })),
                lang: Lang2(),
                sources: t.Optional(t.Array(t.String({ maxLength: 20 }), { maxItems: 10 })),
                tor: Tor(),
            }),
        },
    )
    // The photo of a place the maps tab opened, looked up on Wikidata only then (never per search).
    .get(
        '/api/placeimg',
        async ({ query, set }) => {
            const tor = query.tor === '1';
            if (torBlocked(tor)) {
                set.status = 503;
                return { src: null };
            }
            const src = await viaTor(tor, () => placeImage(query.q, tor)).catch(() => null);
            set.headers['cache-control'] = 'private, max-age=3600';
            return { src };
        },
        { query: t.Object({ q: t.String({ pattern: '^Q[0-9]{1,12}$' }), tor: TorFlag() }) },
    )

    // Raster tiles: OSM and satellite.
    .get(
        '/tile/:z/:x/:y',
        ({ params, query }) =>
            serveTile(
                params.z,
                params.x,
                String(params.y).replace(/\.(png|jpg)$/, ''),
                torWanted(query.tor),
                query.l,
            ),
        {
            params: t.Object({
                z: t.String({ maxLength: 2 }),
                x: t.String({ maxLength: 7 }),
                y: t.String({ maxLength: 11 }),
            }),
            query: t.Object({ tor: TorFlag(), l: t.Optional(t.String({ maxLength: 8 })) }),
        },
    )
    // Vector tiles for our own map style (OpenFreeMap by default, src/vtiles.ts) and the glyphs its labels are drawn with.
    .get(
        '/vt/:z/:x/:y',
        ({ params, query }) =>
            serveVector(params.z, params.x, String(params.y).replace(/\.mvt$/, ''), torWanted(query.tor)),
        {
            params: t.Object({
                z: t.String({ maxLength: 2 }),
                x: t.String({ maxLength: 6 }),
                y: t.String({ maxLength: 10 }),
            }),
            query: t.Object({ tor: TorFlag() }),
        },
    )
    // The best-known places of a zoom 13 tile, for pins from further off (src/mappoints.ts).
    .get(
        '/vp/:z/:x/:y',
        ({ params, query }) =>
            servePlaces(params.z, params.x, params.y, query.l ?? 'tr', torWanted(query.tor)),
        {
            params: t.Object({
                z: t.String({ maxLength: 2 }),
                x: t.String({ maxLength: 6 }),
                y: t.String({ maxLength: 6 }),
            }),
            query: t.Object({ l: Lang2(), tor: TorFlag() }),
        },
    )
    .get(
        '/glyphs/:font/:range',
        ({ params, query }) =>
            serveGlyphs(decodeURIComponent(params.font), params.range, torWanted(query.tor)),
        {
            params: t.Object({ font: t.String({ maxLength: 120 }), range: t.String({ maxLength: 16 }) }),
            query: t.Object({ tor: TorFlag() }),
        },
    )
    // Which map styles this server offers: our vector one (with its tiles' schema), raster OSM, satellite.
    .get('/api/maplayers', async () => {
        const v = await vectorInfo();
        return [...(v ? [{ id: 'vec', max: v.max, schema: v.schema, credit: v.credit }] : []), ...LAYERS];
    });
