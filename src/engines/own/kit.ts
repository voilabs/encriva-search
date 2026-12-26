// Shared pieces for the engines in this folder. Every engine here was written from the site's own
// pages and public API documentation; none is a translation of another project's code.
import type { CatalogEngine, EngineOptions } from '../types.js';

export type { CatalogEngine, EngineOptions };

/** A query string from an object; undefined and null values are left out. */
export const qs = (o: Record<string, string | number | boolean | undefined | null>) =>
    new URLSearchParams(
        Object.entries(o)
            .filter(([, v]) => v !== undefined && v !== null)
            .map(([k, v]) => [k, String(v)]),
    ).toString();

/** Whitespace folded, ends trimmed. */
export const clean = (s: unknown) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '');

/** An address made absolute against `base`; '' when it cannot be. */
export const abs = (href: unknown, base: string) => {
    try {
        return typeof href === 'string' && href ? new URL(href, base).href : '';
    } catch {
        return '';
    }
};

/** Page n (1-based) as an offset of `size` results. */
export const offset = (o: EngineOptions, size = 10) => (Math.max(1, o.page) - 1) * size;

/** The language part of a locale ('tr-TR' -> 'tr'); '' for 'all'. */
export const lang2 = (o: EngineOptions) =>
    o.lang && o.lang !== 'all' ? o.lang.split('-')[0]!.toLowerCase() : '';

/** Seconds as m:ss or h:mm:ss. */
export const duration = (sec: unknown) => {
    const s = Math.round(Number(sec));
    if (!Number.isFinite(s) || s <= 0) return undefined;
    const h = Math.floor(s / 3600),
        m = Math.floor((s % 3600) / 60),
        r = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
};

/** Defines an engine; only here so each file reads the same. */
export const engine = (e: CatalogEngine) => e;

/** Thrown by an engine when the site answers with a block page instead of results. */
export class Blocked extends Error {
    constructor(msg = 'captcha') {
        super(msg);
        this.name = 'Blocked';
    }
}
