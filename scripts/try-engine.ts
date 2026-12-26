// Runs one engine live and prints what it found: bun scripts/try-engine.ts <file-in-src/engines/own> <id> "<query>" [lang]
import { fetchText } from '../src/http.ts';
import { load } from '../src/lib/html.ts';
const [file, id, q = 'linux', lang = 'en'] = process.argv.slice(2);
const mod = await import(`../src/engines/own/${file}.ts`);
const list = Object.values(mod).find(Array.isArray) as any[];
const e = list.find((x) => x.id === id);
if (!e) {
    console.error('no engine', id);
    process.exit(1);
}
const o = { page: 1, lang, safesearch: 1, category: e.cat };
const req = await e.request(q, o);
if (!req) {
    console.log('request: null (skipped)');
    process.exit(0);
}
const t0 = performance.now();
const r = await fetchText(req.url, {
    method: req.method,
    headers: req.headers,
    body: req.body,
    redirect: req.redirect,
    timeout: 8000,
    maxBytes: req.maxBytes,
});
const res = Object.assign(r, {
    reqQuery: q,
    reqLang: lang,
    json: () => JSON.parse(r.text),
    $: () => load(r.text, e.xml ? { xml: true } : null),
});
const out = (e.response(res) || []).filter((x: any) => x && x.url && x.title);
console.log(`${id}: HTTP ${r.status}, ${Math.round(performance.now() - t0)}ms, ${out.length} results`);
for (const x of out.slice(0, 3)) console.log(' -', String(x.title).slice(0, 70), '|', x.url);
