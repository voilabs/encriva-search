// Reading places out of vector tiles and choosing the ones worth a pin from afar (src/mappoints.ts serves them).

/** A small reader of Mapbox Vector Tiles: the point features of one layer, as { id, x, y (0..1 in the tile), tags }. */
export type TileValue = string | number | boolean | undefined;
export type TilePoint = { id: number | undefined; x: number; y: number; tags: Record<string, TileValue> };

export function tilePoints(buf: Uint8Array, layerName: string): TilePoint[] {
    const text = new TextDecoder(),
        view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    let at = 0;
    const varint = () => {
        let v = 0,
            m = 1,
            b: number;
        do {
            b = buf[at++]!;
            v += (b & 127) * m;
            m *= 128;
        } while (b > 127);
        return v;
    };
    /** Calls on(field, wire type) for each field up to `end`; what it does not read itself is skipped. */
    const fields = (end: number, on: (field: number, type: number) => boolean) => {
        while (at < end) {
            const key = varint(),
                type = key & 7,
                start = at;
            if (on(key >> 3, type) === true) continue;
            at = start;
            if (type === 0) varint();
            else if (type === 1) at += 8;
            else if (type === 5) at += 4;
            else if (type === 2) {
                const n = varint();
                at += n;
            } else throw new Error('bad tile');
        }
    };
    const bytes = (): [number, number] => {
        const n = varint(),
            s = at;
        at += n;
        return [s, at];
    };
    const str = () => {
        const [s, e] = bytes();
        return text.decode(buf.subarray(s, e));
    };
    const value = () => {
        const end = varint() + at;
        let v: TileValue;
        fields(end, (f) => {
            if (f === 1) v = str();
            else if (f === 2) {
                v = view.getFloat32(at, true);
                at += 4;
            } else if (f === 3) {
                v = view.getFloat64(at, true);
                at += 8;
            } else if (f === 4 || f === 5) v = varint();
            else if (f === 6) {
                const n = varint();
                v = n % 2 ? -(n + 1) / 2 : n / 2;
            } else if (f === 7) v = !!varint();
            else return false;
            return true;
        });
        return v;
    };
    const out: TilePoint[] = [];
    fields(buf.length, (f) => {
        if (f !== 3) return false;
        const end = varint() + at;
        let name = '',
            extent = 4096;
        const keys: string[] = [],
            values: TileValue[] = [],
            feats: [number, number][] = [];
        fields(end, (g) => {
            if (g === 1) name = str();
            else if (g === 2) feats.push(bytes());
            else if (g === 3) keys.push(str());
            else if (g === 4) values.push(value());
            else if (g === 5) extent = varint();
            else return false;
            return true;
        });
        if (name === layerName)
            for (const [s, e] of feats) {
                let id: number | undefined,
                    type: number | undefined,
                    tags: [number, number] | undefined,
                    geo: [number, number] | undefined;
                at = s;
                fields(e, (g) => {
                    if (g === 1) id = varint();
                    else if (g === 2) tags = bytes();
                    else if (g === 3) type = varint();
                    else if (g === 4) geo = bytes();
                    else return false;
                    return true;
                });
                if (type !== 1 || !geo) continue;
                const t: Record<string, TileValue> = {};
                if (tags)
                    for (at = tags[0]; at < tags[1];) {
                        const k = varint();
                        t[keys[k]!] = values[varint()];
                    }
                at = geo[0];
                varint();
                const zig = () => {
                    const n = varint();
                    return n % 2 ? -(n + 1) / 2 : n / 2;
                };
                out.push({ id, x: zig() / extent, y: zig() / extent, tags: t });
            }
        at = end;
        return true;
    });
    return out;
}

// What is worth a pin from afar, with a head start for what people go to. Offices, couriers and embassies carry names in
// many languages too, and are left out.
const FAITH = [
    'muslim',
    'christian',
    'jewish',
    'buddhist',
    'shinto',
    'hindu',
    'sikh',
    'taoist',
    'place_of_worship',
];
const WORTH: Record<string, number> = {
    attraction: 8,
    museum: 8,
    castle: 8,
    palace: 8,
    monument: 4,
    archaeological_site: 6,
    ruins: 4,
    fort: 6,
    zoo: 14,
    theme_park: 14,
    aquarium: 14,
    stadium: 12,
    mall: 14,
    department_store: 8,
    marketplace: 8,
    station: 8,
    subway: 4,
    ferry_terminal: 4,
    park: 5,
    garden: 3,
    beach: 8,
    theatre: 3,
    arts_centre: 3,
    gallery: 3,
    library: 0,
    hospital: 8,
    university: 5,
    townhall: 2,
    hotel: -6,
    viewpoint: 2,
    ...Object.fromEntries(FAITH.map((f) => [f, 0])),
};
const KEEP = 40;
const langsOf = (t: Record<string, unknown>) => Object.keys(t).filter((k) => k.startsWith('name:')).length;

/** The best of a tile's places, best first, one per name. */
export function pickPlaces(points: TilePoint[]) {
    const seen = new Set<TileValue>();
    return points
        .filter((p) => p.tags.name && Object.hasOwn(WORTH, String(p.tags.subclass)))
        .map((p) => ({ ...p, score: langsOf(p.tags) + WORTH[String(p.tags.subclass)]! }))
        .sort((a, b) => b.score - a.score)
        .filter((p) => !seen.has(p.tags.name) && seen.add(p.tags.name))
        .slice(0, KEEP);
}
