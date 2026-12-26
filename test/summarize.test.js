import { test, expect, afterAll } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A stand-in model on localhost, reached as the operator's endpoint.
let reply = () => new Response('', { status: 500 });
const asked = [];
const srv = Bun.serve({
    port: 0,
    async fetch(r) {
        const b = await r.json();
        asked.push(b);
        return reply(b);
    },
});
afterAll(() => srv.stop(true));
process.env.DATA_DIR ??= mkdtempSync(join(tmpdir(), 'ose-sum-'));
process.env.AI_ENDPOINT = `http://127.0.0.1:${srv.port}/v1`;
process.env.AI_MODEL = 'm';
const { summarize, chat, visible, parsePlan, pageText } = await import('../src/summarize.js');

const sse = (parts) =>
    new Response(
        parts.map((c) => `data: ${JSON.stringify({ choices: [{ delta: { content: c } }] })}\n\n`).join('') +
            'data: [DONE]\n\n',
        { headers: { 'content-type': 'text/event-stream' } },
    );
const run = async (p, o) => {
    const ev = [];
    await summarize(
        { q: 'q', results: [{ title: 'A', url: 'https://10.0.0.1/a', content: 'x' }], ...p },
        (e) => ev.push(e),
        o,
    );
    return ev;
};
const text = (ev) =>
    ev
        .filter((e) => e.type === 'text')
        .map((e) => e.d)
        .join('');

test('streams text without the reasoning block', async () => {
    reply = () => sse(['<thi', 'nk>secret', '</think>\n\n', 'Hel', 'lo [1]']);
    const ev = await run({});
    expect(text(ev)).toBe('Hello [1]');
    expect(ev.filter((e) => e.type === 'text').length).toBeGreaterThan(1);
    expect(ev.at(-1).type).toBe('done');
    expect(visible('a < b')).toBe('a < b');
});

test('takes a plain JSON answer and reports errors by name', async () => {
    reply = () => Response.json({ choices: [{ message: { content: 'plain' } }] });
    expect(text(await run({}))).toBe('plain');
    for (const [s, e] of [
        [401, 'auth'],
        [402, 'quota'],
        [404, 'no-model'],
        [429, 'busy'],
        [500, 'upstream-500'],
    ]) {
        reply = () => new Response('', { status: s });
        expect((await run({})).at(-1)).toEqual({ type: 'error', error: e });
    }
});

test('deep mode searches further and numbers the new sources after the old', async () => {
    asked.length = 0;
    reply = (b) =>
        b.stream
            ? sse(['ok [2]'])
            : Response.json({
                  choices: [{ message: { content: 'Sure: ["more q", "why is the sky blue"]' } }],
              });
    const ev = await run(
        { deep: true, q: 'why is the sky blue' },
        {
            find: async () => [
                { title: 'A', url: 'https://10.0.0.1/a' },
                { title: 'B', url: 'https://10.0.0.1/b', content: 'bbb' },
            ],
        },
    );
    expect(ev.find((e) => e.type === 'queries').queries).toEqual(['more q']);
    expect(ev.findLast((e) => e.type === 'sources').sources.map((s) => s.title)).toEqual(['A', 'B']);
    expect(asked.find((b) => b.stream).messages[1].content).toContain('[2] B');
});

test('plan and page text', () => {
    expect(parsePlan('no json', 'q')).toEqual([]);
    expect(parsePlan('[{"query": "a b c"}, {"q": "d e f"}, {"x": 1}, null]', 'q')).toEqual([
        'a b c',
        'd e f',
    ]);
    expect(parsePlan('["a b c", 3, "q q", "d e f", "g h i"]', 'Q q')).toEqual(['a b c', 'd e f']);
    const html = `<nav><p>${'menu '.repeat(30)}</p></nav><main>${Array.from({ length: 30 }, (_, i) => `<p>${i === 20 ? 'The zebra lives here and eats grass every day of the year.' : `Filler number ${i} ` + 'lorem '.repeat(30)}</p>`).join('')}</main>`;
    const t = pageText(html, 'zebra', 900);
    expect(t).toContain('zebra');
    expect(t).not.toContain('menu');
    expect(t.length).toBeLessThan(1400);
});

