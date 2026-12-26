import { afterEach, expect, test } from 'bun:test';
import { areaNamed, areas, near } from '../src/near.js';
import { nearOf } from '../web/src/lib/nearkinds.ts';

const real = globalThis.fetch;
afterEach(() => {
    globalThis.fetch = real;
});
const place = (id, name, lat, lon, p = {}) => ({
    properties: { osm_type: 'N', osm_id: id, osm_key: 'shop', osm_value: 'alcohol', name, ...p },
    geometry: { coordinates: [lon, lat] },
});
const serve = (answer) => {
    const asked = [];
    globalThis.fetch = async (u) => {
        asked.push(String(u));
        const a = answer(String(u));
        return new Response(JSON.stringify(a ?? {}), { status: a ? 200 : 500 });
    };
    return asked;
};

test('searches for a kind of place are told from searches for one place', () => {
    expect(nearOf('tekel')).toMatchObject({ area: '', kind: { name: 'tekel' } });
    expect(nearOf('Yakınımdaki eczaneler')).toMatchObject({
        area: '',
        duty: false,
        kind: { tags: ['amenity:pharmacy'] },
    });
    expect(nearOf('nöbetçi eczane')).toMatchObject({ area: '', duty: true });
    expect(nearOf('kadıköy kafe')).toMatchObject({
        area: 'kadıköy',
        kind: { tags: ['amenity:cafe', 'shop:coffee'] },
    });
    expect(nearOf("Beşiktaş'ta benzin istasyonu")).toMatchObject({ area: 'beşiktaş' });
    expect(nearOf('kahve dünyası')).toMatchObject({ area: '', kind: { name: 'kahve dünyası' } });
    // Names of one place, not kinds.
    for (const q of ['Galata Kulesi', 'Gülhane Parkı', 'Acıbadem Hastanesi', 'kadıköy', ''])
        expect(nearOf(q)).toBeNull();
});

test('places around a point come nearest first, once each, with hours when they are known', async () => {
    const asked = serve((u) =>
        u.includes('/reverse')
            ? { features: [place(1, 'Uzak', 41.02, 29), place(2, 'Yakın', 41.001, 29), place(3, '', 41, 29)] }
            : u.includes('/api/')
              ? {
                    features: [
                        place(2, 'Yakın', 41.001, 29),
                        place(4, 'Orta Tekel', 41.01, 29),
                        place(5, 'Tekstil', 41, 29),
                    ],
                }
              : [{ osm_type: 'node', osm_id: 2, extratags: { opening_hours: '24/7' } }],
    );
    const got = await near({ at: [41.00012, 29.00012], tags: ['shop:alcohol'], name: 'tekel', in: ['shop'] });
    expect(got.map((r) => r.title)).toEqual(['Yakın', 'Orta Tekel', 'Uzak']);
    expect(got[0].place.hours).toBe('24/7');
    // The exact position never leaves the server.
    expect(asked.some((u) => u.includes('00012'))).toBe(false);
});

test('one source down leaves the other; all down is an error, not "nothing nearby"', async () => {
    serve((u) => (u.includes('/reverse') ? { features: [place(1, 'Dükkân', 41, 29)] } : null));
    expect(await near({ at: [41, 29], tags: ['shop:alcohol'], name: 'tekel' })).toHaveLength(1);
    serve(() => null);
    await expect(near({ at: [41, 29], tags: ['shop:alcohol'] })).rejects.toThrow();
});

test('areas: the larger namesake first; words that name no area give none', async () => {
    const area = (name, value, city, state) => ({
        properties: { name, osm_value: value, city, state },
        geometry: { coordinates: [29, 41] },
    });
    serve(() => ({
        features: [
            area('Kadıköy', 'village', 'Haymana', 'Ankara'),
            area('Kadıköy', 'town', undefined, 'İstanbul'),
            area('Kadıköyü', 'city'),
        ],
    }));
    expect((await areas('kadıköy'))[0].detail).toBe('İstanbul');
    expect((await areaNamed('kadıköy istanbul'))?.name).toBe('Kadıköy');
    expect(await areaNamed('molası')).toBeNull();
});
