// Load test against scripts/loadtest-server.js (never against a server that talks to real engines).
// node scripts/loadtest.js <mode> <concurrency> <seconds> [port]
// modes: static (the page), config, same (one query searched by everyone), unique (every search different)
// Connections are kept and reused, as browsers do; otherwise the test machine runs out of ports first.
import http from 'node:http';
const [mode = 'same', conc = '500', secs = '15', port = '8891'] = process.argv.slice(2);
const N = Number(conc),
    end = Date.now() + Number(secs) * 1000;
const agent = new http.Agent({ keepAlive: true, maxSockets: N });
const lat = [],
    codes = {},
    errs = {};
let n = 0,
    seq = 0,
    busy = 0;
const one = () =>
    new Promise((done) => {
        const t = performance.now();
        const search = mode === 'same' || mode === 'unique';
        const body = search
            ? JSON.stringify({ q: mode === 'same' ? 'yük testi' : 'yük testi ' + seq++, lang: 'tr-TR' })
            : null;
        const req = http.request(
            {
                host: '127.0.0.1',
                port: Number(port),
                agent,
                method: search ? 'POST' : 'GET',
                path: search ? '/api/stream' : mode === 'config' ? '/api/config' : '/',
                headers: search
                    ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) }
                    : {},
            },
            (res) => {
                let text = '';
                res.setEncoding('utf8');
                res.on('data', (c) => {
                    if (search) text += c;
                });
                res.on('end', () => {
                    codes[res.statusCode] = (codes[res.statusCode] || 0) + 1;
                    if (text.includes('"notice":"busy"')) busy++;
                    lat.push(performance.now() - t);
                    n++;
                    done();
                });
            },
        );
        req.on('error', (e) => {
            errs[e.code || e.message] = (errs[e.code || e.message] || 0) + 1;
            n++;
            done();
        });
        req.end(body ?? undefined);
    });
const worker = async () => {
    while (Date.now() < end) await one();
};
const t0 = performance.now();
await Promise.all(Array.from({ length: N }, worker));
const s = (performance.now() - t0) / 1000;
lat.sort((a, b) => a - b);
const p = (q) => Math.round(lat[Math.min(lat.length - 1, Math.floor(lat.length * q))] || 0);
console.log(
    JSON.stringify({
        mode,
        concurrency: N,
        requests: n,
        rps: Math.round(n / s),
        p50: p(0.5),
        p95: p(0.95),
        p99: p(0.99),
        codes,
        busy,
        errs,
    }),
);
agent.destroy();
