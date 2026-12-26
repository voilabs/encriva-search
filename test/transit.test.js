import { afterEach, expect, test } from 'bun:test';
import { decode, lineColor, shapeTransit, transit } from '../src/transit.js';

const real = globalThis.fetch;
afterEach(() => {
    globalThis.fetch = real;
});
const P = (name, lat, lon) => ({ name, lat, lon, tz: 'Asia/Tokyo' });
const trip = (line, start, end, o = {}) => ({
    startTime: start,
    endTime: end,
    duration: (Date.parse(end) - Date.parse(start)) / 1000,
    legs: [
        {
            mode: 'WALK',
            duration: 120,
            distance: 150,
            startTime: start,
            endTime: start,
            from: P('START', 1, 2),
            to: P('A', 1.1, 2),
            legGeometry: { points: '_p~iF~ps|U_ulLnnqC_mqNvxq`@', precision: 5 },
        },
        {
            mode: 'SUBWAY',
            duration: 600,
            startTime: start,
            endTime: end,
            from: P('A', 1.1, 2),
            to: P('B', 1.3, 2),
            displayName: line,
            routeColor: '009952',
            legGeometry: { points: '' },
            intermediateStops: [P('M', 1.2, 2)],
            ...o,
        },
    ],
});

test('polylines decode at any precision', () => {
    expect(decode('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([
        [38.5, -120.2],
        [40.7, -120.95],
        [43.252, -126.453],
    ]);
    expect(decode('ozwyh^_b`_~Fw[v[', 7)[0]).toEqual([52.5251, 13.3694]);
});

test('the same line at other times is one way with its next departures', () => {
    const w = shapeTransit({
        itineraries: [
            trip('4', '2026-01-01T00:10:00Z', '2026-01-01T00:30:00Z'),
            trip('4', '2026-01-01T00:00:00Z', '2026-01-01T00:20:00Z'),
            trip('Q', '2026-01-01T00:05:00Z', '2026-01-01T00:40:00Z'),
            trip('X', '2026-01-01T00:00:00Z', '2026-01-01T00:10:00Z', { cancelled: true }),
        ],
    });
    expect(w.map((x) => x.legs[1].name)).toEqual(['4', 'Q']);
    expect(w[0].start).toBe('2026-01-01T00:00:00Z');
    expect(w[0].next).toEqual(['2026-01-01T00:10:00Z']);
    expect(w[0].tz).toBe('Asia/Tokyo');
    expect(w[0].transfers).toBe(0);
    expect(w[0].legs[1].line).toEqual([
        [1.1, 2],
        [1.2, 2],
        [1.3, 2],
    ]); // no shape: stop to stop
});

test('a bare trip number is not a line name', () => {
    const w = shapeTransit({
        itineraries: [
            trip('6213480', '2026-01-01T00:00:00Z', '2026-01-01T00:10:00Z', { routeLongName: 'Yamanote' }),
        ],
    });
    expect(w[0].legs[1].name).toBe('Yamanote');
});

test('line colours get a readable text, pale ones are dropped', () => {
    expect(lineColor('0038ef')).toEqual({ color: '#0038ef', ink: '#ffffff' });
    expect(lineColor('ffbe00').ink).toBe('#111111');
    expect(lineColor('ffffff')).toEqual({});
    expect(lineColor('red;}')).toEqual({});
});

test('asks for the given time and says when there is nothing', async () => {
    let asked = '';
    globalThis.fetch = async (u) => {
        asked = String(u);
        return new Response('{"from":{"tz":"Asia/Tokyo"},"itineraries":[],"direct":[]}', { status: 200 });
    };
    expect(
        await transit([35.68, 139.76], [35.65, 139.7], { time: '2026-12-18T08:00:00Z', arrive: true }),
    ).toEqual({ error: 'no route', tz: 'Asia/Tokyo' });
    expect(asked).toContain('arriveBy=true');
    expect(asked).toContain('time=2026-12-18T08%3A00%3A00.000Z');
    await expect(transit([95, 0], [0, 0])).rejects.toThrow();
});
