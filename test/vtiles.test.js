import { test, expect, beforeAll } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
    zxyToTileId,
    readDirectory,
    writeDirectory,
    readHeader,
    writeHeader,
    findTile,
    Compression,
} from '../src/pmtiles.js';

test('tile ids follow the PMTiles Hilbert order', () => {
    expect(zxyToTileId(0, 0, 0)).toBe(0);
    expect([zxyToTileId(1, 0, 0), zxyToTileId(1, 0, 1), zxyToTileId(1, 1, 1), zxyToTileId(1, 1, 0)]).toEqual([
        1, 2, 3, 4,
    ]);
    expect(zxyToTileId(2, 0, 0)).toBe(5);
});

test('directories and headers survive a round trip, large offsets included', () => {
    const e = [
        { tileId: 0, offset: 0, length: 10, runLength: 1 },
        { tileId: 1, offset: 10, length: 20, runLength: 3 },
        { tileId: 9, offset: 6e10, length: 5, runLength: 1 },
    ];
    expect(readDirectory(writeDirectory(e))).toEqual(e);
    expect(findTile(e, 2)).toBe(e[1]);
    expect(findTile(e, 5)).toBeNull();
    const h = readHeader(
        writeHeader({
            rootOffset: 127,
            rootLength: 9,
            metadataOffset: 136,
            metadataLength: 2,
            leafOffset: 138,
            leafLength: 0,
            dataOffset: 138,
            dataLength: 6e10,
            addressed: 5,
            entries: 3,
            contents: 3,
            clustered: true,
            internalCompression: 2,
            tileCompression: 2,
            tileType: 1,
            minZoom: 0,
            maxZoom: 15,
            minLon: 28.85,
            minLat: 40.95,
            maxLon: 29.15,
            maxLat: 41.12,
            centerZoom: 12,
            centerLon: 29,
            centerLat: 41,
        }),
    );
    expect(h.dataLength).toBe(6e10);
    expect(h.maxLat).toBeCloseTo(41.12, 6);
});

// A two-tile file on disk, served by the real route functions.
let v;
beforeAll(async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ose-vt-'));
    const tile = Bun.gzipSync(new Uint8Array([1, 2, 3]));
    const root = Bun.gzipSync(
        writeDirectory([{ tileId: 0, offset: 0, length: tile.byteLength, runLength: 1 }]),
    );
    const meta = Bun.gzipSync(new TextEncoder().encode('{}'));
    const head = writeHeader({
        rootOffset: 127,
        rootLength: root.byteLength,
        metadataOffset: 127 + root.byteLength,
        metadataLength: meta.byteLength,
        leafOffset: 127 + root.byteLength + meta.byteLength,
        leafLength: 0,
        dataOffset: 127 + root.byteLength + meta.byteLength,
        dataLength: tile.byteLength,
        addressed: 1,
        entries: 1,
        contents: 1,
        clustered: true,
        internalCompression: Compression.gzip,
        tileCompression: Compression.gzip,
        tileType: 1,
        minZoom: 0,
        maxZoom: 2,
        minLon: -180,
        minLat: -85,
        maxLon: 180,
        maxLat: 85,
        centerZoom: 0,
        centerLon: 0,
        centerLat: 0,
    });
    process.env.MAP_PMTILES = join(dir, 'map.pmtiles');
    await Bun.write(process.env.MAP_PMTILES, new Blob([head, root, meta, tile]));
    v = await import('../src/vtiles.js');
});

test('/vt serves stored tiles gzipped, 204 for empty ones, 400 for bad ones', async () => {
    expect((await v.vectorInfo()).max).toBe(2);
    const ok = await v.serveVector('0', '0', '0');
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-encoding')).toBe('gzip');
    expect([...Bun.gunzipSync(new Uint8Array(await ok.arrayBuffer()))]).toEqual([1, 2, 3]);
    expect((await v.serveVector('1', '1', '1')).status).toBe(204);
    expect((await v.serveVector('1', '2', '0')).status).toBe(400);
    expect((await v.serveVector('a', '0', '0')).status).toBe(400);
});

test('/glyphs takes only the fonts our style uses and well-formed ranges', async () => {
    expect((await v.serveGlyphs('../../etc', '0-255.pbf')).status).toBe(404);
    expect((await v.serveGlyphs('Comic Sans', '0-255.pbf')).status).toBe(404);
    expect((await v.serveGlyphs('Noto Sans Regular', '../x')).status).toBe(404);
});

test('a local file is read as the Protomaps schema', async () => {
    expect((await v.vectorInfo()).schema).toBe('protomaps');
});
