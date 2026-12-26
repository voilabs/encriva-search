// Runs every engine once with a typical query of its category and prints how many results each one
// gave, as JSON. Compare two runs (say before and after a parser change):
//   bun scripts/engine-census.ts > a.json   …change…   bun scripts/engine-census.ts > b.json
//   bun scripts/engine-census.ts --diff a.json b.json
import { search, ENGINES } from '../src/core.js';

const QUERY: Record<string, string> = {
    web: 'open source software',
    images: 'mountain lake',
    videos: 'jazz concert',
    news: 'economy',
    code: 'json parser',
    science: 'neural network',
    music: 'jazz',
    files: 'ubuntu',
    maps: 'berlin',
    social: 'linux',
};

type Census = Record<string, number | string>;

async function census(): Promise<Census> {
    const out: Census = {};
    const list = [...ENGINES] as { id: string; cat?: string }[];
    let next = 0;
    const worker = async () => {
        while (next < list.length) {
            const e = list[next++];
            const cat = e.cat || 'web';
            try {
                const r = await search(QUERY[cat] ?? 'open source', {
                    engines: [e.id],
                    category: cat,
                    budget: 12000,
                    lang: 'en-US',
                });
                out[e.id] = r.results.length;
            } catch (err) {
                out[e.id] = 'error: ' + String((err as Error)?.message).slice(0, 60);
            }
        }
    };
    await Promise.all(Array.from({ length: 8 }, worker));
    return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

if (process.argv[2] === '--diff') {
    const [a, b]: Census[] = await Promise.all(process.argv.slice(3, 5).map((f) => Bun.file(f).json()));
    for (const id of Object.keys({ ...a, ...b }).sort()) {
        const x = a[id],
            y = b[id];
        // Live engines vary a little from run to run; only a result count that drops to nothing is a sign.
        if (x !== y && (y === 0 || typeof y === 'string') && typeof x === 'number' && x > 0)
            console.log(`LOST   ${id}: ${x} -> ${y}`);
        else if (x !== y) console.log(`       ${id}: ${x} -> ${y}`);
    }
} else {
    console.log(JSON.stringify(await census(), null, 1));
    process.exit(0);
}
