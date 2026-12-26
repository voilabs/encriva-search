// The outbound line (src/http.ts): a full host makes the next caller wait inside its own time,
// and a wait that runs out is marked busy, so engine health (src/core.ts) does not count it.
import { test, expect } from 'bun:test';
import { upstreamSlot, upstreamLoad } from '../src/http.js';

test('a full host queues, then gives up as busy within the time asked', async () => {
    const { perHost } = upstreamLoad();
    let let_go;
    const gate = new Promise((r) => {
        let_go = r;
    });
    const held = Array.from({ length: perHost }, () =>
        upstreamSlot('https://limit.test/a', 5000, () => gate),
    );
    const t0 = Date.now();
    const err = await upstreamSlot('https://limit.test/b', 80, async () => 'ran').catch((e) => e);
    expect(err.busy).toBe(true);
    expect(err.name).toBe('TimeoutError');
    expect(Date.now() - t0).toBeLessThan(1000);
    // Another host is not held up by this one.
    expect(await upstreamSlot('https://other.test/', 80, async () => 'ok')).toBe('ok');
    // A waiting caller runs as soon as a place frees, with the time it has left.
    const waiting = upstreamSlot('https://limit.test/c', 2000, async (left) => left);
    let_go();
    await Promise.all(held);
    const left = await waiting;
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThanOrEqual(2000);
    expect(upstreamLoad().open).toBe(0);
});
