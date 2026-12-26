// Public transport for the directions of the maps tab, anywhere in the world the timetables are open:
// Transitous (transitous.org), a community service over the open data of cities and operators, speaking the
// MOTIS API. As with the other ways of travel it is this server that asks, and nothing is logged or cached.
// Its rules: open source, not commercial, few requests (720 a day before talking to them), a contact in the
// user agent (TRANSIT_CONTACT) and a visible link to its sources. TRANSIT_URL points at a MOTIS of your own.
import { fetchText } from './http.js';
import { okPoint } from './route.js';
import type { LatLon, Upstream } from './types.js';

const contact = (process.env.TRANSIT_CONTACT || '')
    .replace(/[^\x20-\x7e]|[()]/g, '')
    .trim()
    .slice(0, 120);
const UA = `Encriva/1.0 (self-hosted metasearch; directions${contact ? '; ' + contact : ''})`;
const BASE = (process.env.TRANSIT_URL || 'https://api.transitous.org').replace(/\/+$/, '');
const WAYS = 5;
// Transitous asks for at most 720 requests a day before talking to them: past TRANSIT_DAILY (default 720
// on their public server, no limit on your own MOTIS) transit is off until the next UTC day.
const PUBLIC = !process.env.TRANSIT_URL;
const DAILY =
    Number(process.env.TRANSIT_DAILY) > 0 ? Number(process.env.TRANSIT_DAILY) : PUBLIC ? 720 : Infinity;
let day = '',
    used = 0;
const takeQuota = () => {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== day) {
        day = today;
        used = 0;
    }
    if (used >= DAILY) throw Object.assign(new Error('transit quota'), { quota: true });
    used++;
};
if (PUBLIC && !contact)
    console.warn('[transit] TRANSIT_CONTACT is not set: Transitous asks for a contact in the user agent');

const KIND: Record<string, string> = {
    WALK: 'walk',
    BUS: 'bus',
    COACH: 'bus',
    SUBWAY: 'metro',
    TRAM: 'tram',
    FERRY: 'ferry',
    AIRPLANE: 'plane',
    FUNICULAR: 'cable',
    AERIAL_LIFT: 'cable',
    AREAL_LIFT: 'cable',
    CABLE_CAR: 'cable',
    SUBURBAN: 'rail',
    METRO: 'rail',
    RAIL: 'rail',
    HIGHSPEED_RAIL: 'rail',
    LONG_DISTANCE: 'rail',
    NIGHT_RAIL: 'rail',
    REGIONAL_RAIL: 'rail',
    REGIONAL_FAST_RAIL: 'rail',
};
const clean = (s: unknown, max = 120) =>
    String(s ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max);
const at = (p: { lat: number; lon: number }): LatLon => [+p.lat.toFixed(6), +p.lon.toFixed(6)];

/** An encoded polyline as [lat, lon] points. */
export function decode(s: string, precision = 5): LatLon[] {
    const out: LatLon[] = [],
        f = 10 ** precision;
    let i = 0,
        lat = 0,
        lon = 0;
    const next = () => {
        let n = 0,
            mul = 1,
            b: number; // no bit shifts: precision 7 leaves 32 bits
        do {
            b = s.charCodeAt(i++) - 63;
            if (!(b >= 0)) throw new Error('bad polyline');
            n += (b & 31) * mul;
            mul *= 32;
        } while (b >= 32);
        return n % 2 ? -(n + 1) / 2 : n / 2;
    };
    while (i < s.length) {
        lat += next();
        lon += next();
        out.push([+(lat / f).toFixed(6), +(lon / f).toFixed(6)]);
    }
    return out;
}

