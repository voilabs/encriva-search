// Load-test server: the real app on port 8891, but every outside request is answered by a fake
// upstream (a short delay and an empty page), so a test never touches a real search engine.
// Run through .claude/launch.json ("loadtest"), then: bun scripts/loadtest.js
process.env.PORT ||= '8891';
process.env.RATE_LIMIT ||= '100000000'; // one IP plays thousands of users here
const real = globalThis.fetch;
let out = 0,
    open = 0,
    peak = 0;
globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : (input.url ?? String(input)));
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(url.hostname)) return real(input, init);
    out++;
    open++;
    peak = Math.max(peak, open);
    try {
        await new Promise((res, rej) => {
            const t = setTimeout(res, 150 + Math.random() * 250);
            init?.signal?.addEventListener('abort', () => {
                clearTimeout(t);
                rej(init.signal.reason ?? new Error('aborted'));
            });
        });
        // "no results" reads as a healthy empty answer, so the breakers stay as they would in real use.
        const json = /json/.test(String(new Headers(init?.headers).get('accept') || ''));
        return json
            ? new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })
            : new Response('<!doctype html><html><body>no results</body></html>', {
                  status: 200,
                  headers: { 'content-type': 'text/html' },
              });
    } finally {
        open--;
    }
};
setInterval(() => {
    const m = process.memoryUsage();
    console.log(
        `[loadtest] upstream total=${out} open=${open} peak=${peak} rss=${Math.round(m.rss / 1048576)}MB heap=${Math.round(m.heapUsed / 1048576)}MB`,
    );
}, 2000).unref();
await import('../src/server.ts');
