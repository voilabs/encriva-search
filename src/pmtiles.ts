// PMTiles v3 (https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md), read and written without
// a library: the server reads vector tiles from a local file with it, and scripts/map-extract.js writes a
// small area cut out of a remote build. Only the parts both need: header, directories, tile lookup.

export const Compression = { unknown: 0, none: 1, gzip: 2, brotli: 3, zstd: 4 };
export const TileType = { unknown: 0, mvt: 1, png: 2, jpeg: 3, webp: 4, avif: 5 };
const HEADER = 127;

export type Header = {
    rootOffset: number;
    rootLength: number;
    metadataOffset: number;
    metadataLength: number;
    leafOffset: number;
    leafLength: number;
    dataOffset: number;
    dataLength: number;
    addressed: number;
    entries: number;
    contents: number;
    clustered: boolean;
    internalCompression: number;
    tileCompression: number;
    tileType: number;
    minZoom: number;
    maxZoom: number;
    minLon: number;
    minLat: number;
    maxLon: number;
    maxLat: number;
    centerZoom: number;
    centerLon: number;
    centerLat: number;
};
export type Entry = { tileId: number; offset: number; length: number; runLength: number };
type Bytes = Uint8Array | ArrayBuffer;

const u64 = (v: DataView, o: number) => v.getUint32(o, true) + v.getUint32(o + 4, true) * 2 ** 32;
const setU64 = (v: DataView, o: number, n: number) => {
    v.setUint32(o, n % 2 ** 32, true);
    v.setUint32(o + 4, Math.floor(n / 2 ** 32), true);
};

/** The 127-byte header. */
export function readHeader(buf: Bytes): Header {
    const b = new Uint8Array(buf),
        v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (new TextDecoder().decode(b.subarray(0, 7)) !== 'PMTiles' || b[7] !== 3)
        throw new Error('not a PMTiles v3 file');
    return {
        rootOffset: u64(v, 8),
        rootLength: u64(v, 16),
        metadataOffset: u64(v, 24),
        metadataLength: u64(v, 32),
        leafOffset: u64(v, 40),
        leafLength: u64(v, 48),
        dataOffset: u64(v, 56),
        dataLength: u64(v, 64),
        addressed: u64(v, 72),
        entries: u64(v, 80),
        contents: u64(v, 88),
        clustered: b[96] === 1,
        internalCompression: b[97]!,
        tileCompression: b[98]!,
        tileType: b[99]!,
        minZoom: b[100]!,
        maxZoom: b[101]!,
        minLon: v.getInt32(102, true) / 1e7,
        minLat: v.getInt32(106, true) / 1e7,
        maxLon: v.getInt32(110, true) / 1e7,
        maxLat: v.getInt32(114, true) / 1e7,
        centerZoom: b[118]!,
        centerLon: v.getInt32(119, true) / 1e7,
        centerLat: v.getInt32(123, true) / 1e7,
    };
}

export function writeHeader(h: Header): Uint8Array {
    const b = new Uint8Array(HEADER),
        v = new DataView(b.buffer);
    b.set(new TextEncoder().encode('PMTiles'));
    b[7] = 3;
    [
        h.rootOffset,
        h.rootLength,
        h.metadataOffset,
        h.metadataLength,
        h.leafOffset,
        h.leafLength,
        h.dataOffset,
        h.dataLength,
        h.addressed,
        h.entries,
        h.contents,
    ].forEach((n, i) => setU64(v, 8 + i * 8, n));
    b[96] = h.clustered ? 1 : 0;
    b[97] = h.internalCompression;
    b[98] = h.tileCompression;
    b[99] = h.tileType;
    b[100] = h.minZoom;
    b[101] = h.maxZoom;
    [h.minLon, h.minLat, h.maxLon, h.maxLat].forEach((n, i) =>
        v.setInt32(102 + i * 4, Math.round(n * 1e7), true),
    );
    b[118] = h.centerZoom;
    v.setInt32(119, Math.round(h.centerLon * 1e7), true);
    v.setInt32(123, Math.round(h.centerLat * 1e7), true);
    return b;
}

/** gzip / none, the two this code meets in practice; the others are refused. */
export function decompress(buf: Bytes, c: number): Uint8Array {
    if (c === Compression.none || c === Compression.unknown) return new Uint8Array(buf);
    if (c === Compression.gzip) return Bun.gunzipSync(new Uint8Array(buf));
    throw new Error('unsupported compression ' + c);
}

// Varints may exceed 2^32 (offsets in a 140 GB file), so they are read with plain arithmetic.
function readVarint(b: Uint8Array, p: { i: number }) {
    let n = 0,
        mul = 1,
        x: number;
    do {
        x = b[p.i++]!;
        n += (x & 0x7f) * mul;
        mul *= 128;
    } while (x & 0x80);
    return n;
}
function pushVarint(out: number[], n: number) {
    while (n >= 128) {
        out.push((n % 128) | 0x80);
        n = Math.floor(n / 128);
    }
    out.push(n);
}

