// Inline players for video results, loaded only after the user clicks play.
// Only hosts listed in the app CSP's frame-src can be embedded (src/server.ts).

/** Whether a result is a video: only those get a play icon, a picture of anything else does not. */
export function isVideo(r: { url: string; length?: string }): boolean {
    if (r.length || embedUrl(r.url)) return true;
    let x: URL;
    try {
        x = new URL(r.url);
    } catch {
        return false;
    }
    const h = x.hostname.replace(/^(www\.|m\.)/, "");
    return (
        (h === "tiktok.com" && /\/video\/\d/.test(x.pathname)) ||
        (h === "instagram.com" && /\/(reels?|tv)\/[\w-]/.test(x.pathname)) ||
        (/(^|\.)facebook\.com$/.test(h) && /\/(reel|videos)\/\w|^\/watch\/?$/.test(x.pathname)) ||
        h === "fb.watch"
    );
}

/** Player URL for a video page, or null when it can't be embedded privately. */
export function embedUrl(u: string): { src: string; host: string } | null {
    let x: URL;
    try {
        x = new URL(u);
    } catch {
        return null;
    }
    const h = x.hostname.replace(/^(www\.|m\.)/, "");
    let id: string | null = null;
    if (h === "youtube.com" || h === "music.youtube.com")
        id =
            x.pathname === "/watch"
                ? x.searchParams.get("v")
                : (/^\/(?:shorts|embed|live)\/([\w-]{11})/.exec(x.pathname)?.[1] ?? null);
    else if (h === "youtu.be") id = x.pathname.slice(1, 12);
    if (id && /^[\w-]{11}$/.test(id))
        return {
            src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`,
            host: "youtube-nocookie.com",
        };
    const vm = h === "vimeo.com" && /^\/(\d{5,12})/.exec(x.pathname);
    if (vm)
        return { src: `https://player.vimeo.com/video/${vm[1]}?autoplay=1&dnt=1`, host: "player.vimeo.com" };
    const dm = h === "dailymotion.com" && /^\/video\/([a-z0-9]{5,10})/i.exec(x.pathname);
    if (dm) return { src: `https://geo.dailymotion.com/player.html?video=${dm[1]}`, host: "dailymotion.com" };
    return null;
}
