// Cuts an area out of a Protomaps world build (OpenStreetMap vector tiles, one PMTiles file) and writes
// it to a local file (MAP_PMTILES; set it to the written path, the server then uses it instead of OpenFreeMap). Optional; run once, by the operator;
// at runtime nothing is fetched from Protomaps. Only the needed byte ranges are downloaded.
//
//   bun scripts/map-extract.js --area=istanbul              (city centre, about 20 MB)
//   bun scripts/map-extract.js --area=turkey --maxzoom=14   (several GB at zoom 15; check the estimate)
//   bun scripts/map-extract.js --bbox=26,36,45,42.2 --maxzoom=13 --out=data/map.pmtiles
//
// Before the tiles are fetched it prints the size; past 1 GB it stops unless --yes is given.
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { Reader, zxyToTileId, writeHeader, writeDirectory, Compression } from '../src/pmtiles.js';

const AREAS = {
    istanbul: [28.85, 40.95, 29.15, 41.12],
    'istanbul-all': [28.0, 40.8, 29.95, 41.6],
    turkey: [25.6, 35.8, 44.9, 42.2],
};
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const bbox = (arg('bbox') || '').split(',').map(Number).filter(Number.isFinite);
const area = bbox.length === 4 ? bbox : AREAS[arg('area', 'istanbul')];
if (!area) {
    console.error(
        'unknown --area; use ' + Object.keys(AREAS).join(', ') + ' or --bbox=minLon,minLat,maxLon,maxLat',
    );
    process.exit(1);
}
const maxZoom = Math.min(15, Number(arg('maxzoom', 15)));
const out = arg('out', process.env.MAP_PMTILES || 'data/map.pmtiles');
const UA = 'Encriva/1.0 (self-hosted metasearch; map extract)';

let source = arg('source');
if (!source) {
    const builds = await (
        await fetch('https://build-metadata.protomaps.dev/builds.json', { headers: { 'user-agent': UA } })
    ).json();
    source = 'https://build.protomaps.com/' + builds.at(-1).key;
}
console.log(`source ${source}\narea ${area.join(',')} zoom 0-${maxZoom} -> ${out}`);

let fetched = 0;
const read = async (offset, length) => {
    for (let tries = 0; ; tries++) {
        try {
            const r = await fetch(source, {
                headers: { range: `bytes=${offset}-${offset + length - 1}`, 'user-agent': UA },
            });
            if (r.status !== 206) throw new Error('HTTP ' + r.status);
            const b = new Uint8Array(await r.arrayBuffer());
            fetched += b.byteLength;
            return b;
        } catch (e) {
            if (tries >= 3) throw e;
            await Bun.sleep(1000 * (tries + 1));
        }
    }
};
const src = new Reader(read);
const h = await src.open();
if (h.tileCompression !== Compression.gzip && h.tileCompression !== Compression.none)
    throw new Error('unexpected tile compression');

// Every tile of the area, level by level.
const lonX = (lon, n) => Math.floor(((lon + 180) / 360) * n);
const latY = (lat, n) => {
    const r = (lat * Math.PI) / 180;
    return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
};
const ids = [];
for (let z = h.minZoom; z <= Math.min(maxZoom, h.maxZoom); z++) {
    const n = 2 ** z;
    const x0 = Math.max(0, lonX(area[0], n)),
        x1 = Math.min(n - 1, lonX(area[2], n));
    const y0 = Math.max(0, latY(area[3], n)),
        y1 = Math.min(n - 1, latY(area[1], n));
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) ids.push(zxyToTileId(z, x, y));
}
ids.sort((a, b) => a - b);
console.log(`${ids.length} tiles; looking them up…`);

// Where each tile is in the source (leaf directories are fetched on the way, a few at a time).
const found = [];
for (let i = 0; i < ids.length; i += 64) {
    const part = await Promise.all(
        ids.slice(i, i + 64).map(async (id) => ({ id, at: await src.locate(id) })),
    );
    for (const p of part) if (p.at) found.push(p);
}
const unique = [...new Map(found.map((f) => [f.at.offset, f.at])).values()].sort(
    (a, b) => a.offset - b.offset,
);
const total = unique.reduce((s, u) => s + u.length, 0);
console.log(
    `${found.length} tiles with data, ${unique.length} distinct, ${(total / 1e6).toFixed(1)} MB to download`,
);
if (total > 1e9 && !process.argv.includes('--yes')) {
    console.error('more than 1 GB: run again with --yes to download it, or lower --maxzoom / the area');
    process.exit(2);
}

