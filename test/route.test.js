import { afterEach, expect, test } from 'bun:test';
import { route } from '../src/route.js';

const real = globalThis.fetch;
afterEach(() => {
    globalThis.fetch = real;
});
const way = (d) => ({
    distance: d,
    duration: d / 10,
    geometry: {
        coordinates: [
            [29, 41],
            [29.01, 41.01],
        ],
    },
    legs: [{ steps: [{ maneuver: { type: 'depart', location: [29, 41] }, name: 'Yol', distance: d }] }],
});

test('the best route comes with up to two others the router offered', async () => {
    let asked = '';
    globalThis.fetch = async (u) => {
        asked = String(u);
        return new Response(
            JSON.stringify({ code: 'Ok', routes: [way(1000), way(1200), way(1500), way(2000)] }),
            { status: 200, headers: { 'content-type': 'application/json' } },
        );
    };
    const r = await route([41, 29], [41.01, 29.01], 'car');
    expect(asked).toContain('alternatives=2');
    expect(r.distance).toBe(1000);
    expect(r.alts.map((a) => a.distance)).toEqual([1200, 1500]);
    expect(r.line[0]).toEqual([41, 29]);
});

test('a router with no other way gives an empty list', async () => {
    globalThis.fetch = async () =>
        new Response(JSON.stringify({ code: 'Ok', routes: [way(800)] }), { status: 200 });
    expect((await route([41, 29], [41.01, 29.01], 'foot')).alts).toEqual([]);
});
