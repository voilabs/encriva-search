// The news and social strips on the web tab: two small searches next to the main one, each limited
// to a few engines. What does not clearly match the query is dropped, and a strip with too little
// left is not shown at all.
import type { Result } from "./search";
import { hasWords } from "./wiki";
import { newsInfo } from "./news";

export const PLATFORMS: { id: string; name: string; host: string; re: RegExp }[] = [
    { id: "instagram", name: "Instagram", host: "instagram.com", re: /(^|\.)instagram\.com$/ },
    { id: "x", name: "X", host: "x.com", re: /(^|\.)(x|twitter)\.com$/ },
    { id: "tiktok", name: "TikTok", host: "tiktok.com", re: /(^|\.)tiktok\.com$/ },
    { id: "youtube", name: "YouTube", host: "youtube.com", re: /(^|\.)(youtube\.com|youtu\.be)$/ },
    { id: "facebook", name: "Facebook", host: "facebook.com", re: /(^|\.)facebook\.com$/ },
    { id: "threads", name: "Threads", host: "threads.com", re: /(^|\.)threads\.(com|net)$/ },
    { id: "reddit", name: "Reddit", host: "reddit.com", re: /(^|\.)reddit\.com$/ },
    { id: "bluesky", name: "Bluesky", host: "bsky.app", re: /(^|\.)bsky\.app$/ },
];
/** Platform of a result; everything else (mostly Mastodon servers and forums) is "other". */
export const platformOf = (r: Result) => PLATFORMS.find((p) => p.re.test(r.host))?.id ?? "other";

/** "Source · 2026-12-15 · text" as the news engine writes it. */
export function newsMeta(r: Result): { source: string; date?: string } {
    const i = newsInfo(r);
    return {
        source: i.source,
        date: i.at === undefined ? undefined : new Date(i.at).toISOString().slice(0, 10),
    };
}
export function pickNews(rs: Result[], q: string, now = Date.now()): Result[] {
    const seen = new Set<string>();
    const ok = rs.filter((r) => {
        const d = newsMeta(r).date,
            k = r.title.toLocaleLowerCase("tr").slice(0, 40);
        if ((d && now - Date.parse(d) > 30 * 864e5) || seen.has(k) || !hasWords(r.title + " " + r.content, q))
            return false;
        seen.add(k);
        return true;
    });
    return ok.length >= 3 ? ok.slice(0, ok.length >= 6 ? 6 : ok.length >= 4 ? 4 : 3) : [];
}
/** Clips with a picture, taking turns between the platforms. */
export function pickClips(rs: Result[], q?: string, max = 14): Result[] {
    const by = new Map<string, Result[]>();
    for (const r of rs)
        if (r.thumb && isClip(r.url) && (q === undefined || hasWords(r.title + " " + r.content, q))) {
            const p = platformOf(r);
            by.set(p, [...(by.get(p) ?? []), r]);
        }
    const out: Result[] = [];
    for (let i = 0; out.length < max && [...by.values()].some((l) => l[i]); i++)
        for (const l of by.values()) if (l[i] && out.length < max) out.push(l[i]);
    return out.length >= 4 ? out : [];
}
/** A single video or post, not a profile. */
const isClip = (u: string) => /\/(video|videos|reels?|p|tv|shorts|status)\/[\w-]|[?&]v=/.test(u);