/** A directory: [{ tileId, offset, length, runLength }], runLength 0 meaning "a leaf directory". */
export function readDirectory(raw: Bytes): Entry[] {
    const b = new Uint8Array(raw),
        p = { i: 0 },
        n = readVarint(b, p),
        e: Entry[] = [];
    let id = 0;
    for (let k = 0; k < n; k++) {
        id += readVarint(b, p);
        e.push({ tileId: id, offset: 0, length: 0, runLength: 1 });
    }
    for (let k = 0; k < n; k++) e[k]!.runLength = readVarint(b, p);
    for (let k = 0; k < n; k++) e[k]!.length = readVarint(b, p);
    for (let k = 0; k < n; k++) {
        const v = readVarint(b, p);
        e[k]!.offset = v === 0 && k > 0 ? e[k - 1]!.offset + e[k - 1]!.length : v - 1;
    }
    return e;
}

export function writeDirectory(entries: Entry[]): Uint8Array {
    const out: number[] = [];
    pushVarint(out, entries.length);
    let last = 0;
    for (const e of entries) {
        pushVarint(out, e.tileId - last);
        last = e.tileId;
    }
    for (const e of entries) pushVarint(out, e.runLength);
    for (const e of entries) pushVarint(out, e.length);
    entries.forEach((e, k) =>
        pushVarint(
            out,
            k > 0 && e.offset === entries[k - 1]!.offset + entries[k - 1]!.length ? 0 : e.offset + 1,
        ),
    );
    return new Uint8Array(out);
}

/** The entry holding tileId (a tile, a run of equal tiles, or the leaf directory to look in), or null. */
export function findTile(entries: Entry[], tileId: number): Entry | null {
    let lo = 0,
        hi = entries.length - 1;
    while (lo <= hi) {
        const k = (lo + hi) >> 1,
            d = tileId - entries[k]!.tileId;
        if (d > 0) lo = k + 1;
        else if (d < 0) hi = k - 1;
        else return entries[k]!;
    }
    const e = entries[hi];
    if (e && (e.runLength === 0 || tileId - e.tileId < e.runLength)) return e;
    return null;
}

// Tile ids run along a Hilbert curve, level after level.
const rotate = (n: number, xy: [number, number], rx: number, ry: number) => {
    if (ry === 0) {
        if (rx === 1) {
            xy[0] = n - 1 - xy[0];
            xy[1] = n - 1 - xy[1];
        }
        [xy[0], xy[1]] = [xy[1], xy[0]];
    }
};
export function zxyToTileId(z: number, x: number, y: number): number {
    if (z > 26 || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) throw new Error('tile outside the grid');
    let d = 0;
    const xy: [number, number] = [x, y];
    for (let s = 2 ** z / 2; s >= 1; s /= 2) {
        const rx = (xy[0] & s) > 0 ? 1 : 0,
            ry = (xy[1] & s) > 0 ? 1 : 0;
        d += s * s * ((3 * rx) ^ ry);
        rotate(s, xy, rx, ry);
    }
    return (4 ** z - 1) / 3 + d;
}

/**
 * Reads tiles through `read(offset, length) -> Promise<Uint8Array>`, from a file or over HTTP. Leaf
 * directories are kept (a few hundred at most for a country), so a tile costs one read once warm.
 */
export type ReadFn = (offset: number, length: number) => Promise<Uint8Array>;

export class Reader {
    header?: Header;
    root: Entry[] = [];
    readonly leaves = new Map<number, Entry[]>();
    constructor(readonly read: ReadFn) {}
    async open(): Promise<Header> {
        if (this.header) return this.header;
        const first = await this.read(0, 16384);
        const h = readHeader(first.subarray(0, HEADER));
        this.root = readDirectory(
            decompress(first.subarray(h.rootOffset, h.rootOffset + h.rootLength), h.internalCompression),
        );
        return (this.header = h);
    }
    async metadata(): Promise<Record<string, unknown>> {
        const h = await this.open();
        return JSON.parse(
            new TextDecoder().decode(
                decompress(await this.read(h.metadataOffset, h.metadataLength), h.internalCompression),
            ),
        );
    }
    /** Where tileId's bytes are in the file ({ offset, length }, absolute), or null when it has none. */
    async locate(tileId: number): Promise<{ offset: number; length: number } | null> {
        const h = await this.open();
        let dir = this.root;
        for (let depth = 0; depth < 4; depth++) {
            const e = findTile(dir, tileId);
            if (!e) return null;
            if (e.runLength > 0) return { offset: h.dataOffset + e.offset, length: e.length };
            const key = e.offset;
            let leaf = this.leaves.get(key);
            if (!leaf) {
                leaf = readDirectory(
                    decompress(await this.read(h.leafOffset + e.offset, e.length), h.internalCompression),
                );
                if (this.leaves.size > 2000) this.leaves.delete(this.leaves.keys().next().value!);
                this.leaves.set(key, leaf);
            }
            dir = leaf;
        }
        return null;
    }
    /** The tile's bytes as stored (still compressed with header.tileCompression), or null. */
    async tile(z: number, x: number, y: number): Promise<Uint8Array | null> {
        const h = await this.open();
        if (z < h.minZoom || z > h.maxZoom) return null;
        const at = await this.locate(zxyToTileId(z, x, y));
        return at ? this.read(at.offset, at.length) : null;
    }
}
