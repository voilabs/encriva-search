import { test, expect } from 'bun:test';
import { readBytesCapped } from '../src/http.js';
import { commonsPage } from '../src/placeinfo.js';

const body = (chunks, headers = {}) =>
    new Response(
        new ReadableStream({
            start(c) {
                for (const x of chunks) c.enqueue(new Uint8Array(x));
                c.close();
            },
        }),
        { headers },
    );

test('readBytesCapped reads a body under the limit whole', async () => {
    const b = await readBytesCapped(body([10, 20]), 100);
    expect(b.byteLength).toBe(30);
});

test('readBytesCapped stops as soon as a body passes the limit', async () => {
    await expect(readBytesCapped(body([60, 60, 60]), 100)).rejects.toThrow('too large');
});

test('readBytesCapped refuses a declared length over the limit before reading', async () => {
    await expect(readBytesCapped(body([10], { 'content-length': '5000' }), 100)).rejects.toThrow('too large');
});

test('commonsPage finds the file page of a Commons thumbnail', () => {
    expect(
        commonsPage(
            'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Galata_Tower.jpg/500px-Galata_Tower.jpg',
        ),
    ).toBe('https://commons.wikimedia.org/wiki/File:Galata_Tower.jpg');
    expect(commonsPage('https://example.com/a/ab/x.jpg/500px-x.jpg')).toBeNull();
});
