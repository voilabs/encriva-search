// What this server remembers about a query, it keeps unreadable.
//
// Every cache that holds a query (search results, suggestions, instant answers, AI answers) keys its
// entries by an HMAC of the query and stores the value encrypted with AES-256-GCM. The HMAC key (the
// pepper) is random per process and never written anywhere, so a cache seen from outside, or an entry
// copied out of it, gives neither the query nor the answer. The caches live in memory only.
//
// AI answers go one step further (AiCache): their key also takes a secret the browser keeps and sends
// with each request, so an entry opens only for the same person asking the same thing again.
//
// The limit, stated plainly: to search, and to ask a model, the server needs the text. It holds it in
// memory for the length of the request, as it must. What this protects is what stays behind.
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';

const PEPPER = randomBytes(32);
const enc = (v: unknown): string => (typeof v === 'string' ? v : JSON.stringify(v));

/** A one-way name for `parts`: the same parts give the same name in this process, and nothing else does. */
export const qid = (...parts: unknown[]) =>
    createHmac('sha256', PEPPER).update(enc(parts)).digest('base64url');

const keyOf = (material: unknown, info: string) =>
    Buffer.from(hkdfSync('sha256', Buffer.from(enc(material)), PEPPER, info, 32));

/** `value` (JSON) encrypted under a key made from `material`: only someone who knows it opens the box. */
export function box(material: unknown, value: unknown, info = 'ose vault v1'): Buffer {
    const iv = randomBytes(12),
        c = createCipheriv('aes-256-gcm', keyOf(material, info), iv);
    const ct = Buffer.concat([c.update(JSON.stringify(value) ?? 'null', 'utf8'), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), ct]);
}

/** The value inside a box, or undefined when `material` is not the one it was made with. */
export function unbox<T = unknown>(material: unknown, b: Buffer, info = 'ose vault v1'): T | undefined {
    try {
        const d = createDecipheriv('aes-256-gcm', keyOf(material, info), b.subarray(0, 12));
        d.setAuthTag(b.subarray(12, 28));
        return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
    } catch {
        return undefined;
    }
}

/**
 * A Map whose keys are stored as qid() and whose values are encrypted under their own key.
 * Values go through JSON. keys() gives the stored names; delete() takes either a name or a key.
 */
export class SealedMap<K = unknown, V = unknown> {
    #m = new Map<string, Buffer>();
    get size() {
        return this.#m.size;
    }
    has(k: K) {
        return this.#m.has(qid(k));
    }
    get(k: K): V | undefined {
        const b = this.#m.get(qid(k));
        return b ? unbox<V>(k, b) : undefined;
    }
    set(k: K, v: V) {
        const id = qid(k);
        this.#m.delete(id);
        this.#m.set(id, box(k, v));
        return this;
    }
    delete(k: K | string) {
        return (typeof k === 'string' && this.#m.delete(k)) || this.#m.delete(qid(k));
    }
    keys() {
        return this.#m.keys();
    }
    clear() {
        this.#m.clear();
    }
    /** What an onlooker sees: names and ciphertext. For tests. */
    raw() {
        return [...this.#m];
    }
}

/**
 * Finished AI answers, as the events that made them. An entry's name and key both come from the request
 * and the browser's secret: without both nothing here can be found or read, the operator included.
 */
export type AiEvent = { type: string; d?: string; [k: string]: unknown };

export class AiCache {
    #m = new Map<string, { box: Buffer; exp: number }>();
    #bytes = 0;
    readonly max: number;
    readonly maxBytes: number;
    readonly ttl: number;
    constructor({ max = 400, maxBytes = 16e6, ttl = 6 * 3600_000 } = {}) {
        this.max = max;
        this.maxBytes = maxBytes;
        this.ttl = ttl;
    }
    #id(secret: string, material: unknown) {
        return qid('ai', secret, material);
    }
    #drop(id: string) {
        const e = this.#m.get(id);
        if (e) {
            this.#bytes -= e.box.length;
            this.#m.delete(id);
        }
    }
    get size() {
        return this.#m.size;
    }
    get bytes() {
        return this.#bytes;
    }

    /** The events of a finished answer, or null. */
    get(secret: string | undefined, material: unknown, now = Date.now()): AiEvent[] | null {
        if (!secret) return null;
        const id = this.#id(secret, material),
            e = this.#m.get(id);
        if (!e) return null;
        if (e.exp < now) {
            this.#drop(id);
            return null;
        }
        const v = unbox<AiEvent[]>([secret, material], e.box, 'ose ai cache v1');
        if (!Array.isArray(v)) {
            this.#drop(id);
            return null;
        }
        this.#m.delete(id);
        this.#m.set(id, e); // most recently used goes last
        return v;
    }

    put(secret: string | undefined, material: unknown, events: AiEvent[], now = Date.now()) {
        if (!secret) return;
        const id = this.#id(secret, material),
            b = box([secret, material], events, 'ose ai cache v1');
        if (b.length > this.maxBytes / 8) return; // one answer may not push out everything else
        this.#drop(id);
        this.#m.set(id, { box: b, exp: now + this.ttl });
        this.#bytes += b.length;
        for (const [k, e] of this.#m) {
            if (this.#m.size <= this.max && this.#bytes <= this.maxBytes && e.exp >= now) break;
            this.#drop(k);
        }
    }

    /** What an onlooker sees. For tests. */
    raw() {
        return [...this.#m].map(([id, e]) => ({ id, box: e.box, exp: e.exp }));
    }
}

/** Text events joined into one, pings left out: what is worth keeping of an answer's stream. */
export function compact(events: AiEvent[]): AiEvent[] {
    const out: AiEvent[] = [];
    for (const e of events) {
        if (e.type === 'ping' || e.type === 'step') continue;
        const last = out.at(-1);
        if (e.type === 'text' && last?.type === 'text')
            out[out.length - 1] = { type: 'text', d: `${last.d}${e.d}` };
        else out.push(e);
    }
    return out;
}
