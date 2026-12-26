import { expect, test } from 'bun:test';
import { pickPlaces, tilePoints } from '../src/placetiles.js';

// A tiny tile written by hand: one layer "poi", one point with a name and a rank.
const enc = new TextEncoder();
const varint = (n) => {
    const o = [];
    do {
        o.push((n % 128) | (n > 127 ? 128 : 0));
        n = Math.floor(n / 128);
    } while (n);
    return o;
};
const len = (f, b) => [...varint(f * 8 + 2), ...varint(b.length), ...b],
    int = (f, n) => [...varint(f * 8), ...varint(n)];
const str = (f, s) => len(f, [...enc.encode(s)]);
const layer = (name) =>
    len(3, [
        ...int(15, 2),
        ...str(1, name),
        ...len(2, [
            ...int(1, 123456789011),
            ...len(2, [0, 0, 1, 1]),
            ...int(3, 1),
            ...len(4, [9, ...varint(2048), ...varint(8192)]),
        ]),
        ...str(3, 'name'),
        ...str(3, 'rank'),
        ...len(4, str(1, 'Ayasofya')),
        ...len(4, int(5, 7)),
        ...int(5, 4096),
    ]);

test('points of the asked layer are read with id, place and tags', () => {
    expect(tilePoints(new Uint8Array([...layer('water'), ...layer('poi')]), 'poi')).toEqual([
        { id: 123456789011, x: 0.25, y: 1, tags: { name: 'Ayasofya', rank: 7 } },
    ]);
});

test('the best known come first; offices and second entries of a name do not count', () => {
    const p = (name, subclass, langs) => ({
        tags: {
            name,
            subclass,
            ...Object.fromEntries(Array.from({ length: langs }, (_, i) => [`name:${i}`, name])),
        },
    });
    const got = pickPlaces([
        p('Köşe Camii', 'muslim', 0),
        p('Ayasofya', 'muslim', 71),
        p('FedEx', 'courier', 90),
        p('Topkapı', 'castle', 60),
        p('Topkapı', 'museum', 63),
        p('Bakkal', 'convenience', 5),
    ]);
    expect(got.map((x) => x.tags.name + ' ' + x.tags.subclass)).toEqual([
        'Ayasofya muslim',
        'Topkapı museum',
        'Köşe Camii muslim',
    ]);
});
