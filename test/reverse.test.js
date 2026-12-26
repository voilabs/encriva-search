import { afterEach, expect, test } from 'bun:test';
import { reverse } from '../src/route.js';

const real = globalThis.fetch;
afterEach(() => {
    globalThis.fetch = real;
});
const answer = (...features) => {
    globalThis.fetch = async () =>
        new Response(
            JSON.stringify({
                features: features.map(([properties, coordinates]) => ({
                    properties,
                    geometry: { coordinates },
                })),
            }),
            { status: 200 },
        );
};

test('a place right under the point is named, with its OpenStreetMap id', async () => {
    answer([
        {
            osm_type: 'W',
            osm_id: 5,
            osm_key: 'amenity',
            osm_value: 'fast_food',
            type: 'house',
            name: 'Köfteci',
            street: 'Moda Caddesi',
            housenumber: '12',
            district: 'Moda',
            city: 'Kadıköy',
            postcode: '34710',
            state: 'İstanbul',
            country: 'Türkiye',
        },
        [29.0001, 41],
    ]);
    expect(await reverse([41, 29])).toEqual({
        name: 'Köfteci',
        detail: 'Moda Caddesi 12, Moda, 34710 Kadıköy, İstanbul, Türkiye',
        osm: 'way/5',
        type: 'fast food',
        at: [41, 29.0001],
    });
});

test('away from any place it is the street, and a phone number is no house number', async () => {
    answer([
        {
            osm_type: 'N',
            osm_id: 7,
            osm_key: 'shop',
            osm_value: 'yes',
            type: 'house',
            name: 'Uzak',
            street: 'Ordu Caddesi',
            housenumber: '02124555700',
            city: 'Fatih',
            country: 'Türkiye',
        },
        [29.002, 41],
    ]);
    expect(await reverse([41, 29])).toEqual({ name: 'Ordu Caddesi', detail: 'Fatih, Türkiye' });
});

test('nothing near: null, and a broken point is refused', async () => {
    answer();
    expect(await reverse([40.8, 28.6])).toBeNull();
    await expect(reverse([100, 0])).rejects.toThrow();
});