/** The line's own colour with a readable text on it; none when it is missing or too pale to see on a map. */
export function lineColor(hex: unknown): { color?: string; ink?: string } {
    const m = /^#?([0-9a-f]{6})$/i.exec(typeof hex === 'string' ? hex : '');
    if (!m) return {};
    const [r, g, b] = [0, 2, 4].map((i) => {
        const c = parseInt(m[1]!.slice(i, i + 2), 16) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    const lum = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    if (lum > 0.8) return {};
    return { color: '#' + m[1]!.toLowerCase(), ink: lum > 0.3 ? '#111111' : '#ffffff' };
}

/** The name on the line's sign; some feeds only have a trip number there, which says nothing to a reader. */
const lineName = (l: Upstream): string =>
    [l.displayName, l.routeShortName, l.routeLongName]
        .map((x) => clean(x, 32))
        .find((x) => x && !/^\d{6,}$/.test(x)) ?? '';

type Stop = { name: string; at: LatLon; time?: string; track?: string };
const stop = (p: Upstream, time?: string): Stop => ({
    name: clean(p.name),
    at: at(p),
    ...(time && { time }),
    ...(clean(p.track, 12) && { track: clean(p.track, 12) }),
});
export type Leg = {
    kind: string;
    duration: number;
    line: LatLon[];
    from: Stop;
    to: Stop;
    distance?: number;
    name?: string;
    color?: string;
    ink?: string;
    headsign?: string;
    agency?: string;
    live?: boolean;
    stops?: Stop[];
};
function leg(l: Upstream): Leg {
    const kind = KIND[l.mode] ?? 'other';
    let line: LatLon[] = [];
    try {
        line = decode(l.legGeometry?.points ?? '', l.legGeometry?.precision);
    } catch {
        /* drawn straight below */
    }
    if (line.length < 2) line = [at(l.from), ...(l.intermediateStops ?? []).map(at), at(l.to)];
    const base = {
        kind,
        duration: Math.round(l.duration),
        line,
        from: stop(l.from, l.startTime),
        to: stop(l.to, l.endTime),
    };
    if (kind === 'walk') return { ...base, distance: Math.round(l.distance ?? 0) };
    return {
        ...base,
        name: lineName(l),
        ...lineColor(l.routeColor),
        headsign: clean(l.headsign) || undefined,
        agency: clean(l.agencyName) || undefined,
        live: l.realTime === true || undefined,
        stops: (l.intermediateStops ?? []).map((s: Upstream) => stop(s, s.arrival || s.departure)),
    };
}

/** MOTIS itineraries as our ways: the same lines between the same stops are one way with its later departures. */
export type Way = {
    duration: number;
    distance: number;
    line: LatLon[];
    steps: never[];
    legs: Leg[];
    start: string;
    end: string;
    tz?: string;
    transfers: number;
    next: string[];
};
export function shapeTransit(j: Upstream, arrive = false): Way[] {
    const ways = new Map<string, Way>();
    const list: Upstream[] = (Array.isArray(j?.itineraries) ? j.itineraries : []).filter(
        (i: Upstream) =>
            i.legs?.some((l: Upstream) => l.mode !== 'WALK') && !i.legs.some((l: Upstream) => l.cancelled),
    );
    list.sort(
        (a, b) =>
            (arrive
                ? Date.parse(b.startTime) - Date.parse(a.startTime)
                : Date.parse(a.endTime) - Date.parse(b.endTime)) || a.duration - b.duration,
    );
    for (const i of list) {
        const legs: Leg[] = i.legs
            .map(leg)
            .filter(
                (l: Leg, _n: number, all: Leg[]) =>
                    l.kind !== 'walk' || l.duration >= 30 || (l.distance ?? 0) >= 30 || all.length === 1,
            );
        const rides = legs.filter((l) => l.kind !== 'walk');
        const key = rides.map((l) => [l.name, l.from.name, l.to.name].join('|')).join('>');
        const same = ways.get(key);
        if (same) {
            if (
                !arrive &&
                same.next.length < 3 &&
                i.startTime > same.start &&
                !same.next.includes(i.startTime)
            )
                same.next.push(i.startTime);
            continue;
        }
        if (ways.size >= WAYS) continue;
        ways.set(key, {
            duration: Math.round(i.duration),
            distance: legs.reduce((n, l) => n + (l.distance ?? 0), 0),
            line: legs.flatMap((l) => l.line),
            steps: [],
            legs,
            start: i.startTime,
            end: i.endTime,
            tz: clean(i.legs[0].from.tz, 40) || undefined,
            transfers: Math.max(0, rides.length - 1),
            next: [],
        });
    }
    return [...ways.values()];
}

/** Journeys from `from` to `to` ([lat, lon] each), leaving at `time` (ISO, now when missing) or arriving by it. */
export async function transit(
    from: unknown,
    to: unknown,
    { time, arrive = false }: { time?: string; arrive?: boolean } = {},
    tor = false,
) {
    if (!okPoint(from) || !okPoint(to)) throw new Error('bad request');
    const when = time ? new Date(time) : new Date();
    if (Number.isNaN(+when)) throw new Error('bad request');
    const p = ([lat, lon]: LatLon) => `${lat.toFixed(5)},${lon.toFixed(5)}`;
    const q = new URLSearchParams({
        fromPlace: p(from),
        toPlace: p(to),
        numItineraries: '6',
        time: when.toISOString(),
        ...(arrive && { arriveBy: 'true' }),
    });
    takeQuota();
    const r = await fetchText(`${BASE}/api/v5/plan?${q}`, {
        headers: { 'user-agent': UA, accept: 'application/json' },
        timeout: tor ? 25000 : 15000,
        maxBytes: 12 * 1024 * 1024,
    });
    if (r.status !== 200) throw new Error('transit ' + r.status);
    const j = JSON.parse(r.text),
        [best, ...alts] = shapeTransit(j, arrive);
    // The time zone of the start comes along even without a journey: a time picked there is read in it.
    return best ? { ...best, alts } : { error: 'no route', tz: clean(j.from?.tz, 40) || undefined };
}