// Neighbouring tiles are fetched together: ranges closer than 256 KB, at most 8 MB per request.
const groups = [];
for (const u of unique) {
    const g = groups.at(-1);
    if (g && u.offset - (g.start + g.len) < 256 * 1024 && u.offset + u.length - g.start < 8 * 1024 * 1024) {
        g.len = u.offset + u.length - g.start;
        g.items.push(u);
    } else groups.push({ start: u.offset, len: u.length, items: [u] });
}
const bytes = new Map();
let done = 0;
for (let i = 0; i < groups.length; i += 6) {
    await Promise.all(
        groups.slice(i, i + 6).map(async (g) => {
            const b = await read(g.start, g.len);
            for (const u of g.items)
                bytes.set(u.offset, b.slice(u.offset - g.start, u.offset - g.start + u.length));
        }),
    );
    done = Math.min(groups.length, i + 6);
    process.stdout.write(`\r${done}/${groups.length} requests, ${(fetched / 1e6).toFixed(1)} MB`);
}
console.log();

// The new file: tile data in tile-id order (clustered), equal tiles stored once and runs merged.
const data = [],
    at = new Map(),
    entries = [];
let dataLen = 0;
for (const f of found) {
    let off = at.get(f.at.offset);
    if (off === undefined) {
        off = dataLen;
        at.set(f.at.offset, off);
        const b = bytes.get(f.at.offset);
        data.push(b);
        dataLen += b.byteLength;
    }
    const last = entries.at(-1);
    if (last && last.offset === off && last.tileId + last.runLength === f.id) last.runLength++;
    else entries.push({ tileId: f.id, offset: off, length: f.at.length, runLength: 1 });
}
const gz = (b) => Bun.gzipSync(b);
let root = gz(writeDirectory(entries)),
    leaves = new Uint8Array(0);
for (let size = 4096; 127 + root.byteLength > 16384; size *= 2) {
    const parts = [],
        rootEntries = [];
    let len = 0;
    for (let i = 0; i < entries.length; i += size) {
        const leaf = gz(writeDirectory(entries.slice(i, i + size)));
        rootEntries.push({ tileId: entries[i].tileId, offset: len, length: leaf.byteLength, runLength: 0 });
        parts.push(leaf);
        len += leaf.byteLength;
    }
    leaves = Buffer.concat(parts);
    root = gz(writeDirectory(rootEntries));
}
const meta = await src.metadata();
meta.description = `Cut from ${source.split('/').pop()} by Encriva: ${area.join(',')}, zoom 0-${maxZoom}`;
const metaBytes = gz(new TextEncoder().encode(JSON.stringify(meta)));
const head = {
    ...h,
    clustered: true,
    internalCompression: Compression.gzip,
    rootOffset: 127,
    rootLength: root.byteLength,
    metadataOffset: 127 + root.byteLength,
    metadataLength: metaBytes.byteLength,
    leafOffset: 127 + root.byteLength + metaBytes.byteLength,
    leafLength: leaves.byteLength,
    dataOffset: 127 + root.byteLength + metaBytes.byteLength + leaves.byteLength,
    dataLength: dataLen,
    addressed: found.length,
    entries: entries.length,
    contents: data.length,
    maxZoom: Math.min(maxZoom, h.maxZoom),
    minLon: area[0],
    minLat: area[1],
    maxLon: area[2],
    maxLat: area[3],
    centerZoom: Math.min(12, maxZoom),
    centerLon: (area[0] + area[2]) / 2,
    centerLat: (area[1] + area[3]) / 2,
};
mkdirSync(dirname(out), { recursive: true });
await Bun.write(out, new Blob([writeHeader(head), root, metaBytes, leaves, ...data]));
console.log(
    `wrote ${out}: ${((127 + root.byteLength + metaBytes.byteLength + leaves.byteLength + dataLen) / 1e6).toFixed(1)} MB, ${found.length} tiles`,
);