test('answers in the chosen language and looks for pages in it', async () => {
    asked.length = 0;
    reply = (b) =>
        b.stream
            ? sse(['tamam [1]'])
            : Response.json({ choices: [{ message: { content: '["docker compose nedir"]' } }] });
    const ev = await run(
        { deep: true, q: 'docker', lang: 'tr-TR' },
        {
            find: async () => [
                {
                    title: 'Docker nedir',
                    url: 'https://10.0.0.1/tr/a',
                    content: 'Docker bir araçtır ve çok kullanılır',
                },
            ],
        },
    );
    expect(asked.find((b) => b.stream).messages[0].content).toContain('whole answer in Turkish');
    expect(asked.find((b) => !b.stream).messages[0].content).toContain('pages in Turkish');
    expect(ev.findLast((e) => e.type === 'sources').sources.map((s) => s.title)).toContain('Docker nedir');
});

const talk = async (p, find = async () => []) => {
    const ev = [];
    await chat({ read: false, ...p }, (e) => ev.push(e), { find });
    return ev;
};
const U = (content) => ({ role: 'user', content }),
    A = (content) => ({ role: 'assistant', content });

test('chat: the first message is searched as it is, without planning', async () => {
    asked.length = 0;
    reply = () => sse(['Merhaba [1]']);
    const sought = [];
    const ev = await talk({ messages: [U('docker nedir')], lang: 'tr-TR' }, async (q) => {
        sought.push(q);
        return [{ title: 'Docker', url: 'https://10.0.0.1/a', content: 'c' }];
    });
    expect(sought).toEqual(['docker nedir']);
    expect(asked.length).toBe(1);
    expect(asked[0].messages[0].content).toContain('Answer in Turkish');
    expect(asked[0].messages.at(-1).content).toContain('[1] Docker');
    expect(text(ev)).toBe('Merhaba [1]');
    expect(ev.at(-1).type).toBe('done');
});

test('chat: a follow-up is searched in the words of the model, old citations are dropped', async () => {
    asked.length = 0;
    reply = (b) =>
        b.stream ? sse(['ok']) : Response.json({ choices: [{ message: { content: '["docker fiyat"]' } }] });
    const ev = await talk(
        {
            messages: [U('docker nedir'), A('==Bir araç== [1][2].'), U('fiyatı ne?')],
            sources: [{ title: 'Eski', url: 'https://10.0.0.1/old' }],
        },
        async (q) => [{ title: q, url: 'https://10.0.0.1/new' }],
    );
    expect(ev.find((e) => e.type === 'queries').queries).toEqual(['docker fiyat']);
    expect(ev.find((e) => e.type === 'sources').sources.map((s) => s.title)).toEqual([
        'docker fiyat',
        'Eski',
    ]);
    expect(asked.find((b) => b.stream).messages[2]).toEqual(A('Bir araç.'));
});

test('chat: no new search when none is needed, the previous sources stay', async () => {
    let n = 0;
    reply = (b) => (b.stream ? sse(['kısa']) : Response.json({ choices: [{ message: { content: '[]' } }] }));
    // The question itself is searched while the plan is made, but its results are not used.
    const ev = await talk(
        {
            messages: [U('a'), A('b'), U('kısalt')],
            sources: [{ title: 'Eski', url: 'https://10.0.0.1/old' }],
        },
        async () => {
            n++;
            return [{ title: 'Yeni', url: 'https://10.0.0.2/new' }];
        },
    );
    expect(n).toBeLessThanOrEqual(1);
    expect(ev.find((e) => e.type === 'sources').sources.map((s) => s.title)).toEqual(['Eski']);
    expect(text(ev)).toBe('kısa');
});

test('chat: AI_PLAN_MODEL plans the searches, AI_MODEL writes the answer', async () => {
    process.env.AI_PLAN_MODEL = 'small';
    try {
        asked.length = 0;
        reply = (b) =>
            b.stream ? sse(['ok']) : Response.json({ choices: [{ message: { content: '["x y z"]' } }] });
        const ev = await talk({ messages: [U('a'), A('b'), U('peki o?')] }, async (q) => [
            { title: q, url: 'https://10.0.0.3/' + encodeURIComponent(q) },
        ]);
        expect(asked.find((b) => !b.stream).model).toBe('small');
        expect(asked.find((b) => b.stream).model).toBe('m');
        expect(text(ev)).toBe('ok');
    } finally {
        delete process.env.AI_PLAN_MODEL;
    }
});
