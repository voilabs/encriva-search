// SPDX-License-Identifier: AGPL-3.0-or-later
// Social platforms. Instagram, X, TikTok, Facebook, Threads and Reddit have no open search of their
// own, so each one is a site: search on a web index that covers public posts. The platform itself is
// never contacted. Bluesky has a public API and YouTube its own engine.
import { gcse } from '../custom.js';
import { Blocked } from './own/kit.js';
import { own as ownEngine } from './own/index.js';
import type { CatalogEngine, RawResult } from './types.js';
import type { Upstream } from '../types.js';

type Base = Pick<CatalogEngine, 'request' | 'response'>;
const sx = ownEngine;
// The operator's own Programmable Search engine, keyless (six platforms per search would eat an API key's
// daily quota). Without GOOGLE_CSE_CX it is never asked and the other bases carry the site: searches.
const CSE_CX = process.env.GOOGLE_CSE_CX || '';
const cse = gcse({ cx: CSE_CX, key: '', cat: 'web' });
const BASES: (Base & { host: string })[] = [
    { host: 'cse.google.com', request: cse.request, response: cse.response },
    { host: 'search.yahoo.com', request: sx('yahoo').request, response: sx('yahoo').response },
    { host: 'www.dogpile.com', request: sx('dogpile').request, response: sx('dogpile').response },
];
const COOL = 2 * 60_000;
const hostOf = (u: unknown) => {
    try {
        return new URL(String(u)).hostname;
    } catch {
        return '';
    }
};

const until = BASES.map((b) => (b.host === 'cse.google.com' && !CSE_CX ? Infinity : 0)); // shared: a refusal of one platform's request counts for all; no cx = never asked
/** One platform. A base that refuses or never answers rests for two minutes and the next one is asked. */
/** Keeps the results an engine gave that are real results on one of `hosts`. */
const onHosts = (list: ReturnType<CatalogEngine['response']>, hosts: RegExp, skip?: RegExp) =>
    (list ?? []).filter(
        (x): x is RawResult => !!x && hosts.test(hostOf(x.url)) && !skip?.test(String(x.url)),
    );

type Platform = { id: string; name: string; site: string; hosts: RegExp; skip?: RegExp; weight?: number };
export function platform({ id, name, site, hosts, skip, weight = 1 }: Platform): CatalogEngine {
    let asked = -1; // base of a request that has not been answered yet
    return {
        id,
        name,
        cat: 'social',
        weight,
        maxPage: 5,
        timeout: 3000,
        refusals: true, // response() sees 4xx answers, so a refusal moves to the next base in the same search
        time: () => '', // the base applies o.time itself
        request: (q, o) => {
            if (asked >= 0) until[asked] = Date.now() + COOL;
            let i = until.findIndex((t) => t < Date.now());
            if (i < 0) i = until.indexOf(Math.min(...until));
            asked = i;
            return BASES[i]!.request(`${q} site:${site}`, o);
        },
        response: (r) => {
            const i = Math.max(
                0,
                BASES.findIndex((b) => b.host === hostOf(r.url)),
            );
            let out: ReturnType<CatalogEngine['response']>;
            try {
                if (r.status >= 400) throw new Blocked();
                out = BASES[i]!.response(r);
            } catch (e) {
                until[i] = Date.now() + COOL;
                asked = -1;
                throw e instanceof Blocked ? new Error('refused by the index') : e; // a plain error is retried, on the next base
            }
            asked = -1;
            return onHosts(out, hosts, skip);
        },
    };
}

const clipsOf = (id: string, name: string, scope: string, hosts: RegExp): CatalogEngine => {
    const ddg = sx('ddg_videos');
    return {
        id,
        name,
        cat: 'social',
        weight: 0.9,
        maxPage: 3,
        timeout: 3000,
        request: (q, o) => ddg.request(`${q} ${scope}`, o),
        response: (r) => onHosts(ddg.response(r), hosts),
    };
};

const ADULT = /^(porn|sexual|nudity|graphic-media|gore)$/;
const bluesky: CatalogEngine = {
    id: 'bluesky',
    name: 'Bluesky',
    cat: 'social',
    weight: 0.7,
    maxPage: 1,
    request: (q) => ({
        url: `https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=${encodeURIComponent(q)}&limit=25&sort=top`,
        headers: { accept: 'application/json' },
    }),
    response: (r) =>
        (r.json().posts || [])
            // People who ask to be shown to signed-in users only stay out, and so do adult posts.
            .filter(
                (p: Upstream) =>
                    ![...(p.author?.labels || []), ...(p.labels || [])].some(
                        (l) => l.val === '!no-unauthenticated' || ADULT.test(l.val),
                    ),
            )
            .map((p: Upstream) => {
                const m = p.embed?.media || p.embed || {};
                const text = String(p.record?.text || '')
                    .replace(/\s+/g, ' ')
                    .trim();
                return {
                    url: `https://bsky.app/profile/${p.author.handle}/post/${p.uri.split('/').pop()}`,
                    title: `${p.author.displayName || p.author.handle} (@${p.author.handle})`,
                    content: [String(p.record?.createdAt || '').slice(0, 10), text]
                        .filter(Boolean)
                        .join(' · '),
                    thumb: m.images?.[0]?.thumb || m.thumbnail,
                };
            }),
};

// The platform itself and its language or mobile hosts, not help., ads. or developers.
const own = (d: string) => new RegExp(`^(?:(?:www|m|old|[a-z]{2}-[a-z]{2})\\.)?${d}$`);
const yt = sx('youtube');
export const SOCIAL: CatalogEngine[] = [
    platform({
        id: 'instagram',
        name: 'Instagram',
        site: 'instagram.com',
        hosts: own('instagram\\.com'),
        skip: /\/(accounts|explore|legal)\//,
    }),
    platform({
        id: 'x_twitter',
        name: 'X',
        site: 'x.com',
        hosts: own('(x|twitter)\\.com'),
        skip: /\.com\/(search|login|explore|hashtag|i\/flow)\b/,
    }),
    platform({
        id: 'tiktok',
        name: 'TikTok',
        site: 'tiktok.com',
        hosts: own('tiktok\\.com'),
        skip: /\.com\/(login|search|legal)\b/,
    }),
    platform({
        id: 'facebook',
        name: 'Facebook',
        site: 'facebook.com',
        hosts: own('facebook\\.com'),
        skip: /\.com\/(login|help|policies)\b/,
    }),
    platform({
        id: 'threads',
        name: 'Threads',
        site: 'threads.com',
        hosts: own('threads\\.(com|net)'),
        weight: 0.8,
    }),
    platform({ id: 'reddit', name: 'Reddit', site: 'reddit.com', hosts: own('reddit\\.com'), weight: 0.9 }),
    {
        id: 'youtube_social',
        name: 'YouTube (sosyal)',
        cat: 'social',
        weight: 1,
        maxPage: 1,
        request: yt.request,
        response: yt.response,
    },
    clipsOf('instagram_reels', 'Instagram Reels', 'site:instagram.com', /(^|\.)instagram\.com$/),
    clipsOf(
        'social_clips',
        'TikTok ve X videoları',
        '(site:tiktok.com OR site:x.com)',
        /(^|\.)(tiktok|x|twitter)\.com$/,
    ),
    bluesky,
];
