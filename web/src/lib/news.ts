// What the news tab needs to know about a result: who wrote it, when, and which other results
// tell the same story.
import type { Result } from "./search";

export interface NewsInfo {
    source: string;
    at?: number;
    exact: boolean;
    text: string;
}

/** Source, time and clean snippet. Engines without a separate time write the day into the snippet. */
export function newsInfo(r: Result): NewsInfo {
    let text = r.content,
        source = r.src || r.host.replace(/^www\./, ""),
        day: string | undefined;
    const lead = /^(?:([^·]{1,60}?) · )?(\d{4}-\d{2}-\d{2})(?: · |$)/.exec(text);
    // "Source · day · text"; with nothing after the day, the first part is the text itself.
    if (lead) {
        const rest = text.slice(lead[0].length);
        day = lead[2];
        if (lead[1] && rest && !r.src) source = lead[1];
        text = rest || lead[1] || "";
    }
    const tail = / ?· (\d{4}-\d{2}-\d{2}|\d{1,2} [A-Z][a-z]{2} \d{4})$/.exec(text);
    if (tail) {
        day ??= tail[1];
        text = text.slice(0, tail.index);
    }
    const at = r.at ?? (day ? Date.parse(day) : NaN);
    return { source, at: Number.isFinite(at) ? at : undefined, exact: r.at !== undefined, text: text.trim() };
}

const words = (s: string) =>
    new Set(
        s
            .toLocaleLowerCase("tr")
            .replace(/['’]\p{L}+/gu, "")
            .match(/[\p{L}\p{N}]{3,}/gu) ?? [],
    );
/** How much two headlines share, 0 to 1. */
export function likeness(a: string, b: string): number {
    const x = words(a),
        y = words(b);
    if (x.size < 3 || y.size < 3) return 0;
    let n = 0;
    for (const w of x) if (y.has(w)) n++;
    return n / (x.size + y.size - n);
}

export interface Story {
    main: Result;
    info: NewsInfo;
    others: Result[];
}
/** Groups results that carry the same story; the first (best ranked) one speaks for it. */
export function stories(rs: Result[]): Story[] {
    const out: Story[] = [];
    for (const r of rs) {
        const s = out.find((x) => x.main.host !== r.host && likeness(x.main.title, r.title) >= 0.45);
        if (s) {
            if (!s.others.some((o) => o.host === r.host)) s.others.push(r);
            if (!s.main.thumb && r.thumb) s.main = { ...s.main, thumb: r.thumb };
        } else out.push({ main: r, info: newsInfo(r), others: [] });
    }
    return out;
}

const DAY = 864e5;
/** A page that lists news ("Ekonomi Haberleri"), not a story. */
const isIndex = (t: string) =>
    /^.{0,40}\s(haberleri|haberler|news|nachrichten|noticias|actualités)$/i.test(
        t.trim().replace(/\s+[-|–].*$/, ""),
    );
/** Dated news of the last two months first, everything else after it; the order inside stays. */
export function byFresh(list: Story[], now = Date.now()): Story[] {
    const ok = (s: Story) => s.info.at !== undefined && now - s.info.at < 60 * DAY && !isIndex(s.main.title);
    return [...list.filter(ok), ...list.filter((s) => !ok(s))];
}
/** Fit for the top: recent, with a picture and a real headline. */
export const canLead = (s: Story, now = Date.now()) =>
    !!s.main.thumb && s.info.at !== undefined && now - s.info.at < 14 * DAY && s.main.title.length >= 30;

export type Period = "today" | "yesterday" | "week" | "month" | "older";
export function periodOf(at: number | undefined, now = Date.now()): Period {
    if (at === undefined) return "older";
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    const start = d.getTime();
    return at >= start
        ? "today"
        : at >= start - DAY
          ? "yesterday"
          : at >= start - 6 * DAY
            ? "week"
            : at >= start - 30 * DAY
              ? "month"
              : "older";
}
