// Place search: Nominatim (OpenStreetMap's own geocoder) and Komoot's Photon. Map results carry geo: [lat, lon].
import { clean, engine, lang2, qs, type CatalogEngine } from './kit.js';

// Nominatim's usage policy asks for an application that names itself.
const UA = 'EncrivaSearch/1.0 (+https://github.com/voilabs/encriva-search)';
const OSM_KIND: Record<string, string> = {
    N: 'node',
    W: 'way',
    R: 'relation',
    node: 'node',
    way: 'way',
    relation: 'relation',
};
const osmUrl = (type: unknown, id: unknown) =>
    OSM_KIND[String(type)] && id ? `https://www.openstreetmap.org/${OSM_KIND[String(type)]}/${id}` : '';
const PHOTON_LANGS = new Set(['en', 'de', 'fr', 'it']);

export const MAPS: CatalogEngine[] = [
    engine({
        id: 'openstreetmap',
        name: 'OpenStreetMap',
        weight: 1,
        cat: 'maps',
        maxPage: 1,
        request: (q, o) => ({
            url: `https://nominatim.openstreetmap.org/search?${qs({ q, format: 'jsonv2', limit: 15, addressdetails: 1, extratags: 1, 'accept-language': lang2(o) || undefined })}`,
            headers: { 'User-Agent': UA },
        }),
        response: (r) =>
            (r.json() || []).map((p: any) => {
                const lat = +p.lat,
                    lon = +p.lon;
                return {
                    url: osmUrl(p.osm_type, p.osm_id),
                    title: clean(p.name) || clean(String(p.display_name).split(',')[0]),
                    content: clean(p.display_name),
                    geo: Number.isFinite(lat) && Number.isFinite(lon) ? [lat, lon] : undefined,
                    boundingbox: p.boundingbox?.map(Number),
                    kind: [p.category, p.type].filter(Boolean).join('/'),
                    address: p.address,
                    website: p.extratags?.website,
                };
            }),
    }),
    engine({
        id: 'photon',
        name: 'Photon',
        weight: 0.7,
        cat: 'maps',
        maxPage: 1,
        request: (q, o) => {
            const l = lang2(o);
            return {
                url: `https://photon.komoot.io/api/?${qs({ q, limit: 15, lang: PHOTON_LANGS.has(l) ? l : undefined })}`,
            };
        },
        response: (r) =>
            (r.json().features || []).map((f: any) => {
                const p = f.properties || {},
                    [lon, lat] = f.geometry?.coordinates || [];
                const street = [p.street, p.housenumber].filter(Boolean).join(' ');
                const where = [
                    street,
                    p.postcode && p.city ? `${p.postcode} ${p.city}` : p.city,
                    p.district,
                    p.county,
                    p.state,
                    p.country,
                ]
                    .filter((x, i, a) => x && x !== p.name && a.indexOf(x) === i)
                    .join(', ');
                return {
                    url: osmUrl(p.osm_type, p.osm_id),
                    title: clean(p.name) || street || clean(p.city),
                    content: where,
                    geo: Number.isFinite(lat) && Number.isFinite(lon) ? [lat, lon] : undefined,
                    kind: [p.osm_key, p.osm_value].filter(Boolean).join('/'),
                    boundingbox: Array.isArray(p.extent)
                        ? [p.extent[3], p.extent[1], p.extent[0], p.extent[2]]
                        : undefined,
                };
            }),
    }),
];
