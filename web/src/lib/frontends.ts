// Privacy front-ends and archive links, rewritten in the browser: nothing is sent anywhere.
import type { Frontend } from "@/lib/settings";

const HOSTS: Record<Frontend, RegExp> = {
    youtube: /^(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com)$/,
    reddit: /^(?:www\.|old\.|new\.|np\.|m\.)?reddit\.com$/,
    medium: /^(?:[\w-]+\.)?medium\.com$/,
    fandom: /^[\w-]+\.fandom\.com$/,
    twitter: /^(?:www\.|mobile\.)?(?:twitter\.com|x\.com)$/,
    imdb: /^(?:www\.|m\.)?imdb\.com$/,
};

/** Example instances shown as placeholders in settings (the user picks their own). */
export const FRONTEND_INFO: Record<Frontend, { site: string; alt: string; example: string }> = {
    youtube: { site: "YouTube", alt: "Invidious / Piped", example: "https://yewtu.be" },
    reddit: { site: "Reddit", alt: "Redlib", example: "https://safereddit.com" },
    medium: { site: "Medium", alt: "Scribe", example: "https://scribe.rip" },
    fandom: { site: "Fandom", alt: "BreezeWiki", example: "https://breezewiki.com" },
    twitter: { site: "X / Twitter", alt: "Nitter", example: "https://nitter.net" },
    imdb: { site: "IMDb", alt: "libremdb", example: "https://libremdb.iket.me" },
};

/** The same address on the user's chosen front-end, or the address unchanged. */
export function viaFrontend(u: string, fe: Record<Frontend, string> | undefined): string {
    if (!fe) return u;
    let x: URL;
    try {
        x = new URL(u);
    } catch {
        return u;
    }
    const h = x.hostname.toLowerCase();
    for (const k of Object.keys(HOSTS) as Frontend[]) {
        const base = fe[k];
        if (!base || !/^https?:\/\/[^\s/]+/i.test(base) || !HOSTS[k].test(h)) continue;
        let path = x.pathname + x.search;
        if (k === "youtube" && h === "youtu.be")
            path = `/watch?v=${x.pathname.slice(1)}${x.search ? "&" + x.search.slice(1) : ""}`;
        if (k === "fandom") path = `/${h.split(".")[0]}${x.pathname}${x.search}`;
        if (k === "medium" && h !== "medium.com" && !h.startsWith("www.")) path = x.pathname + x.search; // user.medium.com/post → /post
        return base + path + x.hash;
    }
    return u;
}

/** Wayback Machine copy of a page (latest snapshot). */
export const waybackUrl = (u: string) => `https://web.archive.org/web/2/${u}`;
/** archive.today copy of a page (latest snapshot). */
export const archiveTodayUrl = (u: string) => `https://archive.ph/newest/${u}`;
